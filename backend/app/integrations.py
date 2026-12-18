"""Independent machine authentication and session-only admin controls."""

from secrets import token_urlsafe
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Header, Query
from fastapi.responses import JSONResponse
from fastapi.security import APIKeyHeader
from pydantic import BaseModel, Field, ConfigDict
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app import leads, pipeline_api, response_api, visit_api
from app.auth import database, digest, local_workspace
from app.intake import intake, Enquiry
from app.models import PartnerKey, User, Hook, Outbox, Delivery
from app.catalog import PROJECT
from app.webhooks import EVENTS, emit, targets, utcnow

admin = APIRouter(
    prefix="/api/v1/integrations", dependencies=[Depends(local_workspace)]
)
partner = APIRouter(prefix="/api/v1/external")
SCOPES = [
    "leads.read",
    "leads.write",
    "stages.read",
    "stages.write",
    "visits.read",
    "visits.write",
    "bookings.write",
]
header = APIKeyHeader(name="X-API-Key", auto_error=False)


def requires(scope):
    def authenticate(raw=Depends(header), db: Session = Depends(database)):
        with db.begin():
            key = db.scalar(
                select(PartnerKey)
                .join(User)
                .where(
                    PartnerKey.digest == digest(raw or ""),
                    ~PartnerKey.revoked,
                    User.active,
                    User.role == "admin",
                )
            )
            if not key:
                raise HTTPException(401, "Invalid integration key")
            if scope not in key.scopes:
                raise HTTPException(403, "Missing scope: " + scope)
            db.info.update(actor=key.issuer, key_id=key.id, rep=None)

    return Depends(authenticate)


@partner.post(
    "/leads",
    dependencies=[requires("leads.write")],
    status_code=201,
    responses={
        200: {"description": "Merged with an existing buyer"},
        409: {"description": "Conflicting buyer identities"},
    },
)
def capture(
    data: Enquiry, idempotency_key: UUID = Header(), db: Session = Depends(database)
):
    with db.begin():
        result = intake(
            db,
            data.model_dump(),
            "external",
            str(db.info["key_id"]) + ":" + str(idempotency_key),
        )
    return JSONResponse(
        result,
        {"new": 201, "merged": 200, "conflict": 409, "invalid": 422}[result["result"]],
    )


def summary(row):
    return {
        k: row[k]
        for k in (
            "id",
            "project_id",
            "name",
            "phone",
            "email",
            "source",
            "owner_id",
            "stage",
            "stage_version",
            "unit_code",
            "created",
            "first_contact",
            "alert_due",
            "replace_due",
        )
    }


@partner.get("/leads", dependencies=[requires("leads.read")])
def buyers(
    page: int = Query(1, ge=1, le=1000000),
    limit: int = Query(25, ge=1, le=100),
    stmt=Depends(leads.visible_leads),
    db: Session = Depends(database),
):
    result = leads.listing(page, limit, stmt, db)
    return dict(total=result["total"], items=list(map(summary, result["items"])))


@partner.get("/leads/{lead_id}", dependencies=[requires("leads.read")])
def buyer(
    lead_id: int, stmt=Depends(leads.visible_leads), db: Session = Depends(database)
):
    return summary(leads.detail(lead_id, stmt, db))


# Register only explicit domain actions. Browser dependencies are never a fallback.
for method, path, handler, scope, status in [
    ("GET", "/leads/{lead_id}/stages", pipeline_api.history, "stages.read", 200),
    ("POST", "/leads/{lead_id}/contacts", response_api.record, "stages.write", 200),
    ("POST", "/leads/{lead_id}/stages", pipeline_api.move, "stages.write", 200),
    ("POST", "/leads/{lead_id}/booking", visit_api.sale, "bookings.write", 200),
    ("GET", "/projects/{project_id}/slots", visit_api.calendar, "visits.read", 200),
    ("GET", "/visits", visit_api.visits, "visits.read", 200),
    ("POST", "/visits", visit_api.reserve, "visits.write", 201),
    ("PATCH", "/visits/{visit_id}", visit_api.finish, "visits.write", 200),
]:
    partner.add_api_route(
        path,
        handler,
        methods=[method],
        dependencies=[requires(scope)],
        status_code=status,
    )


class Grant(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    label: str = Field(min_length=2, max_length=80, pattern=r"^[^\x00-\x1f]+$")
    scopes: list[str] = Field(min_length=1)


class Subscription(BaseModel):
    url: str
    events: list[str] = Field(min_length=1)
    enabled: bool = True


@admin.get("")
def dashboard(db: Session = Depends(database)):
    keys = (
        db.execute(
            select(
                PartnerKey.id, PartnerKey.label, PartnerKey.scopes, PartnerKey.revoked
            ).order_by(PartnerKey.id.desc())
        )
        .mappings()
        .all()
    )
    jobs = db.execute(
        select(Delivery, Outbox.kind)
        .join(Outbox)
        .order_by(Delivery.id.desc())
        .limit(100)
    )
    return dict(
        scopes=SCOPES,
        events=EVENTS,
        targets=list(targets()),
        keys=keys,
        hooks=db.scalars(select(Hook).order_by(Hook.id)).all(),
        deliveries=[
            dict(
                id=j.id,
                hook_id=j.hook_id,
                event_id=j.event_id,
                event=kind,
                state=j.state,
                due=j.due,
                attempts=j.attempts,
            )
            for j, kind in jobs
        ],
    )


@admin.post("/keys", status_code=201)
def issue(data: Grant, db: Session = Depends(database)):
    if set(data.scopes).difference(SCOPES):
        raise HTTPException(422, "Invalid scope")
    raw = "acr_" + token_urlsafe(32)
    with db.begin():
        key = PartnerKey(
            label=data.label,
            scopes=sorted(set(data.scopes)),
            digest=digest(raw),
            issuer=db.info["actor"],
        )
        db.add(key)
        db.flush()
        return dict(id=key.id, key=raw)


@admin.post("/keys/{key_id}/revoke")
def revoke(key_id: int, db: Session = Depends(database)):
    with db.begin():
        key = db.get(PartnerKey, key_id, with_for_update=True)
        if not key:
            raise HTTPException(404, "Unknown key")
        key.revoked = True
    return {"revoked": True}


@admin.put("/hooks")
def configure(data: Subscription, db: Session = Depends(database)):
    if (data.enabled and data.url not in targets()) or set(data.events).difference(
        EVENTS
    ):
        raise HTTPException(422, "Choose an approved destination and events")
    with db.begin():
        if not data.enabled and not db.scalar(select(Hook.id).filter_by(url=data.url)):
            raise HTTPException(404, "Unknown hook")
        stmt = insert(Hook).values(**data.model_dump())
        hook_id = db.scalar(
            stmt.on_conflict_do_update(
                index_elements=["url"],
                set_=dict(events=data.events, enabled=data.enabled),
            ).returning(Hook.id)
        )
        return dict(id=hook_id, enabled=data.enabled)


@admin.post("/hooks/{hook_id}/test", status_code=202)
def test_hook(hook_id: int, db: Session = Depends(database)):
    with db.begin():
        hook = db.get(Hook, hook_id)
        if not hook or not hook.enabled or hook.url not in targets():
            raise HTTPException(422, "Enable an approved hook first")
        return {
            "event_id": emit(
                db, "test", uuid4(), utcnow(), only=hook.id, project_id=PROJECT
            )
        }
