# Phase 7 — Adaptive lean bulk

## 7A design and 7B calculation checkpoint

The [shared engine](../packages/shared/src/adaptiveNutrition.ts) evaluates a supplied snapshot. It has no clock, storage or network dependency. The [synthetic tests](../packages/shared/src/__tests__/adaptiveNutrition.test.ts) cover its decision boundaries. Existing v2 charts, absolute kg/week statuses, custom plans and sync behavior stay unchanged.

### Evidence

- Supply an instant, IST date keys, an accepted daily calorie target, a revision and relevant sync state. Calibration uses the last three completed Monday–Sunday weeks in Asia/Kolkata. Never skip a gap or substitute older data.
- After a change, exclude the acceptance date and today. Require the latest 14 completed IST days to fall entirely after acceptance. Split them into two seven-day blocks even for midweek acceptance. Recheck every block independently.
- Each block needs four distinct 30–300 kg weigh-ins and five distinct complete calorie days. Reuse the weight trend filter. Count only explicit `caloriesComplete === true` with 0–20,000 kcal. A recorded complete zero counts. Absent or partial intake contributes neither calories nor a denominator. Historical logs have no completeness marker. Never infer one from a value.
- Reject duplicate or malformed in-window dates. Hold if any block's observed calorie mean deviates by more than 10% from the accepted target.
- Flag a deviation above 3% from the preceding block median for review. Require at least four valid weights for a reference. Without a qualifying prior block, use the current block's qualifying median. Keep every flagged reading in the statistics and return its date, weight and reference. Hold until the evidence changes or the window advances.
- Require user-supplied positive whole-kcal bounds with minimum below maximum. Block current or proposed targets outside the inclusive range. Never clip a step to fit. Maximum adjustment is 150 kcal/day.

### Decision

Compare adjacent blocks using both mean and median weight. Compute each percentage as `100 × (current − previous) / previous`, retaining nine decimal places to stabilize floating point boundaries. The configurable aim is 0.25% per week. The band determines action.

| Weekly gain               | Daily kcal change |
| ------------------------- | ----------------: |
| Below 0%                  |              +150 |
| 0% to below 0.15%         |              +100 |
| 0.15% through 0.40%       |                 0 |
| Above 0.40% through 0.75% |              −100 |
| Above 0.75%               |              −150 |

All comparisons must agree on increase, maintain or decrease. Use the smallest agreeing magnitude. A conflict yields `hold` with no proposed target. Confidence labels describe evidence coverage. Calibration has two intervals (high), follow-up has one with median corroboration (moderate). Mean and median share observations. These labels are heuristic.

Use the latest mean kg. Round protein (2 g/kg) and fat (0.8 g/kg) to whole grams first. Both rates are configurable. Round remaining kcal divided by four to whole carbohydrate grams. Flag below 3 g/kg before rounding. Block negative budgets. The v2 weekly maintenance estimate is approximate and informational, available only on successful calibration. Waist, strength, sleep and activity remain contextual.

## 7C — Read-only Daily preview

This historical checkpoint (`f2c2251`) used temporary settings. See 7D for the current flow.

Open **Lean bulk preview** below the maintenance section on Daily. Enter the current target, minimum and maximum kcal/day. Review the weekly percentage aim and band, protein and fat rates, and optional last adjustment date. Calculate preview uses the current IST day regardless of the date selected for editing. The aim describes the desired rate. The band controls adjustments.

The [preview](../apps/web/src/components/NutritionPreview.tsx) reads the existing daily range only after configuration and cooldown checks. It watches the relevant daily queue rows, blocks unresolved sync and requests fresh history when they clear. A failed read leaves the preview unavailable. It never writes to Dexie, changes v2 analytics or sends a decision.

Expand each coverage row to confirm individual full days. Existing logs have no completeness metadata. Every day starts unchecked, including days with protein and calories. The preview offers only positive valid calorie entries and excludes explicitly partial records. A user must distinguish an unmarked partial day from a full day. A recorded zero remains unconfirmed in this preview. The engine can handle an explicitly complete zero separately.

