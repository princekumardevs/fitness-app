# FitTrack Business Logic & Data Integrity Specification

Single source of truth for all calculations, rules, edge cases, rounding, null handling, validation, and sync behavior across `packages/shared`, `apps/api`, and `apps/web`. When any rule conflicts with `docs/PRD.md`, PRD Section 6 wins unless explicitly overridden below.

---

## 1. Dates and Time

- **Timezone:** All calendar dates are local dates in `Asia/Kolkata` (IST, `UTC+5:30`), stored and transmitted as `YYYY-MM-DD`.
- **No UTC date derivation:** Never derive a calendar date via `new Date().toISOString().slice(0, 10)` or host-local `getFullYear()/getMonth()/getDate()`. Client and server must use the shared `getTodayDateIST(now)` helper from `@fitness-app/shared` (`Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' })`).
- **Date arithmetic:** Shifting a `YYYY-MM-DD` date by N days must use UTC noon (`Date.UTC(y, m - 1, d, 12, 0, 0)`) and format back via UTC year/month/day fields (never host local time).
- **Weeks:** Monday to Sunday (`weekStart` = Monday `YYYY-MM-DD`, `weekEnd` = Sunday `YYYY-MM-DD`).
- **Calendar mapping:** Monday → `D1`, Tuesday → `D2`, Wednesday → `D3`, Thursday → `D4`, Friday → `D5`, Saturday → `D6`, Sunday → `D7` (Rest). Users may manually override `planDayKey` on a session.
- **Future dates:** Dates strictly greater than `getTodayDateIST()` are rejected on `POST /sessions`, `PATCH /sessions/:id`, `PUT /daily/:date`, `PUT /measurements/:date`, and `POST /sync`.
- **Multiple sessions per date:** Allowed. Creating a second non-deleted session on the same `date` succeeds and returns `warning: 'duplicate_date'`.

---

## 2. Hard Sets and Weekly Volume

- **Hard set definition:** A `SetLog` is a **hard set** if and only if ALL of the following hold:
  1. `!isWarmup` (working set)
  2. `status !== 'skipped'` (i.e. `'done'` or omitted for backward compatibility)
  3. `!deletedAt` (not soft-deleted)
  4. `typeof reps === 'number' && reps >= 1`
  5. `typeof rir === 'number' && rir <= 2` (the `3+` RIR chip is `>= 3` and is **not** a hard set; `rir === undefined` is **not** a hard set)
- **Primary muscle attribution:** Sets do not store `primaryMuscle`; it is derived at read time from `Exercise.primaryMuscle` via `exercise.slug`. Every exercise in `seedPlan.ts` and `PlanDay` must exist in `Exercise` with a valid `primaryMuscle`.
- **Session scope for weekly volume:** Monday–Sunday (`[weekStart, weekEnd]`), including only non-deleted sessions with `status` in `['completed', 'in_progress']` (excludes `planned` and `skipped` sessions).
- **Target bands:** Default bands per PRD §6 (`chest` 12–20, `lats` 12–20, `side delts` 8–16, `rear delts` 8–16, `triceps` 8–16, `biceps` 8–16, `quads` 6–12, `hamstrings` 6–12, `glutes` 3–9, `calves` 6–12, `abs` 6–12), editable via `Settings.targets`.
- **Band status:** `below` if `hardSets < min`, `optimal` if `min <= hardSets <= max`, `above` if `hardSets > max`.
- **Division by zero:** Any percentage or ratio with a zero denominator returns `null`, never `NaN` or `Infinity`.

---

## 3. Progression (`suggestNext`)

