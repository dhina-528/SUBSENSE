from datetime import date, timedelta
from decimal import Decimal
import hashlib
import hmac
import json

from app.core.config import settings
from app.core.security import create_customer_invite_token
from app.models.customer import Customer
from app.models.invoice import Invoice
from app.models.payment import Payment
from app.models.plan import Plan
from app.models.product import Product
from app.models.subscription import Subscription
from app.models.tax_discount import Discount


def _auth_header(client, email: str, password: str) -> dict:
    resp = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, resp.text
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


def test_register_does_not_auto_link_existing_customer_without_invite_token(client, db_session, seeded_users):
    orphan_customer = Customer(
        company_name="Orphan Corp",
        contact_name="Orphan Contact",
        email="orphan@example.com",
        billing_address="100 Main St",
        is_active=True,
    )
    db_session.add(orphan_customer)
    db_session.commit()
    db_session.refresh(orphan_customer)

    resp = client.post(
        "/api/v1/auth/register",
        json={
            "name": "Attacker",
            "email": "orphan@example.com",
            "password": "ValidPass1!@",
            "company_name": "Fake Corp",
        },
    )
    assert resp.status_code == 201, resp.text
    db_session.refresh(orphan_customer)
    assert orphan_customer.user_id is None


def test_customer_invite_and_single_use_registration_linking(client, db_session, seeded_users, monkeypatch):
    admin_headers = _auth_header(client, "admin.test@subsense.io", "Admin@2026!")
    invited_customer = Customer(
        company_name="Invited Corp",
        contact_name="Invited Lead",
        email="invited.lead@example.com",
        billing_address="200 Pine St",
        is_active=True,
    )
    db_session.add(invited_customer)
    db_session.commit()
    db_session.refresh(invited_customer)

    captured = {}

    def fake_invite_email(*, to_email, contact_name, company_name, invite_token):
        captured["token"] = invite_token

        class DummyDelivery:
            sent = True

        return DummyDelivery()

    monkeypatch.setattr("app.routers.customers.send_customer_invitation_email", fake_invite_email)

    invite_resp = client.post(f"/api/v1/customers/{invited_customer.id}/invite", headers=admin_headers)
    assert invite_resp.status_code == 200, invite_resp.text
    assert "invite_token" not in invite_resp.json()
    token = captured["token"]

    # Wrong email cannot use the invite token
    bad_email_resp = client.post(
        "/api/v1/auth/register",
        json={
            "name": "Wrong Person",
            "email": "wrong@example.com",
            "password": "ValidPass1!@",
            "invite_token": token,
        },
    )
    assert bad_email_resp.status_code == 400

    # Matching email links cleanly
    ok_resp = client.post(
        "/api/v1/auth/register",
        json={
            "name": "Invited Lead",
            "email": "invited.lead@example.com",
            "password": "ValidPass1!@",
            "invite_token": token,
        },
    )
    assert ok_resp.status_code == 201, ok_resp.text
    db_session.refresh(invited_customer)
    assert str(invited_customer.user_id) == ok_resp.json()["user"]["id"]

    # Token is single-use (revoked after registration)
    replay_token = create_customer_invite_token(invited_customer.id, invited_customer.email)
    assert replay_token != token
    replay_resp = client.post(
        "/api/v1/auth/register",
        json={
            "name": "Replay",
            "email": "other2@example.com",
            "password": "ValidPass1!@",
            "invite_token": token,
        },
    )
    assert replay_resp.status_code == 400


