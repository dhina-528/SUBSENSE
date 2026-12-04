import datetime as dt
from decimal import Decimal
import hashlib
import hmac
import json
import uuid

import httpx
import pytest

from app.core.config import Settings, settings
from app.models.invoice import Invoice
from app.models.payment import Payment
from app.services import razorpay_service
from app.services.payment_gateway import razorpay_provider
from tests.conftest import auth_headers_for

MOCK_KEY_ID = "rzp_test_subsense_mock_01"
MOCK_KEY_SECRET = "rzp_test_secret_not_real_998877"
MOCK_WEBHOOK_SECRET = "rzp_whsec_test_not_real_445566"


def _checkout_signature(order_id: str, payment_id: str, key_secret: str = MOCK_KEY_SECRET) -> str:
    msg = f"{order_id}|{payment_id}".encode("utf-8")
    return hmac.new(key_secret.encode("utf-8"), msg, hashlib.sha256).hexdigest()


def _webhook_signature(raw_body: bytes, webhook_secret: str = MOCK_WEBHOOK_SECRET) -> str:
    return hmac.new(webhook_secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()


def _setup_confirmed_invoice(client, admin_h, customer_id: str, unit_price: str = "500.00", tax_rate: str = "10.00") -> dict:
    prod = client.post(
        "/api/v1/products",
        json={"name": f"Razorpay SaaS Tier {uuid.uuid4().hex[:6]}", "type": "SOFTWARE", "sales_price": unit_price, "cost_price": "100.00"},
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
            "lines": [
                {
                    "product_id": prod["id"],
                    "quantity": 1,
                    "unit_price": unit_price,
                    "tax_rate": tax_rate,
                    "discount_amount": "0.00",
                }
            ],
        },
        headers=admin_h,
    ).json()
    return client.patch(f"/api/v1/invoices/{inv['id']}/confirm", headers=admin_h).json()


def _activate_razorpay_settings(monkeypatch):
    monkeypatch.setattr(settings, "PAYMENT_PROVIDER", "razorpay")
    monkeypatch.setattr(settings, "ALLOW_SIMULATED_PAYMENTS", False)
    monkeypatch.setattr(settings, "RAZORPAY_KEY_ID", MOCK_KEY_ID)
    monkeypatch.setattr(settings, "RAZORPAY_KEY_SECRET", MOCK_KEY_SECRET)
    monkeypatch.setattr(settings, "RAZORPAY_WEBHOOK_SECRET", MOCK_WEBHOOK_SECRET)
    monkeypatch.setattr(settings, "RAZORPAY_CURRENCY", "INR")


class _MockResp:
    def __init__(self, status_code: int, payload: dict):
        self.status_code = status_code
        self._payload = payload

    def json(self) -> dict:
        return self._payload


def _install_razorpay_http_mock(
    monkeypatch,
    *,
    order_id: str = "order_rzp_mock_001",
    expected_amount_paise: int = 55000,
    fetch_payment_status: str = "captured",
    fetch_amount_paise: int = 55000,
    fetch_currency: str = "INR",
    fetch_order_id_override: str | None = None,
    post_counter: list | None = None,
):
    class MockHttpxClient:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def post(self, url, auth=None, json=None, **kwargs):
            if post_counter is not None:
                post_counter.append((url, json))
            assert url == "https://api.razorpay.com/v1/orders"
            assert auth == (MOCK_KEY_ID, MOCK_KEY_SECRET)
            assert json["amount"] == expected_amount_paise
            assert json["currency"] == "INR"
            return _MockResp(
                200,
                {
                    "id": order_id,
                    "entity": "order",
                    "amount": expected_amount_paise,
                    "currency": "INR",
                    "receipt": json["receipt"],
                    "status": "created",
                    "notes": json["notes"],
                },
            )

        def get(self, url, auth=None, **kwargs):
            assert auth == (MOCK_KEY_ID, MOCK_KEY_SECRET)
            pay_id = url.rsplit("/", 1)[-1]
            return _MockResp(
                200,
                {
                    "id": pay_id,
                    "entity": "payment",
                    "amount": fetch_amount_paise,
                    "currency": fetch_currency,
                    "status": fetch_payment_status,
                    "order_id": fetch_order_id_override or order_id,
                    "error_description": "Card declined by issuer" if fetch_payment_status == "failed" else None,
                },
            )

    monkeypatch.setattr(razorpay_provider.httpx, "Client", MockHttpxClient)


