# FitTrack testing

Run from the repository root with Node 24 LTS. CI and Render use [`.node-version`](../.node-version). Use the [validated environment](STATUS.md) as a reference.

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

## Isolated Playwright (Phase 2A)

Use Node 24 and the locked workspace dependencies. Run from the repository root. No development servers, application credentials, manual login or seed commands are needed.

```sh
npm run build:shared
npx playwright install chromium webkit
npx tsc -p e2e
npm run test:e2e
# Example targeted run
npm run test:e2e -- offline-sync --project="iPhone 13"
```

The first run needs the matching browser binaries and Memory Server's mongod 7.0.24 in `node_modules/.cache/mongodb-memory-server` or network access to download them. Linux CI installs browser system dependencies in a separate job.

- Import `test` from `e2e/fixtures.ts`. Each worker owns a loopback Vite frontend and Express API on OS-assigned ports. Vite skips the development config and env files. The API imports the app directly. Never use absolute service URLs. Use relative paths with `page.request` because browser routing does not intercept APIRequestContext traffic.
- Workers inherit an allowlist of environment variables. Each creates fresh signing material, a random passcode and a disposable local database. Each test clears the synthetic collections, initializes the default plan and authenticates through the login endpoint in a fresh browser context. Worker teardown closes servers, disconnects Mongoose and stops mongod.
- Pixel 7 runs Chromium and iPhone 13 runs WebKit. Browser requests outside the frontend origin and WebSockets are blocked. The test API stubs coach chat and log parsing. Service workers are blocked, so offline tests cover the page and its IndexedDB queue. Installed PWA caching and real-device behavior remain unverified.
- Screenshots are attached under ignored `test-results/`. Treat any debug traces as sensitive because they may include temporary cookies.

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