- **History selection:** Use the **latest session (by `session.date` descending, then `startedAt` descending)** for that exercise (including pull-up slug aliases where applicable) that is not soft-deleted, not `skipped`, and has at least one non-skipped, non-deleted working set (`!isWarmup && status !== 'skipped' && reps >= 1`).
- **Incomplete session guard:** Never base a load-increase suggestion on a session with fewer completed working sets than `targetSets` (`workingSets.length < targetSets`) or when `sessionHadSkips` is true. In that case, keep current load and suggest `beat_reps` with `targetRepMin`–`targetRepMax` and an explicit reason.
- **No history:** If no valid working sets exist, return `action: 'initial'`, `suggestedLoad: undefined`, `suggestedRepsMin: targetRepMin`, `suggestedRepsMax: targetRepMax`, and a clear reason.
- **Dumbbell load ladder (per hand):** `[2.5, 5, 5.6, 7.5, 10, 12.5, 15]` kg. Stepping up from a load on or between rungs selects the next rung strictly greater than `currentLoad` (e.g. `5 -> 5.6`, `5.6 -> 7.5`).
- **Weighted pull-up / backpack load step:** `2.5` kg total (`Math.round((currentLoad + increment) * 100) / 100` where `increment = 2.5`).
- **Double progression rule:**
  - If `workingSets.length >= targetSets` AND every working set has `reps >= targetRepMax` AND `rir !== undefined && rir <= 2`:
    - **Load exercise (`type === 'load'`):**
      - If `currentLoad >= 15` (and dumbbell exercise, i.e. not `weighted-pull-up` / total-load backpack): return `action: 'non_load_progression'` at `currentLoad` with non-load progression options (2s pause at stretch, slower lowering, one-arm variation, backpack loading, eccentric overload).
      - Otherwise: step to next load (`nextLoad`), reset `suggestedRepsMin = targetRepMin`, `suggestedRepsMax = targetRepMin`, `action: 'increase_load'`.
    - **Bodyweight exercise (`type === 'bodyweight'`):** Progress reps first; if `targetRepMax` is finite (not `999`/max) and all sets hit `targetRepMax` at `rir <= 2`, suggest `+2.5` kg added load (if `increment > 0` or load already > 0) and reset to `targetRepMin`, else suggest beating total reps.
    - **Timed exercise (`type === 'timed'`):** Increase duration (`targetRepMax + 5` to `targetRepMax + 10`).
  - **Otherwise:** Keep `currentLoad`, `action: 'beat_reps'`, `suggestedRepsMin: targetRepMin`, `suggestedRepsMax: targetRepMax`, reason citing total reps and per-set reps from last session.
- **Top of range at RIR 3+:** See _Decisions needed #1_.
- **Reason string:** Every `ProgressionSuggestion` must include a non-empty `reason` string.

---

## 4. Bodyweight Trend, Projections, and Maintenance

