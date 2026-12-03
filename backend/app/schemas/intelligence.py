import uuid
from datetime import date
from decimal import Decimal
from typing import Any, Dict, List, Optional
from pydantic import BaseModel


class HealthScoreItem(BaseModel):
    subscription_id: uuid.UUID
    subscription_number: str
    customer_name: str
    health_score: int  # 0 to 100
    health_category: str = "HEALTHY"  # HEALTHY, WATCH, AT_RISK
    status: str
    risk_level: str  # LOW, MEDIUM, HIGH
    trend: str = "STABLE"  # INCREASING, STABLE, DECREASING
    mrr: Decimal = Decimal("0.00")
    score_components: Dict[str, int] = {}
    factors: List[str]
    explanation: str = ""


class HealthScoreResponse(BaseModel):
    items: List[HealthScoreItem]
    average_score: float
    scoring_method: str = "deterministic_heuristic"


class RenewalRiskItem(BaseModel):
    subscription_id: uuid.UUID
    subscription_number: str
    customer_name: str
    expiry_date: date
    days_to_expiry: int
    risk_score: int = 0
    renewal_risk: str  # HIGH, MEDIUM, LOW
    estimated_revenue_at_risk: Decimal
    contributing_factors: List[str] = []
    recommended_action: str


class RenewalRiskResponse(BaseModel):
    high_risk_count: int
    total_at_risk_revenue: Decimal
    scoring_method: str = "deterministic_heuristic"
    items: List[RenewalRiskItem]


class InvoiceAnomalyItem(BaseModel):
    invoice_id: uuid.UUID
    invoice_number: str
    customer_name: str
    anomaly_type: str = "PRICE_SPIKE"
    severity: str = "WARNING"  # CRITICAL, WARNING, INFO
    total_amount: Decimal
    historical_average: Decimal
    deviation_percent: float
    evidence: str = ""
    reason: str


class InvoiceAnomalyResponse(BaseModel):
    anomalies_detected: int
    items: List[InvoiceAnomalyItem]


class DiscountRecommendationItem(BaseModel):
    customer_id: uuid.UUID
    customer_name: str
    current_mrr: Decimal
    suggested_discount_code: str
    discount_percentage: Decimal
    reason: str


class DiscountRecommendationResponse(BaseModel):
    recommendations: List[DiscountRecommendationItem]


class AssistantQueryRequest(BaseModel):
    query: str


class AssistantQueryResponse(BaseModel):
    query: str
    intent: str
    answer: str
    metrics: List[Dict[str, str]] = []
    data: Optional[Dict[str, Any]] = None
