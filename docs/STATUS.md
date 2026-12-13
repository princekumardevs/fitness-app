# FitTrack status

Phase 1E.2 approved and validated locally on `improvement/fittrack-v2` from baseline `e75d086`. Phase 1E rollback checkpoint `0ff1a0e`. Phase 1E.3 awaits approval.

## Last validated baseline

- 711/711 Vitest tests across 88 files. API 275, web 230, shared 206. All 706 previous tests retained. Five new tests cover defaults, nullable fields, timestamps, validation errors, sync records and mocked AI responses.
- Targeted tests passed 27/27. Strict peer dependency tree, lint, changed-file formatting, full workspace typecheck and production build passed.
- Phase 1E.1 coverage in statements / branches / functions / lines order. Shared 94.61 / 87.84 / 98.18 / 94.61%. Web 45.22 / 75.75 / 52.26 / 45.22%. No API coverage script.
- Windows, Node 22.14.0, npm 10.9.2, Mongoose 9.13.4, one MongoDB driver 7.9.1, BSON 7.3.4, Memory Server 12.0.0, disposable mongod 7.0.24.
- Mongoose 8.24.10 and 9.13.4 read each other's synthetic writes. Verified 10 collections, 125 paths, 29 indexes and 12 documents. Fresh indexes omit obsolete background metadata. No data migration required by these tests.

## Security snapshot

All five identified driver advisories resolved. No known direct Mongoose finding at validation. Audit results change over time.

- Production audit reported zero vulnerabilities after upgrading Zod 3.25.76 to 4.6.7. [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5) lists 4.6.6 as the first patched version.
- Full audit reported 16 affected development packages including inherited findings. Three critical, one high and twelve moderate. The high and critical findings involve Happy DOM, Tinypool, Vite and Vitest.

## Release blocked

Verify deployed Node and Atlas versions, authentication options, recoverable backup and Linux CI before deployment. Database dependencies require Node ≥20.19. CI selects end-of-life Node 20 and the root minimum is too broad. Confirm optional Linux LZMA handling and Memory Server's default mongod 8.3.16. Neither was exercised locally.

Real-browser recovery, older tabs, cross-tab coordination without Web Locks and multiple API processes remain unverified. No exactly-once guarantee. See [decisions](DECISIONS.md).
