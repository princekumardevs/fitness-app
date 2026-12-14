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

Open **Lean bulk preview** on Daily. Adaptive nutrition starts off. Confirm the current kcal/day target, bounds, weekly aim and band, and protein and fat rates to enable it. Editing and disabling also require a server response. No goal writes enter the offline queue. A failed or conflicting save requires checking the latest settings before relying on the preview.

Authenticated GET and PUT at `/api/v1/settings/nutrition` use version 1 and a compare-and-set revision. The server validates the full configuration and explicit target confirmation. Whole calorie bounds are positive and capped at the daily intake limit of 20,000. The aim must lie inside the ordered 0–0.75% band. Macro rates must be positive. Disabling retains the configuration.

Initial opt-in can use the last three completed IST weeks, including explicitly confirmed historical days. A changed saved configuration or enablement state advances the revision and starts calibration after the server's current IST day. Identical saves retain the window. Require three complete Monday–Sunday weeks after reset. This is separate from the future 14-day post-adjustment rule. Preview evidence uses the goal revision, IST day and current daily inputs. Refresh on reopen or focus. A preview is informational.

Select today or an earlier day. Save metrics, then check or uncheck **Full day of calories logged**. Each toggle queues immediately, including offline for cached or newly entered days. Zero is eligible. Legacy records have no confirmation. Changing or clearing calories resets the check and rotates a calorie revision. An offline check for an earlier revision conflicts even if the value returns to the same number. Pending and failed days in the observation range block the preview. Review conflicts in sync status, reload the day and confirm the correct intake.

## Later acceptance

Block pending or failed sync. Re-evaluate on review with the original snapshot and current inputs. Expire on IST date or revision change. The caller must advance revision on changes to evidence, settings or accepted targets. Require explicit acceptance and atomic revalidation before recording a decision. Preserve append-only history and existing offline queues. AI may explain a result only.

The backend must issue an authoritative revision bound to the algorithm version, IST window, confirmed evidence, settings, bounds and latest accepted decision. The temporary preview identifier has no authority. Accept only online after relevant edits sync. Recompute on the server, reject stale or mismatched proposals and request a fresh review. Atomically append the accepted decision once per revision and start cooldown from server acceptance time. Never enqueue acceptance offline or convert temporary checks into saved confirmations.

Only the lean-bulk strategy exists. Future strategies can reuse evidence checks with separate decision rules. Decision storage and acceptance remain deferred.
