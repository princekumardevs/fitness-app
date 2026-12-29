# FitTrack testing

Run from the repository root with Node 24 LTS. CI uses [`.node-version`](../.node-version). Verify Render against the same pin before release. Use the [validated environment](STATUS.md) as a reference.

## Isolation first

Use a clean process without production environment values, credentials or live provider keys. Never print them. Use only synthetic fixtures and loopback MongoDB Memory Server URIs from `getUri()`. Verify secondary connections too. Import the Express app for Supertest, never the production entry point. Seed and migration helpers belong exclusively in disposable tests.

Use fake IndexedDB and mocked fetch/AI. Keep real browser profiles and queues untouched. Use only the isolated Playwright harness below with approval.

For the previously tested Windows setup, set these process-local values in a disposable PowerShell session with the cached binary available. The following copies the cached binary outside `node_modules` before a clean install. Run it before `npm ci` and keep the same shell for tests.

```powershell
$env:MONGODB_URI = 'mongodb://127.0.0.1:1/disabled'
$env:MONGOMS_VERSION = '7.0.24'
$binary = (Resolve-Path 'node_modules/.cache/mongodb-memory-server/mongod-x64-win32-7.0.24.exe' -ErrorAction Stop).Path
$env:MONGOMS_SYSTEM_BINARY = Join-Path $env:TEMP ('mongod-' + [guid]::NewGuid() + '.exe')
Copy-Item -LiteralPath $binary -Destination $env:MONGOMS_SYSTEM_BINARY
$env:MONGOMS_DISABLE_POSTINSTALL = 'true'
$env:MONGOMS_RUNTIME_DOWNLOAD = 'false'
```

## Isolated Playwright (Phase 2B)

Use Node 24 and the locked workspace dependencies. Run from the repository root. No development servers, application credentials, manual login or seed commands are needed.

```sh
npm run build:shared
npx playwright install chromium webkit
npx tsc -p e2e
npm run test:e2e
npm run test:e2e:pwa
# Example targeted run
npm run test:e2e -- workout-sync --project="iPhone 13"
```

The first run needs the matching browser binaries and Memory Server's mongod 7.0.24 in `node_modules/.cache/mongodb-memory-server` or network access to download them. Linux CI installs browser system dependencies in a separate job.

- Import `test` from `e2e/fixtures.ts`. The default suite blocks service workers and excludes `*.pwa.spec.ts`. Each worker owns a loopback Vite frontend and Express API on OS-assigned ports. Vite skips the development config and env files. The API imports the app directly. Never use absolute service URLs. Use relative paths with `page.request` because browser routing does not intercept APIRequestContext traffic.
- Workers inherit an allowlist of environment variables. Each creates fresh signing material, a random passcode and a disposable local database. Each test clears the synthetic collections, initializes the default plan and authenticates through the login endpoint in a fresh browser context. Worker teardown closes servers, disconnects Mongoose and stops mongod.
- Pixel 7 runs Chromium and iPhone 13 runs WebKit. Browser requests outside the frontend origin and WebSockets are blocked. The test API stubs coach chat and log parsing.
- Screenshots are attached under ignored `test-results/`. Treat any debug traces as sensitive because they may include temporary cookies.

### QA regressions

With Playwright approval, run `npm run test:e2e -- qa-regressions.spec.ts` in the isolated harness. The checks cover both sync badges with an idle queue, range skips and undo, measurement failure and retry across reload, Daily corrections after offline replay, shifted Hybrid sessions on training and recovery days, immediate History edits during sync, expired scripts, Strength filters and recap deletion. The script test simulates an old asset URL returning HTML. It does not require a deployment.

Use the `skipApi`, `SkipBottomSheet`, `syncManager` and `workoutSummary` Vitest suites for conflicting skip options, upload timestamps and the distinction between recorded and completed sets.

### Equipment and warm-ups

Run the `equipment` Vitest files in shared, API and web. Include `today` for the read budget and `mongooseMigration` for historical compatibility. With Playwright approval, `npm run test:e2e -- equipment.spec.ts` covers both mobile engines, profile conflicts, reset, four widths, both themes and the shared card/timer recommendation. `npm run test:e2e:pwa` includes offline profile selection and warm-up replay. Use matching IST workout dates and start times when fixing the browser clock.

### Session replacements

Run the `replacements` tests in shared, API and web, plus `equipment` on standalone MongoDB. Use a disposable replica set for concurrent writes. With approval, `npm run test:e2e:pwa` includes `replacements.pwa.spec.ts` for offline replay, competing work, History editing and delete/restore on both mobile engines.

### Progress and training balance

For the [LifeOS summary](LIFEOS_INTEGRATION.md), use a clean checkout without local `.env` files. Build shared, then run `npm run test -w apps/api -- lifeos auth.test activity.test today.test nutritionDecisions` and `npm run test -w packages/shared -- activity`. The integration suite creates ephemeral tokens and a disposable loopback database, checks the private response contract, and compares all fixture records before and after a read. No provider or deployed endpoint is needed.

Run `activity` in API and web Vitest, plus `VolumeView` and `ProgressView` in web. With approval, use `npm run test:e2e -- activity.spec.ts` for mobile layouts, date navigation, skill milestones and the muscle map. Use `npm run test:e2e:pwa -- activity.pwa.spec.ts` for cached workouts, offline restart and reconnect. See [v2.5](V2_5.md) for counting rules and coverage limits.

### Training block report