- **One weight per date:** `DailyLog` is unique by `date` (upsert). Plausible weight range: `30` to `300` kg (entries outside `[30, 300]` or `NaN` are rejected by validation and ignored in math).
- **7-day moving average:** For date `D`, arithmetic mean of non-null `weightKg` entries in `[D-6, D]`, computed **only if at least 4 entries** exist in that 7-day window; otherwise `null`. Rounded to 2 decimal places (`Math.round(x * 100) / 100`).
- **Weekly rate:** `movingAverage(D) - movingAverage(D-7)`, computed only if **both** `movingAverage(D)` and `movingAverage(D-7)` are non-null; otherwise `null`. Rounded to 2 decimal places.
- **Status flags:**
  - `insufficient_data`: `weeklyRate === null`
  - `gaining_fast`: `weeklyRate > 0.35`
  - `stalled`: `weeklyRate < 0.10` AND at least `5` non-null rate points exist in `[D-13, D]` spanning at least `10` days (`latestDate - earliestDate >= 10` days) AND all rate points in `[D-13, D]` are `< 0.10`
  - `on_track`: otherwise (see _Decisions needed #2_ regarding `losing` when `weeklyRate < 0`).
- **Projections:** Require at least **3 weeks** (`>= 3` valid weekly rate points) of data; otherwise return `null`. Returns a **range** (`{ weekOffset, projectedKg, lowKg, highKg }`) based on mean rate ± spread (or target corridor).
- **Maintenance-calorie estimate:**
  - Qualifying week: Mon–Sun week with non-null `weightAvg`, non-null `calAvg`, and **calories logged on at least 70% of days** (`>= 5` days with non-null `calories` in the 7-day week).
  - Requires at least **3 qualifying weeks**; otherwise returns `null`.
  - Uses weekly-average intake across qualifying weeks and overall weight-change rate (`(lastWeightAvg - firstWeightAvg) / (n - 1)` kg/wk, `dailySurplus = weeklyRate * 7700 / 7`, `maintenanceKcal = Math.round(avgCaloriesKcal - dailySurplus)`).

---

## 5. Deload

- **Trigger:** Suggest deload (`suggestDeload: true`) **only if**:
  1. `dropCount >= 3`: total working reps dropped (`currentReps < prevReps`) on at least 3 exercises across the 2 most recent consecutive non-skipped, non-deleted sessions with logged working sets, **AND**
  2. (`currentSession.fatigue >= 4` OR `recentAvgSleep < 6.0`).
- **Skipped/deleted sessions:** Excluded from consecutive session comparison.
- **Output:** Returns exact `reasons` (`performance_drop`, `high_fatigue`, `sleep_deficit`) with metrics and formulas, plus recommended actions (~40% set reduction, RIR 2–3).
- **Easy-return heuristic:** See _Decisions needed #3_.

---

## 6. Adherence

- **Scope:** Up to `getTodayDateIST()` (never count future days). Exclude soft-deleted sessions.
- **Planned training days:** Count of scheduled training days (`PlanDay.kind === 'training'`, i.e. Mon–Sat unless overridden) in the window up to today IST, adjusted for any week-shift skips so planned days are neither double-counted nor lost.
- **Metrics:**
  - `adherenceRate = planned > 0 ? completed / planned : null` (or `0` when 0 planned? See _Decisions needed #4_)
  - `adherenceExcludingExcused`: `completed / (planned - excusedSkips)` (returning `null` if denominator `<= 0`), with `excusedSkips` (`sick`, `injury_pain`, `travel`) and `unexcusedSkips` shown separately.
- **Streaks:** Increments on `completed` session; pauses (preserved) on excused skip; resets to `0` on unexcused skip.
- **Pain warnings:** `>= 3` pain logs (`skipReason === 'injury_pain'` or non-empty `bodyArea`) for the same normalized `bodyArea` within `[todayIST - 14d, todayIST]` (using UTC-noon date math, not `new Date(dateStr)`).

---

## 7. PRs, 1RM, and Exercise Detail

- **Valid working set:** `!isWarmup && status !== 'skipped' && !deletedAt && reps >= 1`.
- **PR rule:** Chronological ascending order by `session.date` (then `startedAt`/set order). A set is a PR only if it **strictly beats** every earlier valid working set (`>`). **Ties are not PRs.**
  - Track `bestLoad` (max load > 0) and `bestRepsAtLoad` (max reps at each load).
  - See _Decisions needed #5_ regarding whether the very first session is marked `isPR: true` or `false`.
- **Estimated 1RM (Epley):** `load * (1 + reps / 30)` (or `load` when `reps === 1`), rounded to 1 decimal place. **Only computed/exposed when `reps <= 10`** (`MAX_REPS_FOR_1RM_ESTIMATE = 10`) and labelled an estimate. Sets with `reps > 10` do not produce an `estimated1RM` and do not trigger a `1rm_pr`.
- **Weighted pull-up:** `load` is the added kg (`>= 0`). `effectiveLoad = bodyweightKg + addedLoad` and `total1RM` / `added1RM` are computed **only if** `bodyweightKg > 0` is known; otherwise `pullUp1RM` is `null`.
- **Recomputation:** All PRs, volume, suggestions, and charts are derived dynamically from non-deleted, non-skipped records so any edit, delete, skip, restore, or duplicate recomputes accurately.
- **Stall detector:** Evaluated over the last **3 valid sessions** (sessions with at least 1 non-skipped, non-deleted working set for that exercise). Stalled if neither `topLoad` nor `topRepsAtTopLoad` nor `totalReps` improved across those 3 sessions.
- **Fatigue profile:** Per session with `>= 2` valid working sets: `repDrop = Math.max(0, firstSetReps - lastSetReps)`, `dropPercentage = Math.round((repDrop / firstSetReps) * 100)`. Ratings: `<= 15%` `resilient`, `16–35%` `moderate`, `> 35%` `high_fatigue`.
- **Rest adherence:** Differences between consecutive valid working sets' `updatedAt` timestamps within a session, filtering to realistic rest intervals (`15 <= diffSec <= 600`). Missing timestamps are skipped; if no valid intervals exist, returns `averageActualRestSec: null`, `adherencePercentage: null`, `status: 'no_data'`.

---

## 8. Effort Balance, Readiness, and Weekly Stats

- **Effort share:** Working sets only (`!isWarmup && status !== 'skipped' && !deletedAt && reps >= 1`). `hardSets = rir0 + rir1 + rir2`. `hardSetPercentage = totalWorkingSets > 0 ? Math.round((hardSets / totalWorkingSets) * 100) : null`.
- **Balance ratios (4-week rolling window):**
  - `Push = chest + side delts + triceps`; `Pull = lats + rear delts + biceps`. Optimal `0.80–1.25`.
  - `Quads` vs `Hamstrings`. Optimal `1.00–1.50`.
  - Returns `ratio: null` and `status: 'insufficient_data'` if denominator is `0` or minimum set threshold is not met (`push + pull < 4` or `quads + hamstrings < 3`).
- **Readiness inputs:** Coach and Insights use today's logged sleep when available. Otherwise they average positive sleep entries from today and the previous six IST dates, rounded to one decimal place. Fatigue and rest days come from the latest completed session through today, even after more than a week off. Future dates are excluded.
- **Readiness (0–100):** Weighted average of available components: Sleep (`0.45`: `min(100, round(sleep/8 * 100))`), Fatigue (`0.35`: `round((5 - fatigue)/4 * 100)`), Spacing (`0.20`: `0d=60, 1d=85, 2d+=100`). Requires at least sleep or fatigue; otherwise returns `null`. When any component is missing, includes a transparent `note` listing missing inputs rather than fabricating values.
- **Weekly stats:** Monday–Sunday weeks. Field averages (`weightAvg`, `calAvg`, `stepsAvg`, `sleepAvg`) average over days with non-null data only. `proteinPerKg = weightAvg > 0 ? round((proteinAvg / weightAvg) * 100) / 100 : null`. Flags `qualityFlag: weights.length < 3` and `isPartialWeek: weekStart <= todayIST && todayIST <= weekEnd`.

---

## 9. Sessions, Skips, and Deletes

- **Lifecycle:** `planned | in_progress | completed | skipped`.
- **Zero-set completion warning:** Finishing a session (`status: 'completed'`) with `0` done working sets returns a warning (and prompts in UI).
- **Skips:** Skipped sets, exercises, and sessions never count as hard sets or performance drops.
  - **Multi-day skip range:** Creates **exactly one** skipped record per **planned training day** (skips `D7` Rest days) in `(startDate, multiDayEnd]`, idempotently.
  - **Shift-week:** Shifts remaining planned days in the Mon–Sun week forward by 1 day without duplicating or losing a planned day, idempotently.
  - **Undo:** Restores the exact previous state (including unskipping sets/exercises/sessions or reverting shift).
- **Duplicate session:** `POST /sessions/:id/duplicate` clones the session to `getTodayDateIST()` with `status: 'planned'` (or `in_progress`) and cloned sets marked not done (see _Decisions needed #6_).
- **Soft delete & restore:**
  - `DELETE /sessions/:id` sets `deletedAt` on the session AND cascades `deletedAt` to all its `SetLog` records.
  - `POST /sessions/:id/restore` unsets `deletedAt` on the session AND its `SetLog` records, working **through day 30** (`age <= 30` days; purged only when `deletedAt < now - 30d`).
  - `purgeSoftDeletedRecords` deletes expired sessions together with all their `SetLog` records so no sets are ever orphaned.

---

## 10. Validation (API Zod + Client)

| Field        | Allowed Range                        |
| ------------ | ------------------------------------ |
| `reps`       | integer `1`–`100`                    |
| `load`       | number `0`–`200`                     |
| `rir`        | number `0`–`5`                       |
| `weightKg`   | number `30`–`300`                    |
| `steps`      | integer `0`–`100000`                 |
| `sleepHours` | number `0`–`24`                      |
| `calories`   | integer `0`–`20000`                  |
| `proteinG`   | number `0`–`1000`                    |
| `waist`      | number `40`–`200` (cm)               |
| `chest`      | number `50`–`200` (cm)               |
| `arm`        | number `15`–`80` (cm)                |
| `shoulders`  | number `60`–`200` (cm)               |
| `date`       | `YYYY-MM-DD`, `<= getTodayDateIST()` |

Enforced on all REST endpoints, `POST /sync` payloads, and client forms.

---

## 11. Sync and Offline

- **Queue ordering:** FIFO per entity (`createdAt` ascending).
- **Idempotency:** By `clientId` (unique per set/session/daily). Replaying an operation does not create duplicates.
- **LWW & clock skew:** Reject operations with `updatedAt > serverNow + 5 minutes` (`status: 'conflict'`). Server `updatedAt > op.updatedAt` skips the stale operation (`status: 'skipped'`).
- **Deletes beat older updates:** `delete` checks `opDate >= existing.updatedAt`; an `upsert` older than `existing.deletedAt` does not resurrect a deleted record.
- **Offline queue collapsing:** Enqueuing `create -> edit -> delete` for the same offline-only `clientId` collapses to a no-op; `create -> edit` collapses to a single `upsert` with merged payload.
- **Resilience:** Retries with exponential backoff; a single failing operation (`conflict` or network error) does not block subsequent independent operations; permanently failed operations (after max retries) are surfaced in UI; temporary `local-*` IDs map to server `_id`s on sync; double-submit prevention while flushing.

---

## 12. Export and Free-Text Parser

- **JSON export:** Round-trips all non-deleted `sessions`, `sets`, `dailyLogs`, `measurements` (includes soft-deleted only if `?includeDeleted=true`).
- **CSV export:** Escapes `,`, `"`, `\n`, `\r` using RFC 4180 quoting, and neutralizes spreadsheet formula injection by prefixing values starting with `=`, `+`, `-`, `@`, `\t`, or `\r` with a single quote `'` before CSV quoting. Excludes soft-deleted records unless `?includeDeleted=true`.
- **Free-text parser (`POST /log/parse`):** Maps parsed exercise names to known `Exercise.slug` values, validates slugs against the `Exercise` catalog, flags unknown exercises in `warnings`, and never persists to the database without explicit user confirmation.

---

## Decisions Needed

1. **Progression when top of rep range is reached at RIR 3+ (`suggestNext`):**
   - _Current code:_ `allHitMax` requires `rir <= 2`. When `reps >= targetRepMax` at `rir >= 3`, it falls through to `beat_reps` ("Keep Xkg. Target: beat Y total reps"), which tells the user to stay at the same weight even though RIR 3+ is _easier_ than RIR 0–2.
   - _Proposed default:_ Treat `reps >= targetRepMax` at `rir >= 3` as **also triggering `increase_load`** (or `non_load_progression` at 15 kg cap), with a reason noting: `"All sets hit top of rep range (${targetRepMax} reps) at RIR 3+ (too light). Increased load to ${nextLoad}kg and reset reps to ${targetRepMin}."`

2. **Bodyweight `losing` status vs strict 4-flag rule (`computeWeightTrend`):**
   - _Current code:_ Commit `7733206` added `losing` when `weeklyRate < 0`. The audit rule lists: `gaining_fast` (`> 0.35`), `stalled` (`>= 5` points in 14d spanning `>= 10d`, all `< 0.10`), `insufficient_data`, otherwise `on_track`.
   - _Proposed default:_ Keep `losing` when `weeklyRate < 0` (since this is a lean-bulk tracker and losing weight is distinct from stalling near 0), OR remove `losing` and classify `< 0` as `stalled` (if sustained 10+ days) / `on_track`. **Default: keep `losing` when `weeklyRate < 0`** unless you prefer strict 4-status classification.

3. **Deload `suggestEasyReturn` on 2+ sick/injury skips (`evaluateDeload`):**
   - _Current code:_ `evaluateDeload` returns `suggestDeload: true, suggestEasyReturn: true` whenever there are `>= 2` sick/injury skips in the week, even without `dropCount >= 3` and `fatigue >= 4 / sleep < 6`. The audit rule says: _"Suggest only if total reps dropped on at least 3 exercises across two consecutive sessions AND (fatigue >= 4 or sleep < 6 h)."_
   - _Proposed default:_ Keep `suggestEasyReturn` as a separate boolean (`suggestEasyReturn: true`, `suggestDeload: false`) when 2+ sick/injury skips occur without performance drop, so `suggestDeload` strictly follows the 3-exercise drop + fatigue/sleep rule.

4. **Adherence when `plannedSessions === 0` (`calculateAdherence`):**
   - _Current code:_ Returns `adherenceRate: 0, adherencePercent: 0`. The general rule says division by zero returns `null`.
   - _Proposed default:_ Return `adherenceRate: null, adherencePercent: null` when `plannedSessions === 0` (e.g., before any training day has occurred).

5. **Very first session in PR history (`calculateLiftProgress` / `calculatePRTimeline`):**
   - _Current code:_ Marks the first-ever session as `isPR: true` (`isFirst || ...`) and emits `first_recorded` in PR timeline. The rule says: _"A PR beats every earlier valid working set chronologically (ties are not PRs)."_
   - _Proposed default:_ First session has `isPR: false` in `calculateLiftProgress` (no earlier set to beat), while `PRTimeline` can either omit `first_recorded` or keep it clearly typed as `first_recorded` (not a PR). **Default: `isPR: false` on first session; keep `first_recorded` event type distinct from `weight_pr`/`1rm_pr`.**

6. **Duplicate session (`POST /sessions/:id/duplicate`) "sets not done":**
   - _Current code:_ `SetLog.status` only has `'done' | 'skipped'`, and `duplicate` copies `reps`, `load`, `rir` onto the new `SetLog`s with `status` defaulting to `'done'`.
   - _Proposed default:_ Add `'planned'` (or `'pending'`) to `SetStatus` (or omit `reps` / mark `status: 'planned'` on cloned sets so they don't count as hard sets or PRs until the user logs/confirms them), and set the duplicated session's `status` to `'planned'`.

7. **Incomplete prior session in `suggestNext`:**
   - _Current code:_ If the latest session has `workingSets.length < targetSets` (e.g. 2 of 4 sets done), `suggestNext` returns `beat_reps` at the current load rather than skipping back to an older complete session.
   - _Proposed default:_ Keep looking at the latest session with valid working sets and return `beat_reps` (no load increase) when `workingSets.length < targetSets`, with reason `"Incomplete prior session (${workingSets.length}/${targetSets} sets) — repeat ${loadText}."`
