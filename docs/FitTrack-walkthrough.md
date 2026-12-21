# FitTrack: a practical walkthrough

[Open FitTrack](https://fitness-app-qhgk.onrender.com/) · Version tested: `5258e4a` · 20 December 2026 · [QA report](FitTrack-QA.md) · [Search the tests](FitTrack-test-index.html#evidence)

## The routine I recommend

| When            | Where to go                                                    | What to do                                                                                                           |
| --------------- | -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Morning         | **Today → Daily metrics**                                      | Check the date, log weight and sleep, then **Save Daily Log**. Leave unfinished calories unconfirmed.                |
| Before training | **Today → Recovery estimate**, then **View exercises**         | Check the routine, equipment, target sets, units and rest periods. Pick any workout options before starting.         |
| Between sets    | **Workout → + Add Set**                                        | Check load, record reps or seconds, then select the actual RIR where applicable. The rating starts rest.             |
| After training  | **Finish → Save & Finish**                                     | Check incomplete sets, rate fatigue, add a short note and check the saved session in **History**.                    |
| Evening         | **Health → Daily**                                             | Add steps, protein and final calories. Mark **Full day of calories logged** only when complete. Save and check sync. |
| Weekly          | **Progress → Volume**, **Health → Trends**, then **Nutrition** | Review a finished week. Look for missing ratings, weigh-ins and calorie confirmations before interpreting trends.    |
| Periodically    | **More → Data & backups**                                      | After sync, save a dated JSON export somewhere private. Use CSV for spreadsheets. Both exports are partial.          |

**Three ways to save time:** use **Resume Workout** for an existing session, pick a lift from **Recent** to compare like-for-like sets, and use **Review previous 28 days** to resolve missing calorie confirmations in one pass.

## Find a task

1. [Unlock, install and navigate](#1-unlock-install-and-navigate)
2. [Today and recovery](#2-today-and-recovery)
3. [The 12-week plan, substitutions and day options](#3-the-12-week-plan-substitutions-and-day-options)
4. [Log a workout, use the timer and finish](#4-log-a-workout-use-the-timer-and-finish)
5. [Skips, pain and undo](#5-skips-pain-and-undo)
6. [History, corrections, templates and deleted workouts](#6-history-corrections-templates-and-deleted-workouts)
7. [Strength, skills, volume and personal records](#7-strength-skills-volume-and-personal-records)
8. [Health, daily logs, trends and measurements](#8-health-daily-logs-trends-and-measurements)
9. [Nutrition, meal reference and decisions](#9-nutrition-meal-reference-and-decisions)
10. [AI Coach](#10-ai-coach)
11. [Offline use, sync and exports](#11-offline-use-sync-and-exports)
12. [Troubleshooting](#12-troubleshooting)

## 1. Unlock, install and navigate

1. Open FitTrack online on your own device. If prompted, enter your numeric passcode and choose **Unlock**. A sleeping Render instance can take a minute to wake. Wait for the page before tapping again.
2. If the install banner appears, tap **Install** and follow your browser’s prompts. The × dismisses the invitation. On iPhone, use Safari’s **Share → Add to Home Screen** if available. An ordinary browser tab works too.
3. Allow the first online load to finish. Open a workout online before going somewhere without a connection. A new device will not have the old device’s unsent changes.
4. Use the bottom tabs: **Today** (changes to **Workout** during a session), **History**, **Progress**, **Health** and **More**. Coach opens from More or an in-context shortcut. Use a bottom tab to leave Coach.

The app uses **India Standard Time** for log dates; a week runs Monday–Sunday. At midnight or while travelling, check both the date and selected routine. The sync clock uses your device’s time display. The light and dark colours follow the system preference. Keep a device lock enabled: the app stores some data locally for offline use.

## 2. Today and recovery

- The top date is the date you will train. The seven buttons select **routines**. Choosing another day does not backdate a workout. For a past date use History.
- **View exercises** previews the movements and targets. **Use this routine today** reveals the actions for a different day. Open it only if you intend to use that routine on today's date.
- **Start Workout** opens the logger. If you see **Resume Workout** or a separate **Resume** row, check its name and date before starting anything else. This matters if an older or differently prescribed session is still open.
- **Rest & Recover** is expected on a rest day. You can log daily metrics or preview a training day. The hybrid plan does not require marking a rest day as skipped.
- **Recovery estimate → How readiness is calculated** shows inputs and weights. Sleep contributes 45% (8 hours scores 100, recent average used if needed), last-session fatigue 35% (1 scores 100, 5 scores 0), spacing 20% (same day 60, one day 85, two or more 100). Missing components are excluded and the remaining weights rescaled. Sleep or fatigue is required. Below 60 is lower, 60–79 moderate, 80+ higher. Check how you feel during warm-up. **Ask Coach** opens chat.
- A recurring pain warning deserves attention. Check the body area and recent skips. Stop painful movements; a score is not medical clearance.
- **Daily metrics** can say **Not logged**, **Partial**, **Logged** or **View**. Logged requires weight, a confirmed full calorie day and protein. Steps and sleep are useful extra fields. View can appear while loading or after looking at a different date.

## 3. The 12-week plan, substitutions and day options

Tap the plan link on Today or **More → Training plan**. Select **Program week** 1–12, then expand any day for exercise order, sets, repetition or hold range, per-side instructions, rest seconds and effort. Changing the preview week is safe; the active week follows the schedule. Open **Progression and skill goals** for the block’s progression rules.

The default block starts **Monday 21 December 2026** and ends **Sunday 14 March 2027**. The opening weekend is for recovery. Saved schedules take precedence. After week 12 the app shows a review phase. Previous push/pull/legs workouts can retain their original names and loads.

| Day      | Standard hybrid routine | What to look for                                                                                                   |
| -------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------ |
| D1 · Mon | Upper A                 | Wall handstand, weighted pull-up or pullover, incline press, row, deficit push-up, raises and arms.                |
| D2 · Tue | Lower A                 | Assisted pistols, L-sit, goblet squat, reverse lunge, sliding curl, calf raise and crunch.                         |
| D3 · Wed | Recovery                | No required session.                                                                                               |
| D4 · Thu | Upper B                 | Handstand, bodyweight pull-up or row, low incline press, bent-over row, vertical press, raises, curls and triceps. |
| D5 · Fri | Lower B                 | Assisted pistols, staggered Romanian deadlift (RDL), hip thrust, squat, curl, calves and leg raises.               |
| D6 · Sat | Optional                | Rest, Home or Park depending on week, consistency and equipment.                                                   |
| D7 · Sun | Rest                    | Log daily metrics and review the week.                                                                             |

### Adjust before starting

Open **Today → Workout options & warm-up** under the routine when available. The panel is conditional. Recheck the preview after changes; a session already started can retain its saved prescription.

- **Weeks 1–2:** lighter return, early lower-body sets at 3 RIR; choose **One working set per exercise** on lower days if appropriate. Saturday stays off.
- **D2/D5:** **Minimum leg day** gives a shorter squat, curl and calf session. On D5 you can switch the squat to RDL. Check the setting when switching lower days.
- **D1:** **Incline press at 15 kg per hand** changes the target from 8–15 to 12–20 reps. Enter the actual weight in the logger.
- **Weeks 3–4:** when both lower days are consistent, check the corresponding Saturday box to see optional choices. **Home** includes holds, pressing and compression work; **Park** needs verified bars and includes high pulls, assisted transitions, dips and L-sits. Select **Rest** to opt out.
- **Weeks 5–12:** the consistency gate is lifted. **Persistent fatigue** reduces working sets for the week and targets 3–4 RIR. This choice is remembered locally for that week. Recheck other options after reload.
- **Equipment:** with a saved block, go to **More → Training plan → Training settings → Equipment substitutions**. Check the pull-up box only for a verified load-rated setup; clear it for alternative back work. The pike box selects pike push-ups instead of seated dumbbell shoulder press. Choose **Save substitutions** online. Without a saved block the controls are part of optional plan confirmation; review the nutrition consequences first.

The in-app warm-up suggests 5–10 minutes of movement, wrist preparation and lighter sets. Practise skills first, then build clean reps or longer holds. Check **Last** and the cue on each exercise. Once all sets reach the top of the range at the target RIR, the plan suggests a load increase where equipment permits. At 15 kg per hand, try pauses or a harder variation. A technically poor rep or a painful hold is a reason to stop, regardless of the target.

## 4. Log a workout, use the timer and finish

### One set from start to finish

1. Start or resume, then check the title, elapsed clock and completed/planned count. Scroll or use **Previous / Next**. The app remembers your position for that session.
2. On the correct exercise, read **Target**, the rest time and **Last**. Tap **+ Add Set** once. A new row can have a suggested load. Verify it before entering the result.
3. For strength, enter weight and **Reps**. Use the ±2.5 kg and ±1 controls for quick changes or type a number. The set editor accepts 0–200 kg (rounded to 0.1 kg), 1–100 reps or 1–3,600 seconds for holds. Leave the field to commit the edit.
4. Check the unit. **kg per hand** means one dumbbell; two 10 kg dumbbells are entered as 10. **kg total** means the whole external load. **Added kg** on a weighted pull-up excludes your bodyweight. Keep bodyweight and weighted pull-ups separate. Respect **legacy** labels on old records.
5. For per-side movements, enter reps per side and count the pair once. For Wall Handstand and L-Sit use **Seconds**; record the assistance or variation in **Assistance** (up to 80 characters). Skill practice can count toward the plan without an effort rating.
6. Use **Working / Warmup** to classify the set. Mark lighter preparation rows as warm-ups. On working sets choose **RIR** (reps in reserve): **0** = no further clean rep, **1** = one left, **2** = two left, **3+** = at least three left. Tap a selected chip again to clear it. A rating alone does not supply missing reps.
7. Repeat **+ Add Set** for the next set. Skip a missed set or delete an accidental row. Live set changes save separately from the end-of-workout dialog.

**Example:** for three incline sets with a 10 kg dumbbell in each hand, enter `10 × 12 @ 2`, `10 × 11 @ 2`, `10 × 10 @ 3+` as three rows. That is three rated working sets and two hard sets. A 20-second handstand adds practice without adding a hard strength set.

### Timer and interruptions

Selecting a rating starts or restarts rest. Tap the countdown to pause or resume, adjust with **−15s**, **+15s**, **+30s**, or tap the timer’s **×** to end rest. The workout header’s **Skip** affects the workout. They are different actions. Check the countdown again after unlocking: sound, vibration and keeping the screen awake depend on the device.

Use **Back to Today** if interrupted. Return with **Resume Workout**. You can revisit the current workout through the bottom bar. Verify the last set after a connection change.

### Quick Log with AI

Open **Quick Log with AI** online. The dialog is titled **Quick Log with Gemini**. Enter a short line such as `Incline 10kg 12, 11 RIR 2`. Tap **Parse**. Review exercise, load, reps, RIR and warnings row by row. Remove wrong rows with ×, or cancel and correct the text. Only **Confirm & Log (N)** adds the reviewed rows. Check the resulting exercise card and load unit before entering another batch. Use manual entry for timed practice, ambiguous movements or a failed parse. Avoid sensitive information in the prompt.

### Finish and check the recap

1. Tap **Finish**. Check **Session recap**, elapsed time and planned sets. If a set is missing, choose **Continue** and check reps, RIR, warm-up and skipped status. You may finish with incomplete sets.
2. Rate **fatigue** from 1 (fresh) to 5 (wiped out). This is a whole-session rating. Add a short **Session Notes** entry, for example “Last press slowed; repeat load.”
3. Choose **Save & Finish** once. A storage failure requires attention and a retry. If offline, wait for reconnect and verify the saved record before relying on other devices.
4. Today shows **Workout saved** with routine, sets and rounded time (minimum one minute). Dismiss it with ×. The modal caps completed sets at the plan and requires RIR on ordinary strength sets. The banner counts positive logged amounts more broadly. **History → View sets** is the place to verify the actual rows. A deleted workout can still have a stale banner.

## 5. Skips, pain and undo

| What changed                   | Control                                                                    | How to reverse                                                         |
| ------------------------------ | -------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| One set                        | **Skip** on its row                                                        | **Undo** on that row                                                   |
| One movement                   | **Skip** on its exercise card                                              | The card’s **Undo**                                                    |
| Remainder of a started session | Workout header **Skip** / **Skip Rest**, or the alternate action in Finish | Use the immediate **Undo** and check the resumed session               |
| Entire training day            | **Skip Today** before training                                             | **Undo Skip** on Today or in History; **Train Anyway** starts training |

**Safest choice for one absence:** leave **Skip Only** selected. For travel, keep **Skip Only** and check **Skip multiple days**, then choose the last day away in **Through**. It includes that day and adds skips on missing dates. **Undo Skip** on the first date leaves the later dates skipped. Check each one separately. **Train Anyway** reopens a skipped workout for training.

**Avoid combining Shift Week and Skip multiple days.** In testing the shifted plans took precedence over the additional skips. **Shift Week** alone writes planned sessions through Sunday, but Today can still open the calendar’s original routine. For example, after shifting Monday, select **D1 → Use this routine today** on Tuesday if you mean to make up Upper A. Verify the title before tapping Start. Undoing Monday alone can leave the later plans in place.

Pick the actual reason: illness, injury/pain, fatigue/poor sleep, time, travel, equipment, motivation or other. For pain, choose a body area or specify it, rate 1–5 and add context. Consistent wording helps repeat warnings. Check any suggested alternatives before using them. Use **Confirm Skip**, or **Cancel** to leave without committing. Use these controls online.

## 6. History, corrections, templates and deleted workouts

- **Find:** choose **This week**, **Last week**, **This month** or **All time**. Expand **Filter** to narrow by saved program/workout, plan day, exercise or From/To dates. Search narrows the exercise dropdown; select an exercise to apply it. A D1 code can refer to different programs. Use the saved workout filter to distinguish them.
- **Reset:** tap × on a filter chip to remove just that condition. **Clear all**, **Reset filters** or **All time** reset filters. If the end date precedes the start, correct it. Allow older pages to load; use **Load more** or **Retry** if offered.
- **Read:** open a session. Review date, duration, fatigue, notes, skipped/edited status, PRs and any previous-workout comparison. Expand **View sets** per exercise or **Expand all / Collapse all**. A duration warning is a cue to check unusually long or dense sessions.
- **Correct:** **Edit Workout** opens the date, available plan days, fatigue and notes. **Save Changes** commits these header edits. **Cancel** leaves header editing. Set changes can save immediately, including additions, deletions and reordering; Cancel does not roll them back. Use the up/down arrows to reorder saved sets and the set-level **Undo** promptly if offered.
- **Add an omitted movement:** **Edit Workout → + Add Exercise → Select exercise to add → Add to Session**. Enter the actual set values. Use **+ Add Set** for additional rows. Reopen the session to verify.
- **Backfill:** **History → Log Past Workout** defaults to yesterday. Check the actual date, choose the plan day, decide whether to **Prefill exercises from plan**, add notes and **Save Workout**. A duplicate-date warning means a record may already exist. Check it first. Prefilled rows require review; a saved past session can be in progress. Resume it from Today when available and finish it.
- **Repeat:** open a prior workout → **Use as template → Create workout**. This creates a new session for today using exercise slots and set counts from the previous workout, excluding deleted and skipped sets. The template uses generic targets (1–20, 90 seconds rest). Treat prior values as suggestions. For the current block’s exact prescription, start from Today. Cancel at the confirmation if you only wanted a preview.
- **Delete:** verify the date, name and sets, then **Edit Workout → Delete → Delete Workout**. Use the immediate **Undo** to reverse a mistake. Later, open **History → Recycle Bin** or **More → Data → Recycle Bin**, identify the correct row by date and set count, and tap **Restore**. Verify it in History after sync. Retention is 30 days. Restoring a workout does not bring back sets removed independently beforehand.

## 7. Strength, skills, volume and personal records

### Strength

**Progress → Strength** has two layers of controls. The top row switches sections. The row beside search filters exercises: **Recent / All / Upper / Lower / Skills**. Recent remembers up to six picker selections on that browser. Search understands examples like `bw pull up`, `rdl` and `dumbbell`. If missing, choose **All** and clear search. Hammer Curl currently appears under Lower.

Tap an exercise and check the title above the chart. **Reps** compares reps at the latest session’s top load. Sessions without that load can leave gaps. **Load** shows weight and an estimated one-rep max when supported. **30d / 90d / All** change the chart window. Best-set and total cards may cover more history. Bodyweight and timed activities have different units. Open **Set history** for the individual dates and values.

When available, **Advanced analytics → Show formulas** explains the best set and estimated strength. The **Stall Detector** needs at least three sessions. **Fatigue Profile** compares first and last working sets: 12 reps falling to 9 is a 25% drop. **Rest Adherence** uses logged intervals, so delayed entries can distort it. Compare **Volume Trend** (load × reps, or bodyweight reps) with **Reps at Each Load Over Time** to separate extra work from more reps at the same load. Check **Deload Suggested** for specific reasons and adjustments. **Ask Coach about this exercise** prepares a progression question; **Ask coach** inside analytics asks about the last performance.

### Skills

The top **Skills** tab shows latest and best values or an empty/unavailable message for Wall Handstand, L-Sit, Assisted Pistol Squat, Seated Compression Lifts, Explosive High Pull-Up, Feet Assisted Muscle-Up Transition and Straight Bar Dip. Tap a card for its history in Strength. Compare similar assistance and form. If the chosen exercise is hidden in the picker, return the group to **All**. **Straight Bar Dip** appears with skills for browsing, but counts as a strength movement in the logger and hard-set calculation. Give it an RIR.

### Volume

Use the arrows for **Previous Week / Next Week**, **This Week** to return, and **Week / Last 4 weeks** for different views. A partial week should not be compared directly with a full one. Expand **Hard sets vs. plan** for actual hard sets against planned strength sets. The denominators differ: easy work can be completed without being hard.

Read each muscle card against its reference range. **No target** means there is no comparison range. The four-week view gives a weekly average, so check the units before comparing it with a four-week total.

Expand **Effort and movement balance** and check the dates above the figures. The first **How?** explains effort distribution and coverage; the other explains push/pull and quad/hamstring balance. Coverage is rated sets divided by working sets. Failure is RIR 0. A hard set requires a valid non-skill working set with positive reps and RIR 0–2. Warm-ups, planned, deleted, skipped, unrated and 3+ sets do not qualify. A skill-only day can legitimately show **0 hard sets**. **Ask Coach about volume** creates a draft.

### PRs

Review **Personal Records Timeline** and **Show more records** (12 more at a time). Compare a new maximum weight, reps, hold duration or estimated strength with the previous best. Ties are not new records. **How PRs are calculated** explains the Epley estimate: for 2–10 reps, `load × (1 + reps / 30)`; a single rep uses the load. At 10 kg × 9 the estimate is 13 kg in the same unit. For weighted pull-ups, total estimates need bodyweight and added weight. A missing estimate is expected for high reps or insufficient data.

## 8. Health, daily logs, trends and measurements

### Daily

Choose **Yesterday**, **Today**, an arrow or the date picker. The forward arrow stops at today. Save before changing the date or leaving the form. You can return later to complete the same date.

| Field          | Accepted range in the form | Tip                                                                                          |
| -------------- | -------------------------- | -------------------------------------------------------------------------------------------- |
| Morning weight | 30–300 kg                  | Type the first value, then fine-tune by 0.1 kg. From blank, the stepper starts around 60 kg. |
| Steps          | 0–100,000, whole numbers   | Enter the final count. Zero means you actually logged zero.                                  |
| Sleep          | 0–24 hours                 | Enter 7.5 for 7 h 30 min.                                                                    |
| Calories       | 0–20,000 kcal              | Enter food consumed, then confirm only a full day.                                           |
| Protein        | 0–1,000 g                  | Enter grams for the whole day.                                                               |
| Optional note  | Text                       | Keep it short: travel, unusual sleep or another reason a day is atypical.                    |

**Full day of calories logged** can save immediately for an unchanged saved amount. If you have a draft, check the box and use **Save Daily Log**. Changing calories can invalidate the old confirmation. Recheck it. Look for **Unsaved → Pending sync → Saved** and resolve **Sync failed** before assuming the day is complete.

**Clearing fields:** clearing calories worked. Clearing weight, steps, sleep, protein or a note left the old values saved in testing. Replace mistakes with accurate values and reopen the day to verify. Avoid inventing zeros. If you want to remove a value entirely, these five fields lack a reliable clear action in this build.

### Trends and measurements

1. **Health → Trends → 30d / 90d / All** changes the chart period. Compare first-to-latest with the smoother 7-day weight trend. Four valid weights in a seven-day window are needed for the moving average. Two comparable windows are needed for a weekly change.
2. Open **Weekly logged averages**. Swipe the table sideways on a phone. Missing days can change the interpretation of averages. A dash means unavailable. Check the current partial week separately.
3. Use the date controls **below the chart** for body measurements. Enter centimetres: waist 40–200, chest 50–200, arm 15–80, shoulders 60–200. Add notes about measuring conditions and tap **Save Measurements** online. Reopen the date and verify the values. Check the measurement history and changes from the previous entry.

## 9. Nutrition, meal reference and decisions

### Confirm previous days

**Health → Nutrition → Review previous 28 days** shows the preceding dates. Tap a date to return to its Daily form. Missing means there is no calorie total; Complete means already confirmed. Check only accurate full-day totals and choose **Confirm selected days (N)**. Check any remaining days after sync. Today is handled in Daily.

### Lean bulk, when available

1. Enter current, minimum and maximum whole kcal/day, the desired weekly gain percentage and lower/upper range, plus protein and fat in g/kg. The gain range must stay within 0–0.75% and include the goal. Review all values before **Confirm target and enable**. The fields are settings, not personal nutrition advice.
2. **Trajectory & weekly reviews** shows the trend, weekly change, shaded target band, dashed change markers and available macro targets. Expand **How weekly averages work** and individual IST weeks. Review weight coverage, full-day confirmations, protein, sleep, steps, training and measurement context. Sleep and steps need four days each. Target comparisons exclude change days, and unknown historical targets leave some percentages unavailable.
3. For calibration, aim for at least four weights and five confirmed calorie days in each of three completed weeks. Check flagged weights, incomplete days and intake compared with target. Sparse or inconsistent evidence can block recommendations.
4. Use **Review change** to inspect a proposed adjustment. **Confirm target change** applies it; back out before confirmation to keep the current target. **Dismiss** suppresses that proposal for the same evidence. **Refresh recommendation** if evidence changed. **Decision history** distinguishes accepted, dismissed and manual changes.
5. An accepted adjustment has a 14-full-IST-day cooldown after the adjustment day. **Edit goal → Save changes** can restart calibration. **Disable** turns off adaptive recommendations. Wait for daily sync before making a decision. **Explain with coach** prepares a question.

### Saved meal reference, mini-cut and maintenance

Training can run without importing a meal file. If a block is already saved, read **More → Training plan → Saved meal reference**. Avoid confirming a second plan just to view the meals.

When no block is saved, **Optional meal reference and targets** allows a first Monday and private JSON file. The file needs positive integer `kcal`, `protein` and `fat`, six nonempty meal strings in `meals`, three estimate strings in `estimates` and a `notes` string. Calories must cover the protein and fat budget. The following is a format example only. Replace the placeholders with your own reviewed data and keep the file private.

```json
{
  "kcal": 2000,
  "protein": 100,
  "fat": 60,
  "meals": ["A", "Tuesday A", "B", "Sunday B", "C", "D"],
  "estimates": ["Standard", "Tuesday", "Sunday"],
  "notes": "Example only"
}
```

Meals 1 and 2 are alternatives (2 on Tuesdays). Meals 3 and 4 are alternatives (4 on Sundays). Meals 5 and 6 appear every day. Estimates are ordered standard, Tuesday, Sunday. Keep each meal within 800 characters, each estimate within 120 and notes within 2,000. Review the calculated carbohydrate estimate `(kcal − 4 × protein − 9 × fat) ÷ 4` and equipment boxes. **Confirm plan and targets** saves a block online. This action has no simple undo button.

With a saved block, this build uses **21 December 2026–17 January 2027** for the mini-cut, independently of a custom training Monday. **Nutrition → Mini-cut · Actual / target** compares logged calories and protein; **Meals** expands the reference for that weekday. The reference does not log food automatically.

The cut review compares two consecutive completed weeks with seven weights each. Its displayed aim is 0.30–0.45 kg/week. **Strength or recovery declining** or a loss above 0.55 kg/week triggers a recovery review. Two consecutive losses under 0.20 kg/week plus three weeks of fully confirmed intake can prompt a suggestion to check accuracy and consider a reduction. These are app rules; the app does not automatically change the target. After the cut, review the outcome and choose **Confirm maintenance target** only after deciding on an appropriate target. Maintenance is a separate confirmation.

## 10. AI Coach

- Open **More → AI Coach**, **Ask Coach** on Today, or a shortcut from exercise, volume or nutrition. Coach uses synced data. Wait for uploads and check the date range.
- The suggestion row lets you review your last workout, program progress, weekly nutrition or recovery and volume. Swipe across it on a phone. A chip or shortcut fills the composer. Edit the draft and tap **Send** deliberately. Maximum 1,000 characters.
- Try “Compare my last two Upper A sessions at the same load. Which sets lack RIR?” or “Which dates are missing full-day confirmation?” Check **Data used** where shown, then verify the underlying records before acting.
- **Stop** interrupts generation. **Copy** copies a reply if permitted. Use text selection if blocked. **Retry history** reloads saved conversation data; **Reply failed · Retry** resends the failed question. Dismissing the error alone does not resend.
- The latest conversation opens with up to 50 recent messages. **Clear History** asks for confirmation and is irreversible. Keep sensitive details out of prompts. Coach and Quick Log require connectivity; their live provider responses were not tested in this review.

## 11. Offline use, sync and exports

| Status                 | What to do                                                                                                                                               |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Checking / Syncing     | Let the app finish. Avoid re-entering the same action.                                                                                                   |
| Offline                | Continue an already loaded workout or cached daily log. Keep the same browser profile.                                                                   |
| N pending              | Reconnect. Tap the pending count to request sync. Keep the app open until it settles.                                                                    |
| Needs retry / N failed | Inspect the failed item in the header or **More → System → Sync status**. Resolve the problem, then **Retry**. **Dismiss** can discard an unsent change. |
| Synced                 | Check the destination record after important changes. The time can update even when nothing was uploaded.                                                |

**Before going offline:** start the workout online, check that the logger is open, and make sure previously pending work is accounted for. Existing workout edits, finish and daily entries have local queue support. Past-workout creation, deletion and restoration have replay coverage, but you still need access to the relevant screens. Use a connection for new live starts, skip requests, reordering, templates, measurements, plan changes, nutrition decisions, AI, fresh analytics and exports.

**Never clear site data, uninstall or switch profiles to fix a pending queue.** Restore connectivity first, check failed items, then verify History and Health after sync. A cached screen can be incomplete.

**More → Data → Data & backups** offers **Export CSV** for sets, daily logs and measurements and **Export JSON** for those plus sessions, nutrition settings and the scheduled plan. Check for a dated `fittrack-export-YYYY-MM-DD` file. Open it privately. An export excludes unsent device changes and is insufficient for a full app restore. There is no full restore action in this menu.

## 12. Troubleshooting

| Symptom                             | First checks                                                                                                                   |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| A workout seems missing             | Resume the active session; remove History filters; check the IST date, program, Recycle Bin and sync status.                   |
| Wrong routine or no Start button    | Check the current week and day. Rest days have no normal start. Expand **Use this routine today** for an alternate routine.    |
| A set counts in one place only      | Check skill versus strength, reps/seconds, RIR, warm-up, skipped status and planned cap. Compare **View sets** with the recap. |
| An exercise disappears              | Choose **All**, clear search and check the chart title. Recent is per device.                                                  |
| Incomplete chart or recommendation  | Check the selected window, exercise variant and units, then log coverage, confirmations, calibration and cooldown.             |
| Saved measurement uncertain         | Keep a copy of the entered numbers. Reconnect and reopen that date before leaving it. Failed saves can lack an error.          |
| Blank screen following a deployment | When pending data is safe, reconnect and reload the page. Reopen the tab if necessary. Avoid clearing storage.                 |
| A review looks stale                | Check the selected date, confirm pending uploads and refresh the recommendation. Use the saved records for verification.       |
