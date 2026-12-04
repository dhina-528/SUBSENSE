import logging
from contextlib import asynccontextmanager
from fastapi import Depends, FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import get_password_hash
from app.db.database import Base, SessionLocal, engine, get_db
from app.routers.auth import router as auth_router
from app.routers.customers import router as customers_router
from app.routers.dashboard import router as dashboard_router
from app.routers.intelligence import router as intelligence_router
from app.routers.invoices import router as invoices_router
from app.routers.notifications import router as notifications_router
from app.routers.payments import router as payments_router
from app.routers.plans import router as plans_router
from app.routers.products import router as products_router
from app.routers.quotations import router as quotations_router
from app.routers.renewals import router as renewals_router
from app.routers.subscriptions import router as subscriptions_router
from app.routers.taxes_discounts import discounts_router, taxes_router

# Ensure all SQLAlchemy models are registered
from app.db import base  # noqa: F401
from app.models.user import User

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("subsense")


def init_db():
    """Create all database tables and seed default administrator if needed."""
    Base.metadata.create_all(bind=engine)
    logger.info("Database tables initialized successfully.")

    db: Session = SessionLocal()
    try:
        admin_email = settings.ADMIN_DEFAULT_EMAIL.lower()
        existing_admin = db.query(User).filter(User.email == admin_email).first()
        if not existing_admin:
            admin_user = User(
                email=admin_email,
                password_hash=get_password_hash(settings.ADMIN_DEFAULT_PASSWORD),
                name=settings.ADMIN_DEFAULT_NAME,
                role="ADMIN",
                is_active=True,
            )
            db.add(admin_user)
            db.commit()
            logger.info("Default admin user created: %s", admin_email)
    except Exception as exc:
        logger.error("Error seeding default admin: %s", exc)
        db.rollback()
    finally:
        db.close()


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    yield
    logger.info("SUBSENSE API shutdown complete.")


app = FastAPI(
    title="SUBSENSE API",
    description="FastAPI backend for the SUBSENSE B2B subscription management and revenue intelligence platform.",
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount API Routers
app.include_router(auth_router, prefix=settings.API_V1_STR)
app.include_router(customers_router, prefix=settings.API_V1_STR)
app.include_router(products_router, prefix=settings.API_V1_STR)
app.include_router(plans_router, prefix=settings.API_V1_STR)
app.include_router(taxes_router, prefix=settings.API_V1_STR)
app.include_router(discounts_router, prefix=settings.API_V1_STR)
app.include_router(quotations_router, prefix=settings.API_V1_STR)
app.include_router(subscriptions_router, prefix=settings.API_V1_STR)
app.include_router(invoices_router, prefix=settings.API_V1_STR)
app.include_router(payments_router, prefix=settings.API_V1_STR)
app.include_router(renewals_router, prefix=settings.API_V1_STR)
app.include_router(dashboard_router, prefix=settings.API_V1_STR)
app.include_router(intelligence_router, prefix=settings.API_V1_STR)
app.include_router(notifications_router, prefix=settings.API_V1_STR)


@app.get("/", tags=["Health"])
def root() -> dict:
    return {
        "app": settings.APP_NAME,
        "status": "operational",
        "environment": settings.ENVIRONMENT,
        "api_prefix": settings.API_V1_STR,
        "docs": "/docs",
    }


@app.get("/health", tags=["Health"])
def health_check(db: Session = Depends(get_db)) -> dict:
    try:
        db.execute(text("SELECT 1"))
    except Exception as exc:
        logger.error("Health check database connectivity error: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database connectivity check failed",
        )
    return {
        "status": "healthy",
        "database": "connected",
        "app": settings.APP_NAME,
        "environment": settings.ENVIRONMENT,
    }
