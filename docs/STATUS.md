# FitTrack status

## Absolute Fitness · Phase 11 · local (2027-01-02)

Gym v1 is opt-in under More → Training plan → Select Gym program → Confirm Gym program. Preview is read-only. Selection requires a connection; the acknowledged schedule is cached for offline use. The block runs 4 Jan–28 Mar 2027 IST, including training after 3 Mar. Late selection follows the current calendar week. Skips keep Thursday and Sunday free. After week 12, choose the previous schedule or saved D1–D7 plan.

`packages/shared/src/gym.ts` defines the prescriptions. Dated choices in `Settings.training` are separate from Hybrid and nutrition. Activation adds missing exercise metadata only. More → Equipment → Set up Gym confirms optional increments and notes. A replica set is required for replacements. [LifeOS v1](LIFEOS_INTEGRATION.md) keeps nullable program fields.

Release preparation: Jan 4 IST returns Upper A, 10 working sets at RIR 3–4. Weeks 1–3 intentionally reduce volume. Coach and Volume separate working sets from hard sets and suspend generic hard-set targets for introductory weeks and overlapping four-week windows. Smith loads and steps use both sides combined, excluding the bar. Offline Gym sync rejects invalid dates and schedule shifts.

Node 24.24.0, isolated synthetic data: `npm test` passed 1,018 tests (393 API, 334 web, 291 shared). Shared/web coverage, shared thresholds, workspace and E2E typechecks, lint, production builds, all 42 precache paths and changed-file Prettier passed. Workspace `format:check` flagged 16 unchanged HEAD files and two unrelated untracked documents. The checked-in CI workflow has no formatting step.

Playwright passed on Chromium and WebKit (16 Gym, Equipment and Activity cases plus 2 built Gym PWA cases). The Saturday reruns verified the restored logged/planned summary and introductory RIR guidance on both engines. Reviewed 56 synthetic screenshots across mobile and desktop in both themes before release preparation. Physical Android keyboard and background timer behavior still need a device check. No real activation or deployment.

