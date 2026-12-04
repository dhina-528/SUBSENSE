from datetime import date
from decimal import Decimal
from typing import Any, Dict, List
from dateutil.relativedelta import relativedelta
from sqlalchemy import func
from sqlalchemy.orm import Session
from app.models.customer import Customer
from app.models.invoice import Invoice
from app.models.payment import Payment
from app.models.renewal import SubscriptionRenewalHistory
from app.models.subscription import Subscription
from app.models.tax_discount import Discount, Tax
from app.schemas.intelligence import (
    AssistantQueryResponse,
    DiscountRecommendationItem,
    DiscountRecommendationResponse,
    HealthScoreItem,
    HealthScoreResponse,
    InvoiceAnomalyItem,
    InvoiceAnomalyResponse,
    RenewalRiskItem,
    RenewalRiskResponse,
)


def normalize_to_monthly_mrr(amount: Decimal, frequency: str) -> Decimal:
    freq = (frequency or "MONTHLY").upper()
    if freq == "MONTHLY":
        return amount
    if freq == "YEARLY":
        return (amount / Decimal("12")).quantize(Decimal("0.01"))
    if freq == "WEEKLY":
        return (amount * Decimal("4.33")).quantize(Decimal("0.01"))
    if freq == "DAILY":
        return (amount * Decimal("30")).quantize(Decimal("0.01"))
    return amount


def calculate_health_scores(db: Session) -> HealthScoreResponse:
    today = date.today()
    subs = (
        db.query(Subscription)
        .filter(Subscription.status.in_(["ACTIVE", "PAUSED", "CONFIRMED"]))
        .all()
    )

    items: List[HealthScoreItem] = []
    total_score = 0

    for sub in subs:
        base_score = 75
        factors: List[str] = []
        components: Dict[str, int] = {"base": base_score}

        overdue_invoices = (
            db.query(Invoice)
            .filter(
                Invoice.customer_id == sub.customer_id,
                Invoice.status == "CONFIRMED",
                Invoice.due_date < today,
            )
            .count()
        )
        if overdue_invoices > 0:
            penalty = -min(40, overdue_invoices * 20)
            components["overdue_penalty"] = penalty
            factors.append(f"{overdue_invoices} overdue invoice(s) pending payment")
        else:
            components["overdue_penalty"] = 0

        paid_count = (
            db.query(Invoice)
            .filter(Invoice.customer_id == sub.customer_id, Invoice.status == "PAID")
            .count()
        )
        if paid_count > 0:
            bonus = min(15, paid_count * 5)
            components["payment_reliability"] = bonus
            factors.append(f"Settled invoice track record ({paid_count} paid)")
        else:
            components["payment_reliability"] = 0

        renewals_count = (
            db.query(SubscriptionRenewalHistory)
            .filter(SubscriptionRenewalHistory.subscription_id == sub.id)
            .count()
        )
        if renewals_count > 0:
            renewal_bonus = min(10, renewals_count * 5)
            components["tenure_renewals"] = renewal_bonus
            factors.append(f"{renewals_count} completed renewal(s)")
        else:
            components["tenure_renewals"] = 0

        if sub.status == "PAUSED":
            components["lifecycle_state"] = -25
            factors.append("Subscription currently paused")
            trend = "DECREASING"
        elif sub.status == "ACTIVE":
            components["lifecycle_state"] = 5
            factors.append("Active recurring billing cycle")
            trend = "INCREASING" if paid_count > 0 and overdue_invoices == 0 else "STABLE"
        else:
            components["lifecycle_state"] = 0
            factors.append("Confirmed subscription awaiting activation")
            trend = "STABLE"

        raw_score = sum(components.values())
        score = max(0, min(100, raw_score))
        total_score += score

        if score >= 75:
            risk = "LOW"
            category = "HEALTHY"
        elif score >= 50:
            risk = "MEDIUM"
            category = "WATCH"
        else:
            risk = "HIGH"
            category = "AT_RISK"

        mrr = normalize_to_monthly_mrr(
            sub.grand_total or Decimal("0.00"),
            sub.plan.billing_frequency if sub.plan else "MONTHLY",
        )
        explanation = (
            f"Deterministic heuristic score {score}/100 ({category}): "
            + ("; ".join(factors) if factors else "Standard baseline")
        )

        items.append(
            HealthScoreItem(
                subscription_id=sub.id,
                subscription_number=sub.subscription_number,
                customer_name=sub.customer.company_name if sub.customer else "Unknown",
                health_score=score,
                health_category=category,
                status=sub.status,
                risk_level=risk,
                trend=trend,
                mrr=mrr,
                score_components=components,
                factors=factors,
                explanation=explanation,
            )
        )

    avg = round(total_score / len(items), 1) if items else 0.0
    return HealthScoreResponse(items=items, average_score=avg)