# Case 1: Successful Razorpay order creation + duplicate open order prevention + zero secret leakage
def test_01_razorpay_order_creation_and_duplicate_prevention(client, seeded_users, monkeypatch):
    admin_h = auth_headers_for(client, "admin.test@subsense.io", "Admin@2026!")
    cust1_h = auth_headers_for(client, "cust1@subsense.io", "Client@2026!")
    inv = _setup_confirmed_invoice(client, admin_h, str(seeded_users["customer_1"].id))

    _activate_razorpay_settings(monkeypatch)
    api_calls: list = []
    _install_razorpay_http_mock(
        monkeypatch,
        order_id="order_case01_aaa",
        expected_amount_paise=55000,
        post_counter=api_calls,
    )

    # Provider status exposes public key_id only, NEVER secrets
    pstat = client.get("/api/v1/payments/provider-status", headers=cust1_h)
    assert pstat.status_code == 200
    stat_json = pstat.json()
    assert stat_json["active_provider"] == "razorpay"
    assert stat_json["is_demo_mode"] is False
    assert stat_json["razorpay_configured"] is True
    assert stat_json["razorpay_key_id"] == MOCK_KEY_ID
    assert MOCK_KEY_SECRET not in pstat.text
    assert MOCK_WEBHOOK_SECRET not in pstat.text

    resp1 = client.post(
        "/api/v1/payments/razorpay/order",
        json={"invoice_id": inv["id"]},
        headers=cust1_h,
    )
    assert resp1.status_code == 200, resp1.text
    data1 = resp1.json()
    assert data1["order_id"] == "order_case01_aaa"
    assert data1["amount_paise"] == 55000
    assert Decimal(str(data1["amount"])) == Decimal("550.00")
    assert data1["currency"] == "INR"
    assert data1["key_id"] == MOCK_KEY_ID
    assert data1["status"] == "PENDING"
    assert data1["reused_existing_order"] is False
    assert MOCK_KEY_SECRET not in resp1.text
    assert len(api_calls) == 1

    # Calling order creation again for the same unpaid invoice reuses open PENDING order (zero redundant gateway order)
    resp2 = client.post(
        "/api/v1/payments/razorpay/order",
        json={"invoice_id": inv["id"]},
        headers=cust1_h,
    )
    assert resp2.status_code == 200
    assert resp2.json()["order_id"] == "order_case01_aaa"
    assert resp2.json()["reused_existing_order"] is True
    assert len(api_calls) == 1


# Case 2: Invalid invoice (non-existent, DRAFT, CANCELLED)
def test_02_razorpay_invalid_or_ineligible_invoice(client, seeded_users, monkeypatch):
    admin_h = auth_headers_for(client, "admin.test@subsense.io", "Admin@2026!")
    cust1_h = auth_headers_for(client, "cust1@subsense.io", "Client@2026!")
    _activate_razorpay_settings(monkeypatch)
    _install_razorpay_http_mock(monkeypatch)

    not_found = client.post(
        "/api/v1/payments/razorpay/order",
        json={"invoice_id": str(uuid.uuid4())},
        headers=cust1_h,
    )
    assert not_found.status_code == 404

    prod = client.post(
        "/api/v1/products",
        json={"name": "Draft Item", "type": "SOFTWARE", "sales_price": "200.00", "cost_price": "50.00"},
        headers=admin_h,
    ).json()
    draft_inv = client.post(
        "/api/v1/invoices",
        json={
            "customer_id": str(seeded_users["customer_1"].id),
            "issue_date": dt.date.today().isoformat(),
            "due_date": (dt.date.today() + dt.timedelta(days=10)).isoformat(),
            "period_start": dt.date.today().isoformat(),
            "period_end": (dt.date.today() + dt.timedelta(days=30)).isoformat(),
            "lines": [{"product_id": prod["id"], "quantity": 1, "unit_price": "200.00", "tax_rate": "0.00", "discount_amount": "0.00"}],
        },
        headers=admin_h,
    ).json()

    draft_resp = client.post(
        "/api/v1/payments/razorpay/order",
        json={"invoice_id": draft_inv["id"]},
        headers=cust1_h,
    )
    assert draft_resp.status_code == 400

    client.patch(f"/api/v1/invoices/{draft_inv['id']}/cancel", headers=admin_h)
    cancel_resp = client.post(
        "/api/v1/payments/razorpay/order",
        json={"invoice_id": draft_inv["id"]},
        headers=cust1_h,
    )
    assert cancel_resp.status_code == 400