Confirmations reset on changed evidence, editing settings, closing, leaving Daily or IST rollover. Settings live only in the open component. Trend weight is the last qualifying block mean. Maintenance appears only on successful three-week calibration. A dash indicates an unavailable estimate or target. No acceptance or dismissal is available.

## 7D — Saved goals and daily completeness

Open **Lean bulk** on Daily. Adaptive nutrition starts off. Confirm the current kcal/day target, bounds, weekly aim and band, and protein and fat rates to enable it. Editing and disabling also require a server response. No goal writes enter the offline queue. A failed or conflicting save requires checking the latest settings before relying on the preview.

Authenticated GET and PUT at `/api/v1/settings/nutrition` use version 1 and a compare-and-set revision. The server validates the full configuration and explicit target confirmation. Whole calorie bounds are positive and capped at the daily intake limit of 20,000. The aim must lie inside the ordered 0–0.75% band. Macro rates must be positive. Disabling retains the configuration.

Initial opt-in can use the last three completed IST weeks, including explicitly confirmed historical days. A changed saved configuration or enablement state advances the revision and starts calibration after the server's current IST day. Identical saves retain the window. Require three complete Monday–Sunday weeks after reset. This is separate from the 14-day post-adjustment rule. Preview evidence uses the goal revision, IST day and current daily inputs. Refresh on reopen or focus. A preview is informational.

Select today or an earlier day. Save metrics, then check or uncheck **Full day of calories logged**. Each toggle queues immediately, including offline for cached or newly entered days. Zero is eligible. Legacy records have no confirmation. Changing or clearing calories resets the check and rotates a calorie revision. An offline check for an earlier revision conflicts even if the value returns to the same number. Pending and failed days in the observation range block the preview. Review conflicts in sync status, reload the day and confirm the correct intake.

## 7E — Online review and decision history

On Daily, expand **Lean bulk**. Review the target, proposed change, reason and coverage. Only a nonzero, eligible change offers **Review change**. **Confirm target change** sends the exact proposed target and revision online. **Dismiss** records a rejected proposal and leaves the active target and cooldown unchanged. **Decision history** lists both outcomes, newest first. No decision is queued, inferred from a preview or accepted automatically.

### Evidence and expiry

- Authenticated `GET /api/v1/nutrition/recommendation` evaluates synchronized DailyLog records and Settings in a snapshot transaction using the shared calculator. Only explicit confirmations matching numeric intake count. The server selects the IST window. Holds and maintains are informational.
- The SHA-256 revision covers `lean-bulk-v1`, IST day, window, goal revision and configuration, adjustment or reset anchor, ordered daily observations, record IDs, weight and calorie revisions and confirmation timestamps. New weight writes rotate an optional UUID. Changing evidence and restoring the same value invalidates a prior proposal. Dismissals use a separate hash of the same window, goal and observed values, so a new day within the same calibration window or a rewrite of identical evidence does not resurface a dismissal.
- The client watches applicable daily queue rows and rechecks them immediately before sending. Pending or failed edits block review and decisions. The server cannot see unsent edits on other devices. Edits that synchronize after the decision affect subsequent reviews.
- Authenticated `POST /api/v1/nutrition/decisions` requires a revision, proposed kcal, explicit confirmation and accepted or dismissed outcome. Recompute eligibility, bounds, target and revision inside the transaction. Reject stale, conflicting or ineligible choices with 409. After a timeout check history or retry the same choice. A matching committed revision returns the original receipt even during cooldown.
- Authenticated `GET /api/v1/nutrition/decisions` returns summaries. The append-only `nutritiondecisions` collection retains versioned configuration, algorithm, source revisions, daily evidence, calculation, outcome, previous and proposed targets and server decision time. There are no history update or delete endpoints.

### Atomicity and deployment

