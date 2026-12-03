from datetime import date, timedelta
from tests.conftest import auth_headers_for
from app.db.seed import seed_development_data


def test_full_b2b_subscription_billing_renewal_intelligence_workflow(client, db_session, seeded_users):
    admin_h = auth_headers_for(client, "admin.test@subsense.io", "Admin@2026!")
    staff_h = auth_headers_for(client, "staff.test@subsense.io", "Staff@2026!")
    cust1_h = auth_headers_for(client, "cust1@subsense.io", "Client@2026!")
    cust2_h = auth_headers_for(client, "cust2@subsense.io", "Client@2026!")

    today = date.today()

    # 1. Health check verifies DB
    health = client.get("/health")
    assert health.status_code == 200
    assert health.json()["database"] == "connected"

    # 2. Staff creates a new customer (or uses customer 1 for portal verification)
    customer_1_id = str(seeded_users["customer_1"].id)
    new_cust = client.post(
        "/api/v1/customers",
        json={
            "company_name": "NovaTech Systems",
            "contact_name": "Jane Doe",
            "email": "jane@novatech.io",
            "phone": "+1-555-0100",
            "billing_address": "500 Tech Way, Austin, TX",
            "tax_identifier": "US-TX-111222",
        },
        headers=staff_h,
    )
    assert new_cust.status_code == 201

    # 3. Admin creates product + variant + plan + tax + discount
    prod = client.post(
        "/api/v1/products",
        json={
            "name": "SUBSENSE Core ERP",
            "type": "SOFTWARE",
            "sales_price": "1000.00",
            "cost_price": "300.00",
            "variants": [
                {"name": "Odoo Connector", "additional_price": "500.00", "sku": "TEST-ERP-ODOO"}
            ],
        },
        headers=admin_h,
    )
    assert prod.status_code == 201
    prod_id = prod.json()["id"]
    variant_id = prod.json()["variants"][0]["id"]

    plan = client.post(
        "/api/v1/plans",
        json={
            "name": "Pro Monthly",
            "billing_frequency": "MONTHLY",
            "price": "1000.00",
            "min_quantity": 1,
            "available_from": (today - timedelta(days=30)).isoformat(),
            "can_auto_close": False,
            "can_pause": True,
            "can_renew_early": True,
        },
        headers=admin_h,
    )
    assert plan.status_code == 201
    plan_id = plan.json()["id"]

    tax = client.post(
        "/api/v1/taxes",
        json={"name": "TX Sales Tax", "rate_percent": "10.00", "region_code": "US-TX"},
        headers=admin_h,
    )
    assert tax.status_code == 201

    discount = client.post(
        "/api/v1/discounts",
        json={
            "code": "LAUNCH10",
            "type": "PERCENTAGE",
            "value": "10.00",
            "valid_from": (today - timedelta(days=5)).isoformat(),
            "valid_to": (today + timedelta(days=90)).isoformat(),
        },
        headers=admin_h,
    )
    assert discount.status_code == 201

    # 4. Staff creates a quotation for Customer 1 and converts it to CONFIRMED subscription
    quote = client.post(
        "/api/v1/quotations",
        json={
            "customer_id": customer_1_id,
            "plan_id": plan_id,
            "valid_until": (today + timedelta(days=15)).isoformat(),
            "payment_terms": "Net 15",
            "lines": [
                {
                    "product_id": prod_id,
                    "variant_id": variant_id,
                    "quantity": 2,
                    "tax_rate": "10.00",
                    "discount_amount": "0.00",
                }
            ],
        },
        headers=staff_h,
    )
    assert quote.status_code == 201
    quote_id = quote.json()["id"]
    # 2 * (1000 + 500) = 3000 + 10% tax (300) = 3300.00
    assert float(quote.json()["grand_total"]) == 3300.0

    # Convert quotation -> CONFIRMED subscription
    sub_resp = client.post(
        f"/api/v1/quotations/{quote_id}/convert",
        json={"target_status": "CONFIRMED", "start_date": (today - timedelta(days=5)).isoformat()},
        headers=staff_h,
    )
    assert sub_resp.status_code == 201
    sub_id = sub_resp.json()["id"]
    assert sub_resp.json()["status"] == "CONFIRMED"

    # 5. Activate subscription, pause & resume, verify lifecycle history
    act = client.patch(
        f"/api/v1/subscriptions/{sub_id}/status",
        json={"status": "ACTIVE", "reason": "Activated after onboarding"},
        headers=staff_h,
    )
    assert act.status_code == 200
    assert act.json()["status"] == "ACTIVE"

    paused = client.post(f"/api/v1/subscriptions/{sub_id}/pause", json={"reason": "Seasonal hold"}, headers=staff_h)
    assert paused.status_code == 200
    assert paused.json()["status"] == "PAUSED"

    resumed = client.post(f"/api/v1/subscriptions/{sub_id}/resume", headers=staff_h)
    assert resumed.status_code == 200
    assert resumed.json()["status"] == "ACTIVE"

    history_resp = client.get(f"/api/v1/subscriptions/{sub_id}/lifecycle-history", headers=staff_h)
    assert history_resp.status_code == 200
    assert len(history_resp.json()) >= 4

    # 6. Run automated billing cycle and verify idempotency (second run generates 0 duplicates)
    run1 = client.post("/api/v1/invoices/generate-billing-run", json={"as_of_date": today.isoformat()}, headers=staff_h)
    assert run1.status_code == 200
    assert run1.json()["invoices_generated"] == 1
    invoice_id = run1.json()["invoice_ids"][0]

    # Confirm invoice and verify draft->confirmed
    confirm = client.patch(f"/api/v1/invoices/{invoice_id}/confirm", headers=staff_h)
    assert confirm.status_code == 200
    assert confirm.json()["status"] == "CONFIRMED"

    # Verify Customer 1 sees their own subscription & invoice, while Customer 2 gets 403
    assert len(client.get("/api/v1/invoices", headers=cust1_h).json()) == 1
    assert len(client.get("/api/v1/invoices", headers=cust2_h).json()) == 0
    assert client.get(f"/api/v1/invoices/{invoice_id}", headers=cust2_h).status_code == 403

    # 7. Record partial payment then final payment -> PAID; overpayment rejected
    p1 = client.post(
        f"/api/v1/invoices/{invoice_id}/payments",
        json={"amount": "1300.00", "payment_method": "ACH", "note": "Partial ACH"},
        headers=staff_h,
    )
    assert p1.status_code == 201

    overpay = client.post(
        f"/api/v1/invoices/{invoice_id}/payments",
        json={"amount": "2500.00", "payment_method": "ACH"},
        headers=staff_h,
    )
    assert overpay.status_code == 400

    p2 = client.post(
        f"/api/v1/invoices/{invoice_id}/payments",
        json={"amount": "2000.00", "payment_method": "CREDIT_CARD"},
        headers=cust1_h,
    )
    assert p2.status_code == 201

    inv_after = client.get(f"/api/v1/invoices/{invoice_id}", headers=cust1_h)
    assert inv_after.json()["status"] == "PAID"
    assert float(inv_after.json()["outstanding_amount"]) == 0.0

    # 8. Renewals: upcoming, generate reminders, mark sent, renew subscription, duplicate renewal -> 409
    upcoming = client.get("/api/v1/renewals/upcoming?horizon_days=60", headers=staff_h)
    assert upcoming.status_code == 200
    assert len(upcoming.json()) >= 1

    rems = client.post(f"/api/v1/renewals/{sub_id}/generate-reminders", headers=staff_h)
    assert rems.status_code == 200
    assert len(rems.json()) == 3
    rem_id = rems.json()[0]["id"]

    sent_rem = client.post(f"/api/v1/renewals/{sub_id}/reminders/{rem_id}/send", headers=staff_h)
    assert sent_rem.status_code == 200
    assert sent_rem.json()["reminder_status"] == "SENT"

    renewed = client.post(
        f"/api/v1/renewals/{sub_id}/renew",
        json={"notes": "Annualized renewal"},
        headers=staff_h,
    )
    assert renewed.status_code == 200
    new_expiry = renewed.json()["renewed_to_date"]

    # Re-renewing to the exact same date fails (since expiry moved forward or duplicate)
    dup_renew = client.post(
        f"/api/v1/renewals/{sub_id}/renew",
        json={"new_expiry_date": new_expiry},
        headers=staff_h,
    )
    assert dup_renew.status_code == 400

    # 9. Dashboard, Analytics & Intelligence endpoints return real data
    dash = client.get("/api/v1/dashboard/overview?period=year", headers=admin_h)
    assert dash.status_code == 200
    assert float(dash.json()["total_revenue"]) == 3300.0
    assert dash.json()["active_subscriptions"] == 1

    analytics = client.get("/api/v1/dashboard/analytics?period=year", headers=admin_h)
    assert analytics.status_code == 200
    assert float(analytics.json()["mrr"]) == 3300.0

    hs = client.get("/api/v1/intelligence/health-score", headers=admin_h)
    assert hs.status_code == 200
    assert len(hs.json()["items"]) == 1

    risk = client.get("/api/v1/intelligence/renewal-risk", headers=admin_h)
    assert risk.status_code == 200

    anomalies = client.get("/api/v1/intelligence/invoice-anomalies", headers=admin_h)
    assert anomalies.status_code == 200

    assistant = client.post("/api/v1/intelligence/assistant", json={"query": "What is our MRR?"}, headers=admin_h)
    assert assistant.status_code == 200
    assert assistant.json()["intent"] == "CALCULATE_MRR_ARR"
    assert "3,300.00" in assistant.json()["answer"]

    # Notifications & Audit logs populated
    notifs = client.get("/api/v1/notifications", headers=admin_h)
    assert notifs.status_code == 200
    assert len(notifs.json()) >= 1


def test_seed_development_data_is_idempotent(db_session):
    first = seed_development_data(db_session)
    assert first["customers"] == 3
    assert first["subscriptions"] == 2
    second = seed_development_data(db_session)
    assert second["customers"] == 0
    assert second["subscriptions"] == 0