# Case 3: Unauthorized customer (IDOR protection)
def test_03_razorpay_customer_idor_blocked(client, seeded_users, monkeypatch):
    admin_h = auth_headers_for(client, "admin.test@subsense.io", "Admin@2026!")
    cust1_h = auth_headers_for(client, "cust1@subsense.io", "Client@2026!")
    cust2_h = auth_headers_for(client, "cust2@subsense.io", "Client@2026!")
    inv1 = _setup_confirmed_invoice(client, admin_h, str(seeded_users["customer_1"].id))

    _activate_razorpay_settings(monkeypatch)
    _install_razorpay_http_mock(monkeypatch, order_id="order_case03_idor")

    idor_order = client.post(
        "/api/v1/payments/razorpay/order",
        json={"invoice_id": inv1["id"]},
        headers=cust2_h,
    )
    assert idor_order.status_code == 403

    # Create order cleanly as customer 1
    order_ok = client.post(
        "/api/v1/payments/razorpay/order",
        json={"invoice_id": inv1["id"]},
        headers=cust1_h,
    )
    assert order_ok.status_code == 200

    # Customer 2 attempting verify on customer 1's invoice/order must fail with 403
    sig = _checkout_signature("order_case03_idor", "pay_case03_idor")
    idor_verify = client.post(
        "/api/v1/payments/razorpay/verify",
        json={
            "invoice_id": inv1["id"],
            "razorpay_order_id": "order_case03_idor",
            "razorpay_payment_id": "pay_case03_idor",
            "razorpay_signature": sig,
        },
        headers=cust2_h,
    )
    assert idor_verify.status_code == 403


# Case 4: Already-paid invoice rejected cleanly
def test_04_razorpay_already_paid_invoice_rejected(client, seeded_users, monkeypatch):
    admin_h = auth_headers_for(client, "admin.test@subsense.io", "Admin@2026!")
    cust1_h = auth_headers_for(client, "cust1@subsense.io", "Client@2026!")
    inv = _setup_confirmed_invoice(client, admin_h, str(seeded_users["customer_1"].id))

    _activate_razorpay_settings(monkeypatch)
    _install_razorpay_http_mock(monkeypatch, order_id="order_case04_paid")

    client.post("/api/v1/payments/razorpay/order", json={"invoice_id": inv["id"]}, headers=cust1_h)
    sig = _checkout_signature("order_case04_paid", "pay_case04_paid")
    verified = client.post(
        "/api/v1/payments/razorpay/verify",
        json={
            "invoice_id": inv["id"],
            "razorpay_order_id": "order_case04_paid",
            "razorpay_payment_id": "pay_case04_paid",
            "razorpay_signature": sig,
        },
        headers=cust1_h,
    )
    assert verified.status_code == 200

    retry_order = client.post(
        "/api/v1/payments/razorpay/order",
        json={"invoice_id": inv["id"]},
        headers=cust1_h,
    )
    assert retry_order.status_code == 400


# Case 5: Invalid checkout signature rejected and invoice untouched
def test_05_razorpay_invalid_checkout_signature_rejected(client, seeded_users, monkeypatch):
    admin_h = auth_headers_for(client, "admin.test@subsense.io", "Admin@2026!")
    cust1_h = auth_headers_for(client, "cust1@subsense.io", "Client@2026!")
    inv = _setup_confirmed_invoice(client, admin_h, str(seeded_users["customer_1"].id))

    _activate_razorpay_settings(monkeypatch)
    _install_razorpay_http_mock(monkeypatch, order_id="order_case05_badsig")
    client.post("/api/v1/payments/razorpay/order", json={"invoice_id": inv["id"]}, headers=cust1_h)

    bad_verify = client.post(
        "/api/v1/payments/razorpay/verify",
        json={
            "invoice_id": inv["id"],
            "razorpay_order_id": "order_case05_badsig",
            "razorpay_payment_id": "pay_case05_badsig",
            "razorpay_signature": "tampered_invalid_hmac_hex",
        },
        headers=cust1_h,
    )
    assert bad_verify.status_code == 400

    inv_after = client.get(f"/api/v1/invoices/{inv['id']}", headers=cust1_h).json()
    assert inv_after["status"] == "CONFIRMED"
    assert Decimal(str(inv_after["paid_amount"])) == Decimal("0.00")


