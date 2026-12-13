# 🏋️ FitTrack — Personal Fitness Tracker

> A personal, minimalist **black-and-white** workout, weight, and daily-log tracker — built for one-handed use, mid-set, mostly on a phone.

---

## Overview

FitTrack is a **mobile-first Progressive Web App (PWA)** with a full REST API backend. It is designed to be quiet, precise, and fast — with numbers as the hero. It supports offline-first logging with background sync, AI-powered coaching summaries, and a comprehensive analytics engine.

---

## Tech Stack

| Layer                  | Technology                                            |
| ---------------------- | ----------------------------------------------------- |
| **Frontend**           | React 18, TypeScript, Vite, Tailwind CSS              |
| **Backend**            | Node.js, Express, TypeScript                          |
| **Database**           | MongoDB (Mongoose ODM)                                |
| **Local DB / Offline** | Dexie (IndexedDB)                                     |
| **Shared Logic**       | `@fitness-app/shared` (npm workspace package)         |
| **AI**                 | Groq (primary, OpenAI-compatible) + Gemini (fallback) |
| **Testing**            | Vitest (unit), Playwright (E2E)                       |
| **Monorepo**           | npm workspaces                                        |
| **Code Quality**       | ESLint, Prettier, Husky, Commitlint                   |

---

## Project Structure

```
fitness-app/
├── apps/
│   ├── api/              # Express REST API
│   │   ├── src/
│   │   │   ├── routes/   # API route handlers
│   │   │   ├── models/   # Mongoose models
│   │   │   ├── services/ # LLM service (Groq + Gemini), coach tools, session helpers
│   │   │   ├── middleware/ # Auth middleware (cookie-based JWT)
│   │   │   └── seed/     # Seed data for plan days
│   │   └── scripts/      # hash-passcode, seed utilities
│   └── web/              # React PWA frontend
│       ├── src/
│       │   ├── components/  # All UI screens and cards
│       │   ├── components/ui/ # Primitive UI components
│       │   ├── api/         # Typed API client
│       │   ├── db/          # Dexie IndexedDB + SyncManager
│       │   ├── hooks/       # PWA install hook
│       │   └── constants/   # Exercise definitions
│       └── public/          # PWA manifest, icons, fonts
├── packages/
│   └── shared/           # Pure business logic (shared by API + web)
│       └── src/
│           ├── types.ts        # Core domain types
│           ├── progression.ts  # Double-progression algorithm
│           ├── volume.ts       # Weekly volume calculator
│           ├── weightMath.ts   # 7-day arithmetic mean weight trend
│           ├── deload.ts       # Deload evaluator
│           ├── effortBalance.ts # Push/pull ratios, RIR breakdown
│           ├── exerciseDetail.ts # Exercise analytics (PRs, stall, 1RM)
│           ├── readinessReviews.ts # Readiness score
│           ├── weeklyStats.ts  # Weekly summary table
│           ├── prs.ts          # PR timeline
│           ├── adherence.ts    # Workout adherence
│           ├── gemini.ts       # Log-parser prompt builders (pure, no AI calls)
│           └── export.ts       # CSV serializers
├── e2e/                  # Playwright offline sync E2E test
├── docs/PRD.md           # Product Requirements Document
└── DESIGN.md             # Design system spec (source of truth)
```

---

## Features

### 🔐 Authentication

- Single-user passcode authentication (bcrypt-hashed)
- JWT stored in an **HTTP-only cookie**
- Rate-limited login endpoint (5 attempts / 15 min)
- `requireAuth` middleware protecting all API routes

---

### 📋 Training Plan Management

- 7-day plan structure (`D1`–`D7`), each day with exercises, sets, rep ranges, and rest times
- Plan days are configurable with `training` or `rest` kind
- Exercises defined with slug, primary/secondary muscles, type (`load` | `bodyweight` | `timed`), and per-exercise increment

---

### 🏃 Session Logging (Core Feature)

