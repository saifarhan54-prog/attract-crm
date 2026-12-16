"""Transactional outbox and leased, at-least-once HTTP deliveries."""

import hmac
import http.client
import ipaddress
import json
import os
import re
import socket
import ssl
import time
from datetime import datetime, timedelta, timezone
from urllib.parse import urlsplit

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.models import Delivery, Hook, Outbox

EVENTS = [
    "lead.created",
    "lead.assigned",
    "lead.stage_changed",
    "visit.booked",
    "lead.booked",
]
LOCAL = "http://receiver:8099/events"
RETRIES = (60, 300, 1800)


def targets():
    # Only operator-approved exact URLs. No secrets in URLs or database rows.
    try:
        configured = json.loads(os.getenv("WEBHOOK_TARGETS") or "{}")
    except ValueError:
        configured = {}
    if not isinstance(configured, dict):
        configured = {}
    approved = {
        url: key
        for url, key in configured.items()
        if re.fullmatch(r"https://[a-z0-9.-]+/[a-zA-Z0-9_/-]*", url)
        and isinstance(key, str)
        and len(key) >= 32
    }
    local = os.getenv("LOCAL_HOOK_SECRET", "")
    if len(local) >= 32:
        approved[LOCAL] = local
    return approved


def emit(db, kind, source, at, lead=None, only=None, **data):
    if lead:
        data.update(lead_id=lead.id, project_id=lead.project_id)
    if db.info.get("key_id"):
        data["key_id"] = db.info["key_id"]
    event_id = db.scalar(
        insert(Outbox)
        .values(key=f"{kind}:{source}", kind=kind, at=at, data=data)
        .on_conflict_do_nothing(index_elements=["key"])
        .returning(Outbox.id)
    )
    if event_id:
        for hook in db.scalars(select(Hook).where(Hook.enabled)):
            if only == hook.id if only else kind in hook.events:
                db.add(Delivery(event_id=event_id, hook_id=hook.id, due=at))
    return event_id


def send(url, payload):
    secret = targets().get(url)
    if not secret:
        return "blocked"
    body = json.dumps(payload, separators=(",", ":")).encode()
    stamp = str(int(time.time()))
    signature = hmac.digest(
        secret.encode(), stamp.encode() + b"." + body, "sha256"
    ).hex()
    target = urlsplit(url)
    if url == LOCAL:
        conn = http.client.HTTPConnection("receiver", 8099, timeout=5)
    else:
        # Connect to the validated IPv4 address while verifying TLS against the hostname.
        host = target.hostname
        address = socket.getaddrinfo(host, 443, socket.AF_INET, socket.SOCK_STREAM)[0][
            4
        ][0]
        ip = ipaddress.ip_address(address)
        if not ip.is_global or ip.is_multicast or ip.is_reserved:
            return "blocked"
        conn = http.client.HTTPSConnection(host, timeout=5)
        with socket.create_connection((address, 443), timeout=5) as raw:
            conn.sock = ssl.create_default_context().wrap_socket(
                raw, server_hostname=host
            )
    try:
        conn.request(
            "POST",
            target.path,
            body,
            {
                "Content-Type": "application/json",
                "X-Event-ID": str(payload["event_id"]),
                "X-Timestamp": stamp,
                "X-Signature": "sha256=" + signature,
            },
        )
        return conn.getresponse().status
    finally:
        conn.close()


def claim(engine, now):
    with Session(engine) as db, db.begin():
        row = db.execute(
            select(Delivery, Hook, Outbox)
            .join_from(Delivery, Hook)
            .join_from(Delivery, Outbox)
            .where(Delivery.due <= now)
            .order_by(Delivery.due, Delivery.id)
            .limit(1)
            .with_for_update(of=Delivery, skip_locked=True)
        ).first()
        if not row:
            return None
        job, hook, event = row
        if job.state == "sending":
            job.attempts = [
                *job.attempts[:-1],
                {**job.attempts[-1], "status": "unknown"},
            ]
        if not hook.enabled or (event.kind != "test" and event.kind not in hook.events):
            job.state, job.due = "cancelled", None
            return ()
        if len(job.attempts) > len(RETRIES):
            job.state, job.due = "failed", None
            return ()
        job.attempts = [*job.attempts, dict(at=now.isoformat(), status="sending")]
        job.state, job.due = "sending", now + timedelta(seconds=45)
        payload = dict(
            event_id=event.id, type=event.kind, at=event.at.isoformat(), data=event.data
        )
        return job.id, len(job.attempts), hook.url, payload


def utcnow():
    return datetime.now(timezone.utc)


def dispatch(engine, clock=utcnow, transport=send):
    for _ in range(20):
        work = claim(engine, clock())
        if work is None:
            break
        if not work:
            continue
        job_id, number, url, payload = work
        try:
            status = transport(url, payload)
        except (OSError, http.client.HTTPException):
            status = "network"
        except ValueError:
            status = "blocked"
        with Session(engine) as db, db.begin():
            job = db.get(Delivery, job_id, with_for_update=True)
            if job.state != "sending" or len(job.attempts) != number:
                continue
            job.attempts = [*job.attempts[:-1], {**job.attempts[-1], "status": status}]
            job.due = None
            if isinstance(status, int) and 200 <= status < 300:
                job.state = "delivered"
            elif number <= len(RETRIES) and (
                status in ("network", 408, 429)
                or isinstance(status, int)
                and 500 <= status < 600
            ):
                job.state = "retry"
                job.due = clock() + timedelta(seconds=RETRIES[number - 1])
            else:
                job.state = "failed"
