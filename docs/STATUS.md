# FitTrack status

Phase 2B is complete locally on `improvement/fittrack-v2` from Phase 2A checkpoint `d888223`. Phase 1E rollback checkpoint `0ff1a0e`. Phase 1E.4 is deferred.

## Phase 2B — approved local checkpoint

The validated baseline is 711 unit and integration tests and 44 browser checks. Hosted Linux CI remains pending.

After an offline restart, both browsers lost the Resume Workout action with an empty queue. With a pending set, the upload succeeded but resuming showed a blank workout. React Query now starts with the browser's network state and refetches stale or failed plan and today's session queries on reconnect. IDs, API, database schemas, IndexedDB v5 and queue semantics are unchanged.

All 44 Playwright checks passed locally with CI settings and two workers, 22 each on Chromium (Pixel 7) and WebKit (iPhone 13). The default suite passed 40/40 including the original 30. The separate production service worker suite passed 4/4. Both engines exercised two-tab Web Locks, offline editing, retry, ordering, deletion, restoration and reload recovery. See [testing](TESTING.md) for isolation and scope. Starting a new live workout still needs connectivity. The offline shell does not cache API responses.

## Last validated baseline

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

## Release blocked

Verify deployed Node and Atlas versions, authentication options, recoverable backup and Linux CI before deployment. Package engines target Node 24. CI and Render configuration share [`.node-version`](../.node-version). Verify Render overrides on both services. Confirm optional Linux LZMA handling and Memory Server's default mongod 8.3.16. Neither was exercised locally.

Installed device behavior, older tabs, cross-tab coordination without Web Locks and multiple API processes remain unverified. No exactly-once guarantee. See [decisions](DECISIONS.md).