- **Start, track, and finish** workout sessions with full set-by-set logging
- **Set row:** load stepper (±2.5 kg), reps field, RIR chips (0 / 1 / 2 / 3+), warm-up flag, done circle
- **Suggested load & reason** per exercise using the double-progression algorithm
- **Previous session comparison** shown inline per exercise
- **Last sets by exercise** pre-loaded on session open
- `clientId` idempotency for offline creates (no duplicate sessions on retry)
- Session statuses: `planned` → `in_progress` → `completed` / `skipped`
- Soft-delete sessions (move to Recycle Bin, restore within 30 days)
- **Duplicate session** — clone a past session with all its sets to today
- Add **past sessions** via `AddPastSessionModal` with a date picker

---

### ⏭️ Skip System

- Skip an **entire session** with a reason: `sick`, `injury_pain`, `fatigue_sleep`, `no_time`, `travel`, `equipment`, `motivation`, `other`
- Skip an **individual exercise** within a session, with the same reason enum
- Skip an **individual set** (set-level skip with optional body-area + severity 1–5)
- **Multi-day skip range** — mark a date range as skipped in one action
- **Shift rest of week** — automatically reschedule remaining plan days when a day is skipped
- **Bottom sheet UI** (`SkipBottomSheet`) with reason list, body area input, and severity selector
- Skip reason breakdown analytics per week

---

### ⏱️ Rest Timer

- Floating pill above the tab bar, auto-starts on set completion
- Tap ± 15 s, swipe or tap × to dismiss
- Haptic feedback on completion (where supported)
- Screen wake-lock during active session

---

### 📅 Daily Log

- Log **weight (kg), steps, sleep hours, calories, protein (g), and a free-text note** per day
- Upsert-safe — editing any field on the same date updates in place
- Shown as a compact card on the Today screen

---

### 📏 Body Measurements

- Track **waist, chest, arm, shoulders** (in cm) per date
- Upsert-safe; `updatedAt` tracked
- Shown in the Progress → Measurements section

---

### 📊 Analytics & Insights Engine (`/api/v1/insights/*`)

| Endpoint                    | What it computes                                                                                   |
| --------------------------- | -------------------------------------------------------------------------------------------------- |
| `/insights/weight`          | 7-day arithmetic mean, daily dots, latest trend point                                              |
| `/insights/progression`     | Double-progression suggestion + reason per exercise                                                |
| `/insights/volume`          | Weekly hard sets per muscle vs. target bands                                                       |
| `/insights/deload`          | Structured deload evaluator with severity score                                                    |
| `/insights/lifts`           | Per-exercise PR timeline, estimated 1RM (Brzycki)                                                  |
| `/insights/weekly-stats`    | Weekly summary table, trend band, rate history, 4/8-week projection, adaptive maintenance estimate |
| `/insights/exercise-detail` | Best set, volume trend, stall detector, fatigue profile, rest adherence, pull-up 1RM               |
| `/insights/effort-balance`  | 4-week rolling volume, RIR breakdown, push/pull ratio, quad/hamstring ratio                        |
| `/insights/readiness`       | Transparent readiness score (sleep, fatigue, rest days)                                            |
| `/insights/pr-timeline`     | Chronological PR events across all exercises                                                       |
| `/insights/weekly-review`   | Full weekly coaching summary (metrics + Gemini AI phrasing)                                        |
| `/insights/skip-reasons`    | Weekly skip reason breakdown by count                                                              |
| `/insights/adherence`       | Weekly adherence rate (sessions completed vs. planned)                                             |

---

### 🤖 AI — Groq + Gemini Integration

FitTrack uses a **provider-agnostic LLM service layer** (`apps/api/src/services/llm/`) with:

- **Primary:** Groq (OpenAI-compatible, `https://api.groq.com/openai/v1`) — fast, free-tier friendly
- **Fallback:** Gemini — used automatically if Groq hits a rate limit (429), request-too-large error (413), or is unavailable

**Rate-limit handling:** reads `x-ratelimit-*` headers and `Retry-After`; backs off on 429, retries once, then fails over. The user sees a friendly message — never a stack trace.

**Token budget per call** (enforced by the service layer):

- System prompt: ≤ 800 tokens (3,200 chars)
- History: last 6 messages only
- Each tool result: ≤ 500 tokens (2,000 chars, truncated with `...[truncated]`)
- `max_tokens`: 600

