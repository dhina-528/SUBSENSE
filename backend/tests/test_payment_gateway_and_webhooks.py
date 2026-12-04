import datetime as dt
import hashlib
import hmac
import json
import time

from app.core.config import settings
from app.services.payment_gateway import stripe_provider
from tests.conftest import auth_headers_for


def _sign_stripe_payload(payload_bytes: bytes, webhook_secret: str, timestamp: int | None = None) -> str:
    ts = timestamp or int(time.time())
    signed = f"{ts}.{payload_bytes.decode('utf-8')}".encode("utf-8")
    sig = hmac.new(webhook_secret.encode("utf-8"), signed, hashlib.sha256).hexdigest()
    return f"t={ts},v1={sig}"


def _setup_confirmed_invoice(client, admin_h, customer_id: str) -> dict:
    prod = client.post(
        "/api/v1/products",
        json={"name": "Gateway Plan Item", "type": "SOFTWARE", "sales_price": "500.00", "cost_price": "100.00"},
        headers=admin_h,
    ).json()
    inv = client.post(
        "/api/v1/invoices",
        json={
            "customer_id": customer_id,
            "issue_date": dt.date.today().isoformat(),
            "due_date": (dt.date.today() + dt.timedelta(days=14)).isoformat(),
            "period_start": dt.date.today().isoformat(),
            "period_end": (dt.date.today() + dt.timedelta(days=30)).isoformat(),
            "lines": [{"product_id": prod["id"], "quantity": 1, "unit_price": "500.00", "tax_rate": "10.00", "discount_amount": "0.00"}],
        },
        headers=admin_h,
    ).json()
    return client.patch(f"/api/v1/invoices/{inv['id']}/confirm", headers=admin_h).json()


