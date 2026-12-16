import logging
import signal
from pathlib import Path
from threading import Event

from apscheduler.schedulers.background import BackgroundScheduler
from sqlalchemy.exc import SQLAlchemyError

from app.database import check_database, engine


def heartbeat():
    try:
        check_database()
    except SQLAlchemyError:
        logging.warning("Worker cannot reach PostgreSQL")
        return
    Path("/tmp/heartbeat").touch()


def main():
    logging.basicConfig(level=logging.INFO)
    logging.getLogger("apscheduler").setLevel(logging.WARNING)
    stop = Event()
    for sig in (signal.SIGINT, signal.SIGTERM):
        signal.signal(sig, lambda *_: stop.set())
    scheduler = BackgroundScheduler(timezone="UTC")
    scheduler.add_job(heartbeat, "interval", seconds=5, max_instances=1, coalesce=True)
    scheduler.start()
    logging.info("Independent scheduler started")
    try:
        stop.wait()
    finally:
        scheduler.shutdown()
        engine.dispose()


if __name__ == "__main__":
    main()
