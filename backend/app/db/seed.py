"""
Idempotent development seed utility for SUBSENSE.
Run manually via: python -m app.db.seed
Never overwrites existing users or modifies existing billing records.
"""
from datetime import date, timedelta
from decimal import Decimal
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import get_password_hash
from app.db.database import Base, SessionLocal, engine
from app.db import base  # noqa: F401
from app.models.customer import Customer
from app.models.invoice import Invoice, InvoiceLine
from app.models.notification import Notification
from app.models.payment import Payment
from app.models.plan import Plan
from app.models.product import Product, ProductVariant
from app.models.quotation import Quotation, QuotationLine
from app.models.renewal import SubscriptionRenewalReminder
from app.models.subscription import Subscription, SubscriptionLine
from app.models.subscription_history import SubscriptionHistory
from app.models.tax_discount import Discount, Tax
from app.models.user import User


def seed_development_data(db: Session) -> dict:
    today = date.today()
    created_counts = {"users": 0, "customers": 0, "products": 0, "plans": 0, "subscriptions": 0, "invoices": 0}

    # 1. Seed Users (Admin, Staff, Customer)
    seed_users = [
        {
            "email": settings.ADMIN_DEFAULT_EMAIL.lower(),
            "password": settings.ADMIN_DEFAULT_PASSWORD,
            "name": settings.ADMIN_DEFAULT_NAME,
            "role": "ADMIN",
        },
        {
            "email": "staff@subsense.io",
            "password": "Staff@Subsense123",
            "name": "Alex Morgan",
            "role": "STAFF",
        },
        {
            "email": "customer@apexlogistics.com",
            "password": "Client@Subsense123",
            "name": "David Chen",
            "role": "CUSTOMER",
        },
    ]
    user_map = {}
    for u_data in seed_users:
        user = db.query(User).filter(User.email == u_data["email"]).first()
        if not user:
            user = User(
                email=u_data["email"],
                password_hash=get_password_hash(u_data["password"]),
                name=u_data["name"],
                role=u_data["role"],
                is_active=True,
            )
            db.add(user)
            db.flush()
            created_counts["users"] += 1
        user_map[u_data["email"]] = user

    # Skip domain seeding if customers already exist
    if db.query(Customer).count() > 0:
        db.commit()
        return created_counts

    # 2. Customers
    cust_apex = Customer(
        user_id=user_map["customer@apexlogistics.com"].id,
        company_name="Apex Logistics Inc.",
        contact_name="David Chen",
        email="customer@apexlogistics.com",
        phone="+1-512-555-0148",
        billing_address="742 Evergreen Terrace, Austin, TX 78701",
        tax_identifier="US-TX-948210",
    )
    cust_lumina = Customer(
        company_name="Lumina Creative Studio",
        contact_name="Elena Rostova",
        email="elena@luminastudio.design",
        phone="+1-212-555-0192",
        billing_address="108 Mercer Street, New York, NY 10012",
        tax_identifier="US-NY-442190",
    )
    cust_finflow = Customer(
        company_name="FinFlow Technologies Ltd",
        contact_name="Marcus Sterling",
        email="m.sterling@finflow.co.uk",
        phone="+44-20-7946-0921",
        billing_address="40 Bank Street, Canary Wharf, London E14 5NR",
        tax_identifier="GB-VAT-7712904",
    )
    db.add_all([cust_apex, cust_lumina, cust_finflow])
    db.flush()
    created_counts["customers"] = 3

    # 3. Products & Variants
    prod_erp = Product(
        name="SUBSENSE Enterprise ERP",
        type="SOFTWARE",
        sales_price=Decimal("1200.00"),
        cost_price=Decimal("450.00"),
        notes="Core subscription operations, billing automation, and analytics engine.",
    )
    prod_analytics = Product(
        name="Real-Time Revenue Analytics Add-on",
        type="SERVICE",
        sales_price=Decimal("350.00"),
        cost_price=Decimal("80.00"),
        notes="Cohort retention and executive forecasting suite.",
    )
    prod_sla = Product(
        name="24/7 Priority SLA Support",
        type="SERVICE",
        sales_price=Decimal("490.00"),
        cost_price=Decimal("150.00"),
        notes="Dedicated technical account manager with 15-minute SLA.",
    )
    db.add_all([prod_erp, prod_analytics, prod_sla])
    db.flush()

    var_std = ProductVariant(
        product_id=prod_erp.id,
        name="Standard Edition",
        additional_price=Decimal("0.00"),
        sku="SS-ERP-STD",
    )
    var_odoo = ProductVariant(
        product_id=prod_erp.id,
        name="Odoo Ecosystem Connector",
        additional_price=Decimal("560.00"),
        sku="SS-ERP-ODOO",
    )
    db.add_all([var_std, var_odoo])
    db.flush()
    created_counts["products"] = 3

    # 4. Plans
    plan_monthly = Plan(
        name="Growth Monthly Plan",
        description="Monthly recurring plan with pause & early-renewal flexibility.",
        billing_frequency="MONTHLY",
        price=Decimal("1200.00"),
        min_quantity=1,
        available_from=today - timedelta(days=180),
        can_auto_close=False,
        can_pause=True,
        can_renew_early=True,
    )
    plan_annual = Plan(
        name="Enterprise Annual Contract",
        description="Annual enterprise agreement with locked pricing.",
        billing_frequency="YEARLY",
        price=Decimal("12000.00"),
        min_quantity=5,
        available_from=today - timedelta(days=180),
        can_auto_close=True,
        can_pause=False,
        can_renew_early=True,
    )
    db.add_all([plan_monthly, plan_annual])
    db.flush()
    created_counts["plans"] = 2

    # 5. Taxes & Discounts
    db.add_all([
        Tax(name="Texas State Sales Tax", rate_percent=Decimal("8.25"), region_code="US-TX"),
        Tax(name="UK Standard VAT", rate_percent=Decimal("20.00"), region_code="GB"),
        Tax(name="India IGST", rate_percent=Decimal("18.00"), region_code="IN"),
        Discount(
            code="BULKSEATS15",
            description="15% off for enterprise multi-seat contracts",
            type="PERCENTAGE",
            value=Decimal("15.00"),
            min_amount=Decimal("5000.00"),
            min_quantity=10,
            valid_from=today - timedelta(days=60),
            valid_to=today + timedelta(days=300),
            applies_to="SUBSCRIPTION",
        ),
        Discount(
            code="ODOOLAUNCH200",
            description="$200 off Odoo Ecosystem Connector",
            type="FIXED",
            value=Decimal("200.00"),
            min_amount=Decimal("1000.00"),
            min_quantity=1,
            valid_from=today - timedelta(days=30),
            valid_to=today + timedelta(days=180),
            applies_to="PRODUCT",
            product_id=prod_erp.id,
        ),
    ])

    # 6. Quotation
    quote = Quotation(
        quotation_number="QT-2026-0001",
        customer_id=cust_lumina.id,
        plan_id=plan_monthly.id,
        status="SENT",
        valid_until=today + timedelta(days=20),
        payment_terms="Net 15",
        subtotal=Decimal("6000.00"),
        tax_total=Decimal("495.00"),
        discount_total=Decimal("0.00"),
        grand_total=Decimal("6495.00"),
        notes="Commercial proposal awaiting client signature.",
    )
    db.add(quote)
    db.flush()
    db.add(
        QuotationLine(
            quotation_id=quote.id,
            product_id=prod_erp.id,
            variant_id=var_std.id,
            quantity=5,
            unit_price=Decimal("1200.00"),
            tax_rate=Decimal("8.25"),
            discount_amount=Decimal("0.00"),
            total=Decimal("6495.00"),
        )
    )

    # 7. Subscriptions
    sub1 = Subscription(
        subscription_number="SUB-2026-0001",
        customer_id=cust_apex.id,
        plan_id=plan_monthly.id,
        status="ACTIVE",
        start_date=today - timedelta(days=60),
        expiry_date=today + timedelta(days=20),
        next_billing_date=today,
        payment_terms="Net 15",
        subtotal=Decimal("21120.00"),
        tax_total=Decimal("1742.40"),
        discount_total=Decimal("0.00"),
        grand_total=Decimal("22862.40"),
    )
    sub2 = Subscription(
        subscription_number="SUB-2026-0002",
        customer_id=cust_finflow.id,
        plan_id=plan_annual.id,
        status="ACTIVE",
        start_date=today - timedelta(days=320),
        expiry_date=today + timedelta(days=45),
        next_billing_date=today + timedelta(days=45),
        payment_terms="Net 30",
        subtotal=Decimal("30350.00"),
        tax_total=Decimal("5170.00"),
        discount_total=Decimal("4500.00"),
        grand_total=Decimal("31020.00"),
    )
    db.add_all([sub1, sub2])
    db.flush()
    created_counts["subscriptions"] = 2

    db.add_all([
        SubscriptionLine(
            subscription_id=sub1.id,
            product_id=prod_erp.id,
            variant_id=var_odoo.id,
            quantity=12,
            unit_price=Decimal("1760.00"),
            tax_rate=Decimal("8.25"),
            discount_amount=Decimal("0.00"),
            total=Decimal("22862.40"),
        ),
        SubscriptionLine(
            subscription_id=sub2.id,
            product_id=prod_erp.id,
            variant_id=var_std.id,
            quantity=25,
            unit_price=Decimal("1200.00"),
            tax_rate=Decimal("20.00"),
            discount_amount=Decimal("4500.00"),
            total=Decimal("30600.00"),
        ),
        SubscriptionHistory(
            subscription_id=sub1.id,
            from_status="CONFIRMED",
            to_status="ACTIVE",
            reason="Initial contract activation",
        ),
        SubscriptionHistory(
            subscription_id=sub2.id,
            from_status="CONFIRMED",
            to_status="ACTIVE",
            reason="Annual enterprise activation",
        ),
    ])

    # 8. Invoices & Payments
    inv1 = Invoice(
        invoice_number="INV-2026-0001",
        subscription_id=sub1.id,
        customer_id=cust_apex.id,
        status="PAID",
        issue_date=today - timedelta(days=60),
        due_date=today - timedelta(days=45),
        period_start=today - timedelta(days=60),
        period_end=today - timedelta(days=31),
        subtotal=Decimal("21120.00"),
        tax_amount=Decimal("1742.40"),
        discount_amount=Decimal("0.00"),
        total_amount=Decimal("22862.40"),
        paid_amount=Decimal("22862.40"),
    )
    inv2 = Invoice(
        invoice_number="INV-2026-0002",
        subscription_id=sub1.id,
        customer_id=cust_apex.id,
        status="CONFIRMED",
        issue_date=today - timedelta(days=30),
        due_date=today - timedelta(days=15),
        period_start=today - timedelta(days=30),
        period_end=today - timedelta(days=1),
        subtotal=Decimal("21120.00"),
        tax_amount=Decimal("1742.40"),
        discount_amount=Decimal("0.00"),
        total_amount=Decimal("22862.40"),
        paid_amount=Decimal("0.00"),
    )
    db.add_all([inv1, inv2])
    db.flush()
    created_counts["invoices"] = 2

    db.add_all([
        InvoiceLine(
            invoice_id=inv1.id,
            product_id=prod_erp.id,
            variant_id=var_odoo.id,
            description="SUBSENSE Enterprise ERP (Odoo Connector)",
            quantity=12,
            unit_price=Decimal("1760.00"),
            tax_rate=Decimal("8.25"),
            discount_amount=Decimal("0.00"),
            amount=Decimal("22862.40"),
        ),
        InvoiceLine(
            invoice_id=inv2.id,
            product_id=prod_erp.id,
            variant_id=var_odoo.id,
            description="SUBSENSE Enterprise ERP (Odoo Connector)",
            quantity=12,
            unit_price=Decimal("1760.00"),
            tax_rate=Decimal("8.25"),
            discount_amount=Decimal("0.00"),
            amount=Decimal("22862.40"),
        ),
        Payment(
            payment_number="PAY-2026-0001",
            invoice_id=inv1.id,
            amount=Decimal("22862.40"),
            payment_method="ACH",
            payment_date=today - timedelta(days=47),
            note="Seeded ACH settlement",
        ),
        SubscriptionRenewalReminder(
            subscription_id=sub1.id,
            renewal_date=sub1.expiry_date,
            reminder_days_before=7,
            reminder_status="PENDING",
            notes="7-day renewal reminder",
            is_active=True,
        ),
        Notification(
            title="Overdue Invoice Follow-Up",
            message="INV-2026-0002 ($22,862.40) for Apex Logistics Inc. is past due.",
            type="alert",
            entity_type="invoice",
            entity_id=str(inv2.id),
        ),
    ])

    db.commit()
    return created_counts


def main():
    if settings.is_production:
        raise RuntimeError(
            "Refusing to seed development demo credentials when ENVIRONMENT=production."
        )
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        counts = seed_development_data(db)
        print("Seed complete:", counts)
    finally:
        db.close()


if __name__ == "__main__":
    main()
