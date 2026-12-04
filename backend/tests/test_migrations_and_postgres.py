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


def test_alembic_postgresql_offline_ddl_and_unique_constraints_and_rollback(tmp_path, monkeypatch, capsys):
    import datetime as dt
    from decimal import Decimal
    from pathlib import Path
    import uuid
    from alembic import command
    from alembic.config import Config
    import pytest
    from sqlalchemy import create_engine, event
    from sqlalchemy.exc import IntegrityError
    from sqlalchemy.orm import sessionmaker

    from app.models.customer import Customer
    from app.models.invoice import Invoice
    from app.models.payment import Payment, PaymentWebhookEvent
    from app.models.plan import Plan
    from app.models.revoked_token import RevokedToken
    from app.models.subscription import Subscription
    from app.services.renewal_service import generate_renewal_reminders_for_subscription

    backend_dir = Path(__file__).resolve().parent.parent
    alembic_ini = str(backend_dir / "alembic.ini")

    # 1. Verify Alembic env.py URL normalization & offline PostgreSQL SQL generation across ALL 3 revisions
    monkeypatch.setenv("DATABASE_URL", "postgres://user:secret@pg-prod.internal:5432/subsense")
    cfg = Config(alembic_ini)
    cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    capsys.readouterr()
    command.upgrade(cfg, "head", sql=True)
    generated_sql = capsys.readouterr().out

    assert "DEFAULT (CURRENT_TIMESTAMP)" not in generated_sql
    for expected_stmt in [
        "CREATE TABLE users",
        "CREATE TABLE revoked_tokens",
        "CREATE TABLE webhook_events",
        "CREATE TABLE payments",
        "ADD COLUMN token_version INTEGER",
        "ADD COLUMN customer_id UUID",
        "ADD COLUMN failure_reason TEXT",
        "CREATE UNIQUE INDEX ix_payments_provider_order_id",
        "CREATE UNIQUE INDEX ix_payments_provider_transaction_id",
    ]:
        assert expected_stmt in generated_sql

    # 2. Verify live SQLite upgrade -> downgrade base -> upgrade head & transaction uniqueness constraints
    db_file = tmp_path / "alembic_full_cycle.db"
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{db_file}")
    cfg_live = Config(alembic_ini)
    cfg_live.set_main_option("script_location", str(backend_dir / "alembic"))
    command.upgrade(cfg_live, "head")
    command.downgrade(cfg_live, "base")
    command.upgrade(cfg_live, "head")

    engine = create_engine(f"sqlite:///{db_file}", connect_args={"check_same_thread": False})

    @event.listens_for(engine, "connect")
    def _fk(conn, _rec):
        cur = conn.cursor()
        cur.execute("PRAGMA foreign_keys=ON")
        cur.close()

    SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    db = SessionLocal()
    try:
        cust = Customer(
            company_name="PG Constraint Co",
            contact_name="Tester",
            email="pg@constraint.io",
            billing_address="1 PG Plaza",
        )
        plan = Plan(
            name="PG Plan",
            billing_frequency="MONTHLY",
            price=Decimal("100.00"),
            min_quantity=1,
            available_from=dt.date.today(),
        )
        db.add_all([cust, plan])
        db.flush()

        sub = Subscription(
            subscription_number="SUB-PG-001",
            customer_id=cust.id,
            plan_id=plan.id,
            status="ACTIVE",
            start_date=dt.date.today(),
            expiry_date=dt.date.today() + dt.timedelta(days=30),
            payment_terms="Net 15",
            subtotal=Decimal("100.00"),
            tax_total=Decimal("0.00"),
            discount_total=Decimal("0.00"),
            grand_total=Decimal("100.00"),
        )
        db.add(sub)
        db.commit()

        # Idempotent renewal reminder generation must never duplicate (7, 3, 1)
        first_rems = generate_renewal_reminders_for_subscription(db, sub.id)
        second_rems = generate_renewal_reminders_for_subscription(db, sub.id)
        assert len(first_rems) == 3
        assert len(second_rems) == 0

        # UniqueConstraint(subscription_id, period_start, period_end) rolls back duplicate invoice cleanly
        p_start = dt.date.today()
        p_end = p_start + dt.timedelta(days=30)
        inv1 = Invoice(
            invoice_number="INV-PG-001",
            subscription_id=sub.id,
            customer_id=cust.id,
            status="CONFIRMED",
            issue_date=p_start,
            due_date=p_start,
            period_start=p_start,
            period_end=p_end,
            subtotal=Decimal("100.00"),
            tax_amount=Decimal("0.00"),
            discount_amount=Decimal("0.00"),
            total_amount=Decimal("100.00"),
            paid_amount=Decimal("0.00"),
        )
        db.add(inv1)
        db.commit()

        inv_dup = Invoice(
            invoice_number="INV-PG-002",
            subscription_id=sub.id,
            customer_id=cust.id,
            status="CONFIRMED",
            issue_date=p_start,
            due_date=p_start,
            period_start=p_start,
            period_end=p_end,
            subtotal=Decimal("100.00"),
            tax_amount=Decimal("0.00"),
            discount_amount=Decimal("0.00"),
            total_amount=Decimal("100.00"),
            paid_amount=Decimal("0.00"),
        )
        db.add(inv_dup)
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()
        assert db.query(Invoice).filter(Invoice.subscription_id == sub.id).count() == 1

        # UniqueConstraint on revoked_tokens.jti and webhook_events.event_id
        jti = uuid.uuid4().hex
        db.add(RevokedToken(jti=jti, purpose="access", expires_at=dt.datetime.now(dt.timezone.utc)))
        db.commit()
        db.add(RevokedToken(jti=jti, purpose="access", expires_at=dt.datetime.now(dt.timezone.utc)))
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()

        db.add(PaymentWebhookEvent(provider="razorpay", event_id="evt_uniq_1", event_type="payment.captured", payload_hash="a" * 64))
        db.commit()
        db.add(PaymentWebhookEvent(provider="razorpay", event_id="evt_uniq_1", event_type="payment.captured", payload_hash="a" * 64))
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()
    finally:
        db.close()
        engine.dispose()
