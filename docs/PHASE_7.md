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

### Future integration

Block pending or failed sync. Re-evaluate on review with the original snapshot and current inputs. Expire on IST date or revision change. The caller must advance revision on changes to evidence, settings or accepted targets. Require explicit acceptance and atomic revalidation before recording a decision. Preserve append-only history and existing offline queues. AI may explain a result only.

Only the lean-bulk strategy exists. Future strategies can reuse evidence checks with separate decision rules. A future backend must own recommendation revisions and recheck them online at explicit acceptance. No schema or API work is included here.
