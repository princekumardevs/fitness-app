# FitTrack testing

Run from the repository root with Node 24 LTS. CI and Render use [`.node-version`](../.node-version). Use the [validated environment](STATUS.md) as a reference.

## Isolation first

Use a clean process without production environment values, credentials or live provider keys. Never print them. Use only synthetic fixtures and loopback MongoDB Memory Server URIs from `getUri()`. Verify secondary connections too. Import the Express app for Supertest, never the production entry point. Seed and migration helpers belong exclusively in disposable tests.

Use fake IndexedDB and mocked fetch/AI. Keep real browser profiles and queues untouched. Playwright requires separate isolation verification and approval.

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
