import datetime as dt
import smtplib
from app.services import email_service
from tests.conftest import auth_headers_for


class DummySMTP:
    sent_messages = []

    def __init__(self, host, port, timeout=10):
        self.host = host
        self.port = port
        self.tls_started = False
        self.logged_in_as = None

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False

    def ehlo(self):
        return (250, b"OK")

    def starttls(self):
        self.tls_started = True
        return (220, b"Ready")

    def login(self, user, password):
        self.logged_in_as = user

    def send_message(self, msg):
        DummySMTP.sent_messages.append(
            {
                "to": msg["To"],
                "from": msg["From"],
                "subject": msg["Subject"],
                "body": msg.get_content() if not msg.is_multipart() else msg.get_body(preferencelist=("plain",)).get_content(),
            }
        )


def test_smtp_email_dispatch_and_graceful_failure(client, seeded_users, monkeypatch):
    DummySMTP.sent_messages.clear()
    monkeypatch.setattr(email_service.settings, "EMAIL_ENABLED", True)
    monkeypatch.setattr(email_service.settings, "SMTP_HOST", "smtp.example.com")
    monkeypatch.setattr(email_service.settings, "SMTP_PORT", 587)
    monkeypatch.setattr(email_service.settings, "SMTP_USERNAME", "mailer@subsense.io")
    monkeypatch.setattr(email_service.settings, "SMTP_PASSWORD", "test-smtp-secret")
    monkeypatch.setattr(email_service.settings, "SMTP_FROM_EMAIL", "noreply@subsense.io")
    monkeypatch.setattr(email_service.settings, "SMTP_USE_TLS", True)
    monkeypatch.setattr(email_service.settings, "SMTP_USE_SSL", False)
    monkeypatch.setattr(email_service.smtplib, "SMTP", DummySMTP)

    # 1. Production forgot-password sends email WITHOUT exposing reset token in API response
    monkeypatch.setattr(email_service.settings, "ENVIRONMENT", "production")
    monkeypatch.setattr(email_service.settings, "DEBUG", False)
    forgot = client.post("/api/v1/auth/forgot-password", json={"email": "staff.test@subsense.io"})
    assert forgot.status_code == 200
    assert forgot.json()["data"]["email_delivery"] == "smtp"
    assert "dev_reset_token" not in forgot.json()["data"]
    assert any(
        m["to"] == "staff.test@subsense.io" and "Password Reset" in m["subject"]
        for m in DummySMTP.sent_messages
    )

    # 2. Confirming an invoice & sending a renewal reminder trigger SMTP emails
    admin_h = auth_headers_for(client, "admin.test@subsense.io", "Admin@2026!")
    prod = client.post(
        "/api/v1/products",
        json={"name": "MailSuite", "type": "SOFTWARE", "sales_price": "200.00", "cost_price": "40.00"},
        headers=admin_h,
    ).json()
    plan = client.post(
        "/api/v1/plans",
        json={
            "name": "MailPlan",
            "billing_frequency": "MONTHLY",
            "price": "200.00",
            "min_quantity": 1,
            "available_from": dt.date.today().isoformat(),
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
            "expiry_date": (dt.date.today() + dt.timedelta(days=5)).isoformat(),
            "payment_terms": "Net 15",
            "lines": [{"product_id": prod["id"], "quantity": 1, "unit_price": "200.00", "tax_rate": "0.00", "discount_amount": "0.00"}],
        },
        headers=admin_h,
    ).json()

    # Generate & send renewal reminder email
    rems = client.post(f"/api/v1/renewals/{sub['id']}/generate-reminders", headers=admin_h).json()
    sent_rem = client.post(f"/api/v1/renewals/{sub['id']}/reminders/{rems[0]['id']}/send", headers=admin_h)
    assert sent_rem.status_code == 200
    assert any("Renewal Notice" in m["subject"] for m in DummySMTP.sent_messages)

    # Trigger invoice generation + confirm email
    inv = client.post(
        "/api/v1/invoices",
        json={
            "customer_id": str(seeded_users["customer_1"].id),
            "issue_date": dt.date.today().isoformat(),
            "due_date": (dt.date.today() + dt.timedelta(days=15)).isoformat(),
            "period_start": dt.date.today().isoformat(),
            "period_end": (dt.date.today() + dt.timedelta(days=30)).isoformat(),
            "lines": [{"product_id": prod["id"], "quantity": 1, "unit_price": "200.00", "tax_rate": "0.00", "discount_amount": "0.00"}],
        },
        headers=admin_h,
    ).json()
    conf = client.patch(f"/api/v1/invoices/{inv['id']}/confirm", headers=admin_h)
    assert conf.status_code == 200
    assert any(inv["invoice_number"] in m["subject"] for m in DummySMTP.sent_messages)

    # 3. SMTP connection errors degrade gracefully without crashing forgot-password
    class FailingSMTP:
        def __init__(self, *args, **kwargs):
            raise smtplib.SMTPConnectError(421, "Service unavailable")

    monkeypatch.setattr(email_service.smtplib, "SMTP", FailingSMTP)
    forgot_err = client.post("/api/v1/auth/forgot-password", json={"email": "staff.test@subsense.io"})
    assert forgot_err.status_code == 200
    assert forgot_err.json()["data"]["email_delivery"] == "error"

    # Admin email-status endpoint must never expose SMTP credentials
    status_resp = client.get("/api/v1/notifications/email-status", headers=admin_h)
    assert status_resp.status_code == 200
    assert "SMTP_PASSWORD" not in status_resp.text
    assert "test-smtp-secret" not in status_resp.text


