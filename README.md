<p align="center">
  <img src="apps/web/public/pwa-192.png" width="76" height="76" alt="">
</p>

<h1 align="center">FitTrack</h1>

<p align="center">
  <strong>A personal training log for the time between sets.</strong><br>
  Check your last lift, record the next one and keep training when the connection drops.
</p>

<p align="center">
  <a href="https://github.com/princekumardevs/fitness-app/actions/workflows/ci.yml"><img src="https://github.com/princekumardevs/fitness-app/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI on main"></a>
  <a href="docs/V2_5.md"><img src="https://img.shields.io/badge/Progress-v2.5-252525" alt="Progress v2.5"></a>
  <a href=".node-version"><img src="https://img.shields.io/badge/Node.js-24_LTS-252525" alt="Node.js 24 LTS"></a>
</p>

<p align="center">
  <a href="#training-with-fittrack">App guide</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#offline-use-and-recovery">Offline &amp; recovery</a> ·
  <a href="#development">Development</a> ·
  <a href="#deployment">Deployment</a> ·
  <a href="#documentation">Docs</a>
</p>

<p align="center">
  <a href="docs/images/workout.png"><img src="docs/images/workout.png" width="31%" alt="Workout: a new best of 14 reps at 15 kg per hand, with the rest timer running"></a>
  <a href="docs/images/activity.png"><img src="docs/images/activity.png" width="31%" alt="Activity: four weeks with 15 training days, in light mode"></a>
  <a href="docs/images/volume.png"><img src="docs/images/volume.png" width="31%" alt="Volume: front and back muscle map for a week with 68 hard sets"></a>
</p>
<p align="center"><sub>Workout logger · Activity calendar · Weekly muscle map<br>Captured in FitTrack with synthetic workouts. Select a screen to enlarge it.</sub></p>

FitTrack is a single-user, installable web app for strength training, skill practice and daily health tracking. It keeps the previous session next to the current set, previews what comes after rest and lets you trace a weekly total back to the exercises that contributed to it.

## Training with FitTrack

| Tab                 | What you can do                                                                                                       |
| ------------------- | --------------------------------------------------------------------------------------------------------------------- |
| **Today → Workout** | Check the scheduled routine, start or resume, copy a set, log reps or timed holds, adjust rest and review the recap.  |
| **History**         | Open a date, correct a set or restore a deleted workout from the Recycle Bin.                                         |
| **Progress**        | Compare lifts and personal records, follow skill milestones, explore the activity calendar and inspect weekly volume. |
| **Health**          | Log weight, sleep, steps, calories and protein. Review trends, measurements and nutrition targets.                    |
| **More**            | Set up Home and Park equipment, open Coach, check sync and export your records.                                       |

### A set from start to finish

Use **More → Training plan** to preview any week of the 12-week Hybrid block. Changing the preview leaves the active schedule in place.

1. Open **Today** online and start the workout. On the exercise card, compare **Target** with **Last**.
2. Tap **+ Add Set**. For an incline press with a 15 kg dumbbell in each hand, enter **15** under **kg per hand**. Enter **14** reps.
3. Choose **1 RIR** if you could have completed one more clean rep. RIR means _reps in reserve_. The rest timer starts and shows the next set. Expand it to see the target.
4. Use **Copy** to prepare another set and adjust the result. Choose **Finish** at the end of the session, review the recap and check the sync indicator.

Training somewhere else? Select **More → Equipment** to save the loads available at Home or Park. On supported Hybrid exercises, **Replace for today** changes just that session. Make the choice before logging a warm-up, set or skip. [Equipment, warm-ups and substitutions →](docs/V2_4.md)

### Reading Progress

**Activity** opens on four Monday–Sunday weeks. Switch to **Year** for a longer view, or expand a week and select a date to open **History**. Dates use India Standard Time (UTC+05:30).

| Question                  | Where to look           | How to read it                                                                                                                                                            |
| ------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| How often did I train?    | **Activity**            | A completed session with recorded working sets or skill practice counts. Two sessions on the same date count as one training day.                                         |
| What did I train hard?    | **Volume → Week → Map** | Select a muscle on either figure or use the list. Working strength sets at 0–2 RIR count toward the exercise’s primary muscle, including sets in an active workout.       |
| When did I last train it? | **Volume → Week**       | The last-trained date includes lighter working sets across the selected week and the preceding eleven. **Unknown** means no qualifying date was available in that window. |
| Is a skill improving?     | **Skills**              | Compare like variations and individual attempts. Three 10-second holds add up to 30 seconds of practice; the longest hold is still 10 seconds.                            |

