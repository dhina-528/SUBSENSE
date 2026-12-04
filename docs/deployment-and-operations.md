# SUBSENSE Production Deployment, PostgreSQL, SMTP & Gateway Operations Guide

## 1. Environment Configuration (Never Commit Real Secrets)
- Backend template: [`backend/.env.example`](../backend/.env.example)
- Frontend template: [`frontend/.env.example`](../frontend/.env.example)

Production startup fails fast in [`backend/app/core/config.py`](../backend/app/core/config.py) if:
- `ENVIRONMENT=production` uses a known placeholder `SECRET_KEY` or fewer than 32 characters.
- `DEBUG=true` while `ENVIRONMENT=production`.
- `PAYMENT_PROVIDER=stripe` without both `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`.

## 2. PostgreSQL Setup & Migrations
`DATABASE_URL` supports PostgreSQL (`postgresql://user:pass@host:5432/dbname`) with automatic connection pooling (`DB_POOL_SIZE`, `DB_MAX_OVERFLOW`, `DB_POOL_TIMEOUT`, `DB_POOL_RECYCLE`, `pool_pre_ping=True`) and `postgres://` URL normalization. SQLite remains active for local dev when `DATABASE_URL=sqlite:///./subsense_local.db`.

Run migrations:
```bash
cd backend
alembic upgrade head
```

### Backup & Restore Procedure
Backup (custom compressed archive):
```bash
pg_dump --format=custom --no-owner --file=subsense_backup_$(date +%Y%m%d_%H%M%S).dump "$DATABASE_URL"
```

Restore:
```bash
pg_restore --clean --if-exists --no-owner --dbname="$DATABASE_URL" subsense_backup_YYYYMMDD_HHMMSS.dump
```

## 3. SMTP Email Delivery Setup
Set the following environment variables in production to enable transactional emails via Python `smtplib` (`EMAIL_ENABLED=true`):
- `SMTP_HOST` (e.g. `smtp.sendgrid.net`, `email-smtp.us-east-1.amazonaws.com`)
- `SMTP_PORT` (`587` for STARTTLS with `SMTP_USE_TLS=true`, or `465` for `SMTP_USE_SSL=true`)
- `SMTP_USERNAME` & `SMTP_PASSWORD`
- `SMTP_FROM_EMAIL` & `SMTP_FROM_NAME`
- `FRONTEND_URL` (base URL used in password-reset & invoice links)

Admin readiness endpoint: `GET /api/v1/notifications/email-status` (never exposes `SMTP_PASSWORD`).

## 4. Stripe Payment Gateway & Webhook Setup
SUBSENSE routes payments through [`backend/app/services/payment_gateway/`](../backend/app/services/payment_gateway/):
- `POST /api/v1/payments/checkout-session`: creates a Stripe Checkout Session (or simulated dev session in local development).
- `POST /api/v1/payments/verify`: server-side payment status verification & idempotent settlement.
- `POST /api/v1/payments/webhooks/stripe`: validates the `Stripe-Signature` HMAC-SHA256 header (`STRIPE_WEBHOOK_SECRET`) with a 300s timestamp window and deduplicates event IDs in `webhook_events`.
- Card numbers (PAN/CVV) are never transmitted to or stored by SUBSENSE.
- Direct simulated payments are blocked in `ENVIRONMENT=production`.

## 5. Docker Compose Production Stack
```bash
docker compose up -d --build
```
Place Nginx (`deploy/nginx.conf.example`) or a managed load balancer in front of ports `3000` and `8000` for HTTPS TLS 1.2+ termination and set `CORS_ORIGINS` strictly to your frontend HTTPS origin(s).

## 6. Health Checks, Logging & Rollback
- **Health endpoint:** `GET /health` verifies PostgreSQL connectivity (`SELECT 1`) and returns sanitized `503` details on failure while logging full errors server-side.
- **Database schema rollback:**
  ```bash
  cd backend
  alembic downgrade -1
  ```
- **Application rollback:** Redeploy the previous container tag/Git release (`git checkout <previous-tag>`) after running `alembic downgrade` if schema changes need reverting.