def test_smtp_ssl_razorpay_receipt_and_reset_token_never_logged(client, seeded_users, monkeypatch, caplog):
    import hashlib
    import hmac
    import json
    from app.services import email_service
    from app.services.payment_gateway import razorpay_provider

    DummySMTP.sent_messages.clear()
    monkeypatch.setattr(email_service.settings, "EMAIL_ENABLED", True)
    monkeypatch.setattr(email_service.settings, "SMTP_HOST", "smtp.ssl.example.com")
    monkeypatch.setattr(email_service.settings, "SMTP_PORT", 465)
    monkeypatch.setattr(email_service.settings, "SMTP_USERNAME", "mailer@subsense.io")
    monkeypatch.setattr(email_service.settings, "SMTP_PASSWORD", "ssl-secret-password")
    monkeypatch.setattr(email_service.settings, "SMTP_FROM_EMAIL", "billing@subsense.io")
    monkeypatch.setattr(email_service.settings, "SMTP_USE_SSL", True)
    monkeypatch.setattr(email_service.settings, "SMTP_USE_TLS", False)
    monkeypatch.setattr(email_service.smtplib, "SMTP_SSL", DummySMTP)
    monkeypatch.setattr(email_service.settings, "ENVIRONMENT", "production")
    monkeypatch.setattr(email_service.settings, "DEBUG", False)

    with caplog.at_level("INFO"):
        forgot = client.post("/api/v1/auth/forgot-password", json={"email": "staff.test@subsense.io"})
    assert forgot.status_code == 200
    assert "dev_reset_token" not in forgot.json()["data"]
    assert any("Password Reset" in m["subject"] and "staff.test@subsense.io" in m["to"] for m in DummySMTP.sent_messages)
    # Logs must never contain the token query parameter or SMTP password
    assert "token=" not in caplog.text
    assert "ssl-secret-password" not in caplog.text

    # Trigger Razorpay capture verification -> confirm INR email receipt sent via SSL SMTP
    admin_h = auth_headers_for(client, "admin.test@subsense.io", "Admin@2026!")
    cust1_h = auth_headers_for(client, "cust1@subsense.io", "Client@2026!")
    prod = client.post(
        "/api/v1/products",
        json={"name": "SSL Email Prod", "type": "SOFTWARE", "sales_price": "500.00", "cost_price": "100.00"},
        headers=admin_h,
    ).json()
    inv = client.post(
        "/api/v1/invoices",
        json={
            "customer_id": str(seeded_users["customer_1"].id),
            "issue_date": dt.date.today().isoformat(),
            "due_date": (dt.date.today() + dt.timedelta(days=10)).isoformat(),
            "period_start": dt.date.today().isoformat(),
            "period_end": (dt.date.today() + dt.timedelta(days=30)).isoformat(),
            "lines": [{"product_id": prod["id"], "quantity": 1, "unit_price": "500.00", "tax_rate": "10.00", "discount_amount": "0.00"}],
        },
        headers=admin_h,
    ).json()
    inv = client.patch(f"/api/v1/invoices/{inv['id']}/confirm", headers=admin_h).json()

    monkeypatch.setattr(razorpay_provider.settings, "PAYMENT_PROVIDER", "razorpay")
    monkeypatch.setattr(razorpay_provider.settings, "RAZORPAY_KEY_ID", "rzp_test_mail_01")
    monkeypatch.setattr(razorpay_provider.settings, "RAZORPAY_KEY_SECRET", "rzp_test_mail_secret")
    monkeypatch.setattr(razorpay_provider.settings, "RAZORPAY_CURRENCY", "INR")

    class _MockResp:
        def __init__(self, status_code, payload):
            self.status_code = status_code
            self._payload = payload

        def json(self):
            return self._payload

    class _MockHttp:
        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def post(self, *args, **kwargs):
            return _MockResp(200, {"id": "order_mail_01", "amount": 55000, "currency": "INR", "status": "created"})

        def get(self, *args, **kwargs):
            return _MockResp(
                200,
                {
                    "id": "pay_mail_01",
                    "order_id": "order_mail_01",
                    "amount": 55000,
                    "currency": "INR",
                    "status": "captured",
                },
            )

    monkeypatch.setattr(razorpay_provider.httpx, "Client", lambda *a, **kw: _MockHttp())

    assert client.post("/api/v1/payments/razorpay/order", json={"invoice_id": inv["id"]}, headers=cust1_h).status_code == 200
    sig = hmac.new(b"rzp_test_mail_secret", b"order_mail_01|pay_mail_01", hashlib.sha256).hexdigest()
    DummySMTP.sent_messages.clear()
    ver = client.post(
        "/api/v1/payments/razorpay/verify",
        json={
            "invoice_id": inv["id"],
            "razorpay_order_id": "order_mail_01",
            "razorpay_payment_id": "pay_mail_01",
            "razorpay_signature": sig,
        },
        headers=cust1_h,
    )
    assert ver.status_code == 200
    assert any(
        inv["invoice_number"] in m["subject"] and "PAID" in m["subject"] and "INR 550.00" in m["body"]
        for m in DummySMTP.sent_messages
    )