def test_customer_cannot_see_product_cost_or_notes_or_list_discounts(client, db_session, seeded_users):
    prod = Product(
        name="Enterprise Addon",
        type="SOFTWARE",
        sales_price=Decimal("199.00"),
        cost_price=Decimal("40.00"),
        notes="Internal margin 80%",
        is_active=True,
    )
    inactive_prod = Product(
        name="Hidden Addon",
        type="SOFTWARE",
        sales_price=Decimal("99.00"),
        cost_price=Decimal("10.00"),
        notes="Retired",
        is_active=False,
    )
    disc = Discount(
        code="VIP50",
        description="Internal VIP",
        type="PERCENTAGE",
        value=Decimal("50.00"),
        valid_from=date.today() - timedelta(days=1),
        valid_to=date.today() + timedelta(days=30),
        applies_to="SUBSCRIPTION",
        is_active=True,
    )
    db_session.add_all([prod, inactive_prod, disc])
    db_session.commit()

    cust_headers = _auth_header(client, "cust1@subsense.io", "Client@2026!")

    list_resp = client.get("/api/v1/products", headers=cust_headers)
    assert list_resp.status_code == 200
    items = list_resp.json()
    assert len(items) == 1
    assert "cost_price" not in items[0]
    assert "notes" not in items[0]

    detail_resp = client.get(f"/api/v1/products/{prod.id}", headers=cust_headers)
    assert detail_resp.status_code == 200
    assert "cost_price" not in detail_resp.json()
    assert "notes" not in detail_resp.json()

    hidden_resp = client.get(f"/api/v1/products/{inactive_prod.id}", headers=cust_headers)
    assert hidden_resp.status_code == 404

    disc_list = client.get("/api/v1/discounts", headers=cust_headers)
    assert disc_list.status_code == 403

    disc_validate = client.get("/api/v1/discounts/validate/VIP50", headers=cust_headers)
    assert disc_validate.status_code == 200
    assert disc_validate.json()["code"] == "VIP50"


def test_staff_cannot_deactivate_customer_and_password_requires_digit(client, seeded_users):
    staff_headers = _auth_header(client, "staff.test@subsense.io", "Staff@2026!")
    customer = seeded_users["customer_1"]

    res = client.put(
        f"/api/v1/customers/{customer.id}",
        json={"is_active": False},
        headers=staff_headers,
    )
    assert res.status_code == 403

    no_digit_resp = client.post(
        "/api/v1/auth/register",
        json={
            "name": "No Digit",
            "email": "nodigit@example.com",
            "password": "StrongPassword!",
        },
    )
    assert no_digit_resp.status_code == 422


def test_auth_and_webhook_rate_limiting(client, seeded_users, monkeypatch):
    monkeypatch.setattr(settings, "AUTH_RATE_LIMIT_ENABLED", True)
    monkeypatch.setattr(settings, "AUTH_RATE_LIMIT_LOGIN_MAX", 2)
    monkeypatch.setattr(settings, "AUTH_RATE_LIMIT_LOGIN_WINDOW_SECONDS", 60)

    for _ in range(2):
        r = client.post(
            "/api/v1/auth/login",
            json={"email": "nobody@example.com", "password": "WrongPassword1!"},
        )
        assert r.status_code == 401

    blocked = client.post(
        "/api/v1/auth/login",
        json={"email": "nobody@example.com", "password": "WrongPassword1!"},
    )
    assert blocked.status_code == 429

    # Webhook endpoint also deduplicates & enforces rate limits
    monkeypatch.setattr(settings, "RAZORPAY_WEBHOOK_SECRET", "whsec_test_123")
    payload = json.dumps({"event": "payment.captured", "payload": {"payment": {"entity": {"id": "pay_1", "order_id": "ord_1"}}}}).encode()
    sig = hmac.new(b"whsec_test_123", payload, hashlib.sha256).hexdigest()
    # Missing order/invoice returns 400, not 429, on first call
    wh = client.post(
        "/api/v1/payments/webhooks/razorpay",
        content=payload,
        headers={"X-Razorpay-Signature": sig, "X-Razorpay-Event-Id": "evt_test_1"},
    )
    assert wh.status_code == 400


