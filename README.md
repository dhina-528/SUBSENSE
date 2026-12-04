<div align="center">

<img src="frontend/public/logo/subsense-logo.png" alt="SUBSENSE Brand Logo" width="340" />

# SUBSENSE

### *Turn Every Subscription Into Intelligent Revenue.*

**Enterprise B2B Subscription Management, Recurring Billing & Revenue Intelligence Platform**

<br />

[![Next.js](https://img.shields.io/badge/Next.js-15.5-352C29?style=for-the-badge&logo=next.js&logoColor=F5F1ED)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19.1-541415?style=for-the-badge&logo=react&logoColor=F5F1ED)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-352C29?style=for-the-badge&logo=typescript&logoColor=F5F1ED)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-D93645?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Recharts](https://img.shields.io/badge/Recharts-3.10-541415?style=for-the-badge)](https://recharts.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-Backend-352C29?style=for-the-badge&logo=fastapi&logoColor=F5F1ED)](https://fastapi.tiangolo.com/)
[![SQLAlchemy](https://img.shields.io/badge/SQLAlchemy_+_Alembic-541415?style=for-the-badge)](https://www.sqlalchemy.org/)

<br />

[Overview](#-1-executive-overview) •
[Brand System](#-2-editorial-brand-system) •
[Capabilities](#-3-platform-capabilities) •
[Architecture](#-4-system-architecture) •
[Route Atlas](#-5-application-route-atlas-18-routes) •
[Quick Start](#-6-quick-start) •
[Testing](#-7-verification--test-suite) •
[Roadmap](#-9-engineering-roadmap)

</div>

---

> **Built by Team SENTINELS — KGiSL Institute of Technology (AY 2026–2027)**
>
> SUBSENSE eliminates manual spreadsheet chaos, missed contract renewals, billing discrepancies, and blind revenue forecasting by unifying subscription lifecycles, idempotent invoicing, simulated payment settlement, RBAC governance, and deterministic revenue intelligence into one full-stack editorial workspace.

---

## 🎯 1. Executive Overview

<table>
<tr>
<td width="50%" valign="top">

### 🔴 The Recurring-Revenue Bottleneck
- Fragmented customer & tier spreadsheets
- Missed contract renewal & follow-up windows
- Duplicate recurring invoices & manual tax errors
- Disconnected receivable & multi-rail payment ledgers
- Zero forward-looking churn or billing anomaly visibility

</td>
<td width="50%" valign="top">

### 🟢 The SUBSENSE Full-Stack Operating Model
- Unified **18-route** Next.js 15 App Router frontend wired to **FastAPI**
- **68 OpenAPI paths** across 14 backend routers under `/api/v1`
- JWT access/refresh revocation + single-use reset tokens + **RBAC** (`ADMIN`, `STAFF`, `CUSTOMER` IDOR isolation)
- Dual-mode payment gateway (`RazorpayPaymentProvider` INR Checkout + HMAC webhooks & explicit `DEMO` simulation mode, plus optional Stripe adapter) + configurable SMTP email dispatch
- **SQLAlchemy + Alembic** migrations (`c9d4e2a17b30`) supporting SQLite (dev) & pooled PostgreSQL (production)

</td>
</tr>
</table>

| Project Attribute | Details |
| :--- | :--- |
| **Product** | **SUBSENSE** — *Turn Every Subscription Into Intelligent Revenue.* |
| **Target Domain** | B2B SaaS, IT Managed Service Providers (MSPs), Cloud Agencies & SMEs |
| **Engineering Team** | **Team SENTINELS** — KGiSL Institute of Technology (`2026–2027`) |
| **Specs & Runbooks** | [Architecture](docs/architecture.md) · [API Contracts](docs/api-contracts.md) · [Database Schema](docs/database-schema.md) · [RBAC Matrix](docs/user-roles.md) · [Deployment & Ops](docs/deployment-and-operations.md) |

---

## 🎨 2. Editorial Brand System

SUBSENSE uses a warm, eye-fatigue-reducing editorial palette defined in [`frontend/src/app/globals.css`](frontend/src/app/globals.css):

<div align="center">

| Swatch | Token | Hex | Role in Interface |
| :---: | :--- | :---: | :--- |
| ![Dark Espresso](https://img.shields.io/badge/-%23352C29-352C29?style=flat-square) | **Dark Espresso** | `#352C29` | Primary sidebar (`#27201E`), headings, high-contrast ink |
| ![Warm Stone Grey](https://img.shields.io/badge/-%239D9695-9D9695?style=flat-square) | **Warm Stone Grey** | `#9D9695` | Captions, metadata labels, neutral axis ticks |
| ![Deep Burgundy](https://img.shields.io/badge/-%23541415-541415?style=flat-square) | **Deep Burgundy** | `#541415` | Active navigation highlights, executive badges |
| ![Crimson Red](https://img.shields.io/badge/-%23D93645-D93645?style=flat-square) | **Crimson Red** | `#D93645` | Primary action triggers, MRR curve, high-risk alerts |
| ![Soft Blush](https://img.shields.io/badge/-%23E8DAD5-E8DAD5?style=flat-square) | **Soft Blush** | `#E8DAD5` | Editorial borders, subtle dividers, chart gridlines |
| ![Warm Ivory](https://img.shields.io/badge/-%23F5F1ED-F5F1ED?style=flat-square) | **Warm Ivory** | `#F5F1ED` | Workspace canvas & `.editorial-card` (`#EDE6DF`) |

</div>

---

## 🧩 3. Platform Capabilities

### 3.1 Commercial & Subscription Operations
| Module | Verified Full-Stack Capabilities | Status |
| :--- | :--- | :---: |
| **Executive Dashboard & Portal** | Period-synced KPIs (`30d`/`quarter`/`year`/`all`), Recharts MRR & growth charts, product breakdown, KPI drill-down, CSV export, and scoped Customer Portal (`/dashboard/portal`) | 🟢 Live API |
| **Customers Directory** | Create/edit B2B customers, Admin delete, search, active/inactive filtering, and live MRR/contract counts | 🟢 Live API |
| **Products & Variants** | `SOFTWARE`/`SERVICE`/`CONSUMABLE` catalog CRUD, margin calculation, nested variant SKU management | 🟢 Live API |
| **Subscription Plans** | `DAILY`/`WEEKLY`/`MONTHLY`/`YEARLY` plans, minimum quantity, pause/auto-close/early-renewal rules | 🟢 Live API |
| **Quotations & Proposals** | Multi-line proposal builder, live tax/discount/total preview, `Send`, `Reject`, and one-click `Convert` to Subscription | 🟢 Live API |
| **Subscriptions Ledger** | Contract creation, full state transitions (`DRAFT`/`QUOTATION`/`CONFIRMED`/`ACTIVE`/`PAUSED`/`CLOSED`), early renewal, and audit history | 🟢 Live API |

### 3.2 Finance, Billing & Governance
| Module | Verified Full-Stack Capabilities | Status |
| :--- | :--- | :---: |
| **Invoices & Billing Engine** | Manual draft invoices, idempotent `/invoices/generate-billing-run`, draft confirm/cancel, itemized inspector, CSV receipt export | 🟢 Live API |
| **Payments & Gateway** | Dual-mode gateway abstraction (`RazorpayPaymentProvider` INR Orders API, Standard Checkout + HMAC verify, `X-Razorpay-Signature` webhooks & deduplication; plus explicit `DEMO` simulation mode and optional Stripe adapter) | 🟢 Test Mode Ready (`Razorpay` Test/Live requires dashboard keys) |
| **Discounts & Taxes** | Admin-only `%`/fixed promotional codes with live `/discounts/validate/{code}` tester; simple & compound regional tax rules with calculator | 🟢 Live API |
| **Smart Renewals & SMTP** | Upcoming renewal horizon, duplicate-safe 7/3/1-day reminder generation, SMTP dispatch (`email_service.py`), and early renewal execution | 🟢 Live API (SMTP needs external host) |
| **Auth, Revocation & Settings** | JWT login/refresh rotation/logout revocation (`RevokedToken` + `token_version`), single-use reset tokens, and Admin RBAC management | 🟢 Live API |

### 3.3 Deterministic Revenue Intelligence Suite
| Module | Verified Full-Stack Capabilities | Status |
| :--- | :--- | :---: |
| **AI Finance Assistant** | Natural-language queries (`POST /intelligence/assistant`) backed by live MRR/ARR/overdue/risk ledger queries + retention discount recommendations | 🟢 Live Ledger |
| **Renewal Risk Radar** | Risk scoring (`0–100`), contributing churn/friction signals, revenue-at-risk totals, and one-click reminder/renewal triggers | 🟢 Live Heuristics |
| **Subscription Health** | Normalized composite health scoreboard (`0–100`), status/collection breakdown, and `HEALTHY`/`WATCH`/`AT_RISK` categorization | 🟢 Live Heuristics |
| **Invoice Anomalies** | Automated scans for pricing spikes, past-due exposure, and abnormal invoice variance with direct ledger inspection links | 🟢 Live Heuristics |

---

## 🏛️ 4. System Architecture

### Full-Stack Request & Persistence Flow
```mermaid
flowchart LR
    subgraph Client ["Frontend — Next.js 15.5 + React 19 + Tailwind v4"]
        Router["App Router (18 Routes)"] --> Guard["RequireAuth + DashboardShell"]
        Guard --> Pages["Dashboard, Commercial, Billing, Settings & Intelligence Views"]
        Pages --> ApiClient["lib/api.ts (JWT Bearer + Auto Refresh) & lib/mappers.ts"]
        Pages --> Utils["lib/calculator.ts, validation.ts, exportCsv.ts"]
    end

    subgraph API ["Backend — FastAPI (71 OpenAPI Paths under /api/v1)"]
        Gateway["main.py + CORS + /health"]
        Gateway --> CoreRouters["auth, customers, products, plans, taxes, discounts, notifications"]
        Gateway --> OpsRouters["quotations, subscriptions, invoices, payments/razorpay/webhooks, renewals, dashboard, intelligence"]
        CoreRouters --> Services["services/ (audit, billing, dashboard, email, intelligence, payment_gateway/, payment, razorpay, quotation, renewal, subscription)"]
        OpsRouters --> Services
    end

    subgraph Data ["Persistence — SQLAlchemy + Alembic (b4c2d19e8f10)"]
        Services --> ORM["Relational ORM Models, RevokedTokens & WebhookEvents"]
        ORM --> DB[("SQLite (Local Dev) / PostgreSQL 16 (Production)")]
    end

    ApiClient -->|"HTTP JSON + JWT"| Gateway
```

### Subscription & Billing State Machine
```mermaid
stateDiagram-v2
    [*] --> Draft : Select customer, plan & lines
    Draft --> Quotation : Quote sent to buyer
    Draft --> Confirmed : Confirm order
    Quotation --> Confirmed : Convert quote
    Confirmed --> Active : Activate contract
    Active --> Active : Cycle due → Idempotent Billing Run Invoice
    Active --> Paused : Pause subscription (if allowed)
    Paused --> Active : Resume subscription
    Active --> Closed : Term closed or cancelled
    Closed --> [*]
```

---

## 🗺️ 5. Application Route Atlas (18 Routes)

<details open>
<summary><strong>Explore all 18 verified Next.js App Router pages</strong></summary>

| Route | Allowed Roles | Purpose & Live Endpoints |
| :--- | :--- | :--- |
| `/login` | Public | JWT Sign In, Customer Sign Up (`/auth/register`), Forgot Password (`/auth/forgot-password`), Reset Password (`/auth/reset-password`) |
| `/` & `/dashboard` | All Signed-In | Executive KPIs, charts, renewals & intelligence (`ADMIN`/`STAFF` via `/dashboard/overview`) or scoped Customer Portal (`/dashboard/portal`) |
| `/analytics` | `ADMIN`, `STAFF` | Period-selectable ARR, MRR, ARPA, LTV, Collection Rate & charts (`/dashboard/analytics`) |
| `/customers` | `ADMIN`, `STAFF` | B2B customer CRUD, search, active/inactive filters & live subscription MRR (`/customers`) |
| `/products` | `ADMIN`, `STAFF` | Product & variant SKU CRUD + gross margin summary (`/products`, `/products/{id}/variants`) |
| `/plans` | `ADMIN`, `STAFF` | Billing frequency & contract policy CRUD (`/plans`) |
| `/quotations` | `ADMIN`, `STAFF` | Multi-line quote builder, Send, Reject, and Convert to Subscription (`/quotations`) |
| `/subscriptions` | All Signed-In | Lifecycle state transitions (`ADMIN`/`STAFF` Pause/Resume/Close), early renewal, and `from_status → to_status` audit history (`/subscriptions`) |
| `/invoices` | All Signed-In | Automated `/invoices/generate-billing-run`, manual invoices, confirm/cancel, simulated pay, CSV receipt |
| `/payments` | All Signed-In | Settled payment ledger and simulated payment recording (`/payments`) |
| `/discounts` | `ADMIN` | Promotional code CRUD and live `/discounts/validate/{code}` eligibility check |
| `/taxes` | `ADMIN` | Regional/compound tax rule CRUD and calculation preview (`/taxes`) |
| `/settings` | All Signed-In | Session profile, password policy reference, and Admin RBAC staff provisioning (`/auth/users`, `/auth/register-staff`) |
| `/intelligence/assistant` | `ADMIN`, `STAFF` | Grounded natural-language finance assistant & retention discount suggestions (`/intelligence/assistant`) |
| `/intelligence/renewal-risk` | `ADMIN`, `STAFF` | Churn risk scores, signals, reminder queue, and early renewal execution (`/intelligence/renewal-risk`) |
| `/intelligence/health-score` | `ADMIN`, `STAFF` | Multi-factor health scoreboard & score component breakdown (`/intelligence/health-score`) |
| `/intelligence/invoice-anomalies` | `ADMIN`, `STAFF` | Heuristic invoice price spike, exposure & variance alerts (`/intelligence/invoice-anomalies`) |

</details>

---

## ⚡ 6. Quick Start

### Prerequisites
- **Node.js** `18.18+` (verified on Node `24.13.1`) & **npm**
- **Python** `3.11+` (verified on Python `3.13`)
- **Git**

### 1️⃣ Configure Environment Templates
- Copy [`backend/.env.example`](backend/.env.example) to `backend/.env` (`DATABASE_URL`, strong 32+ char `SECRET_KEY`, `CORS_ORIGINS`, `DEBUG`, `ENVIRONMENT`).
- Copy [`frontend/.env.example`](frontend/.env.example) to `frontend/.env.local` (`NEXT_PUBLIC_API_URL=http://localhost:8000/api/v1`).

### 2️⃣ Migrate, Seed & Start the FastAPI Backend (`http://localhost:8000/docs`)
```powershell
cd backend

python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt

$env:DATABASE_URL="sqlite:///./subsense_local.db"
python -m alembic upgrade head
python -m app.db.seed
python -m uvicorn app.main:app --reload --port 8000
```

### 3️⃣ Start the Next.js Frontend (`http://localhost:3000`)
```powershell
cd ..\frontend

npm install
npm run dev
```

> **Seeded Development Accounts (`python -m app.db.seed`):**
> - **Admin:** `admin@subsense.io` / `Admin@Subsense123` (or `ADMIN_DEFAULT_PASSWORD` from `backend/.env`)
> - **Staff:** `staff@subsense.io` / `Staff@Subsense123`
> - **Customer:** `customer@apexlogistics.com` / `Client@Subsense123`

---

## 🧪 7. Verification & Test Suite

| Suite | Command | Verified Result |
| :--- | :--- | :--- |
| **Backend Pytest** | `cd backend; python -m pytest -v` | **33/33 passed** (8 auth/RBAC/revocation/CORS/SMTP/seed guardrails, 2 billing/intelligence, 2 SMTP STARTTLS/SSL/Razorpay email, 2 lifecycle, 3 PostgreSQL DDL/constraints/rollback, 1 Stripe webhook, 15 Razorpay gateway/HMAC/webhook/rollback/DEMO isolation specs) |
| **Frontend TypeScript** | `cd frontend; npx tsc --noEmit` | **Passed (0 errors)** |
| **Frontend ESLint** | `cd frontend; npm run lint` | **Passed (0 errors)** |
| **Frontend Unit Tests** | `cd frontend; node --test tests/subsense.test.mjs` | **6/6 passed** (`> 8`-char policy, RBAC guards, billing calculator, CSV injection sanitization, INR/paise formatting, production login seed-strip guard) |
| **Production Build** | `cd frontend; npm run build` | **Passed** (`22/22` Next.js static pages) |

---

## 📂 8. Repository Architecture

<details>
<summary><strong>Explore complete verified repository layout</strong></summary>

```text
SUBSENSE/
├── deploy/
│   └── nginx.conf.example          # HTTPS TLS termination & reverse proxy template
├── docker-compose.yml              # PostgreSQL 16 + FastAPI Backend + Next.js Frontend stack
├── docs/
│   ├── api-contracts.md            # REST endpoint specifications
│   ├── architecture.md             # System & billing engine design
│   ├── database-schema.md          # Relational schema & DDL reference
│   ├── deployment-and-operations.md# PostgreSQL backup/restore, SMTP, Razorpay/Stripe & rollback guide
│   └── user-roles.md               # Admin / Staff / Customer RBAC matrix
├── frontend/
│   ├── Dockerfile                  # Production multi-stage Next.js container build
│   ├── .env.example                # Frontend API base URL template (opt-in tracked)
│   ├── .gitignore                  # Ignores .env* while preserving !.env.example
│   ├── tests/
│   │   └── subsense.test.mjs       # Unit tests for validation, calculator & CSV sanitization
│   ├── public/
│   │   ├── images/                 # UI artwork & reference assets
│   │   └── logo/                   # Official SUBSENSE logos (PNG & SVG)
│   └── src/
│       ├── app/                    # 18 App Router pages (including /login, /analytics, /intelligence/*)
│       ├── components/
│       │   ├── auth/               # RequireAuth RBAC route guard
│       │   ├── dashboard/          # Charts, KPIs, ledger, renewals, risk, health, feed
│       │   ├── layout/             # DashboardShell, Sidebar, Navbar, Notifications, Profile
│       │   └── ui/                 # Button, Badge, StatusBadge, Modal, FeedbackBanner, PaginationControls
│       ├── contexts/               # AuthContext (JWT session, login, register, logout, RBAC booleans)
│       ├── lib/                    # api.ts, mappers.ts, calculator.ts, exportCsv.ts, formatters.ts, validation.ts
│       └── types/                  # TypeScript domain definitions
└── backend/
    ├── Dockerfile                  # Production FastAPI container (alembic upgrade + uvicorn)
    ├── .env.example                # Sanitized env template (DB, SMTP, Razorpay/Stripe, CORS, JWT)
    ├── alembic.ini                 # Alembic migration configuration
    ├── alembic/                    # Revisions a97e8bba47b1, b4c2d19e8f10, c9d4e2a17b30
    ├── requirements.txt            # FastAPI, SQLAlchemy, psycopg/psycopg2, PyJWT, bcrypt, Alembic, pytest
    ├── tests/                      # 33 pytest specs (auth/revocation, email STARTTLS/SSL, Razorpay + Stripe gateway, PostgreSQL DDL/constraints, billing, intelligence)
    └── app/
        ├── main.py                 # App lifespan, DB init, CORS, sanitized /health, 14 API routers
        ├── core/                   # config.py (prod validator), dependencies.py (revocation), security.py (JTI/TV)
        ├── db/                     # database.py (PG pool + URL norm), base.py, seed.py
        ├── models/                 # SQLAlchemy ORM models (incl. RevokedToken, PaymentWebhookEvent, Payment customer/currency)
        ├── routers/                # 14 FastAPI routers (71 OpenAPI path entries)
        ├── schemas/                # Pydantic v2 request/response schemas
        └── services/               # audit, billing, dashboard, email, intelligence, payment_gateway/, payment, razorpay, quotation, renewal, subscription
```

</details>

---

## 🚀 9. Engineering Roadmap & Deployment Status

| Phase | Milestone | Current Status |
| :---: | :--- | :--- |
| **Phase 1** | **Foundation & Editorial Design System** | `██████████` **Complete** — Next.js 15.5, Tailwind v4 palette, layouts & `docs/` specs |
| **Phase 2** | **Core Management UI & Interactive Dashboard** | `██████████` **Complete** — All 18 routes built with charts, drill-downs & safe CSV export |
| **Phase 3** | **Automated Recurring Billing & Renewal Engine** | `██████████` **Complete** — Idempotent cycle billing, reminders, pause/resume & early renewal |
| **Phase 4** | **Deterministic Revenue Intelligence Suite** | `██████████` **Complete** — Assistant, renewal risk, health scoreboard & invoice anomaly APIs wired |
| **Phase 5** | **FastAPI Integration, JWT Auth & Migrations** | `██████████` **Complete** — 71 OpenAPI paths, Alembic (`c9d4e2a17b30`), RBAC, token revocation & IDOR isolation |
| **Phase 6** | **Production Security, Email, PostgreSQL & Razorpay Gateway** | `█████████░` **Implemented & Mock/Offline-Verified / External Services Required for Live Mode** — Single-use reset tokens, access/refresh revocation & ownership check, CORS/SMTP/SECRET_KEY/seed guardrails, PostgreSQL pooling/URL normalization/offline DDL/constraints (`c9d4e2a17b30`), mocked SMTP STARTTLS/SSL + INR receipt emails, full Razorpay Test Mode architecture (`DEMO`/`RAZORPAY` isolation), Docker Compose & Nginx config verified (`33/33` pytest + `6/6` frontend tests); live external execution requires PostgreSQL server + driver, SMTP credentials, and Razorpay dashboard keys |

---

## 🛡️ Security, RBAC & Production Architecture Notes
- **Password Policy, Hashing & Token Revocation:** Enforces `> 8` characters (9+), uppercase, lowercase, and special character validation (`bcrypt`), unique JWT `jti` + `token_version`, `RevokedToken` logout (with caller ownership verification) & refresh-rotation tracking, and single-use password reset tokens across [`security.py`](backend/app/core/security.py), [`dependencies.py`](backend/app/core/dependencies.py), and [`validation.ts`](frontend/src/lib/validation.ts).
- **RBAC & Customer Tenant Isolation:** `ADMIN` governs users, products, plans, taxes, and discounts; `STAFF` operates customers, quotes, subscriptions, billing, renewals, and intelligence; `CUSTOMER` is strictly isolated via linked `user_id` to self-service portal views, invoices, Razorpay/DEMO checkout, and close actions.
- **Production Guardrails:** `Settings` in [`config.py`](backend/app/core/config.py) blocks startup when `ENVIRONMENT=production` uses a placeholder/short `SECRET_KEY`, `DEBUG=True`, wildcard `CORS_ORIGINS="*"`, `EMAIL_ENABLED=True` with empty `SMTP_HOST`, `PAYMENT_PROVIDER=razorpay` without `RAZORPAY_KEY_ID`/`RAZORPAY_KEY_SECRET`/`RAZORPAY_WEBHOOK_SECRET`, or `PAYMENT_PROVIDER=stripe` without secrets; `dev_reset_token` is never returned in production; `/login` quick-fill credentials strip under `NODE_ENV=production`; `seed.py` CLI refuses production execution; `/health` sanitizes DB errors.
- **Dual-Mode Gateway (`DEMO` & `RAZORPAY`) & SMTP Setup:** [`payment_gateway/`](backend/app/services/payment_gateway/) explicitly separates Razorpay REST INR Orders + Checkout HMAC-SHA256 verification + `X-Razorpay-Signature` webhooks from dev-only `DEMO` settlements (and never falls back silently from a failed Razorpay attempt to simulated success); [`email_service.py`](backend/app/services/email_service.py) supports configurable STARTTLS/SSL SMTP delivery. Live Razorpay Test Mode verification requires configuring real Razorpay Sandbox keys in `backend/.env` (`docs/deployment-and-operations.md`).

---

<div align="center">

### Developed by **Team SENTINELS**
**KGiSL Institute of Technology** · *Department of Computer Science & Engineering / IT* · **Academic Year 2026–2027**

*Academic Project License — All rights reserved by Team SENTINELS.*

</div>