**Daily usage counter:** requests and tokens tracked per day in MongoDB. The Coach UI shows a warning at 80% of the configured daily budget.

**AI features:**

- **Natural-language workout log parser** — paste any free-text workout log and the LLM (default: Groq `openai/gpt-oss-20b`) parses it into structured sets (exercise match, load, reps, RIR, warm-up flag)
- **Coach chat** — multi-turn, tool-calling coach with 11 data tools (weight trend, volume, session history, deload, readiness, etc.), streamed via Server-Sent Events
- **Weekly review summary** — deterministic rules-based summary (no AI call)
- Prompt builders live in `packages/shared/src/gemini.ts` (pure functions, fully testable, no AI calls)

---

### 📈 Frontend Views & Components

| View / Component             | Description                                                                  |
| ---------------------------- | ---------------------------------------------------------------------------- |
| `TodayView`                  | Plan day summary, "Start Workout" CTA, daily log entry card                  |
| `SessionLogger`              | Full session logging screen with set rows, rest timer, skip controls         |
| `SessionDetailView`          | Read-only session detail with sets table, notes, fatigue                     |
| `HistoryView`                | Paginated, filterable session history (by plan day, exercise, date range)    |
| `RecycleBinView`             | Deleted sessions recoverable within 30 days                                  |
| `ProgressView`               | Exercise chart + PR list; drill into any exercise                            |
| `ExerciseDetailView`         | Detailed analytics: best set, volume trend, stall detection, fatigue profile |
| `DailyView` / `DailyLogForm` | Weight chart + daily log form (weight, steps, sleep, calories, protein)      |
| `WeightChart`                | Interactive weight chart (daily dots + 7-day average line)                   |
| `WeightStatsCard`            | Today's weight, 7-day average, weekly rate                                   |
| `WeeklyStatsTable`           | Weekly summary table with rate history                                       |
| `VolumeView`                 | Weekly hard sets per muscle vs. target bands (bar chart)                     |
| `EffortShareCard`            | RIR breakdown pie / bar + hard-set share %                                   |
| `BalanceRatiosCard`          | Push/pull and quad/hamstring ratios                                          |
| `ReadinessCard`              | Readiness score with component breakdown                                     |
| `MaintenanceCard`            | Adaptive maintenance TDEE estimate                                           |
| `PRTimelineCard`             | Chronological PR events across all exercises                                 |
| `WeeklyReviewCard`           | Weekly coaching card with AI-generated or rules-based summary                |
| `MeasurementsSection`        | Body measurement log and history                                             |
| `ExportSection`              | Download full data as JSON or CSV                                            |
| `AddPastSessionModal`        | Log a session that happened in the past                                      |
| `QuickLogModal`              | Quick daily weight/log entry without leaving the current screen              |
| `SkipBottomSheet`            | Bottom sheet for skip reason, body area, and severity                        |
| `RestTimer`                  | Floating countdown pill                                                      |
| `SyncStatusBadge`            | Live offline/syncing/synced badge                                            |

---

### 🧩 UI Component Library (`components/ui/`)

- `Button` — primary, secondary, ghost; loading state; danger variant
- `Card` — surface card with border and padding
- `Chip` — pill selector (used for RIR chips, filters)
- `Stepper` — ±2.5 load stepper with long-press repeat
- `TabBar` — 5-tab bottom nav (Today, Workout, Progress, Weight, More)
- `Skeleton` — shimmer loading placeholder
- `ConfirmDialog` — two-step confirm for destructive actions
- `UndoSnackbar` — 5-second undo toast for deletes and skips

---

### 🔄 Offline-First Sync

- **Dexie (IndexedDB)** stores sync queue, cached sessions, cached sets, cached daily logs
- `SyncManager` — enqueues operations locally, flushes to the API when online
- Optimistic UI updates — changes appear instantly, sync happens in background
- `clientId` idempotency prevents duplicate creates on retry
- `SyncStatusBadge` shows pending count and flushing state live
- Conflict resolution: last-write-wins via `updatedAt` timestamps
- Auto-flush on network reconnect (`window.addEventListener('online', ...)`)
- **Playwright E2E test** (`e2e/offline-sync.spec.ts`) covering offline queue → reconnect → sync flow

