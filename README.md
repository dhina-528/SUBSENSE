<div align="center">

<img src="frontend/public/logo/subsense-logo.png" alt="SUBSENSE Brand Logo" width="340" />

# SUBSENSE

### *Turn Every Subscription Into Intelligent Revenue.*

**Enterprise Subscription Operations, Recurring Billing & Revenue Intelligence Platform**

<br />

[![Next.js](https://img.shields.io/badge/Next.js-15.5-352C29?style=for-the-badge&logo=next.js&logoColor=F5F1ED)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19.1-541415?style=for-the-badge&logo=react&logoColor=F5F1ED)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-352C29?style=for-the-badge&logo=typescript&logoColor=F5F1ED)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-D93645?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Recharts](https://img.shields.io/badge/Recharts-3.10-541415?style=for-the-badge)](https://recharts.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.115+-352C29?style=for-the-badge&logo=fastapi&logoColor=F5F1ED)](https://fastapi.tiangolo.com/)
[![SQLAlchemy](https://img.shields.io/badge/SQLAlchemy-2.0-541415?style=for-the-badge)](https://www.sqlalchemy.org/)

<br />

[Overview](#-1-executive-overview) •
[Brand System](#-2-editorial-brand-system) •
[Capabilities](#-3-platform-capabilities) •
[Architecture](#-4-system-architecture) •
[Route Atlas](#-5-application-route-atlas-17-routes) •
[Quick Start](#-6-quick-start) •
[Roadmap](#-8-engineering-roadmap)

</div>

---

> **Built by Team SENTINELS — KGiSL Institute of Technology (AY 2026–2027)**  
> SUBSENSE eliminates spreadsheet chaos, missed contract renewals, billing discrepancies, and blind revenue forecasting by unifying subscription lifecycles, invoicing, renewals, and predictive risk telemetry into one editorial workspace.

---

## 🎯 1. Executive Overview

<table>
<tr>
<td width="50%" valign="top">

### 🔴 The Recurring-Revenue Bottleneck
- Fragmented customer & tier spreadsheets
- Missed contract renewal & follow-up windows
- Error-prone manual tax, discount & line totals
- Disconnected invoice & multi-rail payment tracking
- Zero forward-looking churn or anomaly visibility

</td>
<td width="50%" valign="top">

### 🟢 The SUBSENSE Operating Model
- Unified **17-route** Next.js 15 App Router workspace
- Deterministic currency, tax & idempotent period keys
- Interactive **Dashboard** with period-synced KPIs & CSV export
- Multi-factor **Renewal Risk**, **Health Score** & **Anomalies** UI
- **FastAPI + SQLAlchemy 2.0** backend with Auth & Renewals API

</td>
</tr>
</table>

| Project Attribute | Details |
| :--- | :--- |
| **Product** | **SUBSENSE** — *Your Subscriptions. Your Revenue. Your Intelligence.* |
| **Target Domain** | B2B SaaS, IT Managed Service Providers (MSPs), Cloud Agencies & SMEs |
| **Engineering Team** | **Team SENTINELS** — KGiSL Institute of Technology (`2026–2027`) |
| **Specs & Contracts** | [Architecture](docs/architecture.md) · [API Contracts](docs/api-contracts.md) · [Database Schema](docs/database-schema.md) · [RBAC Matrix](docs/user-roles.md) |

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

> **Transparency Legend:** `🟢 Live` = Interactive/wired end-to-end · `🟡 UI + Local/Mock` = Frontend UI & client logic active (awaiting API wiring) · `🔵 Backend Ready` = Service/model implemented in FastAPI (`docs/` spec)

### 3.1 Commercial & Subscription Operations
| Module | Capabilities | Frontend Status | Backend Status |
| :--- | :--- | :---: | :---: |
| **Executive Dashboard** | Period-synced KPIs (`30d`/`quarter`/`year`/`all`), interactive Recharts MRR & growth charts, KPI drill-down, safe CSV export | 🟢 Interactive (Mock Store) | 🔵 Schema defined |
| **Customers Directory** | Live search by company/contact/email, active plan count, lifetime spend ledger | 🟡 Search & Table | 🔵 Model & Schema |
| **Products & Variants** | Software/add-on/service catalog with variant pricing (e.g., Odoo Connector `+$560`) | 🟡 Catalog Cards | 🔵 Model & Schema |
| **Subscription Plans** | Daily/Weekly/Monthly/Yearly cycles with lifecycle policy flags (`Auto-close`, `Early close`, `Pause`, `Renew`) | 🟡 Policy Cards | 🔵 Model & Schema |
| **Quotations & Proposals** | Reusable quote templates, validity tracking, subscription conversion workflow | 🟡 Template & Table | 🔵 Model & Schema |
| **Subscriptions Ledger** | Live search + 6 status filter pills (`ALL`, `DRAFT`, `QUOTATION`, `CONFIRMED`, `ACTIVE`, `CLOSED`) | 🟡 Search & Filters | 🔵 Service & Model |

### 3.2 Finance, Billing & Renewals
| Module | Capabilities | Frontend Status | Backend Status |
| :--- | :--- | :---: | :---: |
| **Invoices & Billing Engine** | Local `DRAFT` → `CONFIRMED` transition, itemized invoice inspector modal, CSV receipt export | 🟡 Partial State + Modal | 🔵 Idempotent Billing Service |
| **Payments Ledger** | Settled transaction totals, multi-rail methods (`ACH`, `BANK_TRANSFER`, `CREDIT_CARD`) | 🟡 Summary & Table | 🔵 Payment Service & Model |
| **Discounts & Taxes** | Percentage/fixed discount rules, regional tax rates (`TX 8.25%`, `UK VAT 20%`, `IN IGST 18%`) | 🟡 Config Cards | 🔵 Models & Schemas |
| **Smart Renewals** | Upcoming renewal tracking, 7/3/1-day reminder scheduling, duplicate prevention, renewal history | 🟡 Interactive Notices | 🟢 **6 FastAPI Endpoints Live** |
| **Security & Settings** | Live password policy validator (`>8` chars, upper, lower, special), RBAC persona preview | 🟡 Live Policy Engine | 🟢 **6 Auth Endpoints Live** |

### 3.3 Revenue Intelligence Suite
| Module | Capabilities | Frontend Status | Backend Status |
| :--- | :--- | :---: | :---: |
| **AI Finance Assistant** | Prompt input, suggested queries, conversational history view | 🟡 Prototype UI | 🔵 Rule-based Query Service |
| **Renewal Risk Radar** | Risk scoring (`0–100`), primary friction signals, stateful mitigation action queue | 🟡 Interactive Queue | 🔵 Risk Heuristic Service |
| **Subscription Health** | Normalized composite health scoreboard (`0–100`), usage trend & reliability badges | 🟡 Dynamic Avg + Cards | 🔵 Health Heuristic Service |
| **Invoice Anomalies** | Variance spike flagging (`PRICE_SPIKE`, `DISCOUNT_MISMATCH`, `TAX_ANOMALY`) | 🟡 Alert Cards | 🔵 Anomaly Heuristic Service |

---

## 🏛️ 4. System Architecture

### Layered Platform Architecture
```mermaid
flowchart LR
    subgraph Client ["Frontend — Next.js 15.5 + React 19 + Tailwind v4"]
        Router["App Router (17 Routes)"] --> Shell["DashboardShell (Sidebar, Navbar, Notifications)"]
        Shell --> Modules["Dashboard, Commercial, Billing & Intelligence Views"]
        Modules --> Utils["/lib (calculator.ts, validation.ts, exportCsv.ts)"]
        Modules --> Store["/data (Mock Datasets) + AuthContext"]
    end

    subgraph API ["Backend — FastAPI + Pydantic v2"]
        Gateway["REST API (/api/v1)"]
        Gateway --> AuthRouter["auth.py (6 Endpoints — Live)"]
        Gateway --> RenewalRouter["renewals.py (6 Endpoints — Live)"]
        Gateway -.-> PlannedRouters["Customers, Plans, Subscriptions, Invoices, Payments, Intelligence"]
        PlannedRouters --> Services["billing_service, subscription_service, payment_service, intelligence_service"]
    end

    subgraph Data ["Persistence — SQLAlchemy 2.0"]
        AuthRouter --> ORM["16 Relational ORM Models"]
        RenewalRouter --> ORM
        Services --> ORM
        ORM --> DB[("SQLite (Dev) / PostgreSQL 15+ (Target)")]
    end

    Store -.->|"Target REST Integration"| Gateway
```

### Subscription & Billing State Machine
```mermaid
stateDiagram-v2
    [*] --> Draft : Select customer, plan & variants
    Draft --> Quotation : Issue proposal with expiry countdown
    Quotation --> Confirmed : Customer approves pricing & terms
    Quotation --> Closed : Validity window expires
    Confirmed --> Active : Activation date reached
    Active --> Active : Cycle due → Idempotent Draft Invoice
    Active --> Paused : Temporary suspension (if plan allows)
    Paused --> Active : Resume subscription
    Active --> Closed : Term completed or early cancellation
    Closed --> [*]
```

---

## 🗺️ 5. Application Route Atlas (17 Routes)

<details open>
<summary><strong>Click to collapse/expand all 17 verified Next.js App Router pages</strong></summary>

| Route | Purpose | Key Components |
| :--- | :--- | :--- |
| `/` & `/dashboard` | Executive Business Overview & Alias | `PageHeader`, `MetricCard`, `RevenueChart`, `SubscriptionChart`, `RevenueBreakdown`, `RecentTransactions`, `UpcomingRenewals`, `RenewalRiskOverview`, `SubscriptionHealthSummary`, `ActivityFeed` |
| `/analytics` | Revenue & Cohort Performance | `RevenueChart`, `SubscriptionChart`, `RevenueBreakdown` |
| `/customers` | B2B Client Directory | Search bar, Customer table, Empty state |
| `/products` | Product & Variant Catalog | Product cards, Nested variant pricing tiers |
| `/plans` | Billing Cycle & Policy Matrix | Plan cards, Lifecycle policy indicators (`Check` / `X`) |
| `/quotations` | Proposals & Quote Templates | Template banner, Quotations table |
| `/subscriptions` | Master Subscription Ledger | Search bar, 6 status filter pills, Lifecycle table |
| `/invoices` | Recurring Billing & Receivables | Local `Confirm` action, Invoices table |
| `/payments` | Payment Settlements Ledger | Settled sum KPI, Multi-rail payments table |
| `/discounts` | Promotional & Bulk Rules | Scope, threshold & validity cards |
| `/taxes` | Multi-Region Tax Rules | Default tax badge, Regional tax rate cards |
| `/settings` | Organization & Security Governance | `#company-info`, `#password-policy` live validator, RBAC staff gate |
| `/intelligence/assistant` | Conversational Finance Assistant | Prompt suggestions, Chat stream |
| `/intelligence/renewal-risk` | Churn & Renewal Risk Console | `RenewalRiskOverview`, Smart discount recommendations |
| `/intelligence/health-score` | Account Health Matrix | `SubscriptionHealthSummary` |
| `/intelligence/invoice-anomalies` | Billing Anomaly Inspector | Variance alerts, Severity badges |

</details>

---

## ⚡ 6. Quick Start

### Prerequisites
- **Node.js** `18.18+` (verified on Node `24`) & **npm** `9+`
- **Python** `3.11+`
- **Git**

### 1️⃣ Start the Frontend (`http://localhost:3000`)
```powershell
git clone https://github.com/dtharshini2730-cyber/Subscription_Management_System.git
cd Subscription_Management_System/frontend

npm install
npm run dev
```

| Verification Command | Purpose |
| :--- | :--- |
| `npx tsc --noEmit` | Strict TypeScript type checking |
| `npm run lint` | ESLint 9 code quality checks |
| `npm run build` | Production build (`next build --turbopack`) |

### 2️⃣ Start the FastAPI Backend (`http://localhost:8000/docs`)
```powershell
cd ../backend

python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt

uvicorn app.main:app --reload --port 8000
```
> On startup, `app.main` initializes the database schema (`sqlite:///./subsense.db` by default, with `GUID` dual-dialect support for PostgreSQL) and auto-seeds the default administrator account from `.env`.

---

## 📂 7. Repository Architecture

<details>
<summary><strong>Explore complete verified repository layout</strong></summary>

```text
SUBSENSE/
├── docs/
│   ├── api-contracts.md            # REST endpoint specifications
│   ├── architecture.md             # System & billing engine design
│   ├── database-schema.md          # Relational schema & DDL reference
│   └── user-roles.md               # Admin / Staff / Customer RBAC matrix
├── frontend/
│   ├── public/
│   │   ├── images/                 # UI artwork & reference assets
│   │   └── logo/                   # Official SUBSENSE logos (PNG & SVG)
│   └── src/
│       ├── app/                    # 17 App Router pages + layout.tsx + globals.css
│       ├── components/
│       │   ├── dashboard/          # Charts, KPIs, ledger, renewals, risk, health, feed
│       │   ├── layout/             # DashboardShell, Sidebar, Navbar, Notifications, Profile
│       │   └── ui/                 # Button, Badge, StatusBadge, SubsenseLogo, Card
│       ├── contexts/               # AuthContext (persona & RBAC state)
│       ├── data/                   # 12 structured mock data modules
│       ├── lib/                    # calculator.ts, exportCsv.ts, formatters.ts, validation.ts
│       └── types/                  # 12 TypeScript domain definition modules
└── backend/
    ├── requirements.txt            # FastAPI, SQLAlchemy, PyJWT, bcrypt, Alembic, pytest
    └── app/
        ├── main.py                 # App lifespan, DB init, admin auto-seed, CORS, routers
        ├── core/                   # config.py, dependencies.py, security.py
        ├── db/                     # database.py (SQLite/PostgreSQL), base.py
        ├── models/                 # 16 SQLAlchemy ORM models
        ├── routers/                # auth.py (6 endpoints), renewals.py (6 endpoints)
        ├── schemas/                # 13 Pydantic v2 schema modules
        ├── services/               # billing, intelligence, payment, renewal, subscription
        └── utils/                  # date_utils.py
```

</details>

---

## 🚀 8. Engineering Roadmap

| Phase | Milestone | Reality Check & Current State |
| :---: | :--- | :--- |
| **Phase 1** | **Foundation & Editorial Design System** | `██████████` **Complete** — Next.js 15.5, Tailwind v4 palette, layouts, and `docs/` specs |
| **Phase 2** | **Core Management UI & Dashboard** | `████████░░` **UI Complete / CRUD Pending** — All 17 routes built; Dashboard interactions & CSV hardened |
| **Phase 3** | **Automated Recurring Billing Engine** | `████░░░░░░` **In Progress** — `billing_service.py`, `renewals.py`, and `calculator.ts` built; invoice/sub routers pending |
| **Phase 4** | **Revenue Intelligence & Assistant** | `███░░░░░░░` **In Progress** — 4 intelligence UI views + rule-based backend service ready to connect |
| **Phase 5** | **Full FastAPI + PostgreSQL Integration** | `███░░░░░░░` **In Progress** — 16 models, 13 schemas, 14 endpoints live; remaining routers & frontend API client pending |
| **Phase 6** | **Automated Testing & Cloud Deployment** | `░░░░░░░░░░` **Planned** — `pytest` / E2E test suites, Alembic migrations & container deployment |

---

## 🛡️ Security & Engineering Standards
- **Password Complexity Policy:** Enforces `> 8` characters (9+), uppercase, lowercase, and special character validation ([`validation.ts`](frontend/src/lib/validation.ts)).
- **Role-Based Access Control (RBAC):** Clear operational boundaries across `ADMIN`, `STAFF`, and `CUSTOMER` ([`docs/user-roles.md`](docs/user-roles.md)).
- **Idempotent Billing Guardrails:** Period-key deduplication `(subscription_id, period_start, period_end)` prevents double-billing.
- **Safe CSV Reporting:** Formula-injection sanitization (`=`, `+`, `-`, `@`) and `Blob` download handling ([`exportCsv.ts`](frontend/src/lib/exportCsv.ts)).

---

<div align="center">

### Developed by **Team SENTINELS**
**KGiSL Institute of Technology** · *Department of Computer Science & Engineering / IT* · **Academic Year 2026–2027**

*Academic Project License — All rights reserved by Team SENTINELS.*

</div>
