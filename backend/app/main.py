import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import WEB_PORT
from app.analytics import router as analytics_router
from app.visit_api import router as visit_router
from app.pipeline_api import router as pipeline_router
from app.pipeline import PipelineError
from app.database import engine
from app.response_api import router as response_router
from app.routing_api import router as routing_router
from app.routes import router
from app.leads import public, internal
from starlette.middleware.trustedhost import TrustedHostMiddleware

logging.basicConfig(level=logging.INFO)


@asynccontextmanager
async def lifespan(app: FastAPI):
    logging.info("Attract CRM API starting")
    yield
    engine.dispose()


app = FastAPI(title="Attract CRM", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[f"http://{host}:{WEB_PORT}" for host in ("localhost", "127.0.0.1")],
    allow_methods=["GET", "POST", "PUT", "PATCH"],
    allow_headers=["X-Workspace", "Idempotency-Key"],
)
app.add_middleware(
    TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1", "testserver"]
)
app.include_router(router)
app.include_router(public)
app.include_router(internal)
app.include_router(routing_router)
app.include_router(response_router)
app.include_router(pipeline_router)
app.include_router(visit_router)
app.include_router(analytics_router)


@app.exception_handler(PipelineError)
async def stage_error(request: Request, exc: PipelineError):
    return JSONResponse({"detail": str(exc)}, status_code=exc.status)


@app.exception_handler(Exception)
async def unexpected_error(request: Request, exc: Exception):
    logging.error("Unexpected server error: %s", type(exc).__name__)
    return JSONResponse(status_code=500, content={"detail": "Internal server error"})