---

### 📤 Data Export

- Export everything (sessions, sets, daily logs, measurements) as **JSON** or **CSV**
- CSV is a single multi-section file with labelled headers per data type
- Triggered from the More tab → Export section

---

### 📱 PWA Support

- `manifest.json` with icons (192×192, 512×512) and Apple touch icon
- `usePWAInstall` hook for Add-to-Home-Screen prompt
- Geist (variable) + JetBrains Mono (variable) fonts self-hosted as WOFF2
- Vite PWA plugin for service worker and asset caching

---

### 🎨 Design System

- Strict **monochrome** palette — black, white, greys only; `danger` red for destructive actions
- Full **light + dark** theme via CSS custom properties, follows system preference, overridable with `data-theme`
- Typography: Geist for text, JetBrains Mono for all numbers (tabular figures)
- Spacing on a **4px grid**; controls 48px, stepper buttons 56px, min tap target 44px
- Flat elevation (no shadows) — hierarchy from `surface` / `surface-raised` / `border`
- Motion: only `transform` + `opacity`; `prefers-reduced-motion` respected
- WCAG 2.2 AA contrast targets

---

### 🧪 Testing

- **Unit tests** (Vitest) for every shared business logic module and all major frontend components
- **API integration tests** (Vitest + supertest) for every route: auth, sessions, sets, daily logs, insights, sync, export, deload, volume, etc.
- **E2E test** (Playwright) for the offline sync flow

---

## Getting Started

### Prerequisites

- Node.js 24 LTS (see [`.node-version`](.node-version) for the CI and Render version)
- MongoDB (local or Atlas)

### Environment Variables

Copy `.env.example` to `apps/api/.env` and fill in:

```env
# Server
NODE_ENV=development
PORT=3001

# Database
MONGODB_URI=mongodb://localhost:27017/fitness-app

# Security (JWT_SECRET must be at least 32 characters in production)
JWT_SECRET=change_me_to_a_random_64_byte_hex_string_32_chars_min
PASSCODE_HASH=$2b$12$...

# CORS (exact comma-separated origin allow-list)
CORS_ORIGIN=http://localhost:5173

# AI — Provider Config
LLM_PROVIDER_PRIMARY=groq          # groq | gemini
LLM_PROVIDER_FALLBACK=gemini       # groq | gemini | none

# Groq (primary — get key at https://console.groq.com/keys)
GROQ_API_KEY=your-groq-key
GROQ_MODEL_CHAT=openai/gpt-oss-120b
GROQ_MODEL_PARSER=openai/gpt-oss-20b

# Gemini (fallback + vision — optional when fallback=gemini)
GEMINI_API_KEY=your-gemini-key
GEMINI_MODEL=gemini-2.5-flash

# Daily budget — warning shown in Coach UI at 80%
LLM_DAILY_REQUEST_BUDGET=200
LLM_DAILY_TOKEN_BUDGET=50000

# Keepalive (optional)
RENDER_EXTERNAL_URL=
```

### Install & Run

```bash
# Install all dependencies
npm install

# Start API + Web dev servers concurrently
npm run dev
```

The API runs on `http://localhost:3000` and the web on `http://localhost:5173`.

### Seed Data

```bash
# Hash a passcode for login
npx ts-node apps/api/scripts/hash-passcode.ts

# Seed plan days
npx ts-node apps/api/scripts/seed.ts
```

### Build

```bash
npm run build
```

### Test

```bash
# Unit + integration tests
npm test

# Isolated mobile E2E tests (no running app or .env needed)
npm run build:shared
npx playwright install chromium webkit
npm run test:e2e
```

---

## API Reference (v1)

All endpoints are prefixed with `/api/v1` and require authentication (cookie JWT) except `/api/v1/auth/login` and `/api/v1/health`.

