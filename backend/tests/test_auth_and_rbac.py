from tests.conftest import auth_headers_for


def test_password_policy_requires_greater_than_8_chars(client):
    # Exactly 8 characters should fail (>8 chars required)
    resp = client.post(
        "/api/v1/auth/register",
        json={"name": "Short Pass", "email": "short@example.com", "password": "Abc@1234"},
    )
    assert resp.status_code == 422

    # 9+ chars with upper, lower, special passes and forces CUSTOMER role
    resp_ok = client.post(
        "/api/v1/auth/register",
        json={
            "name": "Valid User",
            "email": "valid@example.com",
            "password": "Valid@2026",
            "role": "ADMIN",
            "company_name": "Valid Co",
        },
    )
    assert resp_ok.status_code == 201
    assert resp_ok.json()["user"]["role"] == "CUSTOMER"


def test_login_refresh_logout_and_token_purpose_isolation(client, seeded_users):
    login = client.post(
        "/api/v1/auth/login",
        json={"email": "admin.test@subsense.io", "password": "Admin@2026!"},
    )
    assert login.status_code == 200
    body = login.json()
    access_token = body["access_token"]
    refresh_token = body["refresh_token"]

    # Refresh token must NOT be accepted as an access token
    bad_me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {refresh_token}"})
    assert bad_me.status_code == 401

    # Valid refresh flow issues fresh tokens
    refreshed = client.post("/api/v1/auth/refresh", json={"refresh_token": refresh_token})
    assert refreshed.status_code == 200
    assert refreshed.json()["access_token"]

    # Valid access token works on /me and /logout
    me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {access_token}"})
    assert me.status_code == 200
    assert me.json()["user"]["email"] == "admin.test@subsense.io"

    logout = client.post("/api/v1/auth/logout", headers={"Authorization": f"Bearer {access_token}"})
    assert logout.status_code == 200


def test_password_reset_requires_valid_signed_token(client, seeded_users):
    # Forged / arbitrary token must fail
    bad_reset = client.post(
        "/api/v1/auth/reset-password",
        json={
            "email": "staff.test@subsense.io",
            "token": "fake-invalid-token",
            "new_password": "NewStaff@2026",
        },
    )
    assert bad_reset.status_code == 400

    # Generate valid reset token via forgot-password (DEBUG=True dev token)
    forgot = client.post("/api/v1/auth/forgot-password", json={"email": "staff.test@subsense.io"})
    assert forgot.status_code == 200
    dev_token = forgot.json()["data"].get("dev_reset_token")
    assert dev_token

    # Token mismatch with wrong email must fail
    wrong_email = client.post(
        "/api/v1/auth/reset-password",
        json={
            "email": "cust1@subsense.io",
            "token": dev_token,
            "new_password": "NewStaff@2026",
        },
    )
    assert wrong_email.status_code == 400

    # Valid reset succeeds and new password logs in
    good_reset = client.post(
        "/api/v1/auth/reset-password",
        json={
            "email": "staff.test@subsense.io",
            "token": dev_token,
            "new_password": "NewStaff@2026",
        },
    )
    assert good_reset.status_code == 200

    new_login = client.post(
        "/api/v1/auth/login",
        json={"email": "staff.test@subsense.io", "password": "NewStaff@2026"},
    )
    assert new_login.status_code == 200


def test_rbac_and_customer_idor_isolation(client, seeded_users):
    admin_h = auth_headers_for(client, "admin.test@subsense.io", "Admin@2026!")
    staff_h = auth_headers_for(client, "staff.test@subsense.io", "Staff@2026!")
    cust1_h = auth_headers_for(client, "cust1@subsense.io", "Client@2026!")

    # Staff cannot create staff, products, plans, taxes, or discounts
    assert (
        client.post(
            "/api/v1/auth/register-staff",
            json={"name": "X", "email": "x@subsense.io", "password": "Password@99"},
            headers=staff_h,
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/v1/taxes",
            json={"name": "VAT", "rate_percent": "10.00"},
            headers=staff_h,
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/v1/products",
            json={"name": "Test Prod", "type": "SOFTWARE", "sales_price": "100.00", "cost_price": "10.00"},
            headers=staff_h,
        ).status_code
        == 403
    )

    # Customer cannot list all customers, access admin dashboard, or inspect customer 2
    assert client.get("/api/v1/customers", headers=cust1_h).status_code == 403
    assert client.get("/api/v1/dashboard/overview", headers=cust1_h).status_code == 403
    assert client.get("/api/v1/intelligence/health-score", headers=cust1_h).status_code == 403

    cust2_id = str(seeded_users["customer_2"].id)
    assert client.get(f"/api/v1/customers/{cust2_id}", headers=cust1_h).status_code == 403

    cust1_id = str(seeded_users["customer_1"].id)
    assert client.get(f"/api/v1/customers/{cust1_id}", headers=cust1_h).status_code == 200

    # Admin can create staff and list users
    staff_create = client.post(
        "/api/v1/auth/register-staff",
        json={"name": "New Staff", "email": "newstaff@subsense.io", "password": "NewStaff@2026"},
        headers=admin_h,
    )
    assert staff_create.status_code == 201
    assert client.get("/api/v1/auth/users", headers=admin_h).status_code == 200


