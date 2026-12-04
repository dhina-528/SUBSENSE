<div align="center">

<img src="frontend/public/logo/subsense-logo.png" alt="SUBSENSE Logo" width="320" />

# SUBSENSE

### *Turn Every Subscription Into Intelligent Revenue.*

**Enterprise B2B Subscription Management, Recurring Billing & Deterministic Revenue Intelligence**

<br />

[![Next.js](https://img.shields.io/badge/Next.js-15.5-352C29?style=for-the-badge&logo=next.js&logoColor=F5F1ED)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19.1-541415?style=for-the-badge&logo=react&logoColor=F5F1ED)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-352C29?style=for-the-badge&logo=typescript&logoColor=F5F1ED)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-D93645?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![FastAPI](https://img.shields.io/badge/FastAPI-Backend-352C29?style=for-the-badge&logo=fastapi&logoColor=F5F1ED)](https://fastapi.tiangolo.com/)
[![Python](https://img.shields.io/badge/Python-3.13-541415?style=for-the-badge&logo=python&logoColor=F5F1ED)](https://www.python.org/)
[![SQLAlchemy](https://img.shields.io/badge/SQLAlchemy_2.0_+_Alembic-352C29?style=for-the-badge)](https://www.sqlalchemy.org/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL_16-Target-541415?style=for-the-badge&logo=postgresql&logoColor=F5F1ED)](https://www.postgresql.org/)

<br />

[Product Story](#1-product-story) ·
[Platform Overview](#2-visual-platform-overview) ·
[Architecture](#3-architecture-and-tech-stack) ·
[Route Atlas](#4-application-route-atlas) ·
[Quick Start](#5-quick-start-windows-powershell) ·
[Testing](#6-testing-and-verification) ·
[Security](#7-security-and-production-readiness) ·
[Roadmap](#8-engineering-roadmap) ·
[Docs](#9-engineering-documentation)

<br />

<sub>Built by <strong>Team SENTINELS</strong> · KGiSL Institute of Technology · Academic Year 2026–2027</sub>

</div>

---

## 1. Product Story

B2B subscription businesses—including **SaaS providers**, **IT Managed Service Providers (MSPs)**, **cloud agencies**, and **growing SMEs**—often outgrow spreadsheets long before they adopt enterprise ERP suites. Without a unified recurring-revenue system, finance and operations teams lose visibility into contract renewals, generate duplicate or mispriced invoices, reconcile payments manually, and miss early churn signals.

**SUBSENSE** unifies the complete B2B subscription lifecycle in a single full-stack platform: from customer onboarding and multi-line quotations to automated recurring billing, dual-mode payment settlement, role-governed portals, and deterministic revenue intelligence.

| The Recurring-Revenue Bottleneck | The SUBSENSE Operating Model |
| :--- | :--- |
| Fragmented customer, plan, and pricing spreadsheets | Unified **18-route** Next.js workspace backed by **72 OpenAPI paths** across **14 FastAPI routers** |
| Missed contract renewals and manual follow-ups | Automated **7 / 3 / 1-day** renewal reminder scheduling and early-renewal workflows |
| Duplicate billing runs and manual tax/discount math | Idempotent cycle billing engine with compound regional taxes and validated promotional rules |
| Disconnected receivable ledgers and unverified callbacks | Dual-mode gateway (**Razorpay** INR Checkout + HMAC webhooks and explicit **DEMO** simulation mode) |
| Zero forward-looking churn or anomaly visibility | Deterministic **Health Score**, **Renewal Risk Radar**, **Invoice Anomalies**, and **Finance Assistant** |

<details>
<summary><strong>Editorial Brand Palette Reference</strong></summary>

| Swatch | Token | Hex | Role in Interface |
| :---: | :--- | :---: | :--- |
| ![#352C29](https://img.shields.io/badge/-%23352C29-352C29?style=flat-square) | **Dark Espresso** | `#352C29` | Primary dark surfaces, headings, high-contrast typography |
| ![#541415](https://img.shields.io/badge/-%23541415-541415?style=flat-square) | **Deep Burgundy** | `#541415` | Active navigation states and executive highlights |
| ![#D93645](https://img.shields.io/badge/-%23D93645-D93645?style=flat-square) | **Crimson Red** | `#D93645` | Primary action triggers, revenue curves, high-risk indicators |
| ![#9D9695](https://img.shields.io/badge/-%239D9695-9D9695?style=flat-square) | **Warm Stone Grey** | `#9D9695` | Secondary captions, metadata labels, axis ticks |
| ![#E8DAD5](https://img.shields.io/badge/-%23E8DAD5-E8DAD5?style=flat-square) | **Soft Blush** | `#E8DAD5` | Editorial card borders and subtle dividers |
| ![#F5F1ED](https://img.shields.io/badge/-%23F5F1ED-F5F1ED?style=flat-square) | **Warm Ivory** | `#F5F1ED` | Primary workspace canvas |

</details>

---

## 2. Visual Platform Overview

### A. Subscription Operations

| Capability | Summary | Access |
| :--- | :--- | :--- |
| **Executive Dashboard & Portal** | Period-filtered KPIs (`30d`, `quarter`, `year`, `all`), MRR and subscription growth charts, product revenue breakdown, CSV export, and customer self-service `/dashboard/portal`. | `ADMIN`, `STAFF`, `CUSTOMER` (scoped) |
| **Customer Directory** | B2B customer CRUD, search, active/inactive filtering, Admin-only activation/deactivation, and signed single-use portal invitations (`POST /customers/{id}/invite`). | `ADMIN`, `STAFF` |
| **Products & Variants** | `SOFTWARE`, `SERVICE`, and `CONSUMABLE` catalog with nested variant SKUs; `CUSTOMER` responses omit internal `cost_price` and `notes`. | `ADMIN`, `STAFF`, `CUSTOMER` (public view) |
| **Subscription Plans** | `DAILY`, `WEEKLY`, `MONTHLY`, and `YEARLY` billing frequencies with minimum quantity, pause, auto-close, and early-renewal policy controls. | `ADMIN`, `STAFF`, `CUSTOMER` (read) |
| **Quotations** | Multi-line commercial proposal builder with live tax/discount totals, `Send`, `Reject`, and one-click `Convert` to Subscription. | `ADMIN`, `STAFF` |
| **Subscriptions Ledger** | Contract lifecycle management (`DRAFT` → `QUOTATION` → `CONFIRMED` → `ACTIVE` / `PAUSED` → `CLOSED`), early renewal, and status audit history. | `ADMIN`, `STAFF`, `CUSTOMER` (own) |

### B. Finance & Billing

| Capability | Summary | Access |
| :--- | :--- | :--- |
| **Invoices & Billing Runs** | Draft invoice creation, idempotent `/invoices/generate-billing-run`, draft confirmation/cancellation, line-item inspection, and CSV receipt export. | `ADMIN`, `STAFF`, `CUSTOMER` (own) |
| **Payments Ledger** | Unified settlement ledger supporting invoice reconciliation, over-settlement guards, and PostgreSQL row locking (`with_for_update`). | `ADMIN`, `STAFF`, `CUSTOMER` (own) |
| **Razorpay Gateway** | Explicit `PAYMENT_PROVIDER=razorpay` INR Orders API, Checkout HMAC-SHA256 verification, and `X-Razorpay-Signature` webhooks with event deduplication; strictly isolated from `DEMO` mode. | `ADMIN`, `STAFF`, `CUSTOMER` (own) |
| **Discounts** | `FIXED` and `PERCENTAGE` promotional rules (`ADMIN`-managed CRUD); enumeration restricted to `ADMIN`/`STAFF`, with `/discounts/validate/{code}` for checkout. | `ADMIN` (write), `STAFF` (list), `CUSTOMER` (validate) |
| **Taxes** | Regional simple and compound tax rules with invoice calculation preview. | `ADMIN` (write), All (read) |
| **Renewal Notifications** | Upcoming renewal horizon, duplicate-safe 7/3/1-day reminder generation, and configurable SMTP email dispatch (`email_service.py`). | `ADMIN`, `STAFF` |

### C. Revenue Intelligence

| Capability | Summary | Access |
| :--- | :--- | :--- |
| **AI Finance Assistant** | Deterministic natural-language query engine (`POST /intelligence/assistant`) for MRR/ARR, overdue balances, renewals, customer billing, and retention discount suggestions. | `ADMIN`, `STAFF` |
| **Renewal Risk Radar** | Scores expiring and already-expired `ACTIVE`/`PAUSED` subscriptions (`0–100`), surfaces risk factors, estimates revenue at risk, and triggers reminders or renewals. | `ADMIN`, `STAFF` |
| **Subscription Health Score** | Composite `0–100` scoreboard (`HEALTHY`, `WATCH`, `AT_RISK`) factoring payment reliability, overdue invoices, renewal tenure, and lifecycle state. | `ADMIN`, `STAFF` |
| **Invoice Anomaly Detection** | Flags structural mismatches (`DISCOUNT_MISMATCH`, `TAX_ANOMALY`, `LINE_TOTAL_MISMATCH`) and leave-one-out finalized-invoice `PRICE_SPIKE` variance. | `ADMIN`, `STAFF` |

### Product Screenshots (Pending Live Capture)

> Genuine live-UI screenshots have not been captured into the repository yet. (Files currently in `frontend/public/images/` are UI design reference artwork, not live application captures.)

To add verified screenshots later:
1. Run the application locally via [Section 5](#5-quick-start-windows-powershell) and capture screenshots of `/dashboard`, `/subscriptions`, `/invoices`, and `/intelligence/renewal-risk`.
2. Save PNG captures under `docs/screenshots/` (for example, `docs/screenshots/dashboard.png`).
3. Embed them here using relative Markdown image syntax (`![SUBSENSE Dashboard](<relative-path-to-png>)`).

---

## 3. Architecture and Tech Stack

### Technology Stack Breakdown

#### Frontend (`frontend/package.json`)
| Technology | Version | Role in SUBSENSE |
| :--- | :---: | :--- |
| **Next.js (App Router + Turbopack)** | `15.5.28` | Multi-route React framework, static/client rendering across 18 application routes, fast dev builds |
| **React & React DOM** | `19.1.0` | Component UI architecture, context-driven auth/RBAC state (`AuthContext`), interactive forms and modals |
| **TypeScript** | `^5` | End-to-end static type safety across API DTOs, domain models, mappers, and UI components |
| **Tailwind CSS & `@tailwindcss/postcss`** | `^4` | Editorial design system (`#352C29`, `#541415`, `#D93645`, `#F5F1ED`), responsive layouts, utility styling |
| **Recharts** | `^3.10.1` | Interactive MRR, revenue collection, subscription growth, and analytics visualizations |
| **Lucide React** | `^1.66.0` | Consistent vector iconography across navigation, KPI cards, and status indicators |
| **clsx & tailwind-merge** | `^2.1.1` / `^3.7.0` | Deterministic conditional class composition for reusable UI primitives |
| **ESLint & `eslint-config-next`** | `^9` / `15.5.28` | Static linting and Next.js best-practice enforcement |

#### Backend, Security & Persistence (`backend/requirements.txt`)
| Technology | Version | Role in SUBSENSE |
| :--- | :---: | :--- |
| **Python** | `3.11+` *(verified `3.13`)* | Core backend runtime |
| **FastAPI** | `>=0.115.0` | High-performance REST API framework powering 72 OpenAPI paths across 14 routers |
| **Uvicorn** | `>=0.32.0` | ASGI server for local development and production container runtime |
| **Pydantic & Pydantic Settings** | `>=2.9.0` / `>=2.5.0` | Request/response schema validation, environment configuration, and production startup guardrails |
| **SQLAlchemy** | `>=2.0.35` | Relational ORM, transaction management, and PostgreSQL row locking (`with_for_update`) |
| **Alembic** | `>=1.13.3` | Versioned database schema migrations (`a97e8bba47b1` → `d1e5f3b28c41`) |
| **SQLite / PostgreSQL 16 (`psycopg` & `psycopg2-binary`)** | `>=3.2.0` / `>=2.9.9` | Zero-config SQLite for local dev/testing; pooled PostgreSQL 16 for production deployments |
| **PyJWT & `bcrypt` / `passlib[bcrypt]`** | `>=2.9.0` / `>=4.2.0` | Signed access, refresh, reset, and invite JWTs (`jti` + `token_version`) and salted password hashing |
| **`python-dateutil` & `email-validator`** | `>=2.9.0` / `>=2.2.0` | Billing cycle date arithmetic (daily/weekly/monthly/yearly) and strict email validation |
| **`pytest` & `httpx`** | `>=8.3.3` / `>=0.27.2` | Isolated automated API, RBAC, billing, webhook, and intelligence regression test suite |

#### Gateways, Email & Deployment Infrastructure
| Technology | Role in SUBSENSE |
| :--- | :--- |
| **Razorpay Gateway (`RazorpayPaymentProvider`)** | INR Orders API, Checkout HMAC-SHA256 verification, and `X-Razorpay-Signature` webhooks with event deduplication |
| **Demo Mode & Optional Stripe Adapter** | Explicit `PAYMENT_PROVIDER=demo` local simulation (blocked in production) + optional Stripe checkout/webhook adapter |
| **Python `smtplib` (STARTTLS / SSL)** | Configurable SMTP delivery for password resets, customer portal invitations, invoice receipts, and renewal reminders |
| **Docker Compose & Nginx** | Multi-container orchestration (`docker-compose.yml`) and TLS reverse-proxy template (`deploy/nginx.conf.example`) |

### System Request & Persistence Architecture

```mermaid
flowchart LR
    subgraph Client ["Frontend (Next.js 15.5 + React 19)"]
        UI["18 App Router Pages"] --> AuthGuard["RequireAuth + AuthContext"]
        AuthGuard --> ApiClient["lib/api.ts (JWT + Refresh)"]
    end

    subgraph API ["Backend (FastAPI — 72 OpenAPI Paths)"]
        Main["main.py + CORS + /health"]
        Main --> Routers["14 Routers under /api/v1"]
        Routers --> Security["dependencies.py + rate_limit.py + security.py"]
        Routers --> Services["Domain Services (Billing, Payments, Razorpay, Renewals, Intelligence, Email)"]
    end

    subgraph Data ["Persistence (SQLAlchemy 2.0 + Alembic d1e5f3b28c41)"]
        Services --> Models["ORM Models, RevokedToken, AuthRateLimit & PaymentWebhookEvent"]
        Models --> DB[("SQLite (Dev) / PostgreSQL 16 (Prod)")]
    end

    ApiClient -->|"HTTP JSON + Bearer JWT"| Main
```

### Subscription Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Draft : Create draft contract
    Draft --> Quotation : Send proposal
    Draft --> Confirmed : Confirm direct order
    Quotation --> Confirmed : Convert accepted quote
    Confirmed --> Active : Activate billing cycle
    Active --> Active : Cycle due -> Idempotent Billing Run
    Active --> Paused : Pause (if plan allows)
    Paused --> Active : Resume billing
    Active --> Closed : Close or cancel
    Closed --> [*]
```

### Payment & Invoice Settlement Workflow

```mermaid
sequenceDiagram
    actor User as Customer / Staff
    participant FE as Next.js Frontend
    participant API as FastAPI Payments API
    participant RZP as Razorpay Gateway
    participant DB as SQLAlchemy Ledger

    User->>FE: Initiate invoice payment
    alt PAYMENT_PROVIDER = razorpay
        FE->>API: POST /payments/razorpay/order
        API->>DB: Lock invoice & reuse/create PENDING order
        API->>RZP: Create INR Order
        RZP-->>API: order_id
        API-->>FE: order_id + public key_id
        User->>RZP: Complete Razorpay Checkout
        FE->>API: POST /payments/razorpay/verify
        API->>API: Verify HMAC-SHA256 signature
        API->>RZP: Fetch authoritative payment status
        API->>DB: Mark Payment COMPLETED & settle Invoice
    else PAYMENT_PROVIDER = demo (dev only)
        FE->>API: POST /payments (or /checkout-session + /verify)
        API->>DB: Reconcile simulated payment & mark Invoice PAID
    end
    RZP->>API: POST /payments/webhooks/razorpay (X-Razorpay-Signature)
    API->>DB: Deduplicate event_id & reconcile idempotently
```

---

## 4. Application Route Atlas

All **18** verified Next.js App Router pages under `frontend/src/app/`:

### Authentication & Dashboard
| Route | Allowed Roles | Purpose & Primary Endpoints |
| :--- | :--- | :--- |
| `/login` | Public | JWT Sign In, invite-aware Customer Sign Up (`/auth/register`), Forgot/Reset Password (`/auth/forgot-password`, `/auth/reset-password`) |
| `/` & `/dashboard` | All Signed-In | Executive KPIs & charts (`/dashboard/overview` for `ADMIN`/`STAFF`) or scoped Customer Portal (`/dashboard/portal` for `CUSTOMER`) |
| `/analytics` | `ADMIN`, `STAFF` | Period-selectable MRR, ARR, ARPA, LTV, Collection Rate & revenue breakdown (`/dashboard/analytics`) |

### Commercial Operations
| Route | Allowed Roles | Purpose & Primary Endpoints |
| :--- | :--- | :--- |
| `/customers` | `ADMIN`, `STAFF` | Customer directory CRUD, search, status filters, portal invitation dispatch (`/customers`, `/customers/{id}/invite`) |
| `/products` | `ADMIN`, `STAFF` | Product & variant SKU CRUD + margin tracking (`/products`, `/products/{id}/variants`) |
| `/plans` | `ADMIN`, `STAFF` | Billing frequency & contract policy CRUD (`/plans`) |
| `/quotations` | `ADMIN`, `STAFF` | Multi-line proposal builder, Send, Reject, and Convert to Subscription (`/quotations`) |
| `/subscriptions` | All Signed-In | Contract lifecycle transitions, early renewal, and status audit history (`/subscriptions`) |

### Billing & Finance
| Route | Allowed Roles | Purpose & Primary Endpoints |
| :--- | :--- | :--- |
| `/invoices` | All Signed-In | Idempotent billing runs (`/invoices/generate-billing-run`), manual drafts, confirm/cancel, checkout, CSV export |
| `/payments` | All Signed-In | Payment ledger, Razorpay INR Checkout / `DEMO` settlement (`/payments`, `/payments/razorpay/*`) |
| `/discounts` | `ADMIN` | Promotional code CRUD and live `/discounts/validate/{code}` check |
| `/taxes` | `ADMIN` | Simple & compound regional tax rules (`/taxes`) |

### Revenue Intelligence
| Route | Allowed Roles | Purpose & Primary Endpoints |
| :--- | :--- | :--- |
| `/intelligence/assistant` | `ADMIN`, `STAFF` | Natural-language finance assistant & retention discount recommendations (`/intelligence/assistant`) |
| `/intelligence/renewal-risk` | `ADMIN`, `STAFF` | Churn risk radar (`0–100`), revenue at risk, reminder dispatch & early renewals (`/intelligence/renewal-risk`) |
| `/intelligence/health-score` | `ADMIN`, `STAFF` | Multi-factor subscription health scoreboard (`/intelligence/health-score`) |
| `/intelligence/invoice-anomalies` | `ADMIN`, `STAFF` | Structural mismatch & `PRICE_SPIKE` invoice anomaly alerts (`/intelligence/invoice-anomalies`) |

### Administration
| Route | Allowed Roles | Purpose & Primary Endpoints |
| :--- | :--- | :--- |
| `/settings` | All Signed-In | Active user profile, password policy reference, and Admin staff provisioning (`/auth/users`, `/auth/register-staff`) |

---

## 5. Quick Start (Windows PowerShell)

### Prerequisites
- **Python** `3.11+` (verified on Python `3.13`)
- **Node.js** `18.18+` (verified on Node `24.13.1`) & **npm**
- **Git**

### Database Safety Notice

> **Important:** `alembic upgrade head` modifies schema and `python -m app.db.seed` writes sample rows to whichever database `DATABASE_URL` points to. Always point local development at an isolated database (such as `sqlite:///./subsense_local.db` or a `%TEMP%` SQLite file)—never run development migrations or seed commands against a valuable or production database without taking a backup first.

### 1. Configure Environment Files

Copy the sanitized templates without committing real secrets:

```powershell
Copy-Item backend\.env.example backend\.env
Copy-Item frontend\.env.example frontend\.env.local
```

Review `backend/.env` and set a strong `SECRET_KEY` (32+ characters) for local use. Leave `PAYMENT_PROVIDER=demo` and `EMAIL_ENABLED=False` for offline development.

### 2. Setup, Migrate, Seed & Start the Backend

```powershell
cd backend

python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt

# Point to a dedicated local SQLite database
$env:DATABASE_URL = "sqlite:///./subsense_local.db"

# Apply Alembic migrations (creates/updates tables in subsense_local.db)
python -m alembic upgrade head

# Optional: load development-only demo data into subsense_local.db
python -m app.db.seed

# Start FastAPI on port 8000
python -m uvicorn app.main:app --reload --port 8000
```

Local API & interactive OpenAPI documentation:
- **API Base:** `http://127.0.0.1:8000/api/v1`
- **Health Check:** `http://127.0.0.1:8000/health`
- **Swagger Docs:** `http://127.0.0.1:8000/docs`

### 3. Install & Start the Frontend

Open a second PowerShell terminal:

```powershell
cd frontend
npm install
npm run dev
```

Frontend URLs:
- **App:** `http://localhost:3000`
- **Login:** `http://localhost:3000/login`

### Development-Only Seed Accounts

When `python -m app.db.seed` is executed in `ENVIRONMENT=development` (blocked in production), it provisions three **development-only** accounts:

| Role | Email | Development Password |
| :--- | :--- | :--- |
| `ADMIN` | `admin@subsense.io` | `ADMIN_DEFAULT_PASSWORD` from `backend/.env` |
| `STAFF` | `staff@subsense.io` | `Staff@Subsense123` |
| `CUSTOMER` | `customer@apexlogistics.com` | `Client@Subsense123` |

---

## 6. Testing and Verification

All automated suites below were executed against the current codebase using isolated temporary SQLite databases (`tmp_path`):

| Suite | Command | Verified Result |
| :--- | :--- | :--- |
| **Backend Pytest** | `cd backend; python -m pytest -q` | **39 passed** (0 failed) — auth/RBAC/revocation, Phase 7A security/invite/rate-limit/intelligence regressions, SMTP STARTTLS/SSL mocks, Razorpay HMAC/webhook/rollback, Stripe webhook, PostgreSQL DDL/constraint checks |
| **Frontend TypeScript** | `cd frontend; npx tsc --noEmit` | **Passed** (`0` errors) |
| **Frontend ESLint** | `cd frontend; npm run lint` | **Passed** (`0` errors) |
| **Frontend Unit Tests** | `cd frontend; node --test tests/subsense.test.mjs` | **6 passed** (0 failed) — password policy, RBAC helpers, billing calculator, CSV formula neutralization, INR/paise formatting, production login guard |
| **Production Build** | `cd frontend; npm run build` | **Passed** (`22/22` static Next.js pages) |

---

## 7. Security and Production Readiness

### Implemented Security Controls
- **JWT & Token Revocation:** Access, refresh, password-reset, and customer-invite tokens carry unique `jti` and `token_version` claims; logout and refresh rotation persist revocations in `RevokedToken` (`dependencies.py`, `security.py`).
- **Role-Based Access Control & Tenant Isolation:** `ADMIN`, `STAFF`, and `CUSTOMER` permissions are enforced server-side. `CUSTOMER` users are scoped strictly to their linked `Customer` record, receive `PublicProductResponse` (no `cost_price` or `notes`), and cannot enumerate `/discounts`. `STAFF` cannot activate/deactivate customers.
- **Invite-Only Existing Customer Linking:** `/auth/register` never links a pre-existing `Customer` by email alone; it requires a signed, single-use `invite_token` dispatched via `POST /customers/{id}/invite`.
- **Database-Backed Rate Limiting:** `AuthRateLimit` (`auth_rate_limits`) throttles `/auth/login`, `/auth/register`, `/auth/forgot-password`, `/auth/reset-password`, and public payment webhook endpoints across workers.
- **Password Complexity Parity:** Both backend (`security.py`) and frontend (`validation.ts`) enforce `> 8` characters, uppercase, lowercase, numeric digit (`0–9`), and special character requirements (`bcrypt` hashing).
- **Payment & Webhook Safety:** Razorpay checkout and webhooks verify HMAC-SHA256 signatures (`X-Razorpay-Signature`), lock invoices with PostgreSQL `with_for_update()` where applicable, guard against over-settlement, and deduplicate `PaymentWebhookEvent` records (`IntegrityError`-safe). `DEMO` mode is explicitly blocked when `ENVIRONMENT=production` or `PAYMENT_PROVIDER=razorpay`.
- **Production Startup Guardrails:** `Settings` in `backend/app/core/config.py` rejects startup in `ENVIRONMENT=production` if `SECRET_KEY` is weak/default, `DEBUG=True`, `CORS_ORIGINS="*"`, `EMAIL_ENABLED=True` without `SMTP_HOST`, or `PAYMENT_PROVIDER=razorpay`/`stripe` without required credentials.

### Readiness Matrix

| Capability Area | Verification Status | External Requirements for Live Production |
| :--- | :--- | :--- |
| **Core App, Auth, RBAC, Billing & Intelligence** | Implemented & verified via `39` backend + `6` frontend automated tests | Production hosting + TLS reverse proxy (`deploy/nginx.conf.example`) |
| **PostgreSQL 16 Compatibility** | SQLAlchemy pooling, URL normalization, offline DDL & migration tests verified | Live PostgreSQL 16 server (`DATABASE_URL`) and running `alembic upgrade head` |
| **SMTP Email Delivery** | STARTTLS/SSL dispatch, reset, invite & receipt workflows verified with mocks | Valid SMTP host, port, and sender credentials (`EMAIL_ENABLED=True`) |
| **Razorpay Payment Gateway** | Order creation, HMAC verify & webhook idempotency verified in offline/mocked tests | Razorpay Sandbox/Live `KEY_ID`, `KEY_SECRET`, and `WEBHOOK_SECRET` |

---

## 8. Engineering Roadmap

| Phase | Milestone | Status |
| :---: | :--- | :--- |
| **Phase 1** | Foundation & Editorial Design System | **Complete** |
| **Phase 2** | Core Management UI & Interactive Dashboard (18 Routes) | **Complete** |
| **Phase 3** | Automated Recurring Billing & Renewal Engine | **Complete** |
| **Phase 4** | Deterministic Revenue Intelligence Suite | **Complete** |
| **Phase 5** | FastAPI Integration, JWT Auth & Alembic Migrations | **Complete** |
| **Phase 6** | Production Security, Email, PostgreSQL & Razorpay Gateway | **Implemented & Mock/Offline-Verified** *(external PostgreSQL, SMTP & Razorpay credentials required for live execution)* |
| **Phase 7A** | Security Hardening, RBAC, Concurrency & Intelligence Fixes | **Complete** |
| **Phase 7B–7E** | Commercial UX Polish, Bulk Operations, Advanced Analytics & Live Infra Staging | **Planned** |

---

## 9. Engineering Documentation

- [System Architecture](docs/architecture.md)
- [REST API Contracts](docs/api-contracts.md)
- [Database Schema & Migrations](docs/database-schema.md)
- [User Roles & RBAC Matrix](docs/user-roles.md)
- [Deployment & Operations Runbook](docs/deployment-and-operations.md)

<details>
<summary><strong>Repository Directory Overview</strong></summary>

```text
SUBSENSE/
├── deploy/                      # Nginx TLS reverse-proxy configuration template
├── docs/                        # Architecture, API contracts, schema, RBAC & ops guides
├── docker-compose.yml           # PostgreSQL 16 + FastAPI + Next.js stack definition
├── frontend/
│   ├── src/
│   │   ├── app/                 # 18 Next.js App Router pages
│   │   ├── components/          # Auth guards, layout shell, dashboard & UI primitives
│   │   ├── contexts/            # AuthContext session & RBAC state
│   │   ├── lib/                 # API client, mappers, calculator, validation, CSV export
│   │   └── types/               # TypeScript domain contracts
│   └── tests/                   # Frontend unit tests (subsense.test.mjs)
└── backend/
    ├── alembic/versions/        # Migrations: a97e8bba47b1 -> b4c2d19e8f10 -> c9d4e2a17b30 -> d1e5f3b28c41
    ├── app/
    │   ├── core/                # Config, JWT security, RBAC dependencies, DB rate limiter
    │   ├── db/                  # SQLAlchemy engine/session, base registry, dev seed script
    │   ├── models/              # Relational ORM models
    │   ├── routers/             # 14 FastAPI routers (72 OpenAPI paths)
    │   ├── schemas/             # Pydantic v2 request/response contracts
    │   └── services/            # Billing, payments, Razorpay, renewals, intelligence, email, audit
    └── tests/                   # 39 pytest specs using isolated temporary SQLite databases
```

</details>

---

<div align="center">

### Developed by **Team SENTINELS**
**KGiSL Institute of Technology** · *Department of Computer Science & Engineering / IT* · **Academic Year 2026–2027**

</div>
