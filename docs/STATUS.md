# FitTrack status

Phase 1E.1 approved and committed locally at `451ca96` on `improvement/fittrack-v2`. Phase 1E rollback checkpoint `0ff1a0e`. Phase 1E.2 awaits approval.

## Last validated baseline

- 706/706 Vitest tests across 88 files. API 270, web 230, shared 206. Five critical repeats passed 715/715 checks. Strict install, dependency tree, lint, typecheck, formatting and production build passed.
- Coverage in statements / branches / functions / lines order. Shared 94.61 / 87.84 / 98.18 / 94.61%. Web 45.22 / 75.75 / 52.26 / 45.22%. No API coverage script.
- Windows, Node 22.14.0, npm 10.9.2, Mongoose 9.13.4, one MongoDB driver 7.9.1, BSON 7.3.4, Memory Server 12.0.0, disposable mongod 7.0.24.
- Mongoose 8.24.10 and 9.13.4 read each other's synthetic writes. Verified 10 collections, 125 paths, 29 indexes and 12 documents. Fresh indexes omit obsolete background metadata. No data migration required by these tests.

## Security snapshot

All five identified driver advisories resolved. No known direct Mongoose finding at validation. Audit results change over time.

- Production audit reported one high finding in Zod 3.25.76, [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5). First reported fix 4.6.6. Recheck before migration.
- Full audit reported 17 affected packages including inherited findings, 24 unique advisories. Four critical packages in Vitest, coverage, Tinypool and Happy DOM. Two high packages including Vite and Zod. Eleven moderate packages in development tooling.

## Release blocked

Verify deployed Node and Atlas versions, authentication options, recoverable backup and Linux CI before deployment. Database dependencies require Node ≥20.19. CI selects end-of-life Node 20 and the root minimum is too broad. Confirm optional Linux LZMA handling and Memory Server's default mongod 8.3.16. Neither was exercised locally.

Real-browser recovery, older tabs, cross-tab coordination without Web Locks and multiple API processes remain unverified. No exactly-once guarantee. See [decisions](DECISIONS.md).
