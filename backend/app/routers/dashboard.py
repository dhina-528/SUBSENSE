from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from app.core.dependencies import get_current_user, get_customer_for_user, require_roles
from app.db.database import get_db
from app.models.invoice import Invoice
from app.models.payment import Payment
from app.models.subscription import Subscription
from app.models.user import User
from app.schemas.dashboard import AnalyticsResponse, DashboardOverviewResponse
from app.services.dashboard_service import get_analytics_summary, get_dashboard_overview

router = APIRouter(prefix="/dashboard", tags=["Dashboard & Analytics"])


@router.get("/overview", response_model=DashboardOverviewResponse)
def dashboard_overview(
    period: str = Query(default="year", pattern="^(30d|quarter|year|all)$"),
    current_user: User = Depends(require_roles("ADMIN", "STAFF")),
    db: Session = Depends(get_db),
):
    return get_dashboard_overview(db, period=period)


@router.get("/analytics", response_model=AnalyticsResponse)
def dashboard_analytics(
    period: str = Query(default="year", pattern="^(30d|quarter|year|all)$"),
    current_user: User = Depends(require_roles("ADMIN", "STAFF")),
    db: Session = Depends(get_db),
):
    return get_analytics_summary(db, period=period)


@router.get("/portal")
def customer_portal_summary(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Self-service portal summary scoped strictly to the authenticated customer."""
    own_customer = get_customer_for_user(current_user, db)
    if not own_customer:
        return {
            "customer": None,
            "active_subscriptions": 0,
            "open_invoices": 0,
            "outstanding_balance": 0.0,
            "total_paid": 0.0,
        }

    subs = db.query(Subscription).filter(Subscription.customer_id == own_customer.id).all()
    invoices = db.query(Invoice).filter(Invoice.customer_id == own_customer.id).all()
    open_invs = [inv for inv in invoices if inv.status == "CONFIRMED"]
    outstanding = sum((float(inv.total_amount - inv.paid_amount) for inv in open_invs), 0.0)
    paid = sum((float(inv.paid_amount) for inv in invoices), 0.0)

    return {
        "customer": {
            "id": str(own_customer.id),
            "company_name": own_customer.company_name,
            "contact_name": own_customer.contact_name,
            "email": own_customer.email,
        },
        "active_subscriptions": sum(1 for s in subs if s.status == "ACTIVE"),
        "open_invoices": len(open_invs),
        "outstanding_balance": round(outstanding, 2),
        "total_paid": round(paid, 2),
    }
