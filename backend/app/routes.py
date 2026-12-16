import logging
from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from sqlalchemy.exc import SQLAlchemyError

from app.database import check_database

router = APIRouter(prefix="/api")
logger = logging.getLogger(__name__)


class Status(BaseModel):
    status: Literal["ok", "ready"]


@router.get("/health")
def health() -> Status:
    return Status(status="ok")


@router.get("/ready")
def readiness() -> Status:
    try:
        check_database()
    except SQLAlchemyError:
        logger.warning("Database readiness check failed")
        raise HTTPException(503, "Database unavailable") from None
    return Status(status="ready")
