"""Opt-in text booking. Simulator never invokes the outbound transport."""
import hmac
import json
import os
import re
from hashlib import sha256
from uuid import uuid4

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.auth import database, local_workspace
from app.catalog import PROJECT
from app.intake import intake
from app.models import Channel, Lead, Slot, WhatsAppMessage, WhatsAppThread
from app.pipeline import PipelineError, transition
from app.response import contact, utcnow
from app.visits import book, IST, occupied

hook = APIRouter(prefix="/api/whatsapp")
sim = APIRouter(prefix="/api/v1/whatsapp-simulator", dependencies=[Depends(local_workspace)])
CHANNEL = dict(campaign="Private Preview", source="Referral", sub_source="WhatsApp booking")
CONFIGURATIONS = ("3 BHK", "4 BHK", "Penthouse")
TIMELINES = ("Within 3 months", "3 to 6 months", "Over 6 months")

def setup_channel(db):
    db.execute(insert(Channel).values(**CHANNEL).on_conflict_do_nothing())

def open_slots(db):
    now = utcnow()
    return db.scalars(select(Slot).where(
        Slot.project_id == PROJECT, Slot.enabled, Slot.starts > now,
        occupied(Slot.id).scalar_subquery() < Slot.capacity,
    ).order_by(Slot.starts, Slot.id).limit(4)).all()

def describe(slot):
    return slot.starts.astimezone(IST).strftime("%d %b %Y, %I:%M %p IST")

def offer(db, state):
    slots = open_slots(db)
    state.update(step="slot", slots=[s.id for s in slots])
    if not slots:
        return "No visits are available right now. Reply SLOTS to check again later."
    return "Choose an available visit (reply with its number):\n" + "\n".join(
        f"{i}. {describe(slot)}" for i, slot in enumerate(slots, 1)
    )

def choose(value, options):
    if value in tuple(str(i) for i in range(1, len(options) + 1)):
        return options[int(value) - 1]
    return next((option for option in options if value.casefold().replace(" ", "") == option.casefold().replace(" ", "")), None)

def step(db, state, phone, label, raw):
    text = raw.strip()
    lower = text.casefold()
    current = state.get("step")
    if lower in {"stop", "cancel"}:
        if current != "booked":
            state.clear()
        return "Booking chat stopped. This does not cancel an existing visit. Reply START to begin again."
    if current == "consent" and lower in {"no", "no thanks", "decline"}:
        state.clear()
        return "Understood. No booking or CRM lead was created. Reply START if you change your mind."
    if current == "booked":
        return "Your visit is already confirmed for " + state["when"] + ". Contact the sales team to make changes."
    if lower in {"start", "hi", "hello"}:
        state.clear()
        state["step"] = "consent"
        return "Imperial Reserve visit booking. Reply YES to let the CRM use this number and your preferences to reserve a visit. Reply STOP anytime."
    if current == "consent" and lower == "yes":
        state["step"] = "budget"
        return "What is your budget in lakh? Enter a number, for example 150."
    if current == "budget":
        if not re.fullmatch(r"[1-9][0-9]{0,5}", text):
            return "Enter your budget as a number in lakh, for example 150."
        state.update(step="bhk", budget=f"INR {text} lakh")
        return "Which home are you considering? 1. 3 BHK · 2. 4 BHK · 3. Penthouse"
    if current == "bhk":
        value = choose(text, CONFIGURATIONS)
        if not value:
            return "Reply 1 for 3 BHK, 2 for 4 BHK, or 3 for Penthouse."
        state.update(step="timeline", configuration=value)
        return "When do you plan to buy? 1. Within 3 months · 2. 3 to 6 months · 3. Over 6 months"
    if current == "timeline":
        value = choose(text, TIMELINES)
        if not value:
            return "Reply 1 for within 3 months, 2 for 3 to 6 months, or 3 for over 6 months."
        state["timeline"] = value
        return offer(db, state)
    if current == "slot":
        ids = state.get("slots", [])
        if lower == "slots":
            return offer(db, state)
        slot_id = choose(text, [str(i) for i in ids]) if text.isdigit() and text in tuple(str(i) for i in range(1, len(ids) + 1)) else None
        if not slot_id:
            return "Reply with one of the displayed visit numbers or send SLOTS for fresh times."
        try:
            with db.begin_nested():
                result = intake(db, dict(**CHANNEL, name=label, phone=phone, project_id=PROJECT,
                    budget=state["budget"], configuration=state["configuration"], timeline=state["timeline"]), "whatsapp")
                if result["result"] not in {"new", "merged"}:
                    raise PipelineError("Intake failed")
                lead = db.get(Lead, result["id"], with_for_update=True)
                if lead.project_id != PROJECT or not lead.owner_id:
                    raise PipelineError("Staff review needed")
                if lead.stage == "new":
                    contact(db, lead.id, "WhatsApp", "Buyer provided preferences in the booking bot")
                if lead.stage == "contacted":
                    transition(db, lead, "qualified", "WhatsApp bot collected budget, home type and timeline",
                               lead.stage_version, utcnow())
                if lead.stage not in {"qualified", "visit_done"}:
                    raise PipelineError("Staff review needed")
                visit = book(db, lead.id, int(slot_id), "Buyer chose this visit in the WhatsApp bot")
                when = describe(db.get(Slot, visit.slot_id))
        except PipelineError as exc:
            if "slot" in str(exc).casefold():
                return "That time is no longer available. " + offer(db, state)
            return "This request needs the sales team. No new visit was booked."
        state.update(step="booked", when=when)
        return "Visit confirmed for " + when + " at The Imperial Reserve, Guwahati."
    return "Reply START to begin visit booking."

