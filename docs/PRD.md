# Personal Fitness Tracker: Product Requirements Document

Version 1.0. Owner: Prince Kumar. Purpose: the single source of truth for scope, stack, data, rules and milestones. Copy this into the repo as `docs/PRD.md` so the coding agent can read it.

## 1. Summary

A single-user, mobile-first web app (installable PWA) to log a 6-day push/pull/legs home workout, daily bodyweight and daily basics, with transparent progression guidance. It replaces logging in a notes app.

**Problems today:** manual notes, no progression math, no weekly volume per muscle, no weight trend.

**Goals**

1. Log a set in 3 taps or fewer.
2. Show last session's numbers and a suggested target for every exercise.
3. Show the 7-day average bodyweight and the weekly rate of change.
4. Show weekly hard sets per muscle against target bands.
5. Work fully offline and sync later.

**Non-goals (v1):** social features, multiple users, payments, wearable integrations, meal-plan generation.

## 2. User and context

- One user, lean bulking: about 2,700 kcal and 120-130 g protein a day, about 59-60 kg, target gain 0.25-0.3 kg per week.
- Trains at home: pull-up shelf rack, adjustable dumbbells from 2.5 to 15 kg per hand in 2.5 kg steps, an extra pair of 5.6 kg dumbbells, a loadable backpack, a pillow bench. Park bar used for dips and muscle-up work.
- Units are kg. All dates are local dates in Asia/Kolkata (IST), stored as `YYYY-MM-DD`.

## 3. Product principles

- Fast over fancy: the logging screen is the product.
- Offline-first: logging never waits for the network.
- Transparent advice: every suggestion shows the rule that produced it.
- Data is portable: full JSON and CSV export.
- Plan is data, not code: editable in the app.
- Test-driven development and small conventional commits.

## 4. Tech stack

- **Frontend:** React, Vite, TypeScript, Tailwind CSS, TanStack Query, Dexie (IndexedDB) for the offline queue, Recharts, PWA service worker.
- **Backend:** Node, Express, TypeScript, Mongoose, MongoDB Atlas. Auth is a single-user passcode that issues a JWT in an httpOnly cookie. Helmet, CORS allow-list, rate limiting.
- **AI:** Gemini API, called from the server only (milestone M8).
- **Testing:** Vitest (unit), Supertest with mongodb-memory-server (API), Playwright (end to end).
- **Tooling:** ESLint, Prettier, Husky, commitlint (Conventional Commits).
- **Repo layout (npm workspaces):** `apps/web`, `apps/api`, `packages/shared`. Pure logic (progression, weekly volume, weight maths, date helpers) lives in `packages/shared` so it is easy to test first.

## 4a. Calendar mapping

Monday to Saturday map to D1 to D6, Sunday is D7 (rest). The user can override which plan day a session uses (for example after a missed day).

## 5. Seed data: the training plan

All sets end 0-2 reps from failure (RIR 0-2). Format: exercise, sets x reps, primary muscle.

**D1 Push A**

- Incline DB press, 4x12-20, chest
- Lateral raise, 4x12-20, side delts
- Seated DB shoulder press, 2x8-12, front delts
- DB fly, 3x12-15, chest
- Overhead DB triceps extension, 3x10-15, triceps
- Single-arm overhead extension, 2x12-15, triceps

**D2 Pull A**

- Weighted pull-up, 4x4-6, lats
- One-arm DB row, 3x12-20, lats
- DB pullover, 3x12-15, lats
- Rear delt raise, 4x15-25, rear delts
- Incline-style DB curl, 3x10-15, biceps
- Hammer curl, 2x10-15, biceps

**D3 Legs A**

- Bulgarian split squat, 3x8-12, quads
- Heel-elevated goblet squat, 3x12-20, quads
- Sissy squat, 2x8-15, quads
- Single-leg calf raise, 4x12-20, calves
- Lying leg raise, 3x10-20, abs
- Weighted crunch, 3x12-20, abs

**D4 Push B**

