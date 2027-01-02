# FitTrack → LifeOS summary · v1

`GET /api/v1/integrations/lifeos/summary` is a private server-to-server read. FitTrack owns all training and health records. LifeOS should fetch on demand, show the source dates, and direct corrections to FitTrack.

```http
GET /api/v1/integrations/lifeos/summary HTTP/1.1
Host: fittrack.example
Authorization: Bearer <64 hexadecimal characters>
```

Send exactly one Authorization header over HTTPS. No query parameters, request body, cookies or browser calls are needed. Login cookies and JWTs cannot authorize this endpoint. The integration credential grants no access to other protected routes or mutations. The route runs before browser CORS and body parsing. All responses carry `Cache-Control: private, no-store`.

## JSON contract

`200 application/json`. All keys below are required, including nullable keys. No additional keys at any level. Dates are `YYYY-MM-DD` in `Asia/Kolkata`; timestamps are UTC ISO 8601 strings with milliseconds and `Z`. Consumers should check the version before reading fields.

Synthetic example: two qualifying sessions on Monday, one on Tuesday, with a confirmed zero calorie entry and an older weigh-in.

```json
{
  "schemaVersion": 1,
  "source": "fittrack",
  "scope": "server_only",
  "generatedAt": "2026-12-29T13:00:00.000Z",
  "date": "2026-12-29",
  "block": { "program": "hybrid", "start": "2026-12-21", "week": 2 },
  "workout": {
    "plan": { "key": "D2", "kind": "training", "name": "Lower A", "program": "hybrid" },
    "state": "completed",
    "reason": null
  },
  "week": { "start": "2026-12-28", "end": "2027-01-03", "completedSessions": 3, "trainingDays": 2 },
  "latestWeight": { "date": "2026-12-27", "kg": 63.4 },
  "daily": {
    "date": "2026-12-29",
    "updatedAt": "2026-12-29T12:00:00.000Z",
    "confirmationAt": "2026-12-29T12:15:00.000Z",
    "steps": 0,
    "sleepHours": 7.5,
    "calories": 0,
    "proteinG": null,
    "caloriesComplete": true
  }
}
```

Synthetic example: scheduled rest, no Daily row or weigh-in.

```json
{
  "schemaVersion": 1,
  "source": "fittrack",
  "scope": "server_only",
  "generatedAt": "2026-12-27T04:30:00.000Z",
  "date": "2026-12-27",
  "block": { "program": "hybrid", "start": "2026-12-21", "week": 1 },
  "workout": {
    "plan": { "key": "D7", "kind": "rest", "name": "Rest", "program": "hybrid" },
    "state": "rest",
    "reason": null
  },
  "week": { "start": "2026-12-21", "end": "2026-12-27", "completedSessions": 0, "trainingDays": 0 },
  "latestWeight": null,
  "daily": null
}
```

### Reading the fields

- `schemaVersion` is the number `1`; `source` is `"fittrack"`; `scope` is `"server_only"`. `generatedAt` is the server read start. `date` is the IST date at that instant, shared by the schedule, workout state and week cutoff. Unsent edits, device-only overrides, queued deletions and failed syncs are invisible. There is no device sync watermark. Separate reads can straddle a concurrent save; refresh after sync.
- `block` is `null` outside the active Hybrid block. Otherwise `program` is `"hybrid"`, `start` is the effective start date and `week` is an integer 1–12. FitTrack's default schedule applies without saved block settings. A preview weekend can show rest before week one.
- Gym uses `block: null` and `workout.plan.program: null` in v1. The day key, name, kind, recorded outcome and weekly activity remain available. A saved workout can still override the scheduled day. Explicit Gym identity and block dates would require a future contract version.
- `workout.plan` is `null` without a resolved plan, including post-block review without a saved override. Otherwise `key` is `D1`–`D7`, `kind` is `"training"` or `"rest"`, `name` is a string up to 120 characters, and `program` is `"hybrid"`, `"template"` or `null` for an unlabelled plan. Today selects an active, planned or skipped session in that order, honoring its saved prescription or shifted day key. Otherwise the calendar schedule applies. A completed workout can occur on a scheduled rest day. The header describes the schedule; it does not identify the session performed.
- `workout.state` uses the following precedence. `reason` is `null` except for `"unknown"`:
  1. `"in_progress"` for an active session dated today, even if another finished.
  2. `"completed"` for qualifying activity today.
  3. `"unknown"` with `"skipped"` for a selected skip, `"no_recorded_work"` for a finish without qualifying work, or `"unresolved"` when plan or session evidence cannot establish the state.
  4. `"rest"` for scheduled rest or `"scheduled"` for scheduled training.
