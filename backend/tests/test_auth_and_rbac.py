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
