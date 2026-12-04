# SUBSENSE Production Deployment, PostgreSQL, SMTP & Gateway Operations Guide

## 1. Environment Configuration (Never Commit Real Secrets)
- Backend template: [`backend/.env.example`](../backend/.env.example)
- Frontend template: [`frontend/.env.example`](../frontend/.env.example)

Production startup fails fast in [`backend/app/core/config.py`](../backend/app/core/config.py) if:
- `ENVIRONMENT=production` uses a known placeholder `SECRET_KEY` or fewer than 32 characters.
- `DEBUG=true` while `ENVIRONMENT=production`.
- `PAYMENT_PROVIDER=razorpay` without `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET`.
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

## 4. Razorpay Payment Gateway & Webhook Setup (plus Optional Stripe / DEMO Modes)
SUBSENSE routes payments through [`backend/app/services/payment_gateway/`](../backend/app/services/payment_gateway/) with explicit mode separation:
- `PAYMENT_PROVIDER=demo` (dev default): simulated internal settlement ledger (`POST /api/v1/payments`, `POST /api/v1/invoices/{id}/payments`). Automatically blocked in `ENVIRONMENT=production`.
- `PAYMENT_PROVIDER=razorpay`: integrates with Razorpay Test/Live Orders API and Standard Checkout (`checkout.razorpay.com/v1/checkout.js`) in INR (`RAZORPAY_CURRENCY=INR`):
  - `POST /api/v1/payments/razorpay/order`: authenticates user, enforces `CUSTOMER` invoice ownership, computes outstanding INR balance server-side in paise (`amount * 100`), prevents duplicate open orders, and stores a `PENDING` payment record linked by `provider_order_id`.
  - `POST /api/v1/payments/razorpay/verify`: verifies `HMAC-SHA256(razorpay_order_id + "|" + razorpay_payment_id, RAZORPAY_KEY_SECRET)`, queries Razorpay Payment API server-side for `captured` state + INR currency + exact amount, and atomically marks the invoice `PAID`.
  - `POST /api/v1/payments/webhooks/razorpay`: verifies raw payload bytes against `X-Razorpay-Signature` using `RAZORPAY_WEBHOOK_SECRET`, deduplicates events in `webhook_events`, and reconciles `payment.captured`, `order.paid`, and `payment.failed` (including out-of-order arrivals).
  - Security: `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET` stay strictly backend-only; only public `RAZORPAY_KEY_ID` is returned to authenticated Checkout callers. Failed Razorpay payments never silently fall back to `DEMO`.
- Optional `PAYMENT_PROVIDER=stripe`: keeps `/api/v1/payments/checkout-session`, `/api/v1/payments/verify`, and `/api/v1/payments/webhooks/stripe` operational.
- Card numbers (PAN/CVV) are never transmitted to or stored by SUBSENSE.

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