[Release procedure](RELEASE.md#phase-11--absolute-fitness-pending-approval): the built API passed disposable MongoDB 7.0.24 and 8.0.40 replica-set drills with snapshot reads, majority commit, abort, reconnect, replacement replay and repeated initialization. An in-memory BSON copy to a separate test database preserved 12 collections, 85 synthetic documents and 31 indexes. An equivalent scoped role on 8.0.40 (FCV 8.0) allowed the first equipment upsert and rejected equipment deletion and ledger updates.

Release preparation (2 Jan): the owner approved release operations and waived the fresh backup and restore drill. There is no verified recovery point for this cutover. The approved `equipment` role change added only `find`, `insert` and `update`. A fresh read-only application check passed primary, session, version, effective access, ledger restrictions and retention checks. The Atlas API confirmed stable FCV 8.0 and replica-set topology. The API version field differed from the exact patch string; the dashboard and application connection confirmed 8.0.40. Require hosted CI and fallback qualification before deployment. Recheck queues and retention at cutover.

## Phase 9A · LifeOS summary · local (2026-12-29)

Added the optional [read-only summary](LIFEOS_INTEGRATION.md) on `cf0737d`. The dedicated bearer digest is required only for this route. The API shares Today selection, Activity evidence and calorie confirmation rules, returns synchronized data only and makes no storage changes. No credentials provisioned, migration, dependency change, live checks, Playwright or deployment.

Node 24.24.0 in an isolated copy: baseline 967 tests; final 984 passed (380 API, 322 web, 282 shared). Both documented examples matched the built service on disposable MongoDB. Shared and web coverage, shared thresholds, workspace typechecks, lint and production builds passed. Chart sizing warnings and mocked Coach failures matched baseline. Hosted configuration, proxy and access checks require separate approval.

## Final regression review · local (2026-12-22)

The initial web run caught a timing issue in the Coach review test. It now waits for the suggestion button to become enabled before clicking. All 10 focused Coach tests and the full web rerun passed with zero React `act()` warnings and zero refused connections.

967 tests passed (365 API, 322 web, 280 shared). Shared coverage thresholds, workspace and E2E typechecks, production builds, lint, changed-file formatting and diff checks passed. No Playwright, live checks or deployment.

## React test warnings · local (2026-12-22)

Updated six web test files to handle streamed Coach callbacks, filter toggles, equipment saves, nutrition confirmation and IndexedDB sync updates. Preserved assertions and warning reporting. No production code changed in this step.

The initial run reproduced 27 `act()` warnings. A coverage run caught four intermittent warnings after the first fixes. After adjusting the delayed edit test, all 322 tests across 47 files passed in both normal and coverage runs with zero `act()` warnings and zero refused connections. Web typecheck, test lint, formatting and diff checks passed.

## Phase 4 · Unused UI and daily statistics · local (2026-12-22)

Removed `MaintenanceCard`, `WeeklyReviewCard` and `WeightStatsCard` with their nine dedicated tests after confirming no production callers and receiving approval. Removed the unused `Stepper`, generic `Skeleton` and ignored `DailyView` props. The workout controls in `SetRow` and the loading placeholder `CardSkeleton` remain in use.

Coach and Insights share weight trends and weekly statistics through `services/dailyStats.ts`. Empty history and a ten-week comparison passed before and after consolidation. Coach still returns the last eight weeks.

All 365 API tests passed. Web and shared suites passed with coverage enabled and unchanged thresholds. The web run reported 32 React `act()` warnings and zero refused connections. Workspace and E2E typechecks, API and web builds, lint, formatting and diff checks passed. No Playwright or live checks.

## Phase 3 · Workout history and sync · local (2026-12-22)

`useWorkoutHistory` owns history filters, pagination, record badges, session detail and recycle bin reads. `MainApp` retains navigation and workout mutations. `routes/sync.ts` validates batches, builds timestamp guards and processes operations in order. `routes/syncWorkout.ts` handles sessions and sets, including session lock release, parent checks and matching delete/restore cascades.

New tests cover filter changes after pagination, a rejected restore followed by a successful restore and child edit, and omitted versus cleared skip fields. All 364 API and 331 web tests passed, including 64 focused API and 44 focused web tests. The web run reported 28 React `act()` warnings and no refused connections. Both typechecks and production builds, lint, formatting and diff checks passed. No Playwright or live checks.

## Phase 3 · Daily log refactor · local (2026-12-22)

`MainApp` delegates Daily reads, offline fallback, queue status and saves to `hooks/useDailyLog.ts`. The sync batch loop awaits `routes/syncDaily.ts` for each Daily operation and retains error handling and result ordering. Session and set writes are unchanged.

New tests passed before and after extraction: the web client sends changed calories before confirmation using the same revision and omits unchanged steps; the API preserves result order through stale deletes, invalid updates and delete replay.

All 362 API and 330 web tests passed. The web suite reported 32 React `act()` warnings and no refused connections. API and web typechecks and builds, lint, formatting and diff checks passed. No Playwright or live checks.

## Phase 2 · Readiness consistency · local (2026-12-22)

Coach and Insights now share `loadReadiness`. Today's sleep takes priority, with a fallback to the average of positive entries over seven IST calendar dates through today. Both use the latest completed session through today, even after a longer break. The score formula and response shapes are unchanged. Updated `LOGIC.md` to document these rules and the existing spacing score.

The new midnight IST regression reproduced a score of 57 from future records when readiness should have been null. All 34 focused and 361 API tests passed. API typecheck, build, lint, formatting and diff checks passed. No live checks or Playwright.

## Phase 1 · API error responses · local (2026-12-22)

Replaced internal exception text in workout, plan, Today, Insights, measurement and sync responses. Preserved validation messages, identity conflicts and sync result ordering. Authentication failures hide configuration names, Quick Log omits schema diagnostics, and API parser errors return safe JSON with the original client error status.

Nine new regression tests and a stricter Quick Log assertion reproduced the disclosures before the fixes. All 360 API tests passed with disposable storage and mocked providers. API typecheck and build, lint, formatting and diff checks passed. No live checks or Playwright. Readiness windows remain unchanged.

## Working principles audit · local (2026-12-22)

Scanned 304 tracked TypeScript and JavaScript files at `a4bf6e6`, including 146 application modules. Reviewed duplication, complex functions, unused exports, test isolation and change history. Of 139 non-merge commits touching application source, 88 also touched tests, fixtures or E2E files. Git cannot establish which assumptions were discussed or which checks ran for each change.

Coach and Insights now share weekly volume, effort balance and deload reads in `workoutHistory.ts`. Synthetic comparisons passed before and after consolidation. Each caller retains its response fields. The App branding test now mocks the six startup requests and verifies the passcode prompt.

Validation: 351 API, 329 web and 280 shared tests passed. After correcting the Coach result type, 61 affected API tests passed again. No refused localhost requests in the final web run. Shared coverage thresholds, lint, workspace and E2E typechecks, builds, formatting and diff checks passed. No Playwright or live checks.

Findings at the time of the audit (see Phases 3 and 4 above):

- `MainApp` and the sync handler combine multiple workflows. Keep changes tied to tested behavior, especially queue ordering. `MaintenanceCard`, `WeeklyReviewCard` and `WeightStatsCard` have test callers only; `Stepper` and `Skeleton` are re-exported without an identified consumer. Left intact.

## Coach and Quick Log · local checkpoint (2026-12-21)

Local changes on `5a290d2` add compact workout and plan context, read-only training reviews with streamed commentary, a saved `Remember:` preference in chat history, offline activity, rest cues and optional on-device dictation. [Setup and privacy](../README.md#optional-coach-and-quick-log). Groq remains the default. Backup providers now require explicit selection. Cloudflare Workers AI is available with separate server credentials. Existing explicit Gemini settings remain effective. No added endpoints, schema changes, dependencies or deployment.

Node 24.24.0: 329 web and 280 shared checks passed. The API suite passed 350 of 351 initially. The Gemini HTTP mock now supplies an SSE response; all ten compatibility checks passed on rerun. Workspace builds, API, web and E2E typechecks, lint, formatting and diff checks passed. The web suite emitted known localhost warnings.

Twenty focused [Playwright checks](TESTING.md#coach-and-quick-log) passed across Chromium and WebKit, including two built PWA checks. At 320 × 640 the expanded timer covered part of the active set. A shorter cue and a scrollable height limit fixed both browsers. Tested with synthetic records and mocked providers. Live provider accounts, physical microphones and deployment remain unverified.

## OpenGym v2.6 · Read-only block report (2026-12-21)

Proposal 13 is implemented locally. Open **More → Training plan → Review block** once Hybrid starts, or **Review block** on Today after week 12. The report uses the saved start or the labeled Hybrid default through today in IST, capped at 84 days. It reuses the v2.5 activity endpoint, daily logs and measurements. Opening it leaves nutrition and the next block unchanged. No API, storage or dependency changes. Private progress photos (proposal 14) still need separate approval.

Counts follow Activity and use the date trained. The report includes only finished workouts with recorded work, so Volume can include additional sets during a live workout. Weekly targets use current settings. Incomplete history and the current week are labeled; neither receives a target rating. Historical adherence is omitted because the original schedule cannot be reconstructed. Offline results depend on cached workouts and weigh-ins. Measurements require a connection.

Node 24.24.0: 323 web and 280 shared Vitest checks passed, plus two activity API checks on disposable MongoDB. Lint, shared and web production builds, and changed-file formatting passed. The web suite emitted known local connection warnings.

Four focused [Playwright checks](TESTING.md#training-block-report) passed in Chromium and WebKit. Both entry points, 320–430 px layouts, light and dark themes, keyboard controls and read-only behavior were checked against synthetic History, Progress and Health records. The built PWA checks caught stale weight and measurements on reconnect. Both reads now explicitly refresh on reconnect. Offline reload, first opening of the report offline and reconnect passed after the fix, along with web and E2E typechecks and six focused component checks. Physical devices and deployment remain unverified.

## OpenGym v2.5 · Render deployment (2026-12-21)

The owner reported deploying `b87d4a7` after [CI passed](https://github.com/princekumardevs/fitness-app/actions/runs/50740943750), including both browser and built PWA suites. Render’s live commit, the activity endpoint and installed-device updates have not been independently verified.

## OpenGym v2.5 · Progress and training balance (2026-12-21)

Local implementation on `fa00333` covers proposals 9–12. **Progress → Activity** shows four weeks or a calendar year and opens History for a date. **Volume → Week** includes an original front/back map, weekly balance, contributing exercises and last training dates over twelve weeks. **Skills** separates variations, individual holds and total practice. Milestones are derived from completed work. [Counting rules and rollout](V2_5.md).

Approved addition: authenticated read-only `GET /api/v1/insights/activity`. Serve it before updating the web client. Reads follow all pages and merge pending edits. Offline coverage depends on existing cached sessions and can be incomplete. No database, dependency, migration, write API or deployment changes.

Node 24.24.0, synthetic data and disposable MongoDB 7.0.24: 932 distinct Vitest checks passed across full and focused runs (339 API, 313 web, 280 shared). Coverage thresholds, workspace and E2E typechecks, lint, formatting, production builds and diff checks passed. Chromium and WebKit passed 22 mobile checks and two focused built PWA checks, including 320–430 px in both themes, History corrections, delete/restore, offline restart and reconnect. Physical devices and live rollout remain unverified.

CI on `bbaaf02` flagged a Volume help button at 320 px in Linux Chromium. The follow-up reserves 48 × 44 px for both help buttons, allows the headers to wrap and checks the expanded effort panel as well. Ten focused component checks and both mobile layout tests passed locally.

## OpenGym v2.4 · Render deployment (2026-12-21)

The owner reported deploying `fa00333` after [CI passed](https://github.com/princekumardevs/fitness-app/actions/runs/50735978769). The follow-up fixed the dates of legacy skip insights fixtures and added a first-week Hybrid test. All 922 local Vitest checks passed.

Public checks on `fitness-app-qhgk.onrender.com`: health and readiness returned HTTP 200 (`ok`, `ready`), and unauthenticated equipment settings returned 401. The main and session logger bundles matched the local v2.4 build byte for byte. The service worker differed only in the order of its 36 precache entries. The owner confirmed a writable MongoDB replica set with logical sessions. Render’s exact live SHA, authenticated transaction writes and installed-device updates were not independently verified.

## OpenGym v2.4 · session replacements (2026-12-20)

Proposal 8 is implemented locally on top of the first checkpoint. **Replace for today** supports all three approved pairs on Upper A and Upper B. Only untouched slots can change. The original prescription stays intact. History shows both choices and edits the performed exercise. [Usage, recovery and rollout](V2_4.md#replace-for-today).

Approved additions: `replacement` operations on `/sync`, optional session `replacements` metadata and session detail `replacementAccess`. Reuses IndexedDB v5. Requires a compatible server with MongoDB transactions; standalone keeps ordinary logging. Preserve the compatible API writers during rollback. No dependency, migration, index, live service or deployment changes.

Node 24.24.0 with synthetic data and disposable MongoDB 7.0.24: 921 Vitest checks passed (336 API, 305 web, 280 shared), including a follow-up test on 2026-12-21 for both Upper B swaps and a set edited between revisions. All 20 built PWA tests and 14 focused mobile equipment and workout sync tests passed across Chromium and WebKit. Covered conflict review, offline undo/reload, Finish, History editing, delete/restore and two-tab replay. Coverage thresholds, workspace and E2E typechecks, production builds, lint, formatting and diff checks passed. Physical phone testing and deployment verification remain outstanding.

## OpenGym v2.4 · first checkpoint (2026-12-20)

Local changes on `abd66bf` implement proposals 5–7. Under **More → Equipment**, confirm Home or Park before profile suggestions apply. The card, rest preview and Add Set share the chosen load. Optional warm-ups use the normal set queue. Profile changes leave saved workouts and training block choices intact.

Approved additions: authenticated `GET/PUT /api/v1/settings/equipment`, MongoDB `equipment` singleton, separate `FitTrackEquipment` IndexedDB cache and optional `lastSetsByExercise` readiness metadata. Include `equipment` in server backup and restore checks. The existing partial exports omit it. No dependency change, migration, live access or deployment. [Operation and recovery](V2_4.md).

Node 24.24.0, synthetic data and disposable MongoDB 7.0.24: 908 Vitest checks passed (331 API, 301 web, 276 shared), plus 8 focused mobile and 16 built PWA checks on Chromium and WebKit. Covered 320, 360, 390 and 430 px in both themes, competing saves, offline restart and warm-up replay. Coverage thresholds, typechecks, lint, formatting, builds and diff checks passed. Existing localhost warnings appeared in web tests. Physical phone lock/unlock and real-device sync remain unverified.

## OpenGym v2.3 (2026-12-20)

All four workout proposals are implemented based on `4476a14`: next-set rest guidance, read-only next-workout previews, editable set copies and live personal records. No deployment, API or schema changes, migrations, dependency updates or live data access.

Confirmed local writes can show quiet inline improvements. Finish and the saved summary list up to three exercise highlights. Corrections, undo, skips and deletions recalculate active results. History changes clear saved highlights. Reload and sync do not replay inline messages. The shared comparison uses each workout’s top load for loaded rep records and separates load units, added weight and skill variations. First attempts and ties are silent. Live feedback omits estimated 1RM.

The logger requests Progress history once per planned exercise on entry. Lift history omits assistance, so bodyweight and skill comparisons require matching detailed rows from a verified completed session. Partial evidence is labeled **Better than last session** or **Best this session**. Ambiguous same-day order or pending changes to other workouts limit comparisons to the current session.

Node 24.24.0, synthetic fixtures and disposable MongoDB 7.0.24: 891 Vitest checks passed (328 API, 294 web, 269 shared), 18 focused mobile checks and 14 built-PWA checks passed across Pixel 7 Chromium and iPhone 13 WebKit. Workspace and E2E typechecks, lint, changed-file formatting, production builds and diff checks passed. Existing localhost warnings appeared in web tests. Physical device lock/unlock remains unverified.

## Copy set (2026-12-21)

OpenGym proposal 3: **Copy set into an editable draft**.

Completed working rows in the active logger expose **Copy set**. The draft pre-fills load and reps/seconds from the source row but clears identity/timestamps/skip metadata and requires fresh confirmation (fresh RIR for strength, including 0; **Log attempt** for timed skills with optional assistance). Cancel/invalid input has no effect on totals, source row, timer, or queue.

Confirmed copies use the existing queued write path with a fresh client ID and safe `max(setIndex)+1` position (safe after deletions). The draft closes only after durable local acceptance (`onQueued`); local persistence failure shows an inline error and keeps the draft for retry. Only confirmed local commit starts rest and focuses the new row.

Checks (synthetic/disposable): `copySet` unit tests, targeted web suite 46/46 (copySet/SessionLogger/ExerciseCard/SetRow/workoutSummary/writeOrdering), typecheck, lint, format check after write, web build, `git diff --check`, Playwright 4/4 `e2e/copy-set.spec.ts` (Pixel 7 + iPhone 13), and 2/2 built PWA offline copy/replay. Existing unrelated localhost warnings still appear in web tests. Physical device/PWA lock-unlock not exercised.

## Workout previews (2026-12-20)

Local changes on `4476a14` cover the first two openGym proposals. During rest, expand **Next** for the next outstanding target, suggested load when known and comparable prior work. Review actions navigate to earlier work or open the existing Finish dialog. Rest context stays in memory with the triggering session; reload restores the timer alone.

On scheduled rest days, Today checks the next seven IST dates for saved sessions, skips and Hybrid options. **Preview workout** is read-only. Template results are labeled **Planned**; an offline cache may lack future changes. At the block boundary **Review training plan** opens More. No new persistence, API changes or deployment.

Node 24.24.0: 284 web tests, 36 focused mobile browser checks and 10 built PWA checks passed. Chromium and WebKit covered both themes at 320, 360, 390 and 430 px, including an additional narrow-screen check for the active set. Workspace and E2E typechecks, lint, formatting and the web build passed. Existing localhost warnings appeared in web tests. Physical lock/unlock remains unverified.

## QA follow-up (2026-12-20)

Local changes based on `5258e4a` address the nine findings in the 20 December report. Failed measurements have a manual retry and a date-specific draft in tab storage when available. Daily clears use explicit nulls through the existing queue. Only an applied sync acknowledgment advances the displayed time.

Today uses an active workout or saved plan for the date before the weekday. Manual previews remain available. Multi-day skips use Skip Only and Undo affects one day. Finish and the saved recap distinguish logged sets from completed plan targets. Deleting the matching session dismisses the recap. Strength groups and Skills shortcuts now keep the chosen exercise visible.

History keeps a newly added set mounted when its server ID arrives. Missing script files return 404, failed screen loads offer a manual reload, and both fonts load locally. No migration or deployment. Physical devices and a real deployment transition remain unverified.

Node 24.24.0 and disposable MongoDB 7.0.24: 858 Vitest checks passed (328 API, 275 web, 255 shared). Across the standard and focused runs, 78 distinct mobile browser checks passed, plus 8 built PWA checks. Both Chromium and WebKit covered the nine new browser scenarios. Lint, workspace and E2E typechecks, changed-file formatting and production build passed.

## Hybrid training (2026-12-19)

Based on mobile polish merge `98f863b`. Hybrid is visible from 19 December with an opening rest weekend. Week 1 starts Monday 21 December IST and week 12 ends 14 March 2027. The default uses weighted and bodyweight pull-ups and seated DB shoulder presses. Previously saved block settings take precedence. Original plan days remain available to legacy sessions and pending writes.

Training no longer requires nutrition activation. More → Training plan shows the 12-week preview. The optional meal reference and targets still require a separate import and confirmation. No production data changes or migration.

## Mobile polish (2026-12-19)

Based on deployed v2.2 merge `de29560`. History follows remaining cursors when filters open. Coach shortcuts create editable drafts. Only the newest 50 messages of the latest conversation are returned. Personal history was not inspected. No changes to storage, sync, plan activation, targets or dependencies.

Isolated screenshots covered 320, 360, 390, 430 and 1280 CSS pixels. Physical Android keyboard and lock/unlock behavior still need a device check.

## FitTrack v2.2 candidate (2026-12-19)

Built on the verified live Render baseline `bb0de2b`. Today, History, Progress, Health and More share the existing workout and daily queues. Use More for the saved plan, Coach and partial exports. Historical loads retain their units. The read-only analytics include comparable reps and timed holds. No activation, migration or target change is needed.

Synthetic coverage includes IST rollover, offline replay and responsive layouts. Check the live transition on or after 21 Dec IST and verify lock/unlock on physical Android. The earlier hold notes concern the previous nutrition rollout.

## Offline workouts and scheduled training (2026-12-18)

Local candidate based on `72ee0b9`. Workout completion uses the durable queue. New training sessions retain their prescription, while earlier sessions and queued PPL entries keep their original plan. Scheduling requires an authenticated import under Today → Preview new plan and explicit confirmation. Keep the private reference outside Git. Deployment alone leaves saved targets unchanged.

Local checks use disposable MongoDB, synthetic browser storage and mocked AI. The [release hold](RELEASE.md#v210-release-hold-2026-12-15) remains in effect. Qualify the candidate and compatible recovery build with the new session fields and pending writes before cutover. Production branch, provider health, quota and physical Android behavior remain unverified.

## Phase 7H.2 follow-up ? Compatibility fallback (2026-12-15)

The [fallback](RELEASE.md#v210-release-hold-2026-12-15) at `dc5cdcf` passed synthetic upgrade, rollback and return against candidate runtime `e635ff6`. The original v2.0.0 remains unsafe for rollback after nutrition writes. Keep the fallback draft unmerged.

Node 24.24.0 and MongoDB 8.0.40 passed 122 distinct targeted tests (31 API, 91 web), scoped lint, workspace typechecks and build. The patched writer invalidated stale evidence and preserved retryable confirmations, targets and history across all three restores. Release remains on hold pending hosted CI, artifact and installed-client checks, production permissions and topology, writer isolation and a verified cutover backup.

## Phase 7H.2 — Database qualification (2026-12-15)

Phase 7H.1 is committed locally at `e635ff6` on `feature/adaptive-lean-bulk`. The [7H.2 rehearsal and findings](PHASE_7.md#7h2--database-compatibility-and-recovery-2026-12-15) were committed at `7abfbfb`. Production remains v2.0.0.

**Hold v2.1.0.** Upgrade from `aea5c0d` preserved 643 synthetic documents, 10 collections and 29 indexes through two startups. Three full restores preserved 644–646 documents, 11 collections and 30 indexes including decision history, active targets, eligibility, cooldown and manual reset. Writable rollback to `aea5c0d` revived stale evidence after A→B→A edits and lost queued confirmations. The minimum compatibility patch is documented only.

Node 24.24.0, MongoDB 8.0.40 and Database Tools 100.20.1. Both synthetic R3C modes passed with verified cleanup, including the expected unsafe rollback findings, restricted-role checks and standalone rejection in nutrition mode. Focused tests passed 45 API and 82 web. No full suites, Playwright, production, personal backups or external AI.

Require separate fallback approval and qualification, [production transaction and permission checks](RELEASE.md#transaction-and-access-gates), hosted CI, installed-client and queue verification, a writer fence and a current verified recovery point before release. No push or deployment.

## Phase 7H.1 — v2.1.0 engineering validation (2026-12-15)

Phase 7G is committed locally at `0bbbf5a` on `feature/adaptive-lean-bulk`. The [7H.1 validation changes](PHASE_7.md#7h1--engineering-release-validation-2026-12-15) were committed at `e635ff6`. Compare against the finalized `v2.0.0` tag (`aea5c0d`).

Node 24.24.0 passed 824/824 unit and integration tests in 94 files (319 API, 258 web, 247 shared), up 66 from 758. Workspace and E2E typechecks, lint and the production build passed. The production audit reported zero vulnerabilities. Existing refused localhost requests appeared during web tests.

All 52 browser checks passed (48 standard and 4 production PWA), up four from 48. Pixel 7 Chromium and iPhone 13 WebKit each passed 26. The [isolated harness](TESTING.md#adaptive-nutrition) uses a disposable MongoDB 7.0.24 replica set for the new workflows. Two initial parallel startup timeouts occurred before the nutrition assertions. The affected checks passed with one worker and a 90-second budget limited to the new scenarios.

No release-blocking application defect was reproduced. Git diff checks and Prettier on the changed files passed. Repository-wide `format:check` flagged 20 tracked files identical to v2.0.0 and one ignored local tool file. All were left untouched.

Keep release on hold pending hosted CI, transaction and permission verification, a [recovery drill](PHASE_7.md#7h-backup-and-restore-checklist), compatible rollback and installed-client checks. No production or personal backup access, external AI, dependency changes, push or deployment.

## Phase 7G — Context and read-only coach (2026-12-14)

Phase 7F is committed locally at `df4d3a1` on `feature/adaptive-lean-bulk`. [Phase 7G](PHASE_7.md#7g--context-historical-targets-and-coach-explanations) was validated before commit. Manual changes to an existing target require a transaction-capable database and append a manual history entry. Unknown historical intervals show unavailable adherence. Weekly reviews include comparable training, measurement, sleep and step observations. The existing coach explains server facts on demand. The deterministic calculator is unchanged.

Node 24.24.0 passed 76 targeted tests (51 API and 25 web), workspace typecheck, lint and build. Tests used synthetic MongoDB instances, fake IndexedDB and mocked AI. Browser suites and coverage were skipped. No production access, push or deployment.

## Phase 7F — Adaptive dashboard and weekly reviews (2026-12-14)

Phase 7E is committed locally at `3c70168` on `feature/adaptive-lean-bulk`. [Phase 7F](PHASE_7.md#7f--daily-dashboard-and-weekly-reviews) was validated before commit. Daily → Lean bulk adds a collapsible trajectory, current macro targets, adjustment markers and calendar-week reviews. The calculator and decision API are unchanged. Historical adherence uses available target references. Offline views depend on cached settings and local days.

Node 24.24.0 passed 24 targeted web tests, workspace typecheck, lint and build. Synthetic headless Chrome checks at 320, 375 and 414 CSS pixels verified the expanded dashboard, adjustment marker and confirmation controls without horizontal overflow. No full suites, coverage, production access, push or deployment. See the [Phase 7H restore checklist](PHASE_7.md#7h-backup-and-restore-checklist) for transaction support and the native decision collection.

## Phase 7E — Authoritative nutrition decisions (2026-12-14)

Phase 7D is committed locally at `5959dd8` on `feature/adaptive-lean-bulk`. Review reproduced a stale offline A→B→A confirmation with a fast device clock. The commit adds a calorie revision check and regression coverage.

[Phase 7E](PHASE_7.md#7e--online-review-and-decision-history) was validated before commit. Daily → Lean bulk uses server recommendations, explicit online confirmation, dismissal and decision history. Settings owns the active target. Acceptance, cooldown and history commit together. Review [database requirements](PHASE_7.md#atomicity-and-deployment) before release. Standalone MongoDB keeps ordinary logging available and rejects decisions.

Node 24.24.0 passed 170 targeted tests (68 API, 52 web, 50 shared), workspace typecheck, lint and build. Tests used disposable MongoDB including a single-node replica set, mocked requests and fake IndexedDB. No browser suites, coverage, production access, push or deployment.

## Phase 7D — Persistent goals and daily completeness (2026-12-14)

Phase 7C is committed locally at `f2c2251` on `feature/adaptive-lean-bulk`. [Phase 7D](PHASE_7.md#7d--saved-goals-and-daily-completeness) was validated before commit. Goals default off and require online confirmation. Daily confirmations use the existing queue, including offline. Optional Settings and DailyLog fields need no migration, index or Dexie version change. Recommendation acceptance and adjustment history remain deferred.

Node 24.24.0 passed 130 targeted tests (31 API, 49 web, 50 shared), workspace typecheck, lint and build. Data tests used disposable MongoDB and fake IndexedDB. No browser suites, coverage, production access, push or deployment.

## Phase 7C — Read-only Daily preview (2026-12-14)

Phase 7B is committed locally at `66e3550` on `feature/adaptive-lean-bulk`. The [Phase 7C preview](PHASE_7.md#7c--read-only-daily-preview) was validated before commit. Daily uses temporary settings and manual full-day confirmations. No API mutations, saved targets or queue changes. Backend revisions and online acceptance are deferred.

Node 24.24.0 passed 19 targeted web tests, web lint and web typecheck. Tests used synthetic history and fake IndexedDB. Browser suites and coverage were skipped. Production remains v2.0.0.

## Phase 7B — Local calculation engine (2026-12-14)

[Phase 7 design](PHASE_7.md) covers the shared lean-bulk calculator and synthetic tests. No client or server integration. Production remains v2.0.0.

User-defined bounds, trend review flags and the 14-day cooldown passed targeted validation on Node 24.24.0. All 77 targeted shared tests, shared lint, typecheck and build passed.

## v2.0.0 released (2026-12-14)

[FitTrack v2](https://fitness-app-qhgk.onrender.com) is live. The owner confirmed the production functional checks, health and readiness responses, installed mobile PWA updates and retained fallback checks all passed. Pending and failed sync counts were both zero at verification.

| Role              | Tag               | Verified source                                                                                                                              |
| ----------------- | ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Production        | `v2.0.0`          | [`aea5c0d51e81a2a3f96a49fd18db7894ecd0e8b6`](https://github.com/princekumardevs/fitness-app/commit/aea5c0d51e81a2a3f96a49fd18db7894ecd0e8b6) |
| Retained fallback | `v2.0.0-fallback` | [`74ff6c0c74c0b866db07889b41711801d0c05f28`](https://github.com/princekumardevs/fitness-app/commit/74ff6c0c74c0b866db07889b41711801d0c05f28) |

Keep Render Auto-Deploy disabled and preserve `release/r6-fallback`. The [release runbook](RELEASE.md) identifies the rollback target. Earlier holds and deployment reports below describe prior checkpoints.

Historical adherence uses the current plan. Starting a new live workout still requires connectivity. Keep legacy clients closed because a late acknowledgment can remove a newer queued edit. See the [release notes](RELEASE_NOTES_v2.0.0.md) and [deferred work](ROADMAP.md#deferred).

## R6 release qualification (2026-12-14)

- Candidate `improvement/fittrack-v2` at `aea5c0d51e81a2a3f96a49fd18db7894ecd0e8b6` on [PR #1](https://github.com/princekumardevs/fitness-app/pull/1), [candidate CI](https://github.com/princekumardevs/fitness-app/actions/runs/49275277867).
- Fallback `release/r6-fallback` at `74ff6c0c74c0b866db07889b41711801d0c05f28` on [PR #2](https://github.com/princekumardevs/fitness-app/pull/2), [fallback CI](https://github.com/princekumardevs/fitness-app/actions/runs/49275309059).

Hosted CI passed both jobs on each exact code pin against main `38a477f48a6364a7955542d4343dd7cbb8e6ee4d`. Linux ran 758 candidate and 755 fallback unit and integration tests. Each passed lint, typechecks, build, 44 standard browser checks and 4 production PWA checks. This documentation follow-up leaves the code pins unchanged.

The fallback is a direct child of `7a6f3e63edba67039e582ea4e123706e9523b7c5`. Its only changes are the 11 compatibility and regression test files, identical to the candidate. Local fallback checks passed 76 API and 63 web tests, lint, workspace and E2E typechecks and the production build. The candidate commit preserved the validated tree below.

After a synthetic rehearsal, separate Git exports used independent loopback restores of the verified cutover archive with Node 24.24.0 and MongoDB 8.0.40. Both startup and authenticated analytics passes per revision preserved 622 documents, 10 collections, 29 indexes, raw BSON and relationships. Each pass recovered 31 selector options, 26 exercises with history, 19 positive estimated 1RMs and 110 chart points. The original checksum matched and temporary data was removed. The controlled harness excluded purge and external AI.

The old `7a6f3e6` and `1e7d3854` remain unsuitable for rollback. Use the [R6 source pins](RELEASE.md#r6-source-pins-2026-12-14).

## Historical session compatibility (2026-12-14, pre-commit validation)

The owner reports Render running fallback `7a6f3e6`. This supersedes the R5 suspension report. Both that build and candidate `1e7d3854` returned empty strength history for every selector option. The stricter completion query missed 14 finished workouts marked in progress and six with no stored status. All seven explicitly completed sessions were deleted. A hardcoded generic pull-up added a 32nd option.

The working tree recognizes valid historical finishes without rewriting records. Live volume still includes ongoing work. Finish sends both fields together and resuming a skipped workout clears the finish timestamp. Queue behavior is unchanged. Only the two supported pull-up variants are offered by default.

After a synthetic rehearsal, a temporary adaptation of R3C checked the working API on Node 24.24.0 and MongoDB 8.0.40. Both controlled startups and authenticated read passes preserved all 622 documents, 10 collections, 29 indexes and relationships. The archive checksum matched before and after verification. Temporary database cleanup passed. Both passes recovered 31 options, 26 exercises with history, 19 positive estimated 1RMs and 110 chart points, matching legacy strength totals. No purge or external AI ran.

The historical regression test reproduced one eligible session instead of three before the fix. Afterward 58 targeted checks and 758 full tests passed (302 API, 237 web, 219 shared). Lint, workspace and E2E typechecks and production build passed. All 44 standard and 4 production PWA checks passed once across Pixel 7 Chromium and iPhone 13 WebKit, including the Finish response check in the standard suite. Physical devices and deployed artifacts remain unverified.

No migration is required. See R6 above for the subsequent qualification.

## R5 — Cutover backup verified (2026-12-14)

The owner reported Render suspended, queues drained and legacy clients closed. The cutover archive matched the supplied SHA-256 before and after verification. Separate loopback restores for R4 candidate `1e7d385` and fallback `7a6f3e6` preserved 622 documents across 10 collections (127 daily logs) and 29 indexes through two controlled API startups each. BSON, relationships, health and candidate readiness passed. Temporary databases were removed. The original R3C scripts remain pinned to the earlier backup. Keep the service suspended pending separate release authorization.

## R4 — Final release preparation (2026-12-14)

R3C was already committed and pushed at b2002ac. [R4 release instructions](RELEASE.md) supersede earlier holds and configuration notes. Use the full candidate SHA and hosted run from the R4 handoff. Fallback is 7a6f3e63edba67039e582ea4e123706e9523b7c5. Production remains on the unsafe startup lineage. No deployment authorized.

Candidate/fallback queue handoff and delayed replies preserved newer edits. A legacy tab can delete a newer pending edit. Require drained queues and closed legacy clients, a consistent cutover backup, protection against old-instance writes and a verified safe fallback before candidate deployment. Verify the intended runtime and settings for both builds. Historical Node and JWT comparison remain unknown.

## R3C — Isolated restore passed (2026-12-14, rollout blocked)

The [backup drill](RELEASE.md#r3c-isolated-restore-2026-12-14) verified SHA-256 and two separate loopback restores on MongoDB 8.0.40 with Node 24.24.0. All 621 documents, 10 collections, 29 indexes, BSON and relationship checks passed. Candidate `f493948` and fallback `7a6f3e6` each preserved every document through two controlled API startups. The original remained unchanged and temporary data was removed. The owner accepted unverified disk encryption and a connected host. No Atlas access.

All 414 set references resolved across 38 sessions. Both revisions passed health checks and the candidate passed readiness. The rehearsal excluded automatic purges and external AI.

Still verify immutable artifacts, platform fallback behavior, mixed clients and device queues, Render runtime, Atlas FCV and access configuration, JWT provenance and a consistent cutover backup. Never automatically revert to `38a477f`.

## R3A — Local recovery rehearsal (2026-12-14, rollout blocked)

Checkpoint `2db7aca0` on `improvement/fittrack-v2`. PR #1 remains draft with green hosted Linux CI at that checkpoint. [Recovery instructions and manual gates](RELEASE.md) cover the approved R3A rehearsal. MongoDB Database Tools were unavailable. The local cold copy leaves the production backup method unverified.

- Git exports of `2db7aca0` and fallback candidate `7a6f3e6` each passed 76 targeted tests and two consecutive local cold restores after adding an explicit pre-stop flush for intermittent Windows restore mismatches. Local Node 22.14.0 and disposable MongoDB 7.0.24. Copy through verified restore took 2.6–2.9 seconds for the tiny fixture.
- All 11 collections including an empty extra, 30 indexes and 13 documents matched before initialization. Two startup data passes per restore preserved customization, IDs, timestamps and recent soft deletes. Only missing defaults were inserted. Legacy v5 replay, failed rows, cache retention and sync recovery passed with fake storage and separate API tests.
- Never automatically revert to `38a477f`. Its startup overwrites customized plans. Candidate evidence covers source and startup data functions only. Verify immutable artifacts, mixed-client replay, platform fallback behavior, Render runtime, Atlas FCV/authentication, JWT provenance and an authorized production backup and isolated restore before release. No production access or deployment.

## R2 — GitHub and hosted CI

R1 is committed at `8b83c4b`. See the [verified Render configuration](RELEASE.md) before any release action. Only the feature push and draft PR are approved. Check hosted results on the latest PR commit against 756 unit/integration and 48 browser tests (44 standard and 4 production PWA). The production audit on 2026-12-14 found zero vulnerabilities. Rollout remains blocked.

## R1 — Release safeguards (approved locally, rollout blocked)

Branch `improvement/fittrack-v2` at Phase 5 checkpoint `7a6f3e6`. Baseline 753 unit/integration and 48 browser tests. Phase 1E.4 remains deferred.

- [Release procedures](RELEASE.md) cover both same-origin options, deployment triggers, secrets, full database recovery and rollback. Local main `38a477f` overwrites customized plans on startup. Do not roll back to it or assume historical checkpoints are safe.
- Three regression tests cover disconnected readiness with live health, bounded MongoDB ping success and sanitized failure, and legacy IndexedDB v5 cache retention with pending replay and failed-row persistence across reloads. The expected full Vitest suite is 756 tests, pending hosted CI verification.
- Node 24.24.0, disposable MongoDB 7.0.24 and fake IndexedDB. Targeted health, startup, v5, sync race and recovery suites passed 73/73, including three new tests. API and web typechecks and scoped ESLint passed. Full suites and Playwright were not rerun.
- R2 resolves the feature push and PR hold. Confirm deployed configuration, backup restoration and safe fallback before rollout.

## Phase 5 — Performance and workout UX (approved and complete locally)

- On disposable MongoDB 7.0.24, Mongoose read calls for six exercises with prior sets and an active workout fell from 41 to 10 on `/today`. A seven-session History page fell from 21 to 3. Prior sets retain insertion ordering and progression retains completed working history by date. Recycle bin counts now use one grouped read for nonempty lists.
- In the Pixel 7 Today-to-first-set check, unused deload and measurement requests fell from three to zero and the stepper width increased from 37 to 44 px. In a two-card logger test, opening Finish rerendered zero cards instead of two. Editing one exercise rerendered one instead of two. Elapsed time was not benchmarked.
- Workout navigation can reopen today's ongoing session after reload. Today distinguishes loading, unavailable and missing plans. History and workout load failures have retry actions. Rest pauses preserve remaining milliseconds through backgrounding and reload. A new rating starts a fresh interval even for the same duration.
- New sets and historical prefills leave RIR unknown unless supplied. The historical prefill assertion was updated with approval. Clearing load, reps or RIR uses existing nullable sync fields to remove values, preserving explicit zero load and RIR. No schema, index or dependency changes.
- 753/753 Vitest tests in 89 files (API 298, web 236, shared 219), up from 747. Node 24.24.0. Lint, changed-file formatting, workspace and E2E typechecks and production build passed. Coverage in statements / branches / functions / lines order was 96.39 / 87.43 / 97.43 / 97.34% shared and 70.49 / 65.36 / 61.84 / 72.14% web.
- Isolated Playwright passed 44/44 standard and 4/4 production PWA checks across Pixel 7 Chromium and iPhone 13 WebKit. New checks cover unused requests, stepper width, initial RIR, timer reset and offline field clearing through reconnect. Physical devices remain unverified.

## Phase 4 — AI coach and progression reliability

- Coach history displays the newest 50 messages and supplies the newest six in chronological order with ID tie-breaking. Oversized tool results remain valid JSON and flag omissions. Empty or incomplete replies do not become saved answers.
- Today uses completed working history and respects zero increments. Dumbbells step strictly up the existing ladder through 15 kg. Stall advice uses recent loads and exempts total-load exercises from the dumbbell cap. Missing working weights cannot trigger load increases. The existing RIR 3+ behavior and added-load exception for already weighted bodyweight work remain unchanged.
- Coach tools exclude planned work from exercise history, retain live unrated volume and explain missing weight, exercise and deload evidence. Quick Log rejects malformed sets together and preserves unknown RIR, explicit bodyweight and supplied load units.
- Oversized chat requests get one reduced retry. Oversized workout logs go intact to the configured fallback. Rate limits allow one primary retry for waits up to ten seconds. Longer waits go directly to fallback or a safe error. Streaming never restarts after output begins.
- 747/747 Vitest tests across 89 files (API 297, web 231, shared 219), up from 725. Lint, changed-file formatting, workspace and E2E typechecks and production build passed on Node 24.24.0 with disposable MongoDB 7.0.24. AI tests used mocks only. Live provider behavior and coverage were not revalidated.
- Isolated Playwright passed 40/40 standard and 4/4 production PWA checks on Pixel 7 Chromium and iPhone 13 WebKit. Four temporary checks passed across both engines for mocked coach replies and Quick Log submissions preserving total load and unknown RIR. One sync request was interrupted during teardown. Both Quick Log checks passed again after waiting for successful HTTP responses. No application changes were needed. Physical devices remain unverified.

## Phase 3 — Fitness analytics correctness

- Weekly and four-week totals include logged primary muscles without targets. Their approved API status is `unrated` with null bounds. Live volume still includes valid in-progress work. Completed history, reviews and progression exclude unfinished workouts. Deload compares the latest two completed sessions with working sets.
- PRs respect workout and set order. Above ten reps the timeline and review omit `estimated1RM` as approved. Weighted pull-up estimates use the same cutoff. A first eligible estimate establishes a baseline. Zero-increment bodyweight exercises retain rep progression.
- Adherence uses seven IST dates per requested week through today. Each training key counts once per calendar week, including shifted workouts. Historical calculations use the current plan. Without a plan only recorded outcomes are available. Approved fixture corrections mark completed work explicitly and verify 20/27 adherence, 20/26 excluding the excused skip.
- Sparse trends compute both calendar windows even without a log on the prior closing date. The unchanged maintenance formula produced 2,520 kcal/day at 2,300 kcal/day intake and −0.2 kg/week in a synthetic check.
- 725/725 Vitest tests across 88 files (API 282, web 231, shared 212). Lint, changed-file formatting, workspace and E2E typechecks and production build passed on Node 24.24.0 with disposable MongoDB 7.0.24. Coverage was not rerun.
- Isolated Playwright passed 40/40 standard checks on rerun and 4/4 production PWA checks across Chromium and WebKit. The initial standard run passed 39/40. Pixel 7 RIR chip deselection timed out once and passed unchanged on rerun. The cause remains unconfirmed.
- Separate temporary checks passed on both engines using synthetic DB shrugs. The PR timeline showed the eligible estimate and omitted it at 11 reps. Weekly and rolling volume showed two traps sets with no target or below-target warning.

## Phase 2B — approved local checkpoint

The validated baseline is 711 unit and integration tests and 44 browser checks. Hosted Linux CI remains pending.

After an offline restart, both browsers lost the Resume Workout action with an empty queue. With a pending set, the upload succeeded but resuming showed a blank workout. React Query now starts with the browser's network state and refetches stale or failed plan and today's session queries on reconnect. IDs, API, database schemas, IndexedDB v5 and queue semantics are unchanged.

All 44 Playwright checks passed locally with CI settings and two workers, 22 each on Chromium (Pixel 7) and WebKit (iPhone 13). The default suite passed 40/40 including the original 30. The separate production service worker suite passed 4/4. Both engines exercised two-tab Web Locks, offline editing, retry, ordering, deletion, restoration and reload recovery. See [testing](TESTING.md) for isolation and scope. Starting a new live workout still needs connectivity. The offline shell does not cache API responses.

## Phase 2B baseline

- 711/711 Vitest tests across 88 files. API 275, web 230, shared 206. All existing assertions, fixtures and snapshots retained.
- Lint, changed-file formatting, workspace and E2E typechecks and production build passed. Service worker precache contained 36 entries.
- Vitest 4 source coverage in statements / branches / functions / lines order. Shared 95.54 / 85.73 / 97.38 / 96.55%, above unchanged 80% thresholds. Web 69.14 / 64.20 / 60.86 / 71.01%. No API coverage script. See [testing](TESTING.md) for scope changes.
- Windows, temporary Node 24.24.0, npm 10.9.2, disposable mongod 7.0.24. The Phase 1E.3 strict dependency check used npm 11.21.3, Mongoose 9.13.4, one MongoDB driver 7.9.1, BSON 7.3.4 and Memory Server 12.0.0.
- Phase 1E.2 verified that Mongoose 8.24.10 and 9.13.4 read each other's synthetic writes. Verified 10 collections, 125 paths, 29 indexes and 12 documents. Fresh indexes omit obsolete background metadata. No data migration required by these tests.

## Security snapshot

The old hardcoded signing value remains in Git history. Rotate it if it was ever used outside tests.

All five identified driver advisories resolved. No known direct Mongoose finding at validation. Audit results change over time.

- Production audit reported zero vulnerabilities after upgrading Zod 3.25.76 to 4.6.7. [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5) lists 4.6.6 as the first patched version.
- Full npm audit reported eight moderate development findings in the ESLint and Workbox dependency trees. Affected packages were `eslint`, `file-entry-cache`, `flat-cache`, `glob`, `minimatch`, `rimraf`, `vite-plugin-pwa` and `workbox-build`. No high or critical findings. Production audit remains clean.
- [Vitest](https://github.com/vitest-dev/vitest/security/advisories/GHSA-5xrq-8626-4rwp) and coverage-v8 moved from 2.1.9 to 4.1.12, removing [Tinypool](https://github.com/tinylibs/tinypool/security/advisories/GHSA-5gmw-xhrv-c9v3) 1.1.1. [Happy DOM](https://github.com/advisories/GHSA-834v-8h66-3h79) 15.11.7 to 21.0.4. [Vite](https://github.com/vitejs/vite/security/advisories/GHSA-p4f5-76q4-ffq7) 5.4.21 to 7.3.8, React plugin 4.7.0 to 5.2.0 and PWA plugin 0.21.2 to 2.0.0.

## Historical pre-release blockers

Verify deployed Node and Atlas versions, authentication options, recoverable backup and Linux CI before deployment. Package engines target Node 24. Verify every Render runtime and build override against the CI pin in [`.node-version`](../.node-version). Confirm optional Linux LZMA handling and Memory Server's default mongod 8.3.16. Neither was exercised locally.

Installed device behavior, older tabs, cross-tab coordination without Web Locks and multiple API processes remain unverified. No exactly-once guarantee. See [decisions](DECISIONS.md).
