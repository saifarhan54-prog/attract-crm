import logging
import signal
from pathlib import Path
from threading import Event

from apscheduler.schedulers.background import BackgroundScheduler
from sqlalchemy.exc import SQLAlchemyError

from app.database import engine
from app.response import sweep
from app.visits import sweep_visits
from app.webhooks import dispatch


def heartbeat():
    healthy = True
    for job in (sweep, sweep_visits):
        try:
            job(engine)
        except SQLAlchemyError:
            logging.warning("%s failed", job.__name__)
            healthy = False
    if healthy:
        Path("/tmp/heartbeat").touch()


def main():
    logging.basicConfig(level=logging.INFO)
    logging.getLogger("apscheduler").setLevel(logging.WARNING)
    stop = Event()
    for sig in (signal.SIGINT, signal.SIGTERM):
        signal.signal(sig, lambda *_: stop.set())
    scheduler = BackgroundScheduler(timezone="UTC")
    scheduler.add_job(heartbeat, "interval", seconds=2, max_instances=1, coalesce=True)
    scheduler.add_job(
        dispatch, "interval", args=[engine], seconds=2, max_instances=1, coalesce=True
    )
    scheduler.start()
    logging.info("Independent scheduler started")
    try:
        stop.wait()
    finally:
        scheduler.shutdown()
        engine.dispose()


if __name__ == "__main__":
    main()