The press in the first screenshot already contributes one hard set to chest volume. Finish the workout for that session to count in Activity. [See the full counting rules and milestones.](docs/V2_5.md)

### Daily logs and nutrition

Use **Health → Daily** to record a morning weigh-in and add the rest of the day’s metrics as you go. Mark **Full day of calories logged** once the total is complete. Editing that total clears the confirmation so you can check it again.

**Trends** needs at least four valid weigh-ins in a seven-day window to show a moving average. If adaptive nutrition is enabled, review the completed weeks and any missing entries before deciding on a suggested target change. Applying a change requires online confirmation.

## Quick start

Use [Node.js 24.24.0](.node-version), npm and a **dedicated development MongoDB database**. A standalone MongoDB server supports basic logging. Use a writable replica set for exercise replacements and nutrition decisions that require transactions.

> [!IMPORTANT]
> API startup inserts missing default exercises and plan days and runs cleanup for expired deletions. Keep development and tests separate from personal data. A fresh database needs no manual seed or migration.

### 1. Install the workspaces

```sh
git clone https://github.com/princekumardevs/fitness-app.git
cd fitness-app
npm ci
npm run build:shared
```

### 2. Configure the API

Copy [`.env.example`](.env.example) to **`apps/api/.env`** if that file does not already exist. The API workspace loads its own `.env`. Keep it out of Git.

| Variable        | Development value                                                                                                  |
| --------------- | ------------------------------------------------------------------------------------------------------------------ |
| `MONGODB_URI`   | `mongodb://127.0.0.1:27017/fittrack_dev` for a local server. Include the database name.                            |
| `JWT_SECRET`    | Generate a unique random value with a password manager. Use at least 32 characters and replace the template value. |
| `PASSCODE_HASH` | The complete bcrypt hash of a digits-only passcode, including the leading `$` and cost.                            |
| `NODE_ENV`      | `development`                                                                                                      |
| `PORT`          | `3001` for the [Vite proxy](apps/web/vite.config.ts). `PORT` takes precedence over `API_PORT`.                     |
| `CORS_ORIGIN`   | `http://localhost:5173` with no trailing slash.                                                                    |

For an isolated demo, the following command hashes the example passcode `48261937`. Copy the resulting hash into `PASSCODE_HASH`. Use the digits to unlock the app. The API listens on all network interfaces, so restrict access to your machine. Keep real passcodes out of shell history and never deploy the demo credentials.

```sh
npm run hash-passcode --workspace=apps/api -- 48261937
```

<details id="optional-coach-and-quick-log">
<summary><strong>Optional: Coach and Quick Log</strong></summary>

Open **More → AI Coach** and choose a question, then press **Send**. Today's briefing, last workout, weekly training review and plateau checks work against synced records even without provider credentials. The plateau check covers up to six strength exercises from the last finished workout. With AI enabled, training reports can stream additional coaching. General chat checks the completed reply before display. The weekly nutrition shortcut uses the app's verified review.

Send `Remember: I prefer short workouts` to keep one preference across chats. A newer preference replaces it for future requests. Both messages stay in the conversation until you clear the history. Offline, Coach shows the available plan and partial activity from this device. During rest, expand **Next** for local guidance. In Quick Log, **Dictate on device** requires browser support and a local US English speech pack. Check the transcript before **Parse** and verify each set before **Confirm & Log**.