def test_stripe_checkout_verify_webhook_idempotency_and_failure(client, seeded_users, monkeypatch):
    admin_h = auth_headers_for(client, "admin.test@subsense.io", "Admin@2026!")
    cust1_h = auth_headers_for(client, "cust1@subsense.io", "Client@2026!")
    cust2_h = auth_headers_for(client, "cust2@subsense.io", "Client@2026!")

    inv = _setup_confirmed_invoice(client, admin_h, str(seeded_users["customer_1"].id))

    monkeypatch.setattr(settings, "PAYMENT_PROVIDER", "stripe")
    monkeypatch.setattr(settings, "STRIPE_SECRET_KEY", "sk_test_mock_key")
    monkeypatch.setattr(settings, "STRIPE_WEBHOOK_SECRET", "whsec_test_secret_123")

    # Direct simulated payment endpoint must refuse execution when PAYMENT_PROVIDER=stripe
    sim_blocked = client.post(
        f"/api/v1/invoices/{inv['id']}/payments",
        json={"amount": "550.00", "payment_method": "CREDIT_CARD"},
        headers=cust1_h,
    )
    assert sim_blocked.status_code == 403

    # Provider status reports stripe active & non-simulated
    pstat = client.get("/api/v1/payments/provider-status", headers=cust1_h)
    assert pstat.status_code == 200
    assert pstat.json()["active_provider"] == "stripe"
    assert pstat.json()["is_simulated_mode"] is False
    assert pstat.json()["stripe_configured"] is True

    # Customer 2 IDOR attempt on customer 1 checkout session must return 403
    idor = client.post(
        "/api/v1/payments/checkout-session",
        json={"invoice_id": inv["id"]},
        headers=cust2_h,
    )
    assert idor.status_code == 403

    # Mock httpx.Client inside stripe_provider for Checkout Session create & verify
    class MockResp:
        def __init__(self, status_code, payload):
            self.status_code = status_code
            self._payload = payload

        def json(self):
            return self._payload

    class MockHttpxClient:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def post(self, url, headers=None, data=None):
            assert headers["Authorization"] == "Bearer sk_test_mock_key"
            assert data["metadata[invoice_id]"] == inv["id"]
            return MockResp(
                200,
                {
                    "id": "cs_test_12345",
                    "url": "https://checkout.stripe.com/pay/cs_test_12345",
                },
            )

        def get(self, url, headers=None):
            return MockResp(
                200,
                {
                    "id": "cs_test_12345",
                    "payment_status": "paid",
                    "amount_total": 55000,
                    "currency": "usd",
                    "payment_intent": "pi_test_99999",
                    "metadata": {"invoice_id": inv["id"]},
                },
            )

    monkeypatch.setattr(stripe_provider.httpx, "Client", MockHttpxClient)

    session_resp = client.post(
        "/api/v1/payments/checkout-session",
        json={"invoice_id": inv["id"]},
        headers=cust1_h,
    )
    assert session_resp.status_code == 200
    assert session_resp.json()["session_id"] == "cs_test_12345"
    assert session_resp.json()["checkout_url"].startswith("https://checkout.stripe.com/")

    # Invalid webhook signature must fail with 401
    bad_wh = client.post(
        "/api/v1/payments/webhooks/stripe",
        content=b"{}",
        headers={"Stripe-Signature": f"t={int(time.time())},v1=deadbeef"},
    )
    assert bad_wh.status_code == 401

    # Valid webhook reconciles invoice cleanly
    event_body = json.dumps(
        {
            "id": "evt_test_001",
            "type": "checkout.session.completed",
            "data": {
                "object": {
                    "id": "cs_test_12345",
                    "payment_status": "paid",
                    "amount_total": 55000,
                    "payment_intent": "pi_test_99999",
                    "metadata": {"invoice_id": inv["id"]},
                }
            },
        }
    ).encode("utf-8")
    sig_hdr = _sign_stripe_payload(event_body, "whsec_test_secret_123")

    wh1 = client.post(
        "/api/v1/payments/webhooks/stripe",
        content=event_body,
        headers={"Stripe-Signature": sig_hdr},
    )
    assert wh1.status_code == 200
    assert wh1.json()["deduplicated"] is False
    assert wh1.json()["payment_number"]

    # Replaying identical webhook event_id is deduplicated (zero double settlement)
    wh2 = client.post(
        "/api/v1/payments/webhooks/stripe",
        content=event_body,
        headers={"Stripe-Signature": sig_hdr},
    )
    assert wh2.status_code == 200
    assert wh2.json()["deduplicated"] is True

    # Calling /verify with same session & payment_intent is idempotent (returns existing payment)
    verify_replay = client.post(
        "/api/v1/payments/verify",
        json={"invoice_id": inv["id"], "session_id": "cs_test_12345"},
        headers=cust1_h,
    )
    assert verify_replay.status_code == 200
    assert verify_replay.json()["provider_transaction_id"] == "pi_test_99999"

    # Invoice must be PAID once with paid_amount == 550.00
    inv_after = client.get(f"/api/v1/invoices/{inv['id']}", headers=cust1_h).json()
    assert inv_after["status"] == "PAID"
    assert float(inv_after["paid_amount"]) == 550.0

    # Payment failure webhook logs FAILED payment on a second invoice without crediting balance
    inv2 = _setup_confirmed_invoice(client, admin_h, str(seeded_users["customer_1"].id))
    fail_body = json.dumps(
        {
            "id": "evt_test_fail_002",
            "type": "payment_intent.payment_failed",
            "data": {
                "object": {
                    "id": "cs_test_fail_2",
                    "payment_intent": "pi_fail_222",
                    "metadata": {"invoice_id": inv2["id"]},
                }
            },
        }
    ).encode("utf-8")
    fail_sig = _sign_stripe_payload(fail_body, "whsec_test_secret_123")
    wh_fail = client.post(
        "/api/v1/payments/webhooks/stripe",
        content=fail_body,
        headers={"Stripe-Signature": fail_sig},
    )
    assert wh_fail.status_code == 200
    inv2_after = client.get(f"/api/v1/invoices/{inv2['id']}", headers=admin_h).json()
    assert inv2_after["status"] == "CONFIRMED"
    assert float(inv2_after["paid_amount"]) == 0.0