- Low-incline DB press, 4x12-20, chest
- Lateral raise, 4x15-25, side delts
- Seated DB shoulder press, 2x10-15, front delts
- Deficit push-up, 2xmax, chest
- DB skullcrusher, 2x10-15, triceps
- Single-arm overhead extension, 2x12-15, triceps

**D5 Pull B**

- Pull-up (bodyweight), 4x6-10, lats
- Two-arm bent-over DB row, 4x8-15, lats
- Paused single-arm row, 2x12-20, lats
- Rear delt fly, 4x15-25, rear delts
- DB shrug, 3x12-20, traps
- Standing DB curl, 3x8-12, biceps
- Reverse curl, 2x10-15, forearms

**D6 Legs B**

- Staggered or single-leg DB Romanian deadlift, 3x8-12, hamstrings
- Sliding leg curl, 4x8-15, hamstrings
- DB hip thrust (backpack plus dumbbell), 3x12-20, glutes
- Single-leg calf raise, 4x12-20, calves
- Weighted crunch, 3x12-20, abs
- Lying leg raise, 2x10-20, abs

**D7 Rest**

Extras for later: a muscle-up skill block (explosive pull-ups, false grip hang, chest-to-bar pull-ups, straight-bar dips, low-bar transition) logged separately.

## 6. Business rules

**Hard set:** a logged, non-warm-up set with RIR 2 or lower.

**Double progression (per exercise):**

- If every working set in the last session reached the top of the rep range at RIR 2 or lower, suggest the next load and reset the target to the bottom of the range.
- Load increments: 2.5 kg per hand for dumbbell lifts, 2.5 kg for weighted pull-ups and backpack loads. Allowed dumbbell loads are 2.5 to 15 kg in 2.5 kg steps, plus the 5.6 kg pair.
- At the 15 kg cap, suggest non-load progressions instead: pause at the stretch, slower lowering, one-arm variation, backpack loading, or eccentric overload (lift with two arms, lower with one).
- Bodyweight exercises progress by reps first, then added load.
- Otherwise suggest the same load and beating the last session's total reps.
- Every suggestion carries a short `reason` string shown in the UI.

**Bodyweight trend:**

- 7-day moving average, computed only when the window has at least 4 entries.
- Weekly rate is the 7-day average minus the 7-day average from 7 days earlier.
- Flag "gaining fast" above 0.35 kg per week and "stalled" below 0.1 kg per week for 2 weeks running. Flags are suggestions, not alarms.

**Weekly volume:** sum of hard sets per primary muscle, Monday to Sunday. Default target bands (editable in settings): chest 12-20, lats 12-20, side delts 8-16, rear delts 8-16, triceps 8-16, biceps 8-16, quads 6-12, hamstrings 6-12, glutes 3-9, calves 6-12, abs 6-12.

**Deload suggestion:** if total reps drop on 3 or more exercises across two consecutive sessions and the user marks fatigue 4 or higher (or sleep under 6 hours), suggest cutting sets by about 40% for a week.

## 7. Data model (Mongoose)

- `Exercise`: slug, name, primaryMuscle, secondaryMuscles\[\], type (load, bodyweight, timed), increment, notes.
- `PlanDay`: key (D1-D7), name, kind (training or rest), items\[\] of { exercise, sets, repMin, repMax, restSec, notes }.
- `Session`: date, planDayKey, startedAt, finishedAt, notes, fatigue (1-5).
- `SetLog`: sessionId, exercise, setIndex, load, loadUnit (per hand or total), reps, rir, isWarmup, clientId, updatedAt.
- `DailyLog`: date (unique), weightKg, steps, sleepHours, calories, proteinG, note.
- `Measurement`: date, waist, chest, arm, shoulders (M9).
- `Settings`: targets, increments, timezone.

Every write from the client carries a `clientId` so offline sync is idempotent. Conflict rule: last write wins by `updatedAt`.

## 8. API (REST, JSON, `/api/v1`)

