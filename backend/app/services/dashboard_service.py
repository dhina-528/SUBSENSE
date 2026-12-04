from collections import defaultdict
from datetime import date
from decimal import Decimal
from typing import Dict, List
from dateutil.relativedelta import relativedelta
from sqlalchemy import func
from sqlalchemy.orm import Session
from app.models.audit_log import AuditLog
from app.models.customer import Customer
from app.models.invoice import Invoice, InvoiceLine
from app.models.payment import Payment
from app.models.product import Product
from app.models.subscription import Subscription
from app.schemas.dashboard import (
    ActivityItem,
    AnalyticsResponse,
    DashboardOverviewResponse,
    ProductBreakdownItem,
    RevenueSeriesPoint,
    SubscriptionSeriesPoint,
)
from app.services.intelligence_service import normalize_to_monthly_mrr


def _period_start_date(period: str) -> date:
    today = date.today()
    p = (period or "year").lower()
    if p == "30d":
        return today - relativedelta(days=30)
    if p == "quarter":
        return today - relativedelta(months=3)
    if p == "year":
        return date(today.year, 1, 1)
    return date(2000, 1, 1)


def get_dashboard_overview(db: Session, period: str = "year") -> DashboardOverviewResponse:
    today = date.today()
    start_bound = _period_start_date(period)

    all_subs = db.query(Subscription).all()
    active_subs = [s for s in all_subs if s.status == "ACTIVE"]
    paused_subs = [s for s in all_subs if s.status == "PAUSED"]

    mrr = sum(
        (
            normalize_to_monthly_mrr(
                s.grand_total or Decimal("0.00"),
                s.plan.billing_frequency if s.plan else "MONTHLY",
            )
            for s in active_subs
        ),
        Decimal("0.00"),
    ).quantize(Decimal("0.01"))
    arr = (mrr * Decimal("12")).quantize(Decimal("0.01"))

    invoices = db.query(Invoice).all()
    period_invoices = [inv for inv in invoices if inv.issue_date >= start_bound]
    payments = (
        db.query(Payment)
        .filter(Payment.payment_date >= start_bound, Payment.status == "COMPLETED")
        .all()
    )

    total_collected = sum(((p.amount or Decimal("0.00")) for p in payments), Decimal("0.00")).quantize(Decimal("0.01"))
    invoiced_statuses = {"CONFIRMED", "PAID"}
    invoiced_revenue = sum(
        ((inv.total_amount or Decimal("0.00")) for inv in period_invoices if inv.status in invoiced_statuses),
        Decimal("0.00"),
    ).quantize(Decimal("0.01"))

    confirmed_invoices = [inv for inv in invoices if inv.status == "CONFIRMED"]
    outstanding_amount = sum(
        (max(Decimal("0.00"), inv.total_amount - inv.paid_amount) for inv in confirmed_invoices),
        Decimal("0.00"),
    ).quantize(Decimal("0.01"))

    overdue_invoices = [inv for inv in confirmed_invoices if inv.due_date < today]
    overdue_amount = sum(
        (max(Decimal("0.00"), inv.total_amount - inv.paid_amount) for inv in overdue_invoices),
        Decimal("0.00"),
    ).quantize(Decimal("0.01"))

    paid_count = sum(1 for inv in invoices if inv.status == "PAID")
    draft_count = sum(1 for inv in invoices if inv.status == "DRAFT")
    total_customers = db.query(Customer).filter(Customer.is_active.is_(True)).count()

    # Build monthly revenue series from finalized period invoices & payments
    monthly_mrr: Dict[str, Decimal] = defaultdict(lambda: Decimal("0.00"))
    monthly_collected: Dict[str, Decimal] = defaultdict(lambda: Decimal("0.00"))
    for inv in period_invoices:
        if inv.status in invoiced_statuses:
            key = inv.issue_date.strftime("%Y-%m")
            monthly_mrr[key] += inv.total_amount or Decimal("0.00")
    for pay in payments:
        key = pay.payment_date.strftime("%Y-%m")
        monthly_collected[key] += pay.amount or Decimal("0.00")

    all_months = sorted(set(monthly_mrr.keys()) | set(monthly_collected.keys()))
    revenue_series = [
        RevenueSeriesPoint(
            label=m,
            mrr=monthly_mrr[m].quantize(Decimal("0.01")),
            collected=monthly_collected[m].quantize(Decimal("0.01")),
        )
        for m in all_months
    ]

    # Build monthly subscription lifecycle series
    sub_months: Dict[str, Dict[str, int]] = defaultdict(lambda: {"active": 0, "new": 0, "churned": 0})
    for sub in all_subs:
        if sub.start_date >= start_bound or period == "all":
            key = sub.start_date.strftime("%Y-%m")
            sub_months[key]["new"] += 1
            if sub.status in {"ACTIVE", "CONFIRMED"}:
                sub_months[key]["active"] += 1
            elif sub.status in {"CLOSED", "PAUSED"}:
                sub_months[key]["churned"] += 1
    subscription_series = [
        SubscriptionSeriesPoint(
            label=m,
            active=sub_months[m]["active"],
            new_subs=sub_months[m]["new"],
            churned=sub_months[m]["churned"],
        )
        for m in sorted(sub_months.keys())
    ]

    # Product breakdown from invoice lines in period
    product_totals: Dict[str, Dict] = {}
    period_inv_ids = {inv.id for inv in period_invoices if inv.status in invoiced_statuses}
    if period_inv_ids:
        lines = db.query(InvoiceLine).filter(InvoiceLine.invoice_id.in_(period_inv_ids)).all()
        for ln in lines:
            prod = db.query(Product).filter(Product.id == ln.product_id).first()
            pid = str(ln.product_id)
            if pid not in product_totals:
                product_totals[pid] = {
                    "name": prod.name if prod else "Product",
                    "type": prod.type if prod else "SOFTWARE",
                    "amount": Decimal("0.00"),
                }
            product_totals[pid]["amount"] += ln.amount or Decimal("0.00")

    grand_prod = sum((v["amount"] for v in product_totals.values()), Decimal("0.00"))
    product_breakdown: List[ProductBreakdownItem] = []
    for pid, info in sorted(product_totals.items(), key=lambda kv: kv[1]["amount"], reverse=True):
        amt = info["amount"].quantize(Decimal("0.01"))
        share = round(float((amt / grand_prod) * 100), 1) if grand_prod > 0 else 0.0
        product_breakdown.append(
            ProductBreakdownItem(
                product_id=pid,
                name=info["name"],
                product_type=info["type"],
                amount=amt,
                share_percent=share,
            )
        )

    logs = db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(8).all()
    recent_activity = [
        ActivityItem(
            id=str(log.id),
            type=log.entity_type.upper(),
            title=log.action.replace("_", " ").title(),
            description=log.details or f"{log.action} on {log.entity_type}",
            timestamp=log.created_at,
        )
        for log in logs
    ]

    return DashboardOverviewResponse(
        period=period,
        active_subscriptions=len(active_subs),
        paused_subscriptions=len(paused_subs),
        total_subscriptions=len(all_subs),
        total_revenue=total_collected,
        invoiced_revenue=invoiced_revenue,
        outstanding_amount=outstanding_amount,
        overdue_invoices_count=len(overdue_invoices),
        overdue_invoices_amount=overdue_amount,
        mrr=mrr,
        arr=arr,
        paid_invoices_count=paid_count,
        confirmed_invoices_count=len(confirmed_invoices),
        draft_invoices_count=draft_count,
        total_customers=total_customers,
        revenue_series=revenue_series,
        subscription_series=subscription_series,
        product_breakdown=product_breakdown,
        recent_activity=recent_activity,
    )


def get_analytics_summary(db: Session, period: str = "year") -> AnalyticsResponse:
    overview = get_dashboard_overview(db, period=period)
    arpa = (
        (overview.mrr / Decimal(overview.total_customers)).quantize(Decimal("0.01"))
        if overview.total_customers > 0
        else Decimal("0.00")
    )
    ltv_estimate = (arpa * Decimal("24")).quantize(Decimal("0.01"))
    collection_rate = (
        round(float((overview.total_revenue / overview.invoiced_revenue) * 100), 1)
        if overview.invoiced_revenue > 0
        else 100.0
    )

    return AnalyticsResponse(
        period=period,
        mrr=overview.mrr,
        arr=overview.arr,
        arpa=arpa,
        ltv_estimate=ltv_estimate,
        collection_rate_percent=min(100.0, collection_rate),
        active_customers=overview.total_customers,
        active_subscriptions=overview.active_subscriptions,
        revenue_series=overview.revenue_series,
        subscription_series=overview.subscription_series,
        product_breakdown=overview.product_breakdown,
    )