def detect_renewal_risks(db: Session) -> RenewalRiskResponse:
    today = date.today()
    threshold_date = today + relativedelta(days=60)

    expiring_subs = (
        db.query(Subscription)
        .filter(
            Subscription.status.in_(["ACTIVE", "PAUSED"]),
            Subscription.expiry_date <= threshold_date,
        )
        .order_by(Subscription.expiry_date.asc())
        .all()
    )

    items: List[RenewalRiskItem] = []
    total_at_risk = Decimal("0.00")
    high_risk_count = 0

    for sub in expiring_subs:
        days = (sub.expiry_date - today).days
        factors: List[str] = []
        risk_score = 15

        overdue_count = (
            db.query(Invoice)
            .filter(
                Invoice.customer_id == sub.customer_id,
                Invoice.status == "CONFIRMED",
                Invoice.due_date < today,
            )
            .count()
        )
        if overdue_count > 0:
            risk_score += min(45, overdue_count * 25)
            factors.append(f"{overdue_count} overdue invoice(s) past due date")

        if sub.status == "PAUSED":
            risk_score += 35
            factors.append(f"Subscription is PAUSED ({sub.pause_reason or 'no reason specified'})")

        if days < 0:
            risk_score += 35
            factors.append(f"Contract expired {abs(days)} day(s) ago")
        elif days <= 14:
            risk_score += 25
            factors.append(f"Contract expires in {days} day(s)")
        elif days <= 30:
            risk_score += 15
            factors.append(f"Contract expires within 30 days ({days}d)")

        renewals_done = (
            db.query(SubscriptionRenewalHistory)
            .filter(SubscriptionRenewalHistory.subscription_id == sub.id)
            .count()
        )
        if renewals_done > 0:
            risk_score = max(5, risk_score - 10)
            factors.append(f"Prior renewal history ({renewals_done} renewal(s))")

        risk_score = max(0, min(100, risk_score))

        if risk_score >= 60 or sub.status == "PAUSED" or overdue_count > 0 or days < 0:
            risk = "HIGH"
            high_risk_count += 1
            action = "Urgent: Resolve overdue balance or pause friction and schedule renewal review."
        elif risk_score >= 35 or days <= 14:
            risk = "MEDIUM"
            action = "Dispatch 14-day renewal reminder and confirm renewal terms."
        else:
            risk = "LOW"
            action = "Monitor via automated 7/3/1-day renewal reminder schedule."

        if risk in {"HIGH", "MEDIUM"}:
            total_at_risk += sub.grand_total or Decimal("0.00")

        if not factors:
            factors.append(f"Approaching renewal window ({days} days remaining)")

        items.append(
            RenewalRiskItem(
                subscription_id=sub.id,
                subscription_number=sub.subscription_number,
                customer_name=sub.customer.company_name if sub.customer else "Unknown",
                expiry_date=sub.expiry_date,
                days_to_expiry=days,
                risk_score=risk_score,
                renewal_risk=risk,
                estimated_revenue_at_risk=sub.grand_total or Decimal("0.00"),
                contributing_factors=factors,
                recommended_action=action,
            )
        )

    return RenewalRiskResponse(
        high_risk_count=high_risk_count,
        total_at_risk_revenue=total_at_risk.quantize(Decimal("0.01")),
        items=items,
    )