- `week.start` and `week.end` are Monday and Sunday inclusive. Counts run through today. `completedSessions` counts qualifying sessions; `trainingDays` counts distinct qualifying dates. Both are nonnegative integers. [Activity](V2_5.md) requires completion (including recognized legacy finishes) and positive reps or seconds of recorded work. Timed skills qualify. Warm-ups, planned or skipped sets, deleted records and unfinished sessions do not count.
- `latestWeight` is `null` without a measurement through today; otherwise `date` is the measurement date and `kg` is a number from 30 to 300. Check that date for age. There is no carry-forward of other daily metrics.
- `daily` is `null` without today's row. Otherwise `date` equals the top-level date. `updatedAt` is the row's metrics clock; `confirmationAt` is the separate calorie confirmation toggle clock. Either timestamp can be `null`. These are record timestamps, potentially supplied by a syncing device. A timestamp alone cannot establish confirmation.
- Each metric is a number or `null` for missing/cleared. Zero is recorded. `steps` is an integer 0–100000, `sleepHours` is 0–24 hours, `calories` is an integer 0–20000 kcal, `proteinG` is 0–1000 grams. `caloriesComplete` is `null` without calories, `true` only when explicitly confirmed for the exact current intake, and `false` otherwise. Changing calories clears confirmation; unrelated edits preserve it.

## Limits and failures

The session read spans at most seven dates. More than 200 live session rows fails the request to avoid partial counts. MongoDB groups work evidence only for finished session IDs. Settings, today's Daily row, the latest dated weight through today (one descending date lookup), and any legacy day use projected single-record reads. An older weigh-in can still be the latest. Each query has a 3-second MongoDB execution limit. No individual set, note, conversation, authentication record, photo, export or AI provider is needed.

Error bodies have exactly one string field, e.g. `{"error":"Unauthorized"}`. Treat a failed read as unavailable; never convert failures to zeros or rest.

| HTTP | `error`               | Meaning                                                                           |
| ---- | --------------------- | --------------------------------------------------------------------------------- |
| 400  | `Invalid request`     | Query string or body                                                              |
| 401  | `Unauthorized`        | Missing, duplicate, malformed or incorrect bearer                                 |
| 405  | `Method not allowed`  | GET only, including rejection of HEAD and OPTIONS                                 |
| 429  | `Too many requests`   | 30 attempts per IP per minute per API process; honor `Retry-After`                |
| 503  | `Summary unavailable` | Disabled or invalid configuration, database failure, read limit or invalid output |

## Provisioning, release and revocation

1. After separate release approval, generate **32 independent cryptographically random bytes**, encoded as 64 hex characters. Use a secret manager or a private provisioning process. The following Node fragment defines the two values in memory; pass them directly to the corresponding server secret stores. Never print them or put them in command arguments, Git, client builds, URLs or logs.

   ```js
   import { createHash, randomBytes } from 'node:crypto';
   const token = randomBytes(32).toString('hex');
   const digest = createHash('sha256').update(token, 'utf8').digest('hex');
   ```

2. Store `token` only on the LifeOS server. Store `digest` only as `LIFEOS_INTEGRATION_TOKEN_SHA256` on the FitTrack API. Hash the exact token text without the bearer prefix or newline. The 64-hex digest is decoded and compared with `timingSafeEqual`. Keep login, JWT and database credentials independent. Missing or malformed configuration disables this route only.
3. Follow the [release gates](RELEASE.md) and [build/start instructions](../README.md#deployment) with the pinned Node runtime. Build shared before API and web. No migration, seed, index, dependency, browser origin or login change is required. Keep TLS, bypass intermediary caches, redact Authorization headers and response bodies, and verify the trusted single proxy hop overwrites forwarded IPs.
4. With separate hosted-check approval, check disabled access, enable the digest and restart all API instances. Verify authorized schema/version and private headers, 401 without a token and rejection on a protected normal read. Keep all payloads private. Enable the server-side consumer only after these checks.
5. **Rotate:** pause reads, generate a fresh pair, replace the digest on all API instances and restart them, replace the LifeOS secret, verify the previous token fails and resume. Only one digest is supported. **Revoke:** remove the digest and restart all instances, remove the LifeOS token and disable fetching. Verify 503. Revocation requires no changes to FitTrack login or stored records.