| Method             | Path                            | Description                           |
| ------------------ | ------------------------------- | ------------------------------------- |
| `POST`             | `/auth/login`                   | Login with passcode                   |
| `POST`             | `/auth/logout`                  | Clear session cookie                  |
| `GET`              | `/health`                       | Health check                          |
| `GET`              | `/today`                        | Today's plan day + last sets          |
| `GET/POST`         | `/plan`                         | Get / create plan days                |
| `GET/PATCH/DELETE` | `/plan/:key`                    | Manage a plan day                     |
| `GET/POST`         | `/sessions`                     | List / create sessions                |
| `GET`              | `/sessions/history`             | Paginated + filtered history          |
| `GET`              | `/sessions/recycle-bin`         | Soft-deleted sessions                 |
| `GET/PATCH/DELETE` | `/sessions/:id`                 | Get / update / soft-delete session    |
| `PATCH`            | `/sessions/:id/exercises/:slug` | Skip / unskip an exercise             |
| `POST`             | `/sessions/:id/duplicate`       | Clone session to today                |
| `POST`             | `/sessions/:id/restore`         | Restore from recycle bin              |
| `GET/POST`         | `/sets`                         | List / create sets                    |
| `PATCH/DELETE`     | `/sets/:id`                     | Update / soft-delete a set            |
| `GET/POST`         | `/daily`                        | Get / upsert daily logs               |
| `GET/POST/PATCH`   | `/measurements`                 | Body measurements                     |
| `POST`             | `/sync`                         | Batch sync queue flush                |
| `POST`             | `/log-parser`                   | Parse free-text log with Gemini       |
| `GET`              | `/export`                       | Export all data (JSON or CSV)         |
| `GET`              | `/insights/weight`              | Weight trend data                     |
| `GET`              | `/insights/progression`         | Load/rep suggestion per exercise      |
| `GET`              | `/insights/volume`              | Weekly volume per muscle              |
| `GET`              | `/insights/deload`              | Deload recommendation                 |
| `GET`              | `/insights/lifts`               | Lift progress + PRs                   |
| `GET`              | `/insights/weekly-stats`        | Weekly summary table + projections    |
| `GET`              | `/insights/exercise-detail`     | Full per-exercise analytics           |
| `GET`              | `/insights/effort-balance`      | Effort share + muscle balance         |
| `GET`              | `/insights/readiness`           | Readiness score                       |
| `GET`              | `/insights/pr-timeline`         | PR event timeline                     |
| `GET`              | `/insights/weekly-review`       | Weekly coaching summary + AI phrasing |
| `GET`              | `/insights/skip-reasons`        | Skip reason breakdown                 |
| `GET`              | `/insights/adherence`           | Weekly adherence rate                 |

---

## 🚀 Deploying to Render

FitTrack is designed to deploy on **Render** as two services: a Web Service for the API and a Static Site for the React PWA frontend.

Use the repository root for both services so Render reads `.node-version`. Check that any
`NODE_VERSION` override matches that file before deployment.

### 1. API Web Service

1. Create a new **Web Service** connected to your repository.
2. Configure settings:
   - **Environment:** `Node`
   - **Root Directory:** _(leave blank for repo root)_
   - **Build Command:**
     ```bash
     npm ci && npm run build --workspace=packages/shared && npm run build --workspace=apps/api
     ```
   - **Start Command:**
     ```bash
     npm run start --workspace=apps/api
     ```
   - **Health Check Path:** `/api/v1/health`
