# FitTrack feature proposals inspired by openGym

**Status:** Ideas for future development · 20 December 2026 · FitTrack baseline `4476a14`

The aim is to make a workout easier to follow with one hand, help the user progress with the equipment available, and show what changed over a 12-week Hybrid block. The release labels below are suggestions. This document leaves the [approved roadmap](ROADMAP.md), application behavior and stored data unchanged.

## Build order

| Proposed release                             | User question                          | Features in suggested order                                                             | Main dependency                                         |
| -------------------------------------------- | -------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| [v2.3](#v23--during-the-workout)             | What do I do next?                     | Rest preview, next workout, copy set, live records                                      | Reliable completion and history checks                  |
| [v2.4](#v24--equipment-and-exercise-choices) | What can I do with the equipment here? | Home/Park profiles, progression, warm-ups, session substitutions                        | Equipment rules and approved persistence design         |
| [v2.5](#v25--progress-and-training-balance)  | What have I trained and improved?      | Activity calendar, muscle map, weekly balance, skill milestones, recent muscle activity | Complete date ranges and comparable measurements        |
| [v2.6](#v26--review-a-training-block)        | What changed over this block?          | 12-week report, optional private photo comparison                                       | Historical coverage and a separate photo privacy review |

**Start with the rest preview.** It helps between every pair of sets, can work from the open session and can ship independently. Keep the report independent of photo storage, and ship the calendar independently of the body illustration.

Effort estimates are relative: **small** means a focused interface or calculation change, **medium** spans several components or data sources, and **large** requires storage, sync, privacy or historical compatibility work. Recheck these estimates against the code when starting each feature.

## Rules for every feature

- **Mobile first.** Follow [DESIGN.md](../DESIGN.md): monochrome, both themes, minimum 44 px tap targets and reachable controls. Keep the current set visible. Use text alongside icons or shading. Provide a button for any gesture and respect reduced motion.
- **Offline first.** A missing insight must never block logging, rest or finishing. Distinguish missing history from zero activity. Merge pending edits with cached records and avoid counting the same set twice when its server ID arrives.
- **Keep the original workout intact.** Read the saved session prescription when available. Preserve legacy workouts, exercise identity, historical units, skips and soft deletes. Use FitTrack's India Standard Time (IST) date boundaries.
- **Keep suggestions optional.** A preview, badge or estimate cannot silently change the plan, a completed set, a nutrition target or an AI coach decision. No AI call is needed for these features.
- **Protect existing writes.** Follow [DECISIONS.md](DECISIONS.md). Use the existing [queued write path](../apps/web/src/db/queuedWrites.ts) for set changes. Keep entity IDs distinct from operation IDs. Get separate approval for dependencies, API or schema changes, indexes, migrations and live services.

## v2.3 — During the workout

### 1. Show the next set during rest · Small

**Today:** [SessionLogger](../apps/web/src/components/SessionLogger.tsx) sends rest seconds to [App](../apps/web/src/App.tsx). [RestTimer](../apps/web/src/components/RestTimer.tsx) restores an absolute deadline or paused duration. The timer has no exercise context.

**Proposed interaction:** Keep the timer controls in place. Add a compact, expandable line with the next exercise and target. Example with synthetic values:

```text
Resting  01:42          −15s   Pause   +15s   Skip
Next: Incline DB press · Set 3 of 3
15 kg per hand × 8–15 · Last time: 13 reps at RIR 1
```

1. Pass the triggering exercise and session identity alongside the rest duration. Resolve the next target from the current prescription and local sets. Avoid using the currently visible card as the sole source: the user can browse during rest.
2. Reuse [workoutSummary](../apps/web/src/workoutSummary.ts) completion rules. Strength targets require recorded work and a rating of reps in reserve (RIR). Skills use recorded reps or seconds. Exclude warm-ups, skipped, planned and deleted rows from completed work.
3. Prefer the next outstanding set of the same exercise. Then scan forward for the next unfinished exercise, skipping intentionally skipped work. If earlier work remains, offer **Review remaining sets**. If nothing remains, offer **Review workout**. Keep Finish manual.
4. Show the plan's rep or duration range, per-side cue and known unit. Mark any proposed weight as a suggestion. Show a previous result only when comparable. A missing weight must never become an invented default.
5. Recalculate after edits and skips. Preserve the timer's current storage format. After reload, show the countdown alone if the triggering context cannot be matched safely.

**Acceptance:** Set 2 of 3 leads to set 3; the last set moves past a skipped exercise; a wall handstand shows seconds. Out-of-order logging, pause, timer adjustment, app backgrounding and session changes never restart the countdown or expose a different workout's target.

### 2. Preview the next workout on rest days · Small

[TodayView](../apps/web/src/components/TodayView.tsx) currently gives general recovery guidance. Add a specific next session and a read-only preview:

> **Next: Upper B · Thursday, 24 December**<br>
> 9 exercises · Pull-ups, incline press, rows and more<br>
> **Preview workout**

- Starting tomorrow in IST, examine up to seven days. Use available dated sessions and saved prescriptions before the weekday template. Apply [Hybrid scheduling](../packages/shared/src/hybrid.ts), including optional Saturdays, rest days, skips and the end of the block.
- Label a template-only result **Planned** when actual future changes are unavailable. Never describe an incomplete cache as a confirmed schedule.
- Previewing must leave today's selected workout, active session and start action unchanged. Keep **Log Weight & Daily Metrics** accessible.

**Acceptance:** Test a shifted session on a recovery day, a skipped Friday, an optional Park Saturday, Sunday rollover and the final week. At the end of the block, show the existing review action instead of inventing week 13.

### 3. Copy a set into an editable draft · Medium

**Today:** Add Set already reuses some prior values. [SetRow](../apps/web/src/components/SetRow.tsx) treats a skill with a positive amount as completed. A strength set with reps can count as logged before its RIR is selected.

**Proposed interaction:** Add **Copy set** to the row menu. Let the user choose an earlier working set as the source, edit the values and confirm once. Keep Add Set available.

- Copy the exercise, load, original unit and either reps or seconds. Start with completed working sets only. Clear RIR, skip metadata, timestamps and identity. Never infer that a new attempt succeeded.
- Keep values in a local editable draft until confirmation. For strength, require a fresh RIR; for a skill, use **Log attempt**. Cancel discards the draft. No draft contributes to the recap, volume, records or timer.
- On confirmation, allocate a fresh client ID and the next available set position through the normal write path. Guard against rapid double taps and index collisions after deletion.

**Acceptance:** Copying `12.5 kg per hand × 10 @ RIR 2` leaves RIR empty. Copying a 20-second hold leaves totals unchanged until confirmation. Offline confirmation, reload and sync produce exactly one new set. Edits to the copy leave the source unchanged.

### 4. Detect personal records while logging · Medium

**Today:** [ProgressView](../apps/web/src/components/ProgressView.tsx) and the PR timeline summarize saved performance. [Shared PR logic](../packages/shared/src/prs.ts) calculates session results, including rep records at the session's top load. The previous session alone cannot establish an all-time record.

**Proposed interaction:** Show a quiet inline message after a confirmed set, e.g. **Best at 15 kg per hand: 15 reps · previous best 13**. Include a short list in the finish recap. Avoid blocking the rest timer or repeating announcements on sync.

| Comparison      | Required match                                          | Example                        |
| --------------- | ------------------------------------------------------- | ------------------------------ |
| Heaviest load   | Same exercise and load convention                       | 12.5 → 15 kg per hand          |
| Reps at a load  | Same exercise, exact load and unit                      | 13 → 15 reps at 15 kg per hand |
| Bodyweight reps | Same movement and comparable assistance or added weight | 7 → 8 unweighted pull-ups      |
| Timed skill     | Same skill and variation                                | Wall handstand 22 → 27 seconds |

- Compare against eligible earlier history and earlier confirmed sets in this session. First attempts establish a baseline; ties earn no badge. Ignore warm-ups, skips, deleted rows and incomplete attempts.
- Start with comparisons reproducible in Progress. For mixed-load workouts, test the existing top-load rule before introducing records at every load. Agree on one shared definition for live, recap and historical results.
- Use **Better than last session** if only that comparison is supported. With insufficient evidence, omit the claim. Avoid downloading lifetime history on every tap. Review how complete baselines can be obtained before promising offline all-time PRs.
- Recalculate after corrections, undo and deletion. Keep estimated one-rep max out of the first live release; retain existing formula limits and bodyweight requirements in Progress.

**Acceptance:** Verify a first session, ties, two consecutive improvements, a corrected old result, mixed units, added vs. bodyweight pull-ups and partial offline history. Syncing a row or reopening a session must not replay a celebration.

## v2.4 — Equipment and exercise choices

### 5. Home and Park equipment profiles · Medium

Offer **More → Equipment** with a manual location selector. An example Home profile has dumbbells at `2.5, 5, 5.6, 7.5, 10, 12.5, 15 kg` per hand, a bench and optional backpack loads. A Park profile can include a pull-up bar and parallel bars. Ask the user to confirm actual availability. No location tracking is needed.

- Keep [BlockPanel](../apps/web/src/components/BlockPanel.tsx) choices for bars and pike push-ups intact. Profile selection filters available options; changing the saved training block remains a separate action.
- Validate positive, finite loads, normalize duplicates and sort numerically. Treat an unknown inventory separately from an intentionally empty one. Retain the existing defaults until the user opts in.
- Decide whether profiles are device-local or synced before persisting them. Specify offline selection, reset, backup and conflict behavior. A missing profile must leave older workouts usable.

**Acceptance:** Switching profiles updates future suggestions without altering records or completed sets. Preserve the 5.6 kg option and separate per-hand, total and added loads.

### 6. Suggest the next achievable progression · Medium

[Legacy progression](../packages/shared/src/progression.ts) uses a fixed dumbbell ladder. [Hybrid cues](../packages/shared/src/hybrid.ts) consider exercise-specific targets, RIR and caps. Keep each program's readiness rules; share the calculation that selects an available load.

| Situation                                          | Suggested response                                          |
| -------------------------------------------------- | ----------------------------------------------------------- |
| Eligible at 10 kg; next available pair is 12.5 kg  | Offer 12.5 kg per hand and the prescribed lower rep target  |
| Reps still below target or required effort missing | Repeat the load and show the unmet criterion                |
| All targets reached at the 15 kg cap               | Offer a pause or slower lowering phase within the plan      |
| Added-load pull-up                                 | Show added kilograms separately from bodyweight             |
| Units unclear or equipment unknown                 | Keep the existing safe guidance and omit a new numeric load |

**Acceptance:** Never exceed the lower of the program limit and available inventory. Skipped or incomplete work cannot trigger an increase. Test irregular increments, mixed historical units and a profile with only one weight. Display the same recommendation in the exercise card and rest preview.

### 7. Generate optional warm-up sets · Medium

For supported loaded lifts, offer **Preview warm-up** before the first working set. Show an editable sequence using available weights below the working load. Example only: `5 kg × 8 → 10 kg × 5 → working load 15 kg` per hand. Agree on the exercise-specific rules before shipping.

Collapse duplicate steps after rounding. Omit the action for skills, unknown loads or an inventory with no lighter option. Let the user log each warm-up individually through the existing warm-up flag.

**Acceptance:** Previewing adds no records. Logged warm-ups survive offline replay and remain excluded from working-set targets, hard sets, PRs and progression. Reopening the preview cannot duplicate completed warm-ups.

### 8. Replace an exercise for this session · Large

[ExerciseCard](../apps/web/src/components/ExerciseCard.tsx) can show alternatives after a skip. Add **Replace for today** before the first logged set. Show the proposed exercise, its own prescription and the reason for the match.

> No pull-up bar? Replace **Weighted pull-up · 3 × 4–6** with **DB pullover · 3 × 12–20** for Upper A today.

This example uses the existing Hybrid alternatives. Prefer curated matches and their prescribed ranges. Never transfer a pull-up load or rep target to a pullover. Keep pain-related skips available without prompting the user to train through pain.

- Preserve the original slot, chosen movement and actual logged exercise in History. Count the slot once for plan completion. Attribute load, volume and records to the performed exercise.
- Start with untouched slots. Block replacement or reversal once any set has been logged there. Allow undo while the replacement is untouched. Keep future sessions unchanged.
- The logger and recap currently group by exercise slug. Initially reject replacements that would duplicate an existing exercise. Review slot identity, saved prescriptions, pending operations, older clients and restore behavior before enabling writes.

**Acceptance:** Replace, undo, reload offline, reconnect, finish, edit in History and restore a deleted session. Verify that neither exercise is double-counted and no recorded set changes identity. Require an approved API/storage design if current contracts cannot preserve these facts.

## v2.5 — Progress and training balance

### 9. Activity calendar · Medium

Add a year view under Progress with a compact recent-weeks view on narrow phones. Each date opens that day's History. Show training days and completed sessions separately: two workouts on one date mean one active day.

Use completed, undeleted sessions with recorded work, including skill practice. Distinguish scheduled rest, skips, future dates and unavailable history. Follow all pages for the requested range or disclose coverage. Keep the calendar off the workout startup path.

**Acceptance:** Test IST midnight, leap day, multiple sessions, a skill-only day, deletion, restoration and an incomplete offline year. Provide an accessible month list with the same totals.

### 10. Muscle map and weekly balance · Medium

Add **Map / List** to [VolumeView](../apps/web/src/components/VolumeView.tsx). Use an original front/back illustration, monochrome shading and a text legend. Selecting a region reveals its weekly hard sets, target range and contributing exercises when available.

Use the existing [weekly volume calculation](../packages/shared/src/volume.ts) and [hard-set rules](../packages/shared/src/types.ts): eligible primary-muscle work at RIR 0–2. Keep skill practice separate. A muscle without a target can display its count without a warning.

Add a short weekly summary such as **Chest: 8 hard sets · 2 below the weekly minimum** when supported by the configured band. Identify the selected week and label a current week as in progress. Avoid prescribing catch-up sets.

**Acceptance:** Map, list and totals agree after a History edit. A muscle visible on both sides of the figure counts once. Unknown mappings remain visible in a fallback list. Missing data never produces a below-target warning.

### 11. Recent muscle activity and recovery context · Small first version

Show **Last trained**, **Days since last session** and recent hard sets per muscle where dated history supports them. Explain the observation in plain language, e.g. **Lats: 6 hard sets on Thursday, 2 days ago**.

Keep any recovery estimate for a later review of the model, evidence and uncertainty. Training timestamps alone cannot establish readiness or injury risk. Do not automatically skip training, change targets or override pain warnings.

**Acceptance:** Missing history shows **Unknown**. A corrected session date updates the interval. The display has no effect on scheduling or progression.

### 12. Hybrid skill milestones · Medium

Extend the existing Skills view with **first recorded result**, **current best**, **recent trend** and **next milestone**. Start with derived results and optional example goals:

| Skill                              | Track                                | Example milestone   |
| ---------------------------------- | ------------------------------------ | ------------------- |
| Wall handstand                     | Best hold and total practice seconds | 30-second hold      |
| L-sit                              | Best comparable hold                 | 15-second hold      |
| Assisted pistol squat              | Reps per side at the same assistance | 5 per side          |
| Explosive high pull-up             | Comparable reps per set              | 3 reps              |
| Feet-assisted muscle-up transition | Practice sessions and reps           | 3 practice sessions |

**Acceptance:** Distinguish per-side reps from combined reps and hold duration from total practice. Avoid comparing assistance levels that cannot be verified. A transition drill never counts as a full muscle-up. Corrections can remove a milestone. Persisting custom goals requires a separate storage decision.

## v2.6 — Review a training block

### 13. Twelve-week report · Medium to large

Add **Review block** to the training plan and end-of-block screen. Use the saved block start and IST weeks. Offer an in-progress view through today. Show the dates and coverage behind each comparison.

| Section                 | What to show                                                                   | Missing-data behavior                                            |
| ----------------------- | ------------------------------------------------------------------------------ | ---------------------------------------------------------------- |
| Consistency             | Training days, completed workouts, skips and weekly distribution               | Omit adherence percentages when the original schedule is unknown |
| Strength                | First and latest comparable working results by movement, load and unit         | Show independent observations when units differ                  |
| Skills                  | Hold improvements, rep milestones and practice frequency                       | Separate variations and assistance levels                        |
| Weight and measurements | First and last available weekly weight averages, measurement changes and dates | Show sample counts; leave missing intervals blank                |
| Training balance        | Weekly hard sets by muscle and target coverage                                 | Mark weeks with partial coverage                                 |

Keep nutrition and photos optional. Use saved prescriptions where available; historical adherence based on the current plan needs an explicit caveat. Start with a read-only screen. A future export should preview included fields and exclude photos by default.

**Acceptance:** Build a synthetic 12-week block with a moved workout, missing weeks, a unit change and a deleted session. Verify the report against History, Progress and Health. Opening the report must never activate nutrition or change the next block.

### 14. Private progress photos · Large, separate approval

Treat photos as opt-in sensitive data. Begin with a storage and privacy design before implementing capture. Consider an initial comparison of two explicitly selected local files in memory, with no permanent timeline.

For a persistent timeline, decide where files live, how access is controlled, how backups and deletion work, and what happens on device loss, browser eviction or quota exhaustion. Strip location and other unnecessary metadata before persistence. Keep originals and thumbnails out of logs, AI prompts, ordinary exports, the service worker asset cache and the workout sync queue.

**Acceptance:** With synthetic images, verify selection, cancellation, before/after comparison, keyboard controls and cleanup. For persistent storage, also test denied access, quota failures, deletion of originals and derivatives, backup retention disclosures and sign-out. A storage failure must leave workout logging available.

## Implementation and verification checklist

For each approved feature:

1. Recheck the [latest status](STATUS.md), actual callers, shared calculations and existing tests. Record any change to the assumptions above.
2. Define one small deliverable and its fallback when offline data is incomplete. Confirm any new persistence or API contract before writing it.
3. Add focused tests using synthetic records, fake IndexedDB, controlled time and mocked requests. Start with the relevant [web tests](../apps/web/src/__tests__) and [shared tests](../packages/shared/src/__tests__). Include legacy sessions and saved Hybrid prescriptions.
4. Check 320, 360, 390 and 430 px layouts, both themes, keyboard navigation and screen-reader labels. Verify no control obscures the active set or timer.
5. Follow [TESTING.md](TESTING.md) for validation. Obtain approval for isolated Playwright checks. Include offline reload, retry, reconnect and duplicate acknowledgments for writes. Verify timer backgrounding and lock/unlock on a physical device before claiming device support.
6. Update handoff notes only when implementation or validation changes project facts. Keep commits, pushes and deployment separately approved.

## Sources and reuse boundaries

The [openGym feature overview](https://github.com/DuarteSantos8/openGym/blob/1160bc003c7f568482331a089dcba18e6a472036/README.md) and these implementation references are pinned to `1160bc0` for later review:

- [Rest timer next-set context](https://github.com/DuarteSantos8/openGym/blob/1160bc003c7f568482331a089dcba18e6a472036/frontend/src/lib/rest-next.js) and [set-level records](https://github.com/DuarteSantos8/openGym/blob/1160bc003c7f568482331a089dcba18e6a472036/frontend/src/lib/set-records.js)
- [Equipment inventories](https://github.com/DuarteSantos8/openGym/blob/1160bc003c7f568482331a089dcba18e6a472036/frontend/src/lib/gym-inventory.ts) and [active exercise replacement](https://github.com/DuarteSantos8/openGym/blob/1160bc003c7f568482331a089dcba18e6a472036/frontend/src/lib/active-exercise-swap.js)
- [Muscle targets](https://github.com/DuarteSantos8/openGym/blob/1160bc003c7f568482331a089dcba18e6a472036/frontend/src/lib/muscle-targets.js). Its muscle-credit rules differ from FitTrack's primary-muscle calculation.

Use original FitTrack implementations and artwork. openGym's own code uses [AGPL-3.0](https://github.com/DuarteSantos8/openGym/blob/1160bc003c7f568482331a089dcba18e6a472036/LICENSE). Exercise media has separate licensing conditions, and the [third-party notices](https://github.com/DuarteSantos8/openGym/blob/1160bc003c7f568482331a089dcba18e6a472036/NOTICE.md) cover other assets, including body diagrams. Review licensing before any direct reuse.

Keep social features, multi-user administration, a large media catalogue, localization and watch apps outside this proposal. Revisit them if FitTrack's single-user mobile requirements change.