def process(db, event_id, sender, phone, label, body):
    # Serialize an external conversation, including retries, while different buyers proceed independently.
    db.execute(select(func.pg_advisory_xact_lock(func.hashtextextended("whatsapp:" + sender, 0))))
    previous = db.get(WhatsAppMessage, event_id)
    if previous:
        return previous
    setup_channel(db)
    thread = db.get(WhatsAppThread, sender)
    state = dict(thread.state) if thread else {}
    reply = step(db, state, phone, label, body)
    if thread:
        thread.state = state
    else:
        db.add(WhatsAppThread(sender=sender, state=state))
    message = WhatsAppMessage(id=event_id, reply=reply, sent=False)
    db.add(message)
    return message

class SimulatorText(BaseModel):
    conversation: str = Field(pattern=r"^[0-9]{7}$")
    text: str = Field(min_length=1, max_length=500)

@sim.post("")
def simulate(payload: SimulatorText, db: Session = Depends(database)):
    if os.getenv("WHATSAPP_SIMULATOR") != "true":
        raise HTTPException(404)
    key = payload.conversation
    with db.begin():
        message = process(db, "sim:" + uuid4().hex, "sim:" + key, "+91900" + key,
                          "WhatsApp demo buyer " + key, payload.text)
        message.sent = True
        return {"reply": message.reply}

def live_config():
    if os.getenv("WHATSAPP_ENABLED") != "true":
        raise HTTPException(404)
    env = {key: os.getenv("WHATSAPP_" + key, "") for key in (
        "VERIFY_TOKEN", "APP_SECRET", "PHONE_ID", "ACCESS_TOKEN", "GRAPH_VERSION", "TEST_RECIPIENTS")}
    if not all(env.values()) or not re.fullmatch(r"v[0-9]+\.[0-9]+", env["GRAPH_VERSION"]) or not env["PHONE_ID"].isdigit():
        raise HTTPException(503, "WhatsApp test configuration incomplete")
    return env

@hook.get("/webhook", response_class=PlainTextResponse)
def verify(request: Request):
    env = live_config()
    q = request.query_params
    if q.get("hub.mode") != "subscribe" or not hmac.compare_digest(q.get("hub.verify_token", "").encode(), env["VERIFY_TOKEN"].encode()):
        raise HTTPException(403)
    challenge = q.get("hub.challenge", "")
    if not challenge.isdigit() or len(challenge) > 40:
        raise HTTPException(400)
    return challenge

def send_text(env, destination, message):
    url = f'https://graph.facebook.com/{env["GRAPH_VERSION"]}/{env["PHONE_ID"]}/messages'
    with httpx.Client(timeout=8, trust_env=False) as client:
        response = client.post(url, headers={"Authorization": "Bearer " + env["ACCESS_TOKEN"]},
            json={"messaging_product": "whatsapp", "to": destination,
                  "type": "text", "text": {"body": message}})
        response.raise_for_status()

@hook.post("/webhook")
async def inbound(request: Request, db: Session = Depends(database)):
    env = live_config()
    content = bytearray()
    async for fragment in request.stream():
        content.extend(fragment)
        if len(content) > 256_000:
            raise HTTPException(413)
    expected = "sha256=" + hmac.new(env["APP_SECRET"].encode(), content, sha256).hexdigest()
    if not hmac.compare_digest(request.headers.get("X-Hub-Signature-256", "").encode(), expected.encode()):
        raise HTTPException(403)
    try:
        payload = json.loads(content)
    except (ValueError, UnicodeError):
        raise HTTPException(400) from None
    # Move database and network calls out of the async request loop.
    from starlette.concurrency import run_in_threadpool
    await run_in_threadpool(handle, db, env, payload)
    return {"received": True}

def handle(db, env, payload, transport=send_text):
    if not isinstance(payload, dict) or payload.get("object") != "whatsapp_business_account":
        return
    allowed = {part.strip().removeprefix("+") for part in env["TEST_RECIPIENTS"].split(",")}
    for entry in payload.get("entry", []):
        for change in entry.get("changes", []):
            value = change.get("value", {})
            if change.get("field") != "messages" or value.get("metadata", {}).get("phone_number_id") != env["PHONE_ID"]:
                continue
            profiles = {p.get("wa_id"): p.get("profile", {}).get("name", "") for p in value.get("contacts", [])}
            for event in value.get("messages", []):
                sender, external_id = event.get("from", ""), event.get("id", "")
                if sender not in allowed or not re.fullmatch(r"91[6-9][0-9]{9}", sender):
                    continue
                if event.get("type") != "text" or not external_id or len(external_id) > 256:
                    continue
                body = event.get("text", {}).get("body", "")
                if not isinstance(body, str) or not 1 <= len(body) <= 500 or "\0" in body:
                    continue
                name = profiles.get(sender, "").replace("\0", "").strip()[:150]
                label = name if len(name) > 1 else "WhatsApp buyer"
                key = "meta:" + external_id
                with db.begin():
                    process(db, key, "meta:" + sender, "+" + sender, label, body)
                # Persist reservation before network calls; retries never reserve twice.
                with db.begin():
                    message = db.get(WhatsAppMessage, key, with_for_update=True)
                    if not message.sent:
                        try:
                            transport(env, sender, message.reply)
                        except httpx.HTTPError:
                            raise HTTPException(503, "Pending outbound reply") from None
                        message.sent = True
