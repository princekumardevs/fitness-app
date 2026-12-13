# FitTrack status

Phase 2A is complete locally on `improvement/fittrack-v2`. Phase 1E.3 was committed separately as `c1e9a59`. Phase 1E rollback checkpoint `0ff1a0e`. Phase 1E.4 is deferred.

## Phase 2A

Isolated Playwright infrastructure validated locally on Windows with Node 24.24.0 from `c1e9a59`. All 30 checks passed with CI settings and two workers, 15 each on Chromium (Pixel 7) and WebKit (iPhone 13). Lint, workspace and E2E typechecks passed. The separate Linux CI job awaits its first hosted run. See [testing](TESTING.md) for isolation and scope.

The 711-test baseline below is unchanged. No application or shared build configuration changes required a new unit run or production build. The old hardcoded signing value remains in Git history. Rotate it if it was ever used outside tests.

## Last validated baseline

- 711/711 Vitest tests across 88 files. API 275, web 230, shared 206. All existing assertions, fixtures and snapshots retained.
- Targeted tests passed 75/75. Strict peer dependency tree, lint, changed-file formatting, full workspace typecheck and production build passed. Checked the manifest, icons, registration, four vendor chunks and service worker precache (36 entries).
- Vitest 4 source coverage in statements / branches / functions / lines order. Shared 95.54 / 85.73 / 97.38 / 96.55%, above unchanged 80% thresholds. Web 69.16 / 64.20 / 60.86 / 71.04%. No API coverage script. See [testing](TESTING.md) for scope changes.
- Windows, temporary Node 24.24.0, npm 11.21.3, Mongoose 9.13.4, one MongoDB driver 7.9.1, BSON 7.3.4, Memory Server 12.0.0, disposable mongod 7.0.24.
- Phase 1E.2 verified that Mongoose 8.24.10 and 9.13.4 read each other's synthetic writes. Verified 10 collections, 125 paths, 29 indexes and 12 documents. Fresh indexes omit obsolete background metadata. No data migration required by these tests.

## Security snapshot

All five identified driver advisories resolved. No known direct Mongoose finding at validation. Audit results change over time.

- Production audit reported zero vulnerabilities after upgrading Zod 3.25.76 to 4.6.7. [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5) lists 4.6.6 as the first patched version.
- Full npm audit reported eight moderate development findings in the ESLint and Workbox dependency trees. Affected packages were `eslint`, `file-entry-cache`, `flat-cache`, `glob`, `minimatch`, `rimraf`, `vite-plugin-pwa` and `workbox-build`. No high or critical findings. Production audit remains clean.
- [Vitest](https://github.com/vitest-dev/vitest/security/advisories/GHSA-5xrq-8626-4rwp) and coverage-v8 moved from 2.1.9 to 4.1.12, removing [Tinypool](https://github.com/tinylibs/tinypool/security/advisories/GHSA-5gmw-xhrv-c9v3) 1.1.1. [Happy DOM](https://github.com/advisories/GHSA-834v-8h66-3h79) 15.11.7 to 21.0.4. [Vite](https://github.com/vitejs/vite/security/advisories/GHSA-p4f5-76q4-ffq7) 5.4.21 to 7.3.8, React plugin 4.7.0 to 5.2.0 and PWA plugin 0.21.2 to 2.0.0.

## Release blocked

Verify deployed Node and Atlas versions, authentication options, recoverable backup and Linux CI before deployment. Package engines target Node 24. CI and Render configuration share [`.node-version`](../.node-version). Verify Render overrides on both services. Confirm optional Linux LZMA handling and Memory Server's default mongod 8.3.16. Neither was exercised locally.

Real-browser recovery, older tabs, cross-tab coordination without Web Locks and multiple API processes remain unverified. No exactly-once guarantee. See [decisions](DECISIONS.md).