# Case 6: Valid checkout signature + server verification marks invoice PAID
def test_06_razorpay_valid_checkout_signature_and_server_verification(client, seeded_users, monkeypatch):
    admin_h = auth_headers_for(client, "admin.test@subsense.io", "Admin@2026!")
    cust1_h = auth_headers_for(client, "cust1@subsense.io", "Client@2026!")
    inv = _setup_confirmed_invoice(client, admin_h, str(seeded_users["customer_1"].id))

    _activate_razorpay_settings(monkeypatch)
    _install_razorpay_http_mock(monkeypatch, order_id="order_case06_valid")

    order_resp = client.post(
        "/api/v1/payments/razorpay/order",
        json={"invoice_id": inv["id"]},
        headers=cust1_h,
    )
    assert order_resp.status_code == 200

    sig = _checkout_signature("order_case06_valid", "pay_case06_valid")
    verify_resp = client.post(
        "/api/v1/payments/razorpay/verify",
        json={
            "invoice_id": inv["id"],
            "razorpay_order_id": "order_case06_valid",
            "razorpay_payment_id": "pay_case06_valid",
            "razorpay_signature": sig,
        },
        headers=cust1_h,
    )
    assert verify_resp.status_code == 200, verify_resp.text
    payload = verify_resp.json()
    assert payload["verified"] is True
    assert payload["idempotent_replay"] is False
    assert payload["invoice_status"] == "PAID"
    assert payload["payment"]["status"] == "COMPLETED"
    assert payload["payment"]["provider"] == "razorpay"
    assert payload["payment"]["currency"] == "INR"
    assert payload["payment"]["provider_transaction_id"] == "pay_case06_valid"

    inv_after = client.get(f"/api/v1/invoices/{inv['id']}", headers=cust1_h).json()
    assert inv_after["status"] == "PAID"
    assert Decimal(str(inv_after["paid_amount"])) == Decimal("550.00")


# Case 7: Invalid webhook signature fails with 401 before processing
def test_07_razorpay_invalid_webhook_signature_rejected(client, seeded_users, monkeypatch):
    _activate_razorpay_settings(monkeypatch)
    raw = json.dumps({"event": "payment.captured", "payload": {}}).encode("utf-8")

    missing_sig = client.post("/api/v1/payments/webhooks/razorpay", content=raw)
    assert missing_sig.status_code == 401

    wrong_sig = client.post(
        "/api/v1/payments/webhooks/razorpay",
        content=raw,
        headers={"X-Razorpay-Signature": "deadbeef123456"},
    )
    assert wrong_sig.status_code == 401


# Case 8: Valid webhook settlement & out-of-order verify arrives AFTER webhook
def test_08_razorpay_valid_webhook_and_out_of_order_verify(client, seeded_users, monkeypatch):
    admin_h = auth_headers_for(client, "admin.test@subsense.io", "Admin@2026!")
    cust1_h = auth_headers_for(client, "cust1@subsense.io", "Client@2026!")
    inv = _setup_confirmed_invoice(client, admin_h, str(seeded_users["customer_1"].id))

    _activate_razorpay_settings(monkeypatch)
    _install_razorpay_http_mock(monkeypatch, order_id="order_case08_wh")
    client.post("/api/v1/payments/razorpay/order", json={"invoice_id": inv["id"]}, headers=cust1_h)

    event_payload = {
        "event": "payment.captured",
        "payload": {
            "payment": {
                "entity": {
                    "id": "pay_case08_wh",
                    "order_id": "order_case08_wh",
                    "amount": 55000,
                    "currency": "INR",
                    "status": "captured",
                    "notes": {"invoice_id": inv["id"]},
                }
            }
        },
    }
    raw_body = json.dumps(event_payload).encode("utf-8")
    sig_hdr = _webhook_signature(raw_body)

    wh = client.post(
        "/api/v1/payments/webhooks/razorpay",
        content=raw_body,
        headers={"X-Razorpay-Signature": sig_hdr, "X-Razorpay-Event-Id": "evt_rzp_08"},
    )
    assert wh.status_code == 200, wh.text
    assert wh.json()["status"] == "ok"
    assert wh.json()["deduplicated"] is False

    # Out-of-order: frontend checkout handler now calls /verify cleanly without double billing
    verify_after_wh = client.post(
        "/api/v1/payments/razorpay/verify",
        json={
            "invoice_id": inv["id"],
            "razorpay_order_id": "order_case08_wh",
            "razorpay_payment_id": "pay_case08_wh",
            "razorpay_signature": _checkout_signature("order_case08_wh", "pay_case08_wh"),
        },
        headers=cust1_h,
    )
    assert verify_after_wh.status_code == 200
    assert verify_after_wh.json()["idempotent_replay"] is True

    inv_after = client.get(f"/api/v1/invoices/{inv['id']}", headers=cust1_h).json()
    assert inv_after["status"] == "PAID"
    assert Decimal(str(inv_after["paid_amount"])) == Decimal("550.00")