def test_production_security_hardening_and_sanitized_health(client, seeded_users, monkeypatch):
    import pytest
    from app.core import config as config_mod
    from app.core.config import Settings
    from app.db.database import get_db
    from app.main import app
    from app.routers import auth as auth_router

    # Production startup must reject placeholder SECRET_KEY or DEBUG=True
    with pytest.raises(ValueError, match="SECRET_KEY"):
        Settings(
            _env_file=None,
            ENVIRONMENT="production",
            DEBUG=False,
            SECRET_KEY="dev-secret-key-for-subsense-local-development",
        )
    with pytest.raises(ValueError, match="DEBUG"):
        Settings(
            _env_file=None,
            ENVIRONMENT="production",
            DEBUG=True,
            SECRET_KEY="a-very-strong-production-secret-key-at-least-32-chars",
        )

    # Valid production Settings succeeds
    prod_settings = Settings(
        _env_file=None,
        ENVIRONMENT="production",
        DEBUG=False,
        SECRET_KEY="a-very-strong-production-secret-key-at-least-32-chars",
    )
    assert prod_settings.ENVIRONMENT == "production"

    # Non-development forgot-password must NEVER return dev_reset_token even if DEBUG is monkeypatched
    monkeypatch.setattr(auth_router.settings, "ENVIRONMENT", "production")
    monkeypatch.setattr(auth_router.settings, "DEBUG", True)
    forgot_prod = client.post(
        "/api/v1/auth/forgot-password",
        json={"email": "staff.test@subsense.io"},
    )
    assert forgot_prod.status_code == 200
    assert "dev_reset_token" not in forgot_prod.json()["data"]

    # Health check must sanitize DB exception strings
    class BrokenSession:
        def execute(self, *_args, **_kwargs):
            raise RuntimeError("sqlite:////secret/path/internal_trace")

    app.dependency_overrides[get_db] = lambda: BrokenSession()
    try:
        health_fail = client.get("/health")
        assert health_fail.status_code == 503
        assert health_fail.json()["detail"] == "Database connectivity check failed"
        assert "secret/path" not in health_fail.text
    finally:
        app.dependency_overrides.pop(get_db, None)

    # Local config helper sanity check
    assert config_mod.settings is not None


def test_customer_cannot_pause_or_resume_subscription(client, seeded_users):
    import datetime as dt

    admin_h = auth_headers_for(client, "admin.test@subsense.io", "Admin@2026!")
    cust1_h = auth_headers_for(client, "cust1@subsense.io", "Client@2026!")

    prod = client.post(
        "/api/v1/products",
        json={"name": "RBAC Suite", "type": "SOFTWARE", "sales_price": "100.00", "cost_price": "20.00"},
        headers=admin_h,
    ).json()
    plan = client.post(
        "/api/v1/plans",
        json={
            "name": "RBAC Monthly",
            "billing_frequency": "MONTHLY",
            "price": "100.00",
            "min_quantity": 1,
            "available_from": dt.date.today().isoformat(),
            "can_pause": True,
        },
        headers=admin_h,
    ).json()
    sub = client.post(
        "/api/v1/subscriptions",
        json={
            "customer_id": str(seeded_users["customer_1"].id),
            "plan_id": plan["id"],
            "status": "ACTIVE",
            "start_date": dt.date.today().isoformat(),
            "expiry_date": (dt.date.today() + dt.timedelta(days=30)).isoformat(),
            "payment_terms": "Net 15",
            "lines": [{"product_id": prod["id"], "quantity": 1, "unit_price": "100.00", "tax_rate": "0.00", "discount_amount": "0.00"}],
        },
        headers=admin_h,
    ).json()

    assert client.post(f"/api/v1/subscriptions/{sub['id']}/pause", json={"reason": "test"}, headers=cust1_h).status_code == 403
    assert client.post(f"/api/v1/subscriptions/{sub['id']}/resume", headers=cust1_h).status_code == 403


