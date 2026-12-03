import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

from app.core.security import get_password_hash
from app.db.database import Base, get_db
from app.db import base  # noqa: F401
from app.main import app
from app.models.customer import Customer
from app.models.user import User


@pytest.fixture()
def db_session(tmp_path):
    db_file = tmp_path / "test_subsense.db"
    engine = create_engine(
        f"sqlite:///{db_file}",
        connect_args={"check_same_thread": False},
    )

    @event.listens_for(engine, "connect")
    def set_sqlite_pragma(dbapi_connection, connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)
    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


@pytest.fixture()
def client(db_session, monkeypatch):
    import app.main as main_module

    def override_get_db():
        try:
            yield db_session
        finally:
            pass

    # Prevent TestClient lifespan from touching the workspace's default subsense.db
    monkeypatch.setattr(main_module, "init_db", lambda: None)
    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


@pytest.fixture()
def seeded_users(db_session):
    admin = User(
        email="admin.test@subsense.io",
        password_hash=get_password_hash("Admin@2026!"),
        name="Admin Tester",
        role="ADMIN",
        is_active=True,
    )
    staff = User(
        email="staff.test@subsense.io",
        password_hash=get_password_hash("Staff@2026!"),
        name="Staff Tester",
        role="STAFF",
        is_active=True,
    )
    cust_user_1 = User(
        email="cust1@subsense.io",
        password_hash=get_password_hash("Client@2026!"),
        name="Customer One",
        role="CUSTOMER",
        is_active=True,
    )
    cust_user_2 = User(
        email="cust2@subsense.io",
        password_hash=get_password_hash("Client@2026!"),
        name="Customer Two",
        role="CUSTOMER",
        is_active=True,
    )
    db_session.add_all([admin, staff, cust_user_1, cust_user_2])
    db_session.flush()

    c1 = Customer(
        user_id=cust_user_1.id,
        company_name="Customer One Corp",
        contact_name="Customer One",
        email="cust1@subsense.io",
        billing_address="100 First St, Austin, TX",
    )
    c2 = Customer(
        user_id=cust_user_2.id,
        company_name="Customer Two Corp",
        contact_name="Customer Two",
        email="cust2@subsense.io",
        billing_address="200 Second St, Austin, TX",
    )
    db_session.add_all([c1, c2])
    db_session.commit()

    return {
        "admin": admin,
        "staff": staff,
        "cust_user_1": cust_user_1,
        "cust_user_2": cust_user_2,
        "customer_1": c1,
        "customer_2": c2,
    }


def auth_headers_for(client: TestClient, email: str, password: str) -> dict:
    resp = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, resp.text
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}
