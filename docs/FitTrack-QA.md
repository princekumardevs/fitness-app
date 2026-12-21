# FitTrack QA report

20 December 2026 · [Live app](https://fitness-app-qhgk.onrender.com/) · [Source at 5258e4a](https://github.com/princekumardevs/fitness-app/tree/5258e4a) · [Walkthrough](FitTrack-walkthrough.md) · [Search 915 test results](FitTrack-test-index.html#evidence)

## Verdict

**The main workout flow worked across both mobile browser profiles, including offline finish and recovery.** The biggest risks are silent measurement loss, Daily corrections that fail to clear old data, and the wrong workout opening after a schedule shift. I would use the logger, check saved entries in History, and select make-up routines manually until the scheduling issues are resolved.

The repository suites passed **915 of 915 executions**. Separate exploratory scenarios uncovered **nine reproducible findings**: three high priority, three medium and three low. No critical blocker was observed. This is a point-in-time assessment of the tested build. No product fixes were applied.

| Priority | Findings                                                                                                  | What to do today                                                                                             |
| -------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| High     | 01 Measurement save fails silently · 02 Daily values survive clearing · 03 Shifted routine ignored        | Reopen measurements after saving, replace inaccurate daily values, verify the routine title before starting. |
| Medium   | 04 Range skips conflict with shifting · 05 Sync time can advance without upload · 06 Finish counts differ | Use Skip Only for ranges. Verify actual records and rate strength sets.                                      |
| Low      | 07 Stale recap · 08 Hammer Curl grouped under Lower · 09 Skills link leaves a conflicting filter          | Dismiss the recap and use All in the exercise picker.                                                        |

Jump to [findings](#findings-and-reproduction), [coverage](#feature-coverage), [test accounting](#test-accounting), [cleanup](#data-and-cleanup) or [limits](#remaining-limits).

## Findings and reproduction

All nine observations below reproduced in isolated Chromium and WebKit sessions. High priority means an ordinary action can lose an entry, retain incorrect data, or start the wrong session. Medium affects a combination of features or the interpretation of records. Low has a straightforward visual or navigation workaround. Values and dates in reproductions are synthetic.

### 01 · High · Measurements can fail without warning

1. Open **Health → Trends** on an empty measurement date. Enter 80 cm for waist and select **Save Measurements**.
2. Simulate a 503 response to the save. The form becomes usable again, shows 80 and gives no save error. The sync queue is empty and the badge can read **Synced**.
3. The server export contains zero measurements. Reloading loses the entered value. A successful request saved correctly; an invalid waist of 39 cm produced a local validation error.

**Workaround:** save online, keep the numbers until you verify them in measurement history, then reopen the date. **Fix and retest:** surface an explicit failed-save state, preserve the draft and offer Retry. Verify that retry creates one record. `App.tsx` handles measurement success but passes only pending state to the form. This request bypasses the workout and daily sync queue.

### 02 · High · Clearing five Daily fields leaves the old data saved

1. Save a day with weight, steps, sleep, protein, a note and calories. Clear Steps, change protein, save and reload. The changed protein persists and **8,500 steps return**.
2. In a separate run clear all six fields and save. The server export still contains weight, steps, sleep, protein and the note. Calories clear correctly. The CSV also loses the old calorie figure.

**Impact:** a blank field can look corrected while old data still affects trends or exports. A cleared note can remain on the server. **Workaround:** overwrite incorrect values with accurate ones and verify. There is no reliable clear-to-missing action for those five fields in this build. **Fix and retest:** distinguish intentional removal from untouched fields throughout online save, queued replay and server merge. `DailyLogForm.tsx` emits `undefined` for five empty fields and `App.tsx` drops them from the change.

### 03 · High · Shift Week saves one routine and starts another

1. Use a disposable Hybrid block starting Monday 14 December. On Monday choose **Skip Today → Shift Week → Confirm Skip**. The saved Tuesday entry is planned **D1 / Upper A**.
2. Advance the browser clock to Tuesday and reload. Today offers **Lower A**. Press the default **Start Workout**.
3. Tuesday now has **D1 planned and D2 in progress**. The shifted session was left behind. This was verified in the isolated server export.

**Workaround:** check the title on each affected day; select the intended routine manually and expand **Use this routine today**. **Fix and retest:** make Today resolve the saved plan for the date before defaulting to the weekday. Check that Start reuses the planned record, including after reload and on a normally scheduled rest day. `sessions.ts` writes the shift; `App.tsx` initializes selection by weekday and searches for the selected key.

### 04 · Medium · Shift Week overrides additional skipped dates

1. On a fresh synthetic Monday choose **Travel**, **Shift Week** and **Skip multiple days** through Wednesday. Confirm.
2. Monday becomes skipped; Tuesday and Wednesday become **planned**. With **Skip Only** and the same range, all three dates become skipped.
3. **Undo Skip** on Monday changes only Monday to planned. Later skipped or shifted records remain. On the range-only run, **Train Anyway** correctly reopened Tuesday without changing Wednesday.

**Workaround:** use Skip Only for a range and verify each date. **Fix and retest:** prevent incompatible choices or explicitly define how they interact. Show the scope of Undo. In `sessions.ts` shifting creates plans before the range operation inserts only missing dates.

### 05 · Medium · The sync time can change with no upload

Open a new isolated profile with an empty queue. Open **More → System → Sync status**. The header and More each displayed a time with **zero POST requests to `/sync`**. An empty queue can legitimately be up to date; the time creates ambiguity about the last upload.

**Workaround:** check pending and failed items, then verify the actual record. **Fix and retest:** label the time as the last check or update an upload time only after an acknowledged write. `syncManager.ts` calls `markSyncSuccess()` on zero failures even for an empty flush.

### 06 · Medium · Two meanings of “sets logged” at Finish

Start Upper A, add 10 reps to one incline press set and leave RIR blank. **Finish** reported **0 of 27 planned sets logged**. **Save & Finish** then reported **1 set logged · 1 min**. Both counters exclude warm-ups, planned, skipped and deleted rows. The modal also caps sets per exercise and requires RIR for non-skill items. The banner counts positive reps or seconds without that extra requirement.

**Workaround:** enter actual RIR for strength work and verify individual rows in History. Hard sets are a third metric: valid strength working sets at RIR 0–2. **Fix and retest:** distinguish planned completion from recorded rows in both summaries. Include extra rows, unrated reps, skills and warm-ups. See `SessionLogger.tsx`, `App.tsx` and shared `types.ts`. This is a presentation discrepancy; the test did not show lost reps.

### 07 · Low · The saved banner survives workout deletion

Finish a workout, leave the recap visible, then delete it in History and return to Today. **Workout saved** remains even though the workout is absent from the normal export. Also observed during an earlier authorized live workout check.

**Workaround:** dismiss with × and use History or Recycle Bin as the reference. **Fix and retest:** associate the banner with its session and clear it when that session is deleted. Check deletion of an unrelated workout too.

### 08 · Low · Hammer Curl is under Lower

Open **Progress → Strength**. Hammer Curl appears in **Lower** and is missing from **Upper**. Also confirmed on the live site. The picker in `ProgressView.tsx` matches `ham` inside `hammer`.

**Workaround:** choose **All** and search `hammer`. **Fix and retest:** use exercise classifications or exact tokens. Keep hamstring exercises in Lower and Hammer Curl in Upper.

### 09 · Low · A Skills shortcut can hide the selected exercise

Choose **Progress → Strength → Lower**, open the top **Skills** section and tap the first skill. Strength opens with **Lower** still selected and **zero highlighted exercise buttons**. The exercise view and visible filter disagree.

**Workaround:** choose All or the Skills picker group. **Fix and retest:** reveal the selected exercise on return from a skill, including from Recent and after a search. `ProgressView.tsx` clears search but retains the group.

## Feature coverage

**Live** means read-only interaction with the deployed app. **Browser** means Playwright against a disposable local service using Pixel 7/Chromium and iPhone 13/WebKit emulation. **Built PWA** means a local production build with service workers enabled. **Tests** means component, shared-rule or API checks. **Review** means the implementation was inspected. Mocked outcomes are called out explicitly.

| Area                      | What was exercised                                                                                                                                                                                     | Result and evidence                                                                                                                                  |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unlock and access         | Numeric input constraint, invalid numeric passcode, successful unlock with a temporary credential, reload, protected API requests and cookie handling                                                  | Browser + tests: expected results. The live authenticated session was left signed in.                                                                |
| Navigation and layout     | All five tabs, nested sections, Coach entry and exit, Back to Today, Resume, compact layouts, installation invitation, light/dark checks                                                               | Live + browser. No page overflow above 1 CSS pixel in the supplemental width probes. Install event simulated.                                        |
| Today                     | D1–D7 selection, alternate-day disclosure, exercise preview, recovery formula, daily shortcut, rest state, Start/Resume, failed start                                                                  | Live + browser. Simulated 503 displayed a start error and created no session. Exception: 03.                                                         |
| Training plan             | Selected all 12 preview weeks; checked seven day entries per week, opened first-week days, progression and skill goals, saved meal reference                                                           | Live. The 84 day entries were counted; individual prescriptions were sampled. Shared tests cover plan rules.                                         |
| Workout options           | Early lower volume, minimum leg day, D5 RDL, D1 incline cap, Saturday consistency, Home/Park, fatigue week, equipment changes, IST rollover                                                            | Browser + tests with controlled dates. Equipment writes verified via synthetic export. No live setting changes.                                      |
| Set entry                 | Previous/Next, loads and reps, timed practice, 3,601-second rejection, 20→21 seconds, assistance, warm-up/working, RIR selection and clearing, offline edits, prior pull-up variants                   | Browser + tests. Timed entry and assistance persisted. Weighted and bodyweight history isolation passed.                                             |
| Rest timer                | Start from rating, pause, resume, −15/+15/+30, ×, reset paused rest with a new rating, stored deadline and reload                                                                                      | Browser + tests. Hardware alert delivery remains unverified.                                                                                         |
| Skips                     | Exercise pain and Wrist, set skip, remaining session, day skip, Travel, Undo, Shift Week, range and combined choices, Train Anyway                                                                     | Browser + tests. Individual undo paths worked. Scheduling exceptions: 03–04.                                                                         |
| Quick Log                 | Empty parse, cancel, two synthetic parsed rows, remove one, check no write before confirmation, confirm remaining row                                                                                  | Browser with simulated AI. Retained row reached the server. Parsing quality untested.                                                                |
| Finish                    | Incomplete warning, Continue, notes, fatigue 4, timing, confirmation, saved recap, dismissal, offline restart and replay                                                                               | Browser + built PWA. Exceptions: 06–07.                                                                                                              |
| History search            | This week, last week, month, all time, filters, program and day controls, exercise search/select, inverted date alert, removable date chip, reset, older-page handling                                 | Live + browser + tests. Browser date entry verified the reversed-range warning.                                                                      |
| Past workouts and editing | Open/cancel, create with or without plan rows, future-date validation, notes, add exercise and set, edit reps, reorder both ways, Cancel, template confirmation                                        | Live read-only + browser + tests. Cancel applies to header changes; set edits persisted. One timing observation below.                               |
| Delete and recovery       | Set and session deletion, immediate Undo, empty bin, offline deletion, restore and selective restoration of related sets, retention                                                                    | Browser + API tests. 30-day lifecycle simulated. Exception: 07.                                                                                      |
| Progress: Strength        | All, Recent, Upper, Lower and Skills groups, aliases, no matches, selection persistence, Reps/Load, date ranges, set history, advanced formulas, exercise Coach draft                                  | Live + browser + tests. Live picker: 50 total, 29 Upper, 14 Lower, 7 Skills. Exceptions: 08–09.                                                      |
| Progress: Skills and PRs  | Seven skill cards, cross-navigation, timeline, more records, formula disclosure, rep/load/hold records, ties, estimates and unit handling                                                              | Live + browser + tests. Straight Bar Dip is browsable as a skill and treated as strength for counting.                                               |
| Progress: Volume          | Previous/next/current week, Week and Last 4 weeks, hard sets vs. plan, muscle ranges, effort coverage, both How? controls, movement balance, Coach draft                                               | Live + tests. Calculation checks include skipped, deleted, unrated, warm-up and skill exclusions.                                                    |
| Health: Daily             | Yesterday, arrows, Today, date selection, weight stepper, sleep, steps, protein, calories, optional note, full-day confirmation, offline queue and reload                                              | Live read-only + browser + tests. Exception: 02.                                                                                                     |
| Health: Trends            | 30d, 90d, All, weekly logged averages, date controls, waist, chest, arm, shoulders and notes                                                                                                           | Live read-only + browser. Valid save and date revisit passed. Exception: 01.                                                                         |
| Health: Nutrition         | Previous 28 dates and return to Daily, historical confirmations, goal activation, calibration, trajectory, adjustment, stale evidence, dismissal, manual edits, cooldown, disable and decision history | Live read-only + browser + tests. Decision persistence and retry tested with disposable data.                                                        |
| Meal reference and phases | Invalid and valid JSON, first confirmation, substitutions, mini-cut meal display, recovery flag, nutrition Coach draft, maintenance validation                                                         | Browser + tests. Maintenance success response simulated for a future phase. No live maintenance target was set.                                      |
| AI Coach                  | Empty Send disabled, shortcut drafts, four chips, send, simulated failure/retry, stop, data sources, blocked clipboard, dismiss error, clear cancel/confirm, offline disable/reconnect                 | Live drafts only + browser with mocked replies + API tests. No real prompts sent.                                                                    |
| Offline and sync          | Pending, reconnect, rejection, retry, delayed acknowledgement, lost parent response, two-tab coordination, offline relaunch, durable finish, existing storage replay                                   | Browser + built PWA + tests. Queue recovery scenarios passed. Time caveat: 05.                                                                       |
| More and exports          | Coach, Training plan, Data, System, bin and sync disclosures; both dated downloads at 360 px; CSV section names and synthetic values; JSON records; failed CSV request                                 | Live disclosures + browser + built PWA + tests. Download failure displayed an error. Exports cover synced data only and cannot restore the full app. |

## Test accounting

| Repository suite     | Scope                                                           |  Passed |
| -------------------- | --------------------------------------------------------------- | ------: |
| Shared Vitest        | 18 files                                                        |     254 |
| API Vitest           | 39 files                                                        |     325 |
| Web Vitest           | 39 files                                                        |     268 |
| Mobile Playwright    | 30 scenarios × 2 engines                                        |      60 |
| Built PWA Playwright | 4 scenarios × 2 engines                                         |       8 |
| **Total**            | **96 Vitest files and 34 browser scenarios across two engines** | **915** |

Shared build and web, API and E2E typechecks passed. The mobile run took about 2m 48s and the built PWA run 28.6s. The [searchable index](FitTrack-test-index.html#evidence) lists the repository executions by title and suite. Search `offline`, `nutrition`, `pull-up`, `restore` or `RIR`. A passing assertion covers its specific condition; some test titles describe historical defects.

**Additional exploration:** 20 separate scenarios ran to completion on both engines, covering 40 scenario/device combinations. These are excluded from the 915. Some deliberately recorded surprising outcomes without asserting that the behavior was correct. Reruns are excluded from both counts.

| Supplemental group                                                                                                                                                       | Scenarios per engine |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------: |
| Unlock; picker/layout; Daily and measurements; mocked Coach; Quick Log through template; skip and timer; date filters and recap; workout options; idle sync and day skip |                    9 |
| Past edits and undo; import and phases; failed measurement and filter reset; Coach citations and parser cancellation                                                     |                    4 |
| Clear all Daily metrics and inspect exports                                                                                                                              |                    1 |
| Shift alone, date range alone and both together                                                                                                                          |                    3 |
| Failed requests and reload; timed skill and fatigue; default Start after shift                                                                                           |                    3 |

**Reruns and uncertainty:** initial timer and login checks used visible text for an icon and nonnumeric credentials for a numeric field. A follow-up login assertion also used an unsupported matcher. Corrected runs validated the accessible Skip button, browser validation, server rejection, success and reload. In one WebKit run, an immediate nine-rep edit after adding an exercise to a past session did not reach the export within five seconds. It passed after waiting for sync and on three further immediate-entry runs. Treat that as an unconfirmed timing risk. Recheck the first row before leaving. No product code or existing assertion was changed.

**Layout scope:** supplemental page-width checks covered Strength, Skills, Volume, PRs, More, Daily, Nutrition and Trends at 320, 360, 390, 430 and 1,280 CSS pixels. Existing tests also check Today and History and sample light/dark colours in Today, the logger and More. These checks cannot rule out all clipped text, keyboard overlap or accessibility issues.

## Data and cleanup

- The deployed app was inspected without creating, editing, deleting or restoring production records in this round. No live plan, calorie target or Coach conversation was changed. The live view was returned to Today.
- All new workflow writes used synthetic data, isolated browser profiles and disposable local MongoDB instances. The fixtures shut down the services and databases. Test downloads, temporary scenarios, runners and run artifacts were removed; prior test results were preserved. The report, guide and searchable evidence are the retained deliverables.
- **Earlier test:** a separately authorized one-set Upper A workout was deleted from live History before this round. It was moved to the 30-day Recycle Bin. The UI has no permanent purge control. It was left there; this round did not create another live workout.
- No dependency, schema, product source, commit, push or deployment changes. No private logs, credentials or personal records are included in these documents.

## Remaining limits

- Pixel 7 and iPhone 13 were browser profiles. Physical keyboard behavior, lock-screen wake, background timer audio/vibration, device storage eviction and actual home-screen installation still need hardware checks.
- No production writes, real AI completions, live provider failover or personal-data restore were attempted. Mocked chat and parser tests cover interaction and error handling. They cannot assess advice quality.
- A previously open tab once showed a blank Progress screen after deployment when an older script URL returned HTML. Reloading resolved it. This was a prior observation, outside the nine findings. A fresh deployment transition was not reproduced. An earlier external font request also failed without a confirmed functional impact.
- No exhaustive screen-reader audit, load test, long-term retention wait or every possible combination of historical data, dates, permissions and network timing. The strongest follow-up tests are save-failure recovery, intentional clears after offline replay, and the next day’s default Start after scheduling changes.
