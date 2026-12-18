"""Browser sessions. Partner credentials never authorize these routes."""

import json
from pathlib import Path
from functools import lru_cache
from copy import deepcopy
from datetime import datetime, timedelta, timezone
from hashlib import sha256, pbkdf2_hmac
from secrets import compare_digest, token_hex, token_urlsafe

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field, ConfigDict
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.config import WEB_PORT
from app.database import engine
from app.models import Credential, LoginSession, User, Lead

router = APIRouter(prefix="/api/v1")
COOKIE = "attract_session"
LIFETIME = timedelta(hours=8)
ORIGINS = {f"http://{host}:{WEB_PORT}" for host in ("127.0.0.1", "localhost")}
# Explicit allowlists. Unlisted internal operations require an administrator.
STAFF = {
    "GET": set(
        "session projects channels representatives leads leads/{lead_id} leads/{lead_id}/events leads/{lead_id}/assignments leads/{lead_id}/stages stages tasks notifications visits projects/{project_id}/slots projects/{project_id}/units reports/funnel pulse pulse/buyers pulse/objections pulse/objections/analytics pulse/timeline/{lead_id} pulse/audit pulse/ai/preference".split()
    ),
    "POST": set(
        "logout leads/{lead_id}/contacts leads/{lead_id}/stages leads/{lead_id}/tasks leads/{lead_id}/booking visits notifications/read-all pulse/objections/{lead_id} pulse/recover/{lead_id} pulse/recover/{lead_id}/reschedule pulse/interactions/{lead_id} pulse/ai/assist".split()
    ),
    "PATCH": set("notifications/{notice_id} tasks/{task_id} visits/{visit_id} pulse/objections/{objection_id}".split()),
    "PUT": set("pulse/recommendations/{key} pulse/ai/preference".split()),
}
SUPERVISION = {
    "GET": {"routing", "exports/leads", "conflicts", "reports/spend"},
    "POST": {"leads", "leads/{lead_id}/assignments", "conflicts/{record_id}/review"},
}


def database():
    with Session(engine) as db:
        yield db


def verifier(value, salt=None):
    salt = salt or token_hex(16)
    key = pbkdf2_hmac("sha256", value.encode(), bytes.fromhex(salt), 600000)
    return salt + ":" + key.hex()


def digest(token):
    return sha256(token.encode()).hexdigest()


def origin(request):
    site = request.headers.get("origin")
    if request.headers.get("x-workspace") != "local" or (
        site is not None and site not in ORIGINS
    ):
        raise HTTPException(403, "Invalid workspace origin")
    if "x-api-key" in request.headers or "authorization" in request.headers:
        raise HTTPException(403, "Browser session required")


def identity(user, token, expires):
    return dict(
        id=user.id,
        name=user.name,
        role=user.role,
        email=user.email,
        expires=expires,
        csrf=digest("csrf:" + token),
    )


class Login(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: str = Field(max_length=254)
    password: str = Field(min_length=1, max_length=256)


@router.post("/login")
def login(
    request: Request, response: Response, data: Login, db: Session = Depends(database)
):
    origin(request)
    now = datetime.now(timezone.utc)
    with db.begin():
        row = db.execute(
            select(Credential, User)
            .join(User)
            .where(User.email == data.email.strip().lower())
            .with_for_update()
        ).first()
        cred, user = row if row else (None, None)
        if cred and cred.blocked_until and cred.blocked_until > now:
            raise HTTPException(429, "Try again later")
        stored = cred.verifier if cred else token_hex(16) + ":" + token_hex(32)
        valid = compare_digest(verifier(data.password, stored.split(":")[0]), stored)
        if valid and user and user.active:
            cred.failures = 0
            cred.blocked_until = None
            old = digest(request.cookies.get(COOKIE, ""))
            db.execute(
                delete(LoginSession).where(
                    (LoginSession.digest == old) | (LoginSession.expires <= now)
                )
            )
            token = token_urlsafe(32)
            expires = now + LIFETIME
            db.add(LoginSession(digest=digest(token), user_id=user.id, expires=expires))
            response.set_cookie(
                COOKIE,
                token,
                max_age=int(LIFETIME.total_seconds()),
                httponly=True,
                samesite="strict",
                secure=request.url.scheme == "https",
                path="/api/v1",
            )
            return identity(user, token, expires)
        if cred:
            cred.failures += 1
            if cred.failures >= 5:
                cred.blocked_until = now + timedelta(minutes=5)
                cred.failures = 0
    raise HTTPException(401, "Invalid email or password")


def local_workspace(request: Request, db: Session = Depends(database)):
    origin(request)
    token = request.cookies.get(COOKIE)
    if not token:
        raise HTTPException(401, "Sign in required")
    with db.begin():
        row = db.execute(
            select(LoginSession, User)
            .join(User)
            .where(
                LoginSession.digest == digest(token),
                LoginSession.expires > datetime.now(timezone.utc),
                User.active,
            )
        ).first()
        if not row:
            raise HTTPException(401, "Session ended")
        session, user = row
        profile = identity(user, token, session.expires)
        if request.method != "GET" and not compare_digest(
            request.headers.get("x-csrf-token", "").encode(), profile["csrf"].encode()
        ):
            raise HTTPException(403, "Invalid session token")
        route = request.scope["route"].path.removeprefix("/api/v1/")
        scope = (request.method, route)
        broker_routes = {
            ("GET", "session"), ("POST", "logout"), ("GET", "broker/projects"),
            ("GET", "broker/scorecard"), ("POST", "broker/referrals"),
        }
        if user.role == "broker" and scope not in broker_routes:
            raise HTTPException(403, "Permission denied")
        if not (
            user.role == "broker" and scope in broker_routes
            or
            user.role == "admin"
            or route in STAFF.get(request.method, ())
            or user.role == "manager"
            and route in SUPERVISION.get(request.method, ())
        ):
            raise HTTPException(403, "Permission denied")
        db.info.update(actor=user.id, rep=user.id if user.role == "rep" else None)
        return profile


def scope(db, stmt):
    rep = db.info["rep"]
    return stmt.where(Lead.owner_id == rep) if rep else stmt


def check_owner(db, lead):
    rep = db.info.get("rep")
    if rep and (not lead or lead.owner_id != rep):
        raise HTTPException(404, "Buyer not found")


@router.get("/session")
def current(profile=Depends(local_workspace)):
    return profile


@router.post("/logout")
def logout(
    request: Request,
    response: Response,
    profile=Depends(local_workspace),
    db: Session = Depends(database),
):
    with db.begin():
        db.execute(
            delete(LoginSession).where(
                LoginSession.digest == digest(request.cookies[COOKIE])
            )
        )
    response.delete_cookie(COOKIE, path="/api/v1")
    return {"signed_out": True}


@router.get("/reference", dependencies=[Depends(local_workspace)])
def reference(request: Request):
    return documented_schema(request.app)


@lru_cache(maxsize=1)
def documented_schema(app):
    """Enrich the private reference without mutating FastAPI's shared schema."""
    schema = deepcopy(app.openapi())
    examples = json.loads(Path(__file__).with_name("examples.json").read_text(encoding="utf8"))
    for path, methods in schema["paths"].items():
        for method, operation in methods.items():
            example = examples.get(f"{method.upper()} {path}")
            if example:
                operation["x-example"] = example
    return schema