def test_token_revocation_refresh_rotation_and_single_use_reset(client, seeded_users):
    # 1. Login and verify access token works
    login_resp = client.post(
        "/api/v1/auth/login",
        json={"email": "staff.test@subsense.io", "password": "Staff@2026!"},
    )
    assert login_resp.status_code == 200
    access_1 = login_resp.json()["access_token"]
    refresh_1 = login_resp.json()["refresh_token"]

    assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {access_1}"}).status_code == 200

    # 2. Refresh rotates refresh_1 -> refresh_2 and revokes refresh_1
    rot_resp = client.post("/api/v1/auth/refresh", json={"refresh_token": refresh_1})
    assert rot_resp.status_code == 200
    access_2 = rot_resp.json()["access_token"]
    refresh_2 = rot_resp.json()["refresh_token"]
    assert client.post("/api/v1/auth/refresh", json={"refresh_token": refresh_1}).status_code == 401

    # 3. Logout revokes BOTH access_2 and refresh_2 immediately
    logout_resp = client.post(
        "/api/v1/auth/logout",
        headers={"Authorization": f"Bearer {access_2}"},
        json={"refresh_token": refresh_2},
    )
    assert logout_resp.status_code == 200
    assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {access_2}"}).status_code == 401
    assert client.post("/api/v1/auth/refresh", json={"refresh_token": refresh_2}).status_code == 401

    # 4. Single-use password reset token & prior session invalidation via token_version
    login_again = client.post(
        "/api/v1/auth/login",
        json={"email": "staff.test@subsense.io", "password": "Staff@2026!"},
    )
    pre_reset_access = login_again.json()["access_token"]

    forgot = client.post("/api/v1/auth/forgot-password", json={"email": "staff.test@subsense.io"})
    reset_token = forgot.json()["data"]["dev_reset_token"]
    assert reset_token

    reset_ok = client.post(
        "/api/v1/auth/reset-password",
        json={
            "email": "staff.test@subsense.io",
            "token": reset_token,
            "new_password": "StaffRotated@2026!",
        },
    )
    assert reset_ok.status_code == 200

    # Replay of same reset token must fail with 400
    reset_replay = client.post(
        "/api/v1/auth/reset-password",
        json={
            "email": "staff.test@subsense.io",
            "token": reset_token,
            "new_password": "StaffRotatedTwice@2026!",
        },
    )
    assert reset_replay.status_code == 400

    # Pre-reset active session must now be invalidated (401)
    assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {pre_reset_access}"}).status_code == 401


def test_production_cors_smtp_guardrails_seed_block_and_logout_ownership(client, seeded_users, monkeypatch):
    import pytest
    from app.core.config import Settings
    from app.db import seed as seed_module

    # Production blocks wildcard CORS and empty SMTP_HOST when EMAIL_ENABLED=True
    with pytest.raises(ValueError, match="CORS_ORIGINS"):
        Settings(
            _env_file=None,
            ENVIRONMENT="production",
            DEBUG=False,
            SECRET_KEY="a-very-strong-production-secret-key-at-least-32-chars",
            CORS_ORIGINS="*",
        )
    with pytest.raises(ValueError, match="SMTP_HOST"):
        Settings(
            _env_file=None,
            ENVIRONMENT="production",
            DEBUG=False,
            SECRET_KEY="a-very-strong-production-secret-key-at-least-32-chars",
            EMAIL_ENABLED=True,
            SMTP_HOST="",
        )

    # Seed script CLI refuses production execution
    monkeypatch.setattr(seed_module.settings, "ENVIRONMENT", "production")
    with pytest.raises(RuntimeError, match="production"):
        seed_module.main()

    # Logout ownership check: customer 1 cannot revoke customer 2's refresh token
    c1_login = client.post("/api/v1/auth/login", json={"email": "cust1@subsense.io", "password": "Client@2026!"}).json()
    c2_login = client.post("/api/v1/auth/login", json={"email": "cust2@subsense.io", "password": "Client@2026!"}).json()

    logout_c1 = client.post(
        "/api/v1/auth/logout",
        headers={"Authorization": f"Bearer {c1_login['access_token']}"},
        json={"refresh_token": c2_login["refresh_token"]},
    )
    assert logout_c1.status_code == 200

    # Customer 2's refresh token must remain valid
    c2_refresh = client.post("/api/v1/auth/refresh", json={"refresh_token": c2_login["refresh_token"]})
    assert c2_refresh.status_code == 200
