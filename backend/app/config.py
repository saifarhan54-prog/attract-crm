import os

from sqlalchemy import URL

WEB_PORT = int(os.getenv("WEB_PORT", "5173"))
DATABASE_URL = URL.create(
    "postgresql+psycopg",
    host=os.getenv("POSTGRES_HOST", "db"),
    username=os.environ["POSTGRES_USER"],
    password=os.environ["POSTGRES_PASSWORD"],
    database=os.environ["POSTGRES_DB"],
)