def detect_invoice_anomalies(db: Session) -> InvoiceAnomalyResponse:
    anomalies: List[InvoiceAnomalyItem] = []
    seen_keys = set()

    customers = db.query(Customer).all()
    for cust in customers:
        invoices = (
            db.query(Invoice)
            .filter(Invoice.customer_id == cust.id, Invoice.status != "CANCELLED")
            .all()
        )

        # 1. Structural & calculation checks on every invoice
        for inv in invoices:
            if inv.discount_amount > inv.subtotal and inv.subtotal > Decimal("0.00"):
                key = (str(inv.id), "DISCOUNT_MISMATCH")
                seen_keys.add(key)
                anomalies.append(
                    InvoiceAnomalyItem(
                        invoice_id=inv.id,
                        invoice_number=inv.invoice_number,
                        customer_name=cust.company_name,
                        anomaly_type="DISCOUNT_MISMATCH",
                        severity="CRITICAL",
                        total_amount=inv.total_amount,
                        historical_average=inv.subtotal,
                        deviation_percent=100.0,
                        evidence=f"discount_amount=${inv.discount_amount} > subtotal=${inv.subtotal}",
                        reason="Discount exceeds invoice subtotal.",
                    )
                )

            if inv.subtotal > Decimal("0.00") and inv.tax_amount == Decimal("0.00"):
                key = (str(inv.id), "TAX_ANOMALY")
                if key not in seen_keys:
                    seen_keys.add(key)
                    anomalies.append(
                        InvoiceAnomalyItem(
                            invoice_id=inv.id,
                            invoice_number=inv.invoice_number,
                            customer_name=cust.company_name,
                            anomaly_type="TAX_ANOMALY",
                            severity="WARNING",
                            total_amount=inv.total_amount,
                            historical_average=inv.subtotal,
                            deviation_percent=0.0,
                            evidence=f"subtotal=${inv.subtotal}, tax_amount=$0.00",
                            reason="Zero tax applied on non-zero subtotal; verify tax exemption.",
                        )
                    )

            if inv.lines:
                line_sum = sum((ln.amount for ln in inv.lines), Decimal("0.00")).quantize(Decimal("0.01"))
                if abs(line_sum - inv.total_amount) > Decimal("0.05"):
                    key = (str(inv.id), "LINE_TOTAL_MISMATCH")
                    if key not in seen_keys:
                        seen_keys.add(key)
                        anomalies.append(
                            InvoiceAnomalyItem(
                                invoice_id=inv.id,
                                invoice_number=inv.invoice_number,
                                customer_name=cust.company_name,
                                anomaly_type="LINE_TOTAL_MISMATCH",
                                severity="CRITICAL",
                                total_amount=inv.total_amount,
                                historical_average=line_sum,
                                deviation_percent=round(
                                    float(abs(inv.total_amount - line_sum) / max(line_sum, Decimal("1.00")) * 100),
                                    1,
                                ),
                                evidence=f"sum(lines)=${line_sum} vs invoice.total_amount=${inv.total_amount}",
                                reason="Invoice line item sum does not reconcile with invoice total.",
                            )
                        )

        # 2. Historical variance spike (>= 1.8x leave-one-out peer average across finalized invoices)
        finalized_invoices = [inv for inv in invoices if inv.status in {"CONFIRMED", "PAID"}]
        if len(finalized_invoices) >= 2:
            for inv in finalized_invoices:
                peer_amounts = [other.total_amount for other in finalized_invoices if other.id != inv.id]
                if not peer_amounts:
                    continue
                peer_avg = (sum(peer_amounts, Decimal("0.00")) / Decimal(len(peer_amounts))).quantize(Decimal("0.01"))
                if peer_avg > Decimal("0.00"):
                    ratio = float(inv.total_amount / peer_avg)
                    if ratio >= 1.8:
                        key = (str(inv.id), "PRICE_SPIKE")
                        if key in seen_keys:
                            continue
                        seen_keys.add(key)
                        deviation = round((ratio - 1.0) * 100, 1)
                        anomalies.append(
                            InvoiceAnomalyItem(
                                invoice_id=inv.id,
                                invoice_number=inv.invoice_number,
                                customer_name=cust.company_name,
                                anomaly_type="PRICE_SPIKE",
                                severity="WARNING",
                                total_amount=inv.total_amount,
                                historical_average=peer_avg,
                                deviation_percent=deviation,
                                evidence=f"total=${inv.total_amount} vs peer_avg=${peer_avg}",
                                reason=f"Invoice total is {deviation}% above customer historical peer average.",
                            )
                        )

    return InvoiceAnomalyResponse(anomalies_detected=len(anomalies), items=anomalies)


def get_discount_recommendations(db: Session) -> DiscountRecommendationResponse:
    today = date.today()
    recs: List[DiscountRecommendationItem] = []

    active_discounts = (
        db.query(Discount)
        .filter(Discount.is_active.is_(True), Discount.type == "PERCENTAGE")
        .order_by(Discount.value.desc())
        .all()
    )
    top_code = active_discounts[0].code if active_discounts else "RETENTION10"
    top_pct = active_discounts[0].value if active_discounts else Decimal("10.00")

    subs = db.query(Subscription).filter(Subscription.status.in_(["ACTIVE", "PAUSED"])).all()
    for sub in subs:
        mrr = normalize_to_monthly_mrr(
            sub.grand_total or Decimal("0.00"),
            sub.plan.billing_frequency if sub.plan else "MONTHLY",
        )
        days_left = (sub.expiry_date - today).days if sub.expiry_date else 999
        if mrr >= Decimal("500.00") or days_left <= 45:
            reason = (
                f"Expiring in {days_left} days: retention incentive recommended."
                if days_left <= 45
                else "High-value recurring account: proactive multi-term renewal incentive."
            )
            recs.append(
                DiscountRecommendationItem(
                    customer_id=sub.customer_id,
                    customer_name=sub.customer.company_name if sub.customer else "Unknown",
                    current_mrr=mrr,
                    suggested_discount_code=top_code,
                    discount_percentage=top_pct,
                    reason=reason,
                )
            )

    return DiscountRecommendationResponse(recommendations=recs[:10])


