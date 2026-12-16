from fastapi.testclient import TestClient
from sqlalchemy.exc import SQLAlchemyError

from app import routes
from app.config import WEB_PORT
from app.main import app

client = TestClient(app)


def test_health():
    assert client.get("/api/health").json() == {"status": "ok"}


def test_postgres_readiness():
    response = client.get("/api/ready")
    assert response.status_code == 200
    assert response.json() == {"status": "ready"}


def test_outage(monkeypatch):
    def unavailable():
        raise SQLAlchemyError("private diagnostic")
    monkeypatch.setattr(routes, "check_database", unavailable)
    response = client.get("/api/ready")
    assert response.status_code == 503
    assert response.json() == {"detail": "Database unavailable"}
    assert client.get("/api/health").status_code == 200


def test_cors():
    origin = f"http://localhost:{WEB_PORT}"
    header = "access-control-allow-origin"
    assert client.get("/api/health", headers={"Origin": origin}).headers[header] == origin
    assert header not in client.get("/api/health", headers={"Origin": "https://example.com"}).headers


def test_docs():
    assert client.get("/docs").status_code == 200
    assert "/api/ready" in client.get("/openapi.json").json()["paths"]