Keep credentials on the API server. Leave all provider keys empty for manual logging. Enabling AI can send questions, log text, recent messages, training preferences, active equipment and relevant records to the primary provider and any selected backup. Review provider terms and [Groq retention controls](https://console.groq.com/docs/your-data) before enabling.

- Set `LLM_PROVIDER_PRIMARY=groq` and `GROQ_API_KEY`. `GROQ_MODEL_CHAT` defaults to `openai/gpt-oss-120b`; `GROQ_MODEL_PARSER` defaults to `openai/gpt-oss-20b` for Quick Log and briefings.
- `LLM_PROVIDER_FALLBACK` now defaults to `none`. To use [Workers AI](https://developers.cloudflare.com/workers-ai/platform/pricing/) as backup, set it to `cloudflare` and provide `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_AI_TOKEN` with Workers AI access. It uses Cloudflare's GPT-OSS 120B and 20B models. Check your account's free allocation and billing settings.
- Existing explicit `gemini` selections still use `GEMINI_API_KEY` and `GEMINI_MODEL`. With no primary selection and only a Gemini key, Gemini remains primary. Review [Google's unpaid service terms](https://ai.google.dev/gemini-api/terms) before sharing any data.
- `LLM_DAILY_REQUEST_BUDGET` and `LLM_DAILY_TOKEN_BUDGET` set approximate warning thresholds. Provider quotas and billing are separate.

See the [provider configuration](apps/api/src/services/llm/config.ts) for defaults and behavior.

</details>

### 3. Start and verify

With MongoDB running, start both services from the repository root:

```sh
npm run dev
```

Open [FitTrack on localhost:5173](http://localhost:5173) and select **Unlock** after entering the numeric passcode. The browser sends `/api` requests through Vite to Express on port `3001`.

- [Health](http://localhost:3001/api/v1/health) returns `ok` when the API process is listening.
- [Readiness](http://localhost:3001/api/v1/ready) returns `ready` after a successful database ping. If it returns `503`, check MongoDB and the API environment before logging.

## Offline use and recovery

Install from a supported browser’s **Install** prompt or use **Share → Add to Home Screen** in Safari on iPhone. Let the first online load finish. Use a trusted device with a screen lock because the browser stores workout data locally.

| When                     | What to do                                                                                                                                                                                    |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Before losing signal** | Open the workout online. Check that the logger and any history you need are available on this device.                                                                                         |
| **Offline**              | Continue logging sets, finish the loaded workout or edit cached daily entries. Progress can show partial history. Opening the calendar does not download a permanent copy of the entire year. |
| **Back online**          | Keep FitTrack open, tap the pending count to request sync, then check the saved entries in History or Health. Equipment has its own sync status under **More → Equipment**.                   |
| **Needs retry**          | Open **More → System → Sync status**. Sign in again if needed, review the failed change and choose **Retry**. Dismissing an item can discard it.                                              |

> [!WARNING]
> Clearing site data, switching browser profiles or changing the app’s origin can leave unsent changes inaccessible. Resolve pending and failed items on the original device before reinstalling or moving to another address.

### Exports and backups

Open **More → Data → Data & backups** after syncing. **CSV** includes sets, daily logs and measurements. **JSON** also includes sessions, the training block and nutrition settings. Both read server data and omit unsent changes and equipment profiles.

Deleted workouts are recoverable from the Recycle Bin during the 30-day retention period. For disaster recovery, follow the [full database backup and isolated restore procedure](docs/RELEASE.md#backup-and-isolated-restore). Keep exports and backups private.

## Development

FitTrack uses npm workspaces. The web client and API share TypeScript rules for dates, prescriptions and training calculations.

| Workspace                            | Responsibilities                                                                                                                                                               |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [`apps/web`](apps/web)               | React 18, Vite and Tailwind CSS. TanStack Query manages server reads, Dexie stores local records and queued changes in IndexedDB, and the service worker caches the app shell. |
| [`apps/api`](apps/api)               | Express, Zod, Mongoose and MongoDB. Handles passcode authentication, workout writes, sync, analytics, exports and optional AI requests.                                        |
| [`packages/shared`](packages/shared) | Shared types and calculations for training plans, progression, volume, nutrition and dates. Rebuild after changing shared code.                                                |
| [`e2e`](e2e)                         | Isolated Chromium and WebKit workflows with fresh browser profiles, synthetic data and disposable databases.                                                                   |

### API at a glance

The base path is **`/api/v1`**. Login sets a 30-day HTTP-only cookie, marked `Secure` in production. The browser uses relative requests with credentials. See the [client](apps/web/src/api/client.ts) and [route handlers](apps/api/src/routes) for request and response types.

The optional [LifeOS summary](docs/LIFEOS_INTEGRATION.md) is a server-only `GET /api/v1/integrations/lifeos/summary`. It requires a separate bearer token and stays disabled without `LIFEOS_INTEGRATION_TOKEN_SHA256` on the API server. Keep the plaintext token exclusively in the LifeOS server secret store.

<details>
<summary><strong>Common routes and an activity query</strong></summary>

| Area                   | Routes relative to `/api/v1`                                                                |
| ---------------------- | ------------------------------------------------------------------------------------------- |
| Access                 | `POST /auth/login`, `POST /auth/logout`, `GET /health`, `GET /ready`                        |
| Schedule               | `GET /today`, `GET /plan`, `GET /settings/block`, `GET /settings/equipment`                 |
| Training               | `GET /sessions`, `POST /sessions`, `POST /sessions/:id/sets`, `PATCH /sets/:id`             |
| Sync and progress      | `POST /sync`, `GET /insights/activity`, `GET /insights/progression`, `GET /insights/volume` |
| Daily and measurements | `GET /daily`, `PUT /daily/:date`, `GET /measurements`, `PUT /measurements/:date`            |
| Nutrition              | `GET /nutrition/context`, `GET /nutrition/recommendation`, `GET /nutrition/decisions`       |
| Coach and data         | `POST /coach/chat`, `POST /log/parse`, `GET /export?format=json`, `GET /export?format=csv`  |

Example authenticated request for one week:

```http
GET /api/v1/insights/activity?scope=range&from=2026-12-14&to=2026-12-20
```

Both dates are inclusive. The first range page includes muscle mappings and targets. Each page contains up to 50 sessions. Pass `nextCursor` as `cursor` with the same query until it returns `null`. The [activity reader](apps/web/src/db/activity.ts) reconciles these pages with pending local edits.

</details>

### Checks

Run from the repository root in a clean environment without production credentials or provider keys. The [testing guide](docs/TESTING.md) covers MongoDB binary setup, Windows and targeted runs.

```sh
npm run lint
npm run typecheck
npm test
npm run build
```

Use `npx prettier --check <files>` for the files you edited or `npm run format:check` for the whole repository.

For browser tests, the harness starts its own services. No running development server or personal login is needed.

```sh
npm run build:shared
npx playwright install chromium webkit
npx tsc -p e2e
npm run test:e2e
npm run test:e2e:pwa
```

[GitHub Actions](.github/workflows/ci.yml) runs the application and browser jobs on pushes to `main` and pull requests targeting `main`.

## Deployment

Express serves the built web app and API from one origin. For a single Render web service, use the repository root and the [pinned Node version](.node-version).

| Setting     | Value                                                                                                                            |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Build       | `npm ci --include=dev && npm run build`                                                                                          |
| Start       | `npm run start --workspace=apps/api`                                                                                             |
| Environment | `NODE_ENV=production`, platform `PORT`, exact HTTPS `CORS_ORIGIN`, named `MONGODB_URI`, private `JWT_SECRET` and `PASSCODE_HASH` |
| Checks      | `/api/v1/health` for process liveness, `/api/v1/ready` for database connectivity                                                 |

Keep the installed app’s scheme, hostname and port stable. For v2.5, make the activity reader available before updating clients. Review [release and rollback requirements](docs/RELEASE.md), [session replacement compatibility](docs/V2_4.md#storage-and-replay) and the [latest status](docs/STATUS.md) before changing versions.

<details>
<summary><strong>Troubleshooting</strong></summary>

| Symptom                                    | First check                                                                                                                                        |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Login fails or returns `429`               | Use digits for login and the full bcrypt hash on the server. The login limit is five requests per IP per 15 minutes. Wait for the window to reset. |
| Health works but Today does not load       | Check readiness and startup completion. Confirm that the API can access the intended database. Keep connection strings and raw errors private.     |
| Local requests fail                        | Confirm port `3001` is free, Vite is using `5173` and the browser origin matches the allow-list. Restart after changing API settings.              |
| A replacement is unavailable               | Confirm the workout and exercise are eligible, the slot is untouched and the database supports transactions. Load the session online first.        |
| Progress looks incomplete                  | Reconnect, review pending edits and retry the affected view. Check the date range, workout status and RIR ratings.                                 |
| Shared imports fail after a fresh checkout | Run `npm run build:shared` from the repository root, then restart development.                                                                     |

</details>

## Documentation

| Start here               | References                                                                                                          |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| **Use the app**          | [Equipment and substitutions](docs/V2_4.md) · [Progress and training balance](docs/V2_5.md)                         |
| **Understand the rules** | [Product requirements](docs/PRD.md) · [Business logic](docs/LOGIC.md) · [Design system](DESIGN.md)                  |
| **Work on the code**     | [Engineering decisions](docs/DECISIONS.md) · [Testing](docs/TESTING.md) · [Release and recovery](docs/RELEASE.md)   |
| **Follow development**   | [Current status](docs/STATUS.md) · [Roadmap](docs/ROADMAP.md) · [Original openGym proposals](docs/OPENGYM_IDEAS.md) |

**Archive · 20 December 2026** — [Walkthrough](docs/FitTrack-walkthrough.md) · [QA report](docs/FitTrack-QA.md) · [Searchable index of 915 tests](docs/FitTrack-test-index.html). Open the HTML file locally to use search. These documents describe the earlier build reviewed that day.