def process_finance_query(db: Session, query: str) -> AssistantQueryResponse:
    q = (query or "").lower().strip()
    if not q:
        return AssistantQueryResponse(
            query=query,
            intent="EMPTY_QUERY",
            answer="Please provide a question about MRR, ARR, overdue invoices, upcoming renewals, or payments.",
            metrics=[],
            data={"engine_mode": "deterministic_sql_analytics"},
        )
    today = date.today()

    active_subs = db.query(Subscription).filter(Subscription.status == "ACTIVE").all()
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

    if any(k in q for k in ["mrr", "arr", "recurring"]) or (
        "trend" in q and not any(k in q for k in ["overdue", "unpaid", "renewal", "expir", "payment"])
    ):
        return AssistantQueryResponse(
            query=query,
            intent="CALCULATE_MRR_ARR",
            answer=(
                f"Active MRR is ${mrr:,.2f} (ARR: ${arr:,.2f}) across {len(active_subs)} active subscription(s)."
            ),
            metrics=[
                {"label": "Active MRR", "value": f"${mrr:,.2f}"},
                {"label": "Projected ARR", "value": f"${arr:,.2f}"},
                {"label": "Active Subscriptions", "value": str(len(active_subs))},
            ],
            data={"mrr": float(mrr), "arr": float(arr), "active_subscriptions": len(active_subs)},
        )

    if any(k in q for k in ["overdue", "unpaid", "late", "outstanding"]):
        confirmed = db.query(Invoice).filter(Invoice.status == "CONFIRMED").all()
        overdue = [inv for inv in confirmed if inv.due_date < today]
        total_outstanding = sum(((inv.total_amount - inv.paid_amount) for inv in confirmed), Decimal("0.00"))
        total_overdue = sum(((inv.total_amount - inv.paid_amount) for inv in overdue), Decimal("0.00"))
        return AssistantQueryResponse(
            query=query,
            intent="OUTSTANDING_AND_OVERDUE",
            answer=(
                f"There are {len(confirmed)} open confirmed invoice(s) totaling ${total_outstanding:,.2f}, "
                f"of which {len(overdue)} are overdue (${total_overdue:,.2f})."
            ),
            metrics=[
                {"label": "Confirmed Open", "value": str(len(confirmed))},
                {"label": "Open Balance", "value": f"${total_outstanding:,.2f}"},
                {"label": "Overdue Balance", "value": f"${total_overdue:,.2f}"},
            ],
            data={
                "confirmed_count": len(confirmed),
                "overdue_count": len(overdue),
                "outstanding_amount": float(total_outstanding),
                "overdue_amount": float(total_overdue),
            },
        )

    if any(k in q for k in ["renewal", "expir", "churn"]):
        window_end = today + relativedelta(days=30)
        upcoming = (
            db.query(Subscription)
            .filter(
                Subscription.status.in_(["ACTIVE", "PAUSED", "CONFIRMED"]),
                Subscription.expiry_date >= today,
                Subscription.expiry_date <= window_end,
            )
            .all()
        )
        renewal_val = sum(((s.grand_total or Decimal("0.00")) for s in upcoming), Decimal("0.00"))
        return AssistantQueryResponse(
            query=query,
            intent="UPCOMING_RENEWALS",
            answer=(
                f"{len(upcoming)} subscription(s) expire within the next 30 days, representing ${renewal_val:,.2f} in contract value."
            ),
            metrics=[
                {"label": "Renewals (30d)", "value": str(len(upcoming))},
                {"label": "Contract Value", "value": f"${renewal_val:,.2f}"},
            ],
            data={"upcoming_count": len(upcoming), "contract_value": float(renewal_val)},
        )

    if any(k in q for k in ["payment", "collected", "settlement", "revenue"]):
        total_rev = Decimal(
            db.query(func.coalesce(func.sum(Payment.amount), 0))
            .filter(Payment.status == "COMPLETED")
            .scalar()
            or 0
        ).quantize(Decimal("0.01"))
        payment_count = db.query(Payment).filter(Payment.status == "COMPLETED").count()
        return AssistantQueryResponse(
            query=query,
            intent="PAYMENT_SUMMARY",
            answer=f"Total collected payments: ${total_rev:,.2f} across {payment_count} completed transaction(s).",
            metrics=[
                {"label": "Total Collected", "value": f"${total_rev:,.2f}"},
                {"label": "Completed Payments", "value": str(payment_count)},
            ],
            data={
                "total_revenue": float(total_rev),
                "payment_count": payment_count,
                "engine_mode": "deterministic_sql_analytics",
            },
        )

    if any(k in q for k in ["discount", "tax"]):
        active_discounts = db.query(Discount).filter(Discount.is_active.is_(True)).count()
        active_taxes = db.query(Tax).filter(Tax.is_active.is_(True)).count()
        return AssistantQueryResponse(
            query=query,
            intent="TAX_DISCOUNT_SUMMARY",
            answer=f"Configuration holds {active_taxes} active tax rule(s) and {active_discounts} active discount code(s).",
            metrics=[
                {"label": "Active Taxes", "value": str(active_taxes)},
                {"label": "Active Discounts", "value": str(active_discounts)},
            ],
            data={"active_taxes": active_taxes, "active_discounts": active_discounts},
        )

    if any(k in q for k in ["customer", "client", "top"]):
        active_customers = db.query(Customer).filter(Customer.is_active.is_(True)).count()
        top_rows = (
            db.query(Customer.company_name, func.coalesce(func.sum(Invoice.total_amount), 0).label("billed"))
            .outerjoin(
                Invoice,
                (Invoice.customer_id == Customer.id) & (Invoice.status.in_(["CONFIRMED", "PAID"])),
            )
            .group_by(Customer.id)
            .order_by(func.coalesce(func.sum(Invoice.total_amount), 0).desc())
            .limit(3)
            .all()
        )
        top_desc = ", ".join(f"{name} (${Decimal(amt):,.2f})" for name, amt in top_rows) or "No billed customers yet"
        return AssistantQueryResponse(
            query=query,
            intent="CUSTOMER_REVENUE",
            answer=f"SUBSENSE manages {active_customers} active customer(s). Top billed accounts: {top_desc}.",
            metrics=[
                {"label": "Active Customers", "value": str(active_customers)},
                {"label": "Active MRR", "value": f"${mrr:,.2f}"},
            ],
            data={"customer_count": active_customers},
        )

    if any(k in q for k in ["subscription", "count", "status"]):
        all_subs = db.query(Subscription).all()
        counts: Dict[str, int] = {}
        for s in all_subs:
            counts[s.status] = counts.get(s.status, 0) + 1
        summary = ", ".join(f"{k}: {v}" for k, v in sorted(counts.items())) or "None"
        return AssistantQueryResponse(
            query=query,
            intent="SUBSCRIPTION_COUNTS",
            answer=f"Total subscriptions: {len(all_subs)} ({summary}).",
            metrics=[{"label": k, "value": str(v)} for k, v in sorted(counts.items())] or [{"label": "Total", "value": "0"}],
            data={"total_subscriptions": len(all_subs), "by_status": counts},
        )

    total_customers = db.query(Customer).filter(Customer.is_active.is_(True)).count()
    total_collected = Decimal(
        db.query(func.coalesce(func.sum(Payment.amount), 0))
        .filter(Payment.status == "COMPLETED")
        .scalar()
        or 0
    ).quantize(Decimal("0.01"))
    return AssistantQueryResponse(
        query=query,
        intent="GENERAL_STATUS",
        answer=(
            f"SUBSENSE live summary: {len(active_subs)} active subscription(s), MRR ${mrr:,.2f}, "
            f"ARR ${arr:,.2f}, {total_customers} active customer(s), and ${total_collected:,.2f} collected."
        ),
        metrics=[
            {"label": "Active MRR", "value": f"${mrr:,.2f}"},
            {"label": "Active Subs", "value": str(len(active_subs))},
            {"label": "Collected", "value": f"${total_collected:,.2f}"},
        ],
        data={
            "active_subscriptions": len(active_subs),
            "mrr": float(mrr),
            "arr": float(arr),
            "active_customers": total_customers,
            "total_collected": float(total_collected),
        },
    )
