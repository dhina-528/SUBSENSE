from datetime import date, timedelta
from decimal import Decimal
from tests.conftest import auth_headers_for
from app.models.customer import Customer
from app.models.invoice import Invoice, InvoiceLine
from app.models.plan import Plan
from app.models.product import Product
from app.models.subscription import Subscription, SubscriptionLine
from app.services.billing_service import execute_billing_run


def test_billing_run_idempotency_and_invoice_cancel(client, db_session, seeded_users):
    staff_h = auth_headers_for(client, "staff.test@subsense.io", "Staff@2026!")
    today = date.today()
    c1 = seeded_users["customer_1"]

    prod = Product(name="Billing Prod", type="SOFTWARE", sales_price=Decimal("500.00"), cost_price=Decimal("100.00"))
    plan = Plan(
        name="Monthly Plan",
        billing_frequency="MONTHLY",
        price=Decimal("500.00"),
        available_from=today - timedelta(days=30),
    )
    db_session.add_all([prod, plan])
    db_session.flush()

    sub = Subscription(
        subscription_number="SUB-IDEMP-0001",
        customer_id=c1.id,
        plan_id=plan.id,
        status="ACTIVE",
        start_date=today - timedelta(days=2),
        expiry_date=today + timedelta(days=60),
        next_billing_date=today - timedelta(days=2),
        payment_terms="Net 15",
        subtotal=Decimal("500.00"),
        tax_total=Decimal("50.00"),
        discount_total=Decimal("0.00"),
        grand_total=Decimal("550.00"),
    )
    db_session.add(sub)
    db_session.flush()
    db_session.add(
        SubscriptionLine(
            subscription_id=sub.id,
            product_id=prod.id,
            quantity=1,
            unit_price=Decimal("500.00"),
            tax_rate=Decimal("10.00"),
            discount_amount=Decimal("0.00"),
            total=Decimal("550.00"),
        )
    )
    db_session.commit()

    # First billing run generates 1 invoice
    run1 = execute_billing_run(db_session, as_of_date=today)
    assert run1.invoices_generated == 1
    inv_id = str(run1.invoice_ids[0])

    # Resetting next_billing_date back to same period and running again must NOT create duplicate
    sub.next_billing_date = today - timedelta(days=2)
    db_session.commit()
    run2 = execute_billing_run(db_session, as_of_date=today)
    assert run2.invoices_generated == 0
    assert run2.skipped_existing == 1

    # Cancel draft invoice succeeds
    cancel_resp = client.patch(f"/api/v1/invoices/{inv_id}/cancel", headers=staff_h)
    assert cancel_resp.status_code == 200
    assert cancel_resp.json()["status"] == "CANCELLED"


def test_intelligence_anomalies_and_assistant_intents(client, db_session, seeded_users):
    admin_h = auth_headers_for(client, "admin.test@subsense.io", "Admin@2026!")
    today = date.today()
    c1: Customer = seeded_users["customer_1"]

    prod = Product(name="Anom Prod", type="SOFTWARE", sales_price=Decimal("100.00"), cost_price=Decimal("20.00"))
    db_session.add(prod)
    db_session.flush()

    # Normal invoice
    inv1 = Invoice(
        invoice_number="INV-ANOM-001",
        customer_id=c1.id,
        status="PAID",
        issue_date=today - timedelta(days=40),
        due_date=today - timedelta(days=25),
        period_start=today - timedelta(days=40),
        period_end=today - timedelta(days=11),
        subtotal=Decimal("100.00"),
        tax_amount=Decimal("10.00"),
        discount_amount=Decimal("0.00"),
        total_amount=Decimal("110.00"),
        paid_amount=Decimal("110.00"),
    )
    # Zero-tax + high spike invoice
    inv2 = Invoice(
        invoice_number="INV-ANOM-002",
        customer_id=c1.id,
        status="CONFIRMED",
        issue_date=today - timedelta(days=20),
        due_date=today - timedelta(days=5),
        period_start=today - timedelta(days=20),
        period_end=today + timedelta(days=10),
        subtotal=Decimal("1000.00"),
        tax_amount=Decimal("0.00"),
        discount_amount=Decimal("0.00"),
        total_amount=Decimal("1000.00"),
        paid_amount=Decimal("0.00"),
    )
    db_session.add_all([inv1, inv2])
    db_session.flush()
    db_session.add(
        InvoiceLine(
            invoice_id=inv2.id,
            product_id=prod.id,
            quantity=10,
            unit_price=Decimal("100.00"),
            tax_rate=Decimal("0.00"),
            discount_amount=Decimal("0.00"),
            amount=Decimal("1000.00"),
        )
    )
    db_session.commit()

    anom_resp = client.get("/api/v1/intelligence/invoice-anomalies", headers=admin_h)
    assert anom_resp.status_code == 200
    types = {item["anomaly_type"] for item in anom_resp.json()["items"]}
    assert "TAX_ANOMALY" in types
    assert "PRICE_SPIKE" in types

    for q, expected_intent in [
        ("Show overdue invoices", "OUTSTANDING_AND_OVERDUE"),
        ("What payments have been collected?", "PAYMENT_SUMMARY"),
        ("How many customers do we manage?", "CUSTOMER_REVENUE"),
        ("Show active discounts and taxes", "TAX_DISCOUNT_SUMMARY"),
        ("Show subscription status counts", "SUBSCRIPTION_COUNTS"),
    ]:
        resp = client.post("/api/v1/intelligence/assistant", json={"query": q}, headers=admin_h)
        assert resp.status_code == 200
        assert resp.json()["intent"] == expected_intent