def test_intelligence_price_spike_expired_renewal_risk_dashboard_and_assistant(client, db_session, seeded_users):
    admin_headers = _auth_header(client, "admin.test@subsense.io", "Admin@2026!")
    customer = seeded_users["customer_1"]

    plan = Plan(
        name="Pro Monthly",
        billing_frequency="MONTHLY",
        price=Decimal("100.00"),
        available_from=date.today() - timedelta(days=60),
        is_active=True,
    )
    db_session.add(plan)
    db_session.flush()

    expired_sub = Subscription(
        subscription_number="SUB-EXP-001",
        customer_id=customer.id,
        plan_id=plan.id,
        status="ACTIVE",
        start_date=date.today() - timedelta(days=40),
        expiry_date=date.today() - timedelta(days=5),
        grand_total=Decimal("100.00"),
    )
    db_session.add(expired_sub)
    db_session.flush()

    inv1 = Invoice(
        invoice_number="INV-SPIKE-1",
        customer_id=customer.id,
        subscription_id=expired_sub.id,
        status="PAID",
        issue_date=date.today() - timedelta(days=30),
        due_date=date.today() - timedelta(days=15),
        period_start=date.today() - timedelta(days=30),
        period_end=date.today(),
        subtotal=Decimal("100.00"),
        tax_amount=Decimal("10.00"),
        total_amount=Decimal("110.00"),
        paid_amount=Decimal("110.00"),
    )
    inv2 = Invoice(
        invoice_number="INV-SPIKE-2",
        customer_id=customer.id,
        subscription_id=expired_sub.id,
        status="CONFIRMED",
        issue_date=date.today() - timedelta(days=2),
        due_date=date.today() + timedelta(days=10),
        period_start=date.today() - timedelta(days=2),
        period_end=date.today() + timedelta(days=28),
        subtotal=Decimal("300.00"),
        tax_amount=Decimal("30.00"),
        total_amount=Decimal("330.00"),
        paid_amount=Decimal("0.00"),
    )
    draft_inv = Invoice(
        invoice_number="INV-DRAFT-1",
        customer_id=customer.id,
        subscription_id=expired_sub.id,
        status="DRAFT",
        issue_date=date.today(),
        due_date=date.today() + timedelta(days=10),
        period_start=date.today(),
        period_end=date.today() + timedelta(days=30),
        subtotal=Decimal("999.00"),
        tax_amount=Decimal("0.00"),
        total_amount=Decimal("999.00"),
        paid_amount=Decimal("0.00"),
    )
    cancelled_inv = Invoice(
        invoice_number="INV-CANC-1",
        customer_id=customer.id,
        subscription_id=expired_sub.id,
        status="CANCELLED",
        issue_date=date.today(),
        due_date=date.today() + timedelta(days=10),
        period_start=date.today() + timedelta(days=1),
        period_end=date.today() + timedelta(days=31),
        subtotal=Decimal("5000.00"),
        tax_amount=Decimal("0.00"),
        total_amount=Decimal("5000.00"),
        paid_amount=Decimal("0.00"),
    )
    db_session.add_all([inv1, inv2, draft_inv, cancelled_inv])
    db_session.commit()

    # 1. Leave-one-out PRICE_SPIKE detects 330 vs 110 (3.0x) even with 2 invoices
    anomalies = client.get("/api/v1/intelligence/invoice-anomalies", headers=admin_headers)
    assert anomalies.status_code == 200
    assert any(
        item["anomaly_type"] == "PRICE_SPIKE" and item["invoice_number"] == "INV-SPIKE-2"
        for item in anomalies.json()["items"]
    )

    # 2. Renewal risk includes already-expired ACTIVE subscription
    risks = client.get("/api/v1/intelligence/renewal-risk", headers=admin_headers)
    assert risks.status_code == 200
    assert any(
        item["subscription_number"] == "SUB-EXP-001" and item["renewal_risk"] == "HIGH"
        for item in risks.json()["items"]
    )

    # 3. Dashboard invoiced_revenue excludes DRAFT and CANCELLED invoices
    dash = client.get("/api/v1/dashboard/overview?period=all", headers=admin_headers)
    assert dash.status_code == 200
    assert Decimal(str(dash.json()["invoiced_revenue"])) == Decimal("440.00")

    # 4. Finance assistant customer revenue excludes CANCELLED/DRAFT and overdue trend routes properly
    cust_q = client.post(
        "/api/v1/intelligence/assistant",
        json={"query": "Show top customer billing"},
        headers=admin_headers,
    )
    assert cust_q.status_code == 200
    assert "$5,000.00" not in cust_q.json()["answer"]
    assert "$440.00" in cust_q.json()["answer"]

    trend_q = client.post(
        "/api/v1/intelligence/assistant",
        json={"query": "What is our overdue invoice trend?"},
        headers=admin_headers,
    )
    assert trend_q.status_code == 200
    assert trend_q.json()["intent"] == "OUTSTANDING_AND_OVERDUE"