- Auth: `POST /auth/login`, `POST /auth/logout`.
- Private integration: [`GET /integrations/lifeos/summary`](LIFEOS_INTEGRATION.md) reads synchronized training and Daily data using only a dedicated bearer token.
- Plan: `GET /plan`, `PUT /plan/:key`.
- Sessions: `POST /sessions`, `GET /sessions?from&to`, `GET /sessions/:id`, `PATCH /sessions/:id`, `DELETE /sessions/:id`.
- Sets: `POST /sessions/:id/sets`, `PATCH /sets/:id`, `DELETE /sets/:id`.
- Daily log: `PUT /daily/:date`, `GET /daily?from&to`.
- Insights: `GET /insights/progression?exercise=`, `GET /insights/volume?week=`, `GET /insights/weight?from&to`.
- Sync: `POST /sync` (batch of queued operations).
- Export: `GET /export?format=json|csv`.
- AI (M8): `POST /log/parse`.

## 9. Screens and UX

- **Today:** the plan day for today, with a Start button. Rest days show the weight and daily log prompt.
- **Session logger:** one card per exercise showing last session's sets and the suggestion with its reason. Set rows with a load stepper (plus and minus 2.5), a reps number pad, and RIR chips (0, 1, 2, 3+). A rest timer starts after each set using the exercise's rest time.
- **Weight and daily log:** weight field, steps, sleep, calories, protein. Chart of daily points with the 7-day average line and the weekly rate.
- **Progress:** charts for key lifts (weighted pull-up, incline press, split squat), PR badges.
- **Volume:** weekly bars per muscle against target bands.
- **History:** past sessions, editable.
- **Plan editor and Settings:** edit exercises, targets, export, passcode.
- Design: mobile-first, dark mode default, large tap targets, one-hand use, numeric keyboards, no full-page loaders.

## 10. Milestones and acceptance criteria

- **M0 Scaffold:** monorepo, lint, formatting, commit hooks, test runners, health endpoint, hello page. `npm run dev` starts both apps and `npm test` passes.
- **M1 Data and plan:** models, idempotent seed from section 5, `GET /plan`, passcode auth. Tests pass.
- **M2 Logging:** Today screen, session logger, set CRUD, rest timer, last-session numbers.
- **M3 Daily log and weight:** daily form, 7-day average and weekly rate with tests written first, chart.
- **M4 Offline PWA:** installable, Dexie queue, `/sync` idempotent, end-to-end test that logs offline and syncs.
- **M5 Progression engine:** `suggestNext` in shared code with a table of test cases, suggestion and reason on each exercise card.
- **M6 Weekly volume:** shared volume calculator, bars against bands.
- **M7 Charts, PRs, deload:** lift charts, PR detection, deload suggestion.
- **M8 Gemini quick log:** type "incline 15kg 15, 14, 12 RIR 1"; the server asks Gemini for structured JSON, the user confirms before saving. Tests use a mocked Gemini.
- **M9 Extras:** muscle-up skill tracker, measurements, progress photos, full export.

## 11. Non-functional requirements

- Today screen interactive in under 1 s when cached; logging works with no network.
- Security: hashed passcode, httpOnly JWT cookie, Helmet, rate limiting, CORS allow-list, input validation (zod). Secrets only in environment variables, with an `.env.example`.
- LifeOS: configure only the token digest on FitTrack. The summary has no browser CORS access, cookie login, write scope or cacheable responses.
- Privacy: Gemini is called from the server only, and no photos are ever sent to it.
- Accessibility: readable contrast, labelled controls, visible focus.
- Backups: Atlas backups plus the export endpoint.

## 12. Engineering standards

- Test-driven development: failing test first for all logic in `packages/shared` (progression, volume, weight maths, dates), then the implementation.
- Conventional Commits, one small commit per logical change, work per milestone on its own branch.
- Lint, typecheck and tests must pass before a milestone is done.
- Target at least 80% coverage on `packages/shared`.
- No secrets in git.

## 13. Out of scope for v1

Multiple users, social sharing, native apps, wearable sync, automatic meal planning, payments.
