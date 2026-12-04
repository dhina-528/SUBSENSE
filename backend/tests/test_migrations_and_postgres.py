from sqlalchemy.dialects import postgresql
from sqlalchemy.schema import CreateTable

from app.db.base import Base
from app.db.database import build_engine_kwargs, masked_database_url, normalize_database_url


def test_postgresql_url_normalization_pooling_and_masked_logging():
    assert normalize_database_url("postgres://u:p@db.host:5432/subsense") == "postgresql://u:p@db.host:5432/subsense"

    pg_kwargs = build_engine_kwargs("postgresql://u:secret@db.host:5432/subsense")
    assert pg_kwargs["pool_pre_ping"] is True
    assert "pool_size" in pg_kwargs
    assert "max_overflow" in pg_kwargs

    sqlite_kwargs = build_engine_kwargs("sqlite:///./subsense.db")
    assert sqlite_kwargs["connect_args"] == {"check_same_thread": False}

    masked = masked_database_url("postgresql://admin:SuperSecretPass@prod-pg.internal:5432/subsense")
    assert "SuperSecretPass" not in masked
    assert "admin" not in masked
    assert masked == "postgresql://prod-pg.internal:5432/subsense"


def test_all_tables_and_constraints_compile_under_postgresql_dialect():
    dialect = postgresql.dialect()
    compiled_ddl = []
    for table in Base.metadata.sorted_tables:
        ddl = str(CreateTable(table).compile(dialect=dialect))
        compiled_ddl.append(ddl)

    joined = "\n".join(compiled_ddl)
    for expected in [
        "CREATE TABLE users",
        "token_version INTEGER",
        "CREATE TABLE revoked_tokens",
        "CREATE TABLE webhook_events",
        "CREATE TABLE payments",
        "failure_reason TEXT",
        "webhook_event_id VARCHAR(255)",
        "CREATE TABLE invoices",
        "CONSTRAINT uq_subscription_period UNIQUE (subscription_id, period_start, period_end)",
        "UUID",
    ]:
        assert expected in joined
