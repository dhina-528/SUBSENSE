from datetime import datetime
from decimal import Decimal
from typing import List, Optional
from pydantic import BaseModel


class ActivityItem(BaseModel):
    id: str
    type: str  # SUBSCRIPTION, INVOICE, PAYMENT, AUDIT
    title: str
    description: str
    timestamp: datetime
    amount: Optional[Decimal] = None
    status: Optional[str] = None


class RevenueSeriesPoint(BaseModel):
    label: str
    mrr: Decimal
    collected: Decimal


class SubscriptionSeriesPoint(BaseModel):
    label: str
    active: int
    new_subs: int
    churned: int


class ProductBreakdownItem(BaseModel):
    product_id: str
    name: str
    product_type: str
    amount: Decimal
    share_percent: float


class DashboardOverviewResponse(BaseModel):
    period: str = "year"
    active_subscriptions: int
    paused_subscriptions: int = 0
    total_subscriptions: int = 0
    total_revenue: Decimal
    invoiced_revenue: Decimal = Decimal("0.00")
    outstanding_amount: Decimal
    overdue_invoices_count: int
    overdue_invoices_amount: Decimal
    mrr: Decimal
    arr: Decimal
    paid_invoices_count: int
    confirmed_invoices_count: int = 0
    draft_invoices_count: int
    total_customers: int
    revenue_series: List[RevenueSeriesPoint] = []
    subscription_series: List[SubscriptionSeriesPoint] = []
    product_breakdown: List[ProductBreakdownItem] = []
    recent_activity: List[ActivityItem] = []


class AnalyticsResponse(BaseModel):
    period: str = "year"
    mrr: Decimal
    arr: Decimal
    arpa: Decimal
    ltv_estimate: Decimal
    collection_rate_percent: float
    active_customers: int
    active_subscriptions: int
    revenue_series: List[RevenueSeriesPoint] = []
    subscription_series: List[SubscriptionSeriesPoint] = []
    product_breakdown: List[ProductBreakdownItem] = []
