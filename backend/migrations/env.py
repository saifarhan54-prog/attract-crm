from alembic import context

from app import models
from app.database import Base, engine


def migrate(**kwargs):
    context.configure(target_metadata=Base.metadata, **kwargs)
    with context.begin_transaction():
        context.run_migrations()


if context.is_offline_mode():
    migrate(url=engine.url, literal_binds=True)
else:
    with engine.connect() as connection:
        migrate(connection=connection)