3. Add Environment Variables:
   | Variable                   | Value / Description                                               |
   | -------------------------- | ----------------------------------------------------------------- |
   | `NODE_ENV`                 | `production`                                                      |
   | `PORT`                     | `10000` _(Render sets this automatically)_                        |
   | `MONGODB_URI`              | `mongodb+srv://...` _(Atlas connection string)_                   |
   | `JWT_SECRET`               | 64-character random string _(min 32 chars enforced)_              |
   | `PASSCODE_HASH`            | Bcrypt hash from `apps/api/scripts/hash-passcode.ts`              |
   | `CORS_ORIGIN`              | Exact frontend URL, e.g. `https://fittrack-web.onrender.com`      |
   | `LLM_PROVIDER_PRIMARY`     | `groq` _(default)_                                                |
   | `LLM_PROVIDER_FALLBACK`    | `gemini` _(default)_                                              |
   | `GROQ_API_KEY`             | Groq API key from https://console.groq.com/keys                   |
   | `GROQ_MODEL_CHAT`          | `openai/gpt-oss-120b` _(default)_                                 |
   | `GROQ_MODEL_PARSER`        | `openai/gpt-oss-20b` _(default)_                                  |
   | `GEMINI_API_KEY`           | _(Optional)_ Google AI Studio key — used as fallback              |
   | `GEMINI_MODEL`             | `gemini-2.5-flash` _(default fallback model)_                     |
   | `LLM_DAILY_REQUEST_BUDGET` | `200` _(requests/day before coach warns user)_                    |
   | `LLM_DAILY_TOKEN_BUDGET`   | `50000` _(tokens/day before coach warns user)_                    |
   | `RENDER_EXTERNAL_URL`      | _(Optional)_ URL of the service for automated self-ping keepalive |

> [!NOTE]
> `trust proxy` is set to `1` by default in Express, allowing Render's reverse proxy to pass through the real client IP for login rate limiting.

### 2. Frontend Static Site

1. Create a new **Static Site** on Render.
2. Configure settings:
   - **Build Command:**
     ```bash
     npm ci && npm run build --workspace=packages/shared && npm run build --workspace=apps/web
     ```
   - **Publish Directory:** `apps/web/dist`
3. Add Environment Variable:
   - `VITE_API_URL`: `https://your-api-service.onrender.com/api/v1`

---

## 💾 Database Backup & Disaster Recovery

### Option 1: Built-in In-App Export

Navigate to **More → Export** to download full workout data (sessions, sets, daily logs, measurements) as:

- **JSON:** Complete raw backup format.
- **CSV:** Multi-table document compatible with spreadsheet software.
  Alternatively, request the authenticated endpoint directly:

```bash
curl -H "Cookie: token=<JWT>" "https://your-api.onrender.com/api/v1/export?format=json" -o backup.json
```

### Option 2: Local CLI Backup Script

Run the automated dump script from the API workspace:

```bash
npm run export-backup --workspace=apps/api
```

This queries all active database models and generates a timestamped snapshot in `apps/api/backups/backup-<ISO-DATE>.json`.

### Option 3: MongoDB Atlas Managed Backups

If using MongoDB Atlas in production:

1. Enable continuous cloud backups via Atlas UI under **Database Deployments → Backup**.
2. For command-line dumps:
   ```bash
   mongodump --uri="<MONGODB_URI>" --out=./atlas-backup-$(date +%F)
   ```
3. To restore:
   ```bash
   mongorestore --uri="<MONGODB_URI>" ./atlas-backup-<DATE>/<DB_NAME>
   ```

---

## 🔧 Troubleshooting

- **Server refuses to start (`JWT_SECRET must be at least 32 characters long`):**
  In production (`NODE_ENV=production`), startup is blocked if `JWT_SECRET` is weak or missing. Generate a strong key:
  ```bash
  node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
  ```
- **Login fails with 429 Too Many Requests:**
  Login is rate-limited to 5 attempts per 15-minute window per IP. Wait 15 minutes or flush the rate limit cache.
- **CORS error in browser console:**
  Verify that `CORS_ORIGIN` matches the exact client URL (including `https://` without a trailing slash).
- **Gemini AI summaries / parser return 404 or fails:**
  Confirm `GROQ_API_KEY` is set in the environment. If GROQ is not configured, set `LLM_PROVIDER_PRIMARY=gemini` and add `GEMINI_API_KEY`. Both providers degrade gracefully when their key is absent — the server falls back to whichever provider is configured.
- **Log parser returns 429 Too Many Requests:**
  The natural language parser is protected by a 20 request / 10-minute rate limit.
- **Missing or expired deleted workout sessions:**
  Soft-deleted sessions and their child set logs are retained in the Recycle Bin for 30 days. After day 30, they are automatically purged by the scheduled background cleaner and cannot be restored.
- **Weight trend not showing weekly rate:**
  The 7-day arithmetic mean requires at least 4 daily log entries within a 7-day sliding window to calculate a reliable weekly rate.