# Case 9: Duplicate webhook delivery deduplicated cleanly & reverse out-of-order (webhook arrives after /verify)
def test_09_razorpay_duplicate_webhook_deduplicated(client, seeded_users, monkeypatch):
    admin_h = auth_headers_for(client, "admin.test@subsense.io", "Admin@2026!")
    cust1_h = auth_headers_for(client, "cust1@subsense.io", "Client@2026!")
    inv = _setup_confirmed_invoice(client, admin_h, str(seeded_users["customer_1"].id))

    _activate_razorpay_settings(monkeypatch)
    _install_razorpay_http_mock(monkeypatch, order_id="order_case09_dup")
    client.post("/api/v1/payments/razorpay/order", json={"invoice_id": inv["id"]}, headers=cust1_h)

    raw_body = json.dumps(
        {
            "event": "order.paid",
            "payload": {
                "payment": {
                    "entity": {
                        "id": "pay_case09_dup",
                        "order_id": "order_case09_dup",
                        "amount": 55000,
                        "currency": "INR",
                        "status": "captured",
                        "notes": {"invoice_id": inv["id"]},
                    }
                },
                "order": {"entity": {"id": "order_case09_dup", "amount_paid": 55000, "currency": "INR", "status": "paid"}},
            },
        }
    ).encode("utf-8")
    sig_hdr = _webhook_signature(raw_body)

    first = client.post(
        "/api/v1/payments/webhooks/razorpay",
        content=raw_body,
        headers={"X-Razorpay-Signature": sig_hdr, "X-Razorpay-Event-Id": "evt_rzp_09_dup"},
    )
    assert first.status_code == 200
    assert first.json()["deduplicated"] is False

    replay = client.post(
        "/api/v1/payments/webhooks/razorpay",
        content=raw_body,
        headers={"X-Razorpay-Signature": sig_hdr, "X-Razorpay-Event-Id": "evt_rzp_09_dup"},
    )
    assert replay.status_code == 200
    assert replay.json()["deduplicated"] is True

    inv_after = client.get(f"/api/v1/invoices/{inv['id']}", headers=cust1_h).json()
    assert Decimal(str(inv_after["paid_amount"])) == Decimal("550.00")


# Case 10: Duplicate payment prevention across orders/payments
def test_10_razorpay_duplicate_payment_prevented(client, seeded_users, monkeypatch):
    admin_h = auth_headers_for(client, "admin.test@subsense.io", "Admin@2026!")
    cust1_h = auth_headers_for(client, "cust1@subsense.io", "Client@2026!")
    inv1 = _setup_confirmed_invoice(client, admin_h, str(seeded_users["customer_1"].id))
    inv2 = _setup_confirmed_invoice(client, admin_h, str(seeded_users["customer_1"].id))

    _activate_razorpay_settings(monkeypatch)
    _install_razorpay_http_mock(monkeypatch, order_id="order_case10_a")
    client.post("/api/v1/payments/razorpay/order", json={"invoice_id": inv1["id"]}, headers=cust1_h)

    assert (
        client.post(
            "/api/v1/payments/razorpay/verify",
            json={
                "invoice_id": inv1["id"],
                "razorpay_order_id": "order_case10_a",
                "razorpay_payment_id": "pay_shared_10",
                "razorpay_signature": _checkout_signature("order_case10_a", "pay_shared_10"),
            },
            headers=cust1_h,
        ).status_code
        == 200
    )

    # Attempt to reuse the exact same razorpay_payment_id on inv2 -> 409 Conflict
    _install_razorpay_http_mock(monkeypatch, order_id="order_case10_b")
    client.post("/api/v1/payments/razorpay/order", json={"invoice_id": inv2["id"]}, headers=cust1_h)
    reuse_txn = client.post(
        "/api/v1/payments/razorpay/verify",
        json={
            "invoice_id": inv2["id"],
            "razorpay_order_id": "order_case10_b",
            "razorpay_payment_id": "pay_shared_10",
            "razorpay_signature": _checkout_signature("order_case10_b", "pay_shared_10"),
        },
        headers=cust1_h,
    )
    assert reuse_txn.status_code == 409

    # Attempt to apply a DIFFERENT payment_id against already-settled order_case10_a / inv1 -> 409 Conflict
    second_txn_on_paid = client.post(
        "/api/v1/payments/razorpay/verify",
        json={
            "invoice_id": inv1["id"],
            "razorpay_order_id": "order_case10_a",
            "razorpay_payment_id": "pay_second_attempt_10",
            "razorpay_signature": _checkout_signature("order_case10_a", "pay_second_attempt_10"),
        },
        headers=cust1_h,
    )
    assert second_txn_on_paid.status_code == 409


