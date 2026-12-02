<div align="center">

<img src="mobile/assets/images/logo.png" alt="ArthSaathi Logo" width="96" height="96" />

# ArthSaathi (ಅರ್ಥಸಾಥಿ)

**Daily Income-Aware Financial Inclusion & Resilience Companion for India's Informal Workers**

[![Domain](https://img.shields.io/badge/Domain-FinTech-2DD4BF?style=for-the-badge&labelColor=0A0A0A)](https://arthsaathi-2ibc.onrender.com)
[![Team](https://img.shields.io/badge/Team-SkillX%20%7C%2026NGB20252-F9FF73?style=for-the-badge&labelColor=0A0A0A)](#team--project-overview)
[![Mobile](https://img.shields.io/badge/Expo-SDK%2058%20%7C%20RN%20%2B%20Web-64E78E?style=for-the-badge&labelColor=0A0A0A)](mobile/)
[![Backend](https://img.shields.io/badge/FastAPI-Python%203.12%20%2B%20Gemini%20AI-70A1FF?style=for-the-badge&labelColor=0A0A0A)](backend/)
[![Tests](https://img.shields.io/badge/Tests-59%20Mobile%20%7C%2019%20API-DDA0FF?style=for-the-badge&labelColor=0A0A0A)](#testing--verification)

> **Replaces rigid monthly budgeting with a daily rolling liquidity engine that answers one clear question every morning:**
> *"How much can I safely spend today without putting my upcoming rent, EMI, or emergency cushion at risk?"*

[Live Web App](https://arthsaathi-2ibc.onrender.com) · [Admin Dashboard](https://arthsaathi-2ibc.onrender.com/admin) · [API Docs](https://arthsaathi-2ibc.onrender.com/docs) · [Architecture](docs/ARCHITECTURE.md) · [API Reference](docs/API.md)

</div>

---

## Team & Project Overview

| Field | Details |
| --- | --- |
| **Team ID** | `26NGB20252` |
| **Team Name** | **SkillX** |
| **Domain** | FinTech |
| **Focus Area** | Financial Inclusion and Financial Resilience for Informal Workers |
| **Build Type** | Software (Offline-First Mobile App + Progressive Web App + AI/ML Backend + Admin Analytics) |

**Problem Statement:** Informal workers with irregular incomes — delivery riders, auto drivers, street/flower vendors, and daily-wage earners — often struggle to plan essential expenses, prepare for emergencies, and manage upcoming bills. **ArthSaathi** helps them make informed daily financial decisions through accessible, income-aware, voice-first budgeting in **Kannada (`ಕನ್ನಡ`) and English**.

---

## Key Features

| Module | What It Does |
| --- | --- |
| **Safe-to-Spend Today Engine** | Pure integer-paise daily liquidity formula (`Total Balance − Upcoming Bills − Protected Buffer`) with a Traffic-Light Ring (**On Track / Tight Margin / Bill Risk**) and 1-tap **Kannada & English Read-Aloud (TTS)**. |
| **Live Gemini Multimodal Voice AI** | Tap and speak naturally in **Kannada, Kanglish, or English** (e.g., *"Petrol ge 120 rupees kharchu"* or *"Swiggy payout 950 bandide"*). Server-side Gemini Audio ASR + JSON intent extractor parses type, ₹ amount, category, and Cash/UPI with automatic model fallback. |
| **Calculator Balance & Dual Wallets** | Tracks **Cash in hand** and **Bank/UPI** separately. Built-in calculator keypad (`+ − × ÷`), quick `₹50–₹1,000` chips, Expense / Income / Cash⇄UPI Transfer, and direct balance editing. |
| **7-Day Income Forecaster (Offline + ML)** | Starts offline using a day-of-week median model (Min / Expected / Max) and upgrades automatically to a server-side **scikit-learn Gradient Boosted Trees (GBDT)** model once 21+ days are synced. |
| **Bills Ring-Fencing & Earning Goals** | Lock custom rupee reserves toward Rent/EMI/Utilities, set dated & timed Earning Goals with an interactive calendar picker, and receive **100% offline Android/iOS notifications**. |
| **What-If Resilience Simulator** | Zero-jargon financial safety planner built for non-technical users: 1-tap real-life stories (*Normal Week*, *Sick 3 Days*, *Slow Week*), **0–100 Financial Health Score**, plain-rupee daily savings & trim sliders, and 1-tap **Accept & Set Goal**. |
| **SMS 1-Tap Import & PDF Statements** | On-device Bank/UPI SMS parser (raw SMS never leaves the phone) plus **custom date-range PDF statements** giving gig workers verifiable income proof for micro-credit. |
| **Rounded Neo-Brutalist UI & Trial Mode** | High-contrast WCAG AA rounded Neo-Brutalist design with instant `ಕನ್ನಡ \| EN` switching, cross-platform confirmation dialogs, and **1-tap Trial Mode** so anyone can explore with zero signup friction. |
| **Admin Analytics Web Dashboard (`/admin`)** | Standalone role-protected Neo-Brutalist web dashboard with live KPI cards, 7D/14D/30D Cashflow charts, Cash vs UPI split, Voice/Manual/SMS adoption, Occupation breakdown, and DPDP-safe aggregate analytics. |

---

## System Architecture

```mermaid
flowchart LR
    subgraph Client["Mobile (Expo SDK 58) & Web SPA"]
        UI["Rounded Neo-Brutalist UI<br/>EN / ಕನ್ನಡ + TTS + Trial Mode"]
        CORE["Pure TS Financial Core<br/>Safe-to-Spend • Forecaster • Simulator"]
        DB["Local-First Storage<br/>SQLite (Drizzle) / Web LocalStorage"]
        UI --> CORE
        UI --> DB
    end

    subgraph Server["FastAPI Backend (Docker / Render)"]
        API["REST API (/api/*)<br/>Auth OTP/JWT • Sync • Voice • Forecast"]
        AI["Gemini Multimodal ASR + Intent<br/>+ scikit-learn GBDT Forecaster"]
        ADMIN["Admin Web Dashboard<br/>/admin + /api/admin/*"]
        PG[("PostgreSQL 16<br/>(SQLite in local dev)")]
        API --> AI
        API --> PG
        ADMIN --> PG
    end

    DB <-->|"Idempotent Offline Sync"| API
    UI -->|"Audio Upload (XHR/Fetch)"| API
```

---

## Security & DPDP Act 2023 Compliance

- **Hardened Authentication**: Single-use salted HMAC 6-digit OTPs (5-minute TTL, max 5 attempts) exchanging for HS256-signed JWTs (`pyjwt`). Separate role-scoped admin JWT (`ADMIN_PASSWORD`) for `/admin`.
- **Zero Client Secrets**: Gemini, Twilio, and JWT secrets live strictly server-side — never inside `EXPO_PUBLIC_*`.
- **Defense in Depth**: Strict per-user tenant isolation on sync/reads, per-IP rate limiting, Content-Security-Policy (CSP), HSTS, and `X-Frame-Options: DENY`.
- **DPDP Act 2023 User Rights**: Explicit consent gates before microphone or SMS parsing, on-device SMS parsing, and **1-Tap Delete All Data** (`DELETE /api/me` + local database/PIN/notification wipe).

---

## Monorepo Structure

```text
arthisathi/
├── Dockerfile                     # Multi-stage build: Expo Web export + FastAPI + /admin
├── docker-compose.yml             # Local full-stack container + PostgreSQL 16
├── render.yaml                    # 1-click Render Blueprint (web service + managed Postgres)
├── mobile/                        # Expo SDK 58 (React Native + Web, TypeScript strict, Expo Router)
│   ├── app/                       # login, (tabs)/index|ledger|bills|simulate, voice-modal, sms-modal, settings, lock
│   ├── src/
│   │   ├── core/                  # Pure TS engines: safeToSpend, simulator, forecaster, smsParser, voiceParserMock, money
│   │   ├── db/                    # Drizzle schema, SQLite + Web clients, repositories, Ramesh/Lakshmi demo seeds
│   │   ├── services/              # auth, api, sync, voice (XHR/Fetch), notifications, appLock, tts, pdfExport
│   │   ├── store/                 # Zustand finance store + derived selectors
│   │   ├── components/            # Brutal, StatusRing, EditBalanceModal, ExportPdfModal, AppAlertHost, BillCard, ...
│   │   ├── utils/                 # Cross-platform appAlert confirmation queue
│   │   ├── i18n/                  # en.json & kn.json (100% key parity enforced by Jest)
│   │   └── theme/                 # Rounded Neo-Brutalist palette + WCAG AA contrast tokens
│   └── __tests__/                 # 59 Jest unit tests across 11 suites
├── backend/                       # FastAPI (Python 3.12, SQLAlchemy 2, Alembic, Pydantic v2, scikit-learn)
│   ├── app/
│   │   ├── main.py                # Auth, Sync, Voice, Forecast, DPDP Erasure & SPA static serving
│   │   ├── admin.py               # Role-protected /api/admin/* analytics + /admin HTML route
│   │   ├── security.py            # HMAC OTP, JWT, rate limiting & security headers
│   │   ├── static/admin.html      # Standalone Neo-Brutalist Admin Panel dashboard
│   │   └── services/              # Gemini ASR/Intent, Twilio SMS, GBDT Forecaster
│   └── tests/                     # 19 pytest API & admin security/analytics tests
└── docs/                          # ARCHITECTURE.md, API.md, ASSUMPTIONS.md, arthsaathi-master-flow.svg
```

---

## Quick Start

### 1. Mobile App (Expo Go & Web)

```bash
cd mobile
cp .env.example .env
npm install
npx expo start
```

- Press `w` for Web, `a` for Android emulator, or scan the QR code in **Expo Go**.
- **Zero-setup Trial Mode**: Tap **Explore in Trial Mode** on the login screen to load sample data immediately.
- **Offline Mock OTP**: When `EXPO_PUBLIC_USE_MOCKS=true`, any 10-digit number works with OTP `123456`.
- **Live Backend Mode**: Set `EXPO_PUBLIC_USE_MOCKS=false` and `EXPO_PUBLIC_API_URL=https://arthsaathi-2ibc.onrender.com/api` (or `http://localhost:8000` for local FastAPI — Expo Go automatically resolves `localhost` to your LAN IP).

### 2. FastAPI Backend (Local Dev)

```bash
cd backend
cp .env.example .env
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

- Interactive Swagger UI: `http://localhost:8000/docs`
- Admin Dashboard: `http://localhost:8000/admin` (defaults to `admin123` in local dev when `APP_ENV=development`; set `ADMIN_PASSWORD` in production)

### 3. Full Stack via Docker Compose (Web App + API + PostgreSQL 16)

```bash
docker compose up --build
```

- App + API: `http://localhost:8000`
- Admin Panel: `http://localhost:8000/admin`

### 4. Deploy to Render (Blueprint)

Connect this repository on [Render](https://render.com) using [render.yaml](render.yaml) and configure the two synced secrets in Render Dashboard:
- `GEMINI_API_KEY` — Google Gemini API key for live Kannada/Kanglish/English Voice AI
- `ADMIN_PASSWORD` — Strong password for the `/admin` analytics dashboard

### 5. Build Android Preview APK (EAS)

```bash
cd mobile
npx eas-cli login
npx eas-cli build -p android --profile preview
```

---

## Environment Variables

| File | Variable | Default | Description |
| --- | --- | --- | --- |
| `mobile/.env` | `EXPO_PUBLIC_USE_MOCKS` | `true` | `true` for offline mock OTP/voice; `false` for live FastAPI backend |
| `mobile/.env` | `EXPO_PUBLIC_API_URL` | `http://localhost:8000` | Backend base URL (e.g., `https://arthsaathi-2ibc.onrender.com/api`) |
| `backend/.env` | `DATABASE_URL` | `sqlite:///./arthsaathi.db` | SQLite locally or PostgreSQL connection string in production |
| `backend/.env` | `JWT_SECRET` | *(generated in prod)* | 32+ char HS256 signing secret |
| `backend/.env` | `USE_MOCKS` | `true` | `false` to enable live Gemini ASR/Intent |
| `backend/.env` | `ASR_PROVIDER` | `mock` | `gemini`, `bhashini`, `sarvam`, or `mock` |
| `backend/.env` | `GEMINI_API_KEY` | — | Server-side Gemini key (never placed in `mobile/.env`) |
| `backend/.env` | `OTP_DELIVERY` | `demo` | `demo` (returns OTP in response for evaluators) or `twilio` (real SMS) |
| `backend/.env` | `ADMIN_PASSWORD` | `admin123` *(dev only)* | Password for `/admin` analytics dashboard |

---

## Testing & Verification

### Mobile (`59/59` Jest tests, TypeScript strict, ESLint, Web Export)

```bash
cd mobile
npm run typecheck   # tsc --noEmit (0 errors)
npm run lint        # eslint . (0 errors)
npm test            # 59 unit tests across 11 suites (core, i18n parity, WCAG contrast, PDF, delete flows)
npx expo export --platform web
```

### Backend (`19/19` pytest tests)

```bash
cd backend
PYTHONPATH=. .venv/bin/pytest -v
```

---

## 3-Minute Demo Walkthrough

1. **Instant Start (0:00–0:20)** — Open [arthsaathi-2ibc.onrender.com](https://arthsaathi-2ibc.onrender.com) (or Expo Go) and tap **Explore in Trial Mode**, or log in via OTP and long-press `ArthSaathi • Version 1.0.0` in **Settings** to load **Ramesh (24-day Delivery Rider)** or **Lakshmi (14-day Kannada Flower Vendor)**.
2. **Home, Safe-to-Spend & Instant Kannada Toggle (0:20–0:55)** — Show the **Safe-to-Spend Today** ring, one-line bill insight, and 7-day forecast strip. Tap **`ಕನ್ನಡ | EN`** to switch every label live and tap **Read Aloud (`ಓದಿ ಕೇಳಿ`)** for TTS audio.
3. **Live Voice AI & Calculator Balance (0:55–1:35)** — Tap the center **Mic** dock, speak *"Petrol ge 120 rupees kharchu"* (or tap an example), and save in 1 tap. Tap the **Total Balance** card to show the built-in `+ − × ÷` calculator keypad and Cash⇄UPI transfer mode.
4. **Bills, Earning Goals & Simulator (1:35–2:25)** — Open **Bills** to lock custom ₹ reserves or add a timed Earning Goal. Open **Simulate** to tap **Sick 3 days**, watch the **0–100 Health Score** react live, adjust daily savings, and tap **Accept & Set Goal**.
5. **PDF Proof, DPDP Erasure & Admin Panel (2:25–3:00)** — Export a custom date-range **PDF Statement** in Settings, highlight **1-Tap Delete All Data**, and open [`/admin`](https://arthsaathi-2ibc.onrender.com/admin) to showcase live aggregate fintech analytics.

---

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — System design, offline-first sync & APK optimization
- [docs/API.md](docs/API.md) — FastAPI REST endpoints & idempotent sync contract
- [docs/ASSUMPTIONS.md](docs/ASSUMPTIONS.md) — Product assumptions, Expo Go vs Dev Build matrix & DPDP Act 2023 notes
- [docs/arthsaathi-master-flow.svg](docs/arthsaathi-master-flow.svg) — End-to-end master flow diagram
