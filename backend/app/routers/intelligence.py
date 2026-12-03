from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from app.core.dependencies import require_roles
from app.db.database import get_db
from app.models.user import User
from app.schemas.intelligence import (
    AssistantQueryRequest,
    AssistantQueryResponse,
    DiscountRecommendationResponse,
    HealthScoreResponse,
    InvoiceAnomalyResponse,
    RenewalRiskResponse,
)
from app.services.intelligence_service import (
    calculate_health_scores,
    detect_invoice_anomalies,
    detect_renewal_risks,
    get_discount_recommendations,
    process_finance_query,
)

router = APIRouter(prefix="/intelligence", tags=["Revenue Intelligence"])


@router.get("/health-score", response_model=HealthScoreResponse)
def get_health_scores(
    current_user: User = Depends(require_roles("ADMIN", "STAFF")),
    db: Session = Depends(get_db),
):
    return calculate_health_scores(db)


@router.get("/renewal-risk", response_model=RenewalRiskResponse)
def get_renewal_risks(
    current_user: User = Depends(require_roles("ADMIN", "STAFF")),
    db: Session = Depends(get_db),
):
    return detect_renewal_risks(db)


@router.get("/invoice-anomalies", response_model=InvoiceAnomalyResponse)
def get_invoice_anomalies(
    current_user: User = Depends(require_roles("ADMIN", "STAFF")),
    db: Session = Depends(get_db),
):
    return detect_invoice_anomalies(db)


@router.get("/discount-recommendations", response_model=DiscountRecommendationResponse)
def get_smart_discounts(
    current_user: User = Depends(require_roles("ADMIN", "STAFF")),
    db: Session = Depends(get_db),
):
    return get_discount_recommendations(db)


@router.post("/assistant", response_model=AssistantQueryResponse)
def query_finance_assistant(
    data: AssistantQueryRequest,
    current_user: User = Depends(require_roles("ADMIN", "STAFF")),
    db: Session = Depends(get_db),
):
    return process_finance_query(db, data.query)