# Case 11: Failed payment webhook and failed Razorpay status keep invoice unpaid
def test_11_razorpay_failed_payment_handling(client, seeded_users, monkeypatch, db_session):
    admin_h = auth_headers_for(client, "admin.test@subsense.io", "Admin@2026!")
    cust1_h = auth_headers_for(client, "cust1@subsense.io", "Client@2026!")
    inv = _setup_confirmed_invoice(client, admin_h, str(seeded_users["customer_1"].id))

    _activate_razorpay_settings(monkeypatch)
    _install_razorpay_http_mock(monkeypatch, order_id="order_case11_fail")
    client.post("/api/v1/payments/razorpay/order", json={"invoice_id": inv["id"]}, headers=cust1_h)

    fail_raw = json.dumps(
        {
            "event": "payment.failed",
            "payload": {
                "payment": {
                    "entity": {
                        "id": "pay_case11_fail",
                        "order_id": "order_case11_fail",
                        "amount": 55000,
                        "currency": "INR",
                        "status": "failed",
                        "error_description": "Insufficient funds in test wallet",
                        "notes": {"invoice_id": inv["id"]},
                    }
                }
            },
        }
    ).encode("utf-8")
    wh_fail = client.post(
        "/api/v1/payments/webhooks/razorpay",
        content=fail_raw,
        headers={"X-Razorpay-Signature": _webhook_signature(fail_raw), "X-Razorpay-Event-Id": "evt_rzp_11_fail"},
    )
    assert wh_fail.status_code == 200
    assert wh_fail.json()["status"] == "recorded_failure"

    inv_after = client.get(f"/api/v1/invoices/{inv['id']}", headers=cust1_h).json()
    assert inv_after["status"] == "CONFIRMED"
    assert Decimal(str(inv_after["paid_amount"])) == Decimal("0.00")

    pay_rec = db_session.query(Payment).filter(Payment.provider_order_id == "order_case11_fail").first()
    assert pay_rec is not None
    assert pay_rec.status == "FAILED"
    assert "Insufficient funds" in (pay_rec.failure_reason or "")