After building shared, run `npm run test -w apps/web -- blockReport BlockReportView activity` with fake IndexedDB and mocked requests. The synthetic 12-week fixture crosses New Year and covers a moved workout, multiple workouts in a day, missing weeks, unit changes, deleted work, saved per-side conventions and independently dated measurements. Component tests cover both entry points, corrections in the queue, partial offline data, retries and read-only behavior.

With Playwright approval, run `npm run test:e2e -- block-report.spec.ts` and then `npm run test:e2e:pwa -- block-report.pwa.spec.ts`. The first checks both entry points, partial and completed weeks, keyboard interaction, 320–430 px layouts in both themes, agreement with History, Progress and Health, and unchanged settings and queue. The built PWA test caches one workout and one weigh-in, reloads offline, opens the report for the first time, then verifies that workouts, weights and measurements all refresh on reconnect.

### Coach and Quick Log

With Playwright approval, run `npm run test:e2e -- coach.spec.ts workout-previews.spec.ts equipment.spec.ts` followed by `npm run test:e2e:pwa -- coach.pwa.spec.ts`. The mobile checks cover interrupted replies, retry, draft review, Quick Log edits and timer clearance. The PWA opens Coach offline with a cached workout and reconnects. The harness stubs both AI routes. Use `coachChat`, `coachTools`, `llmProviders` and `llmService` API tests for tool selection, saved preferences, output filtering and failover. The `QuickLogModal` component test mocks local speech recognition.

### Adaptive nutrition

Run `npm run test:e2e -- nutrition.spec.ts` to isolate the two standard scenarios on both mobile engines. The default full run includes them. The PWA suite remains separate. Use the default one worker locally to limit contention during cold starts.

- Only files opting into `test.use({ transactions: true })` start a single-node WiredTiger replica set. The harness checks the loopback URI and test database before connecting. Each transaction test clears the native `nutritiondecisions` collection as well as the Mongoose collections. Other browser tests retain standalone MongoDB.
- Use synthetic days relative to the last closed IST week. With four confirmed days, edit Sunday's calories offline and confirm them. Inspect separate pending rows and the shared revision, reconnect, check the saved intake and fifth confirmation, then accept explicitly. Reopen the app to verify cooldown, history, the trajectory marker and viewport width.
- With full coverage, change weight away and back through the authenticated test API. Require stale rejection before refreshing and dismissing. Verify suppression after reload, manual history, recalibration and the disabled goal.
- For API races and rollback use `nutritionDecisions` and `writeOrdering`. For provider failures use `coachChat` with the mocked service. Browser chat is stubbed. For historical ratios, sparse charts, queue conflicts and legacy v5 replay use `NutritionDashboard`, `NutritionPreview`, `syncManager` and `legacyV5`.

### Offline and reconnect checks

- `workout-sync.spec.ts` starts a live workout online and logs and edits sets offline. It checks committed IndexedDB rows, sync requests and disposable API reads. A held response tests edits during upload. A rejected operation survives reload until manual retry.
- Offline past-workout creation exercises parent and child writes. The API commits the parent before a simulated 503. Automatic retry must preserve identity and precede the prefilled sets. Separate checks cover independent set deletion, session deletion and recycle bin restore.
- The two-tab test holds the shared Web Lock until both tabs contend for it, then verifies a single upload. It skips when Web Locks are unavailable. Both tested engines supported this check.
- `playwright.pwa.config.ts` runs only `*.pwa.spec.ts`. It builds the production Vite config with env files disabled into `test-results/pwa/site`. The loopback origin serves those assets and the same isolated API. A same-origin content security policy also restricts worker traffic that can bypass Playwright routes. Run the suites sequentially because Playwright clears its output directory.
- Both engines check service worker control, Cache Storage, offline reload, startup in a new page, a previously unopened lazy view and workout recovery after reconnect with and without queued edits. Chromium also checks `fromServiceWorker()` on the navigation. WebKit relies on the observable cache and offline behavior. These are fresh emulated contexts. Physical devices, installed home-screen launches, storage eviction and background sync remain unverified.

## Choose checks by risk

- Documentation only — check links, Prettier on changed files and `git diff --check`. Skip the full suite.
- Local code — build shared first if needed. Filter Vitest by affected files. Use controlled promises for races and restore test clocks. Repeat only for concurrency or suspected flakes.
- Database changes — verify fixture reads, IDs, raw BSON, index order, timestamps and rollback. Never regenerate the Mongoose 8 fixture or API snapshots just to pass.
- Dependencies — with approval, run `npm ci --legacy-peer-deps=false --strict-peer-deps` and `npm ls --all --legacy-peer-deps=false`. The repository defaults to legacy resolution. Check `npm audit --json` and `npm audit --omit=dev --json`. Distinguish advisory findings from registry failures.

Vitest 4 can discover compiled tests. Keep `dist` excluded in every workspace and check the source test counts against [status](STATUS.md). Shared and web coverage explicitly includes unimported TypeScript source. Vitest 4 uses AST-based V8 remapping, so percentages differ from Vitest 2. Shared retains 80% thresholds for all four metrics. Web has no threshold and API has no coverage script.

### Targeted examples

```sh
npm run build:shared
npm run test -w apps/api -- mongooseMigration startupPlan recordIdentity writeOrdering sync.test
npm run test -w apps/web -- syncManager syncCache syncRaces syncRecovery writeOrdering
```

### Release, dependency or cross-workspace checkpoints

```sh
npm run lint
npm run typecheck
npm test
npm run test:coverage -w packages/shared -w apps/web
npm run build
git diff --check
```

Check changed files with local Prettier. Report counts, failures and material warnings concisely. Existing React act warnings, chart sizing, refused localhost requests and mocked AI errors warrant comparison with the baseline.