Use a transaction-capable MongoDB replica set with primary reads, snapshot isolation and majority writes. A compatible sharded deployment must support those transactions and keep the history collection unsharded or guarantee unique revision IDs across shards. Verify history reads, inserts and initial collection availability using the [deployment checks](RELEASE.md#transaction-and-access-gates). The isolated tests use a single-node WiredTiger replica set. Standalone MongoDB supports daily writes and initial goal settings. It returns 503 for recommendation, decision endpoints and manual changes to an existing calorie target.

All API instances must use the same transaction-aware daily writers and algorithm version. Daily REST and sync mutations on supported deployments write the enabled Settings document's internal version key in the same transaction as the daily change, including inserts and deletes. Decisions also write this document. A concurrent change forces a retry with a fresh snapshot. Goal saves use their own revision predicate on that same document.

One transaction updates `Settings.nutrition.config.acceptedKcal`, advances the goal revision, sets the cooldown from server time and inserts the history record. Failure rolls back all writes. Dismissal only adds history and advances the internal serialization counter. The history primary key is the recommendation revision. The driver retries transient transactions and uncertain commits. Replaying a completed request reads its receipt without another adjustment. A new configuration restarts calibration. Otherwise follow-up requires 14 full IST days after acceptance, excluding the acceptance day and today.

## 7F — Daily dashboard and weekly reviews

Open **Daily → Lean bulk** for the accepted target, configured weekly band and authoritative recommendation. The review trend and weekly mean gain describe the server evidence blocks. Estimated target surplus is accepted kcal minus the server's approximate maintenance. Both estimates stay unavailable without qualifying calibration. Proposed macros belong to the proposed target.

Expand **Trajectory & weekly reviews** for six completed IST calendar weeks and the current week through today. The shared seven-day average requires four valid weights. The latest two rolling weeks give the current percentage change. Current macro targets use the latest trend and accepted kcal. No fat or carbohydrate intake is inferred. The chart starts its reference range at the first available trend and compounds the configured lower and upper weekly percentages over elapsed days. It stops at today. Dashed markers show accepted targets on IST decision dates.

Weekly changes compare adjacent completed weekly means. Coverage counts weights, exact confirmed calorie entries and recorded protein independently. Calorie adherence averages daily intake-to-target ratios using accepted changes and the current goal as references. Exclude adjustment dates and days through a known configuration reset. Protein compares logged mean grams to the current configured rate times that week's mean weight. Phase 7G limits adherence to documented target intervals. A dash means unavailable. Recorded outcomes and cooldown are shown by decision date. Holds and maintains have no history record.

Cached settings can support read-only access within the query cache lifetime. Offline timelines use available Dexie days and mark the snapshot stale. Missing cached days cannot establish missing intake. Decision history may be unavailable. Pending and failed operations are indicated separately and keep the existing decision safeguards. No new persistence, navigation, calculation rules or API endpoints.

## 7G — Context, historical targets and coach explanations

### Target history

The first confirmed configuration establishes an IST effective date. Subsequent manual calorie changes append a version 1 `manual` outcome in `nutritiondecisions` in the same snapshot transaction as the settings revision check and update. The record preserves the previous and new configurations, amounts and server timestamp. This path requires transaction support and returns 503 on standalone MongoDB. A failed insert rolls back the settings change. Concurrent saves of one revision have one winner. Manual changes restart calibration and do not start an algorithmic cooldown.

Accepted and manual records preserve the preceding enabled interval's start and protein rate when known. The dashboard compares only days strictly after the effective date and before a change. It excludes change days, ignores dismissals as target changes and marks adherence unavailable when history is missing or any included day lacks a reliable target. An edit to other settings can leave an earlier interval unknown. Never backfill old logs using today's target or infer a start date from an old decision. The existing trajectory remains a reference using the current gain band.

### Comparable weekly context

Authenticated `GET /api/v1/nutrition/context` supplies seven closed Monday–Sunday IST weeks. The earliest week provides a baseline for the next six reviews. Compare adjacent weeks only. Show completion against the current training plan, available-day counts and means for sleep and steps (minimum four observations per mean), and latest paired circumference readings at the same site. Compare best working-set reps only for completed sessions with matching exercise, load unit and positive load. Omit unmatched comparisons. Session counts describe sample size. Up to two matches appear per review.

These observations describe synchronized records. They cannot establish cause, body composition or a need to adjust intake. The calculator, eligibility checks and acceptance transaction do not consume context.

### Existing coach

**Explain with coach** opens the existing composer with a question. Opening the dashboard does not contact a provider. The read-only `get_adaptive_nutrition` tool returns the saved goal, authoritative review and coverage when available, four recent decisions and two completed context weeks. Existing provider budgets may truncate the tool payload. Adaptive replies use model-selected sections with server-rendered facts. The coach has no target mutation or acceptance tool. Only Daily can submit the confirmed choice. Unsent changes on other devices are invisible.

## 7H.1 — Engineering release validation (2026-12-15)

The v2.1.0 comparison starts at the deployed `v2.0.0` tag (`aea5c0d`). Changes between that tag and the Phase 7 branch point (`a63414b`) were documentation only. Phase 7G ends at `0bbbf5a`. Dependency manifests, lockfile and IndexedDB v5 stores are unchanged. Existing records require no inferred confirmations or target backfill.

| Area                           | Release checks                                                                                                                                          |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Disabled goal and existing app | Existing workouts, daily logging, analytics, legacy v5 caches, pending replay and failed-row retention                                                  |
| Evidence and decisions         | Explicit historical confirmation, calorie and weight revisions, A→B→A edits, concurrent outcomes, dismissal, retry, cooldown and failed inserts         |
| History and dashboard          | Manual changes after acceptance, prior configuration snapshots, midweek target ratios, unknown intervals, missing observations and mobile chart markers |
| Coach                          | Read-only tool, server-derived answers and safe failure after a tool read with a mocked provider                                                        |

The [browser workflow](TESTING.md#adaptive-nutrition) runs against synthetic MongoDB with transaction support. See [status](STATUS.md) for totals and remaining gates. This local checkpoint excludes hosted CI, installed devices, production topology, personal backups, deployment and rollback rehearsal. The v2.0.0 fallback predates nutrition writes. Qualify rollback and queue handling separately before releasing v2.1.0.

### 7H backup and restore checklist

- Verify the [transaction requirements](#atomicity-and-deployment) before enabling adaptive decisions. Test restore on an isolated transaction-capable deployment with all writers updated together.
- Capture a consistent snapshot of the existing database including Settings, DailyLog and the additional native `nutritiondecisions` collection. Include the latter explicitly in collection allowlists. An ordinary application export or a list of registered Mongoose models is insufficient.
- Preserve BSON types, embedded evidence, revision strings, timestamps, source IDs, Settings target and cooldown, and daily confirmation metadata. Keep the unique `_id` index on decision revisions and existing DailyLog date uniqueness. No new secondary indexes or Dexie stores are required.
- Compare restored counts, IDs and ordered index definitions. Check the latest applicable accepted or manual target against Settings. Preserve effective dates, prior interval fields and both manual configuration snapshots. Verify history, dismissal suppression and idempotent receipt retrieval on synthetic fixtures. Never reconstruct active targets by replaying decisions.

## 7H.2 — Database compatibility and recovery (2026-12-15)

**Upgrade passed on synthetic data. Writable rollback to v2.0.0 failed.** The [R3C nutrition rehearsal](RELEASE.md#recovery-and-writer-isolation) exports `v2.0.0` (`aea5c0d`) and the v2.1.0 candidate (`e635ff6`), including each revision's shared package, API and web queue manager. Node 24.24.0, MongoDB 8.0.40, FCV 8.0 and Database Tools 100.20.1. Tests use generated loopback databases, authenticated API calls and fake IndexedDB v5. No production entry point, scheduled purge or AI calls.

### Upgrade and transaction results

- Two candidate initialization passes preserved 643 documents across 10 modeled collections and 29 indexes, including 38 sessions, 414 linked sets, customized exercises, ordered plan items and an existing Settings singleton. Raw BSON hashes, ObjectIds, timestamps, indexes and relationships matched. Legacy days supplied no confirmed evidence. First opt-in kept the Settings ID, custom increments and muscle targets.
- The schema comparison grew from 125 to 131 paths including nested fields. Optional additions are `Settings.nutrition` (Mixed), `DailyLog.weightRevision` and `calorieRevision` (strings), `caloriesComplete` (boolean), `confirmedCalories` (number) and `confirmationAt` (BSON date). The existing calories path stays numeric and accepts null. No backfill, migration, secondary index or IndexedDB upgrade. The first decision added native `nutritiondecisions` with a unique string `_id` equal to its 64-character revision.
- The restricted app role performed snapshot transactions on a single-member WiredTiger replica set. Command monitoring confirmed snapshot start and majority commit on acceptance. Denying Settings updates blocked REST and sync daily changes. Denying ledger reads returned 503. Denying inserts returned 503 for acceptance and 500 for manual edits, leaving Settings byte-identical and history empty. Ledger update and delete were unauthorized. Standalone logging and initial settings worked. Recommendation, history, decision submission and manual target changes returned 503 without changing the saved target or creating history.

### Full database recovery

Each frozen source was compared with its compressed archive. Each restore used a fresh independent replica set. Archive SHA-256 matched before and after restoration. MongoDB validation, raw BSON, identifiers, collection options, ordered indexes and relationships passed before application startup and again after authenticated reads and receipt retries. All three nutrition restores had 11 collections and 30 indexes.

| Recovery point | Documents | Verified after restore                                                                                                                                    |
| -------------- | --------: | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dismissed      |       644 | 2,500 kcal active, eligible evidence unchanged, dismissal suppressed the same proposal. A changed weight reopened review.                                 |
| Accepted       |       645 | 2,600 kcal active at revision 2, original server timestamp and 14-day cooldown, both receipts intact.                                                     |
| Manual         |       646 | 2,450 kcal active at revision 3, reset and recalibration with no acceptance cooldown, prior interval and both configurations, all three decisions intact. |

### Rollback failure and minimum patch

1. With five confirmed days in the final week, v2.0.0 REST changed 2,500 to 2,400 kcal but retained the old check, confirmed value, timestamp and revision. On return v2.1.0 excluded the mismatch. Restoring 2,500 through v2.0.0 sync made the same evidence eligible again with the **original proposal revision**. A fast-clock confirmation queued before the edits then applied. A separate weight A→B→A also failed to rotate its revision. The v2.1.0 control cleared confirmation, rotated revisions, retained the stale conflict and required a fresh check.
2. The old queue manager drained a new pending calorie edit and confirmation against the old API. The server saved neither the supplied revision nor the confirmation. The old manager also merged a pending confirmation with an ordinary calorie edit. On re-upgrade the mixed payload failed visibly. A separate ordinary legacy edit replayed correctly on v2.1.0, rotated the revision and cleared completeness. Failed rows remained available. The manual target and all decision records survived the round trip unchanged.
3. **Original patch proposal.** Backport the v2.1.0 daily evidence fields and REST/sync writers to a separate fallback. Atomically clear all three confirmation fields on every calorie write including clears, honor supplied operation revisions or generate fresh ones for legacy writes, and rotate weight revisions. Preserve conditional ordering and the Settings transaction guard on supported deployments including inserts and deletes. Keep nutrition settings and the ledger untouched. Handle confirmation payloads separately with exact value, revision and clock checks, or explicitly return a per-operation conflict for later recovery. Never acknowledge an ignored confirmation.
4. Preserve separate metric and confirmation rows in the fallback client, including cache invalidation and failed-row retention, or prevent that client from opening queues containing nutrition operations. Keep the writer fence and drained-queue requirement. No adaptive UI, calculator, decision endpoint or data migration is needed in the fallback. Obtain approval before implementation and requalify the exact pair with reversed safety assertions.

## Phase 7H.2 follow-up ? Fallback qualification (2026-12-15)

The [pinned compatibility branch](RELEASE.md#qualification-pins) passed the same synthetic recovery drill with the rollback safety assertions reversed. The v2.0.0 fixture and v2.1.0 runtime remain unchanged. The fallback supports daily metrics and preserves the native ledger. It rejects confirmation payloads for later review and keeps those queue rows separate. The original unsafe release remains covered by the negative control.

Both calorie and weight A?B?A writes invalidated the prior proposal. A stale queued confirmation conflicted on return, a matching failed confirmation retried successfully, and fresh evidence restored eligibility. The unrelated steps update retained confirmation metadata. Dismissal, acceptance and manual restore checks passed, including the final target, all three historical decisions and queue replay. This qualifies source behavior only.