# Case 12: Amount mismatch rejected cleanly (both checkout verify and webhook)
def test_12_razorpay_amount_mismatch_rejected(client, seeded_users, monkeypatch):
    admin_h = auth_headers_for(client, "admin.test@subsense.io", "Admin@2026!")
    cust1_h = auth_headers_for(client, "cust1@subsense.io", "Client@2026!")
    inv = _setup_confirmed_invoice(client, admin_h, str(seeded_users["customer_1"].id))

    _activate_razorpay_settings(monkeypatch)
    _install_razorpay_http_mock(
        monkeypatch,
        order_id="order_case12_amt",
        expected_amount_paise=55000,
        fetch_amount_paise=40000,  # Mismatch: gateway returned INR 400.00 instead of 550.00
    )
    client.post("/api/v1/payments/razorpay/order", json={"invoice_id": inv["id"]}, headers=cust1_h)

    bad_verify = client.post(
        "/api/v1/payments/razorpay/verify",
        json={
            "invoice_id": inv["id"],
            "razorpay_order_id": "order_case12_amt",
            "razorpay_payment_id": "pay_case12_amt",
            "razorpay_signature": _checkout_signature("order_case12_amt", "pay_case12_amt"),
        },
        headers=cust1_h,
    )
    assert bad_verify.status_code == 400

    bad_wh_raw = json.dumps(
        {
            "event": "payment.captured",
            "payload": {
                "payment": {
                    "entity": {
                        "id": "pay_case12_amt_wh",
                        "order_id": "order_case12_amt",
                        "amount": 10000,
                        "currency": "INR",
                        "status": "captured",
                        "notes": {"invoice_id": inv["id"]},
                    }
                }
            },
        }
    ).encode("utf-8")
    bad_wh = client.post(
        "/api/v1/payments/webhooks/razorpay",
        content=bad_wh_raw,
        headers={"X-Razorpay-Signature": _webhook_signature(bad_wh_raw), "X-Razorpay-Event-Id": "evt_rzp_12_amt"},
    )
    assert bad_wh.status_code == 400

    inv_after = client.get(f"/api/v1/invoices/{inv['id']}", headers=cust1_h).json()
    assert inv_after["status"] == "CONFIRMED"
    assert Decimal(str(inv_after["paid_amount"])) == Decimal("0.00")


# Case 13: Currency mismatch rejected cleanly (both checkout verify and webhook)
def test_13_razorpay_currency_mismatch_rejected(client, seeded_users, monkeypatch):
    admin_h = auth_headers_for(client, "admin.test@subsense.io", "Admin@2026!")
    cust1_h = auth_headers_for(client, "cust1@subsense.io", "Client@2026!")
    inv = _setup_confirmed_invoice(client, admin_h, str(seeded_users["customer_1"].id))

    _activate_razorpay_settings(monkeypatch)
    _install_razorpay_http_mock(
        monkeypatch,
        order_id="order_case13_curr",
        expected_amount_paise=55000,
        fetch_amount_paise=55000,
        fetch_currency="USD",  # Mismatch: expected INR
    )
    client.post("/api/v1/payments/razorpay/order", json={"invoice_id": inv["id"]}, headers=cust1_h)

    bad_verify = client.post(
        "/api/v1/payments/razorpay/verify",
        json={
            "invoice_id": inv["id"],
            "razorpay_order_id": "order_case13_curr",
            "razorpay_payment_id": "pay_case13_curr",
            "razorpay_signature": _checkout_signature("order_case13_curr", "pay_case13_curr"),
        },
        headers=cust1_h,
    )
    assert bad_verify.status_code == 400

    bad_wh_raw = json.dumps(
        {
            "event": "payment.captured",
            "payload": {
                "payment": {
                    "entity": {
                        "id": "pay_case13_curr_wh",
                        "order_id": "order_case13_curr",
                        "amount": 55000,
                        "currency": "EUR",
                        "status": "captured",
                        "notes": {"invoice_id": inv["id"]},
                    }
                }
            },
        }
    ).encode("utf-8")
    bad_wh = client.post(
        "/api/v1/payments/webhooks/razorpay",
        content=bad_wh_raw,
        headers={"X-Razorpay-Signature": _webhook_signature(bad_wh_raw), "X-Razorpay-Event-Id": "evt_rzp_13_curr"},
    )
    assert bad_wh.status_code == 400

    inv_after = client.get(f"/api/v1/invoices/{inv['id']}", headers=cust1_h).json()
    assert inv_after["status"] == "CONFIRMED"


# Case 14: Database transaction rollback on mid-settlement failure
def test_14_razorpay_database_rollback_on_settlement_failure(client, seeded_users, monkeypatch, db_session):
    admin_h = auth_headers_for(client, "admin.test@subsense.io", "Admin@2026!")
    cust1_h = auth_headers_for(client, "cust1@subsense.io", "Client@2026!")
    inv = _setup_confirmed_invoice(client, admin_h, str(seeded_users["customer_1"].id))

    _activate_razorpay_settings(monkeypatch)
    _install_razorpay_http_mock(monkeypatch, order_id="order_case14_rb")
    client.post("/api/v1/payments/razorpay/order", json={"invoice_id": inv["id"]}, headers=cust1_h)

    def _boom(*args, **kwargs):
        raise RuntimeError("Simulated DB commit failure after payment state mutation")

    monkeypatch.setattr(razorpay_service, "_apply_invoice_settlement", _boom)

    with pytest.raises(RuntimeError, match="Simulated DB commit failure"):
        client.post(
            "/api/v1/payments/razorpay/verify",
            json={
                "invoice_id": inv["id"],
                "razorpay_order_id": "order_case14_rb",
                "razorpay_payment_id": "pay_case14_rb",
                "razorpay_signature": _checkout_signature("order_case14_rb", "pay_case14_rb"),
            },
            headers=cust1_h,
        )

    db_session.expire_all()
    pay_row = db_session.query(Payment).filter(Payment.provider_order_id == "order_case14_rb").first()
    inv_row = db_session.query(Invoice).filter(Invoice.id == uuid.UUID(inv["id"])).first()
    assert pay_row.status == "PENDING"
    assert pay_row.provider_transaction_id is None
    assert inv_row.status == "CONFIRMED"
    assert inv_row.paid_amount == Decimal("0.00")


# Case 15: DEMO mode compatibility, explicit mode boundary, non-fallback on Razorpay outage, & prod config validation
def test_15_demo_mode_compatibility_and_no_silent_fallback(client, seeded_users, monkeypatch):
    admin_h = auth_headers_for(client, "admin.test@subsense.io", "Admin@2026!")
    cust1_h = auth_headers_for(client, "cust1@subsense.io", "Client@2026!")
    inv_demo = _setup_confirmed_invoice(client, admin_h, str(seeded_users["customer_1"].id))
    inv_rzp = _setup_confirmed_invoice(client, admin_h, str(seeded_users["customer_1"].id))

    # A) DEMO mode preserves simulated workflow cleanly while blocking Razorpay order creation
    monkeypatch.setattr(settings, "ENVIRONMENT", "development")
    monkeypatch.setattr(settings, "PAYMENT_PROVIDER", "demo")
    monkeypatch.setattr(settings, "ALLOW_SIMULATED_PAYMENTS", True)

    demo_stat = client.get("/api/v1/payments/provider-status", headers=cust1_h).json()
    assert demo_stat["active_provider"] == "demo"
    assert demo_stat["is_demo_mode"] is True
    assert demo_stat["simulated_allowed"] is True

    rzp_in_demo = client.post(
        "/api/v1/payments/razorpay/order",
        json={"invoice_id": inv_demo["id"]},
        headers=cust1_h,
    )
    assert rzp_in_demo.status_code == 400

    sim_ok = client.post(
        f"/api/v1/invoices/{inv_demo['id']}/payments",
        json={"amount": "550.00", "payment_method": "CREDIT_CARD"},
        headers=cust1_h,
    )
    assert sim_ok.status_code == 201
    assert sim_ok.json()["provider"] == "demo"
    assert sim_ok.json()["status"] == "COMPLETED"

    # B) RAZORPAY mode blocks simulated endpoint and NEVER falls back on Razorpay transport errors
    _activate_razorpay_settings(monkeypatch)
    sim_blocked = client.post(
        f"/api/v1/invoices/{inv_rzp['id']}/payments",
        json={"amount": "550.00", "payment_method": "CREDIT_CARD"},
        headers=cust1_h,
    )
    assert sim_blocked.status_code == 403

    class BrokenHttpxClient:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def post(self, *args, **kwargs):
            raise httpx.ConnectError("Simulated Razorpay API outage")

    monkeypatch.setattr(razorpay_provider.httpx, "Client", BrokenHttpxClient)
    outage_resp = client.post(
        "/api/v1/payments/razorpay/order",
        json={"invoice_id": inv_rzp["id"]},
        headers=cust1_h,
    )
    assert outage_resp.status_code == 502
    assert client.get(f"/api/v1/invoices/{inv_rzp['id']}", headers=cust1_h).json()["status"] == "CONFIRMED"

    # C) Production startup blocks RAZORPAY without secret/webhook credentials
    with pytest.raises(ValueError, match="RAZORPAY_KEY_ID"):
        Settings(
            ENVIRONMENT="production",
            DEBUG=False,
            SECRET_KEY="x" * 48,
            PAYMENT_PROVIDER="razorpay",
            RAZORPAY_KEY_ID="",
            RAZORPAY_KEY_SECRET="",
            RAZORPAY_WEBHOOK_SECRET="",
        )
