# FitTrack roadmap

## v2.0.0 shipped (2026-12-14)

The owner verified [production](https://fitness-app-qhgk.onrender.com) at `v2.0.0` (`aea5c0d`) and the retained `v2.0.0-fallback` (`74ff6c0`). Installed mobile clients updated and both sync counters were zero. See the [release notes](RELEASE_NOTES_v2.0.0.md) and [full source references](RELEASE.md#r6-source-pins-2026-12-14).

## Completed milestones

| Phase   | Result                                                                       | Checkpoint            |
| ------- | ---------------------------------------------------------------------------- | --------------------- |
| 0B–0C   | Isolated baseline, deterministic adherence and retention tests               | `a280b37`             |
| 1A      | Non-destructive startup defaults                                             | `9409996`             |
| 1B      | Transactional queue acknowledgment and stale response protection             | `4a6a27e`             |
| 1C.1    | Historical identity resolution and idempotent writes                         | `cfc817f`             |
| 1C.2    | Mutation ownership and optimistic ordering                                   | `ad23023`             |
| 1D      | Durable retries, dependency ordering and bounded batches                     | `71e4927`             |
| 1E      | Compatible security updates and peer resolution                              | `0ff1a0e`             |
| 1E.1    | Mongoose 9, patched driver, rollback checks and safer logs                   | `451ca96`             |
| 1E.2    | Zod 4 migration and contract checks                                          | `d86aa717`            |
| 1E.3    | Node 24 and secure testing toolchain, 711/711 tests passed                   | `c1e9a59`             |
| 2A      | Isolated Playwright and CI, 30/30 mobile checks passed locally               | `d888223`             |
| 2B      | Offline recovery and sync, 711 Vitest and 44 E2E checks passed               | `ed5718b`             |
| 3       | Fitness analytics correctness, 725 Vitest and 44 E2E checks passed           | `b3d0cd3`             |
| 4       | AI coach and progression reliability, 747 Vitest and 44 E2E checks passed    | `ac95f59`             |
| 5       | Performance and workout UX, 753 Vitest, 44 standard and 4 PWA checks passed  | `7a6f3e6`             |
| R1      | Release safeguards, two readiness tests and one legacy v5 regression test    | 8b83c4b               |
| R2      | Draft PR #1 and green hosted Linux CI                                        | 2db7aca0              |
| R3A     | Synthetic cold restore, startup preservation and offline queue rehearsal     | `f493948`             |
| R3C     | Two isolated restores, 621 documents, 10 collections and 29 indexes verified | `b2002ac`             |
| R4      | Pinned sources, mixed-client drill and single-service release procedure      | R4 handoff            |
| R5      | Verified the cutover archive and startup preservation                        | 622 documents         |
| R6      | Recovered historical analytics and qualified both corrected revisions        | `aea5c0d` / `74ff6c0` |
| Release | Production, mobile PWA, sync and fallback checks passed                      | `v2.0.0`              |

Historical adherence uses the current plan. See [status](STATUS.md) for Phase 5 performance measurements, browser validation and known limitations.

## Deferred

These follow-ups require separate approval.

- Revisit Phase 1E.4 through supported dependency owners. The last audit recorded eight moderate development findings in the ESLint and Workbox trees. Recheck peer compatibility during that review.
- Review equipment constraints, password verification and error disclosure.
- Assess multi-process identity guarantees, read-only duplicate diagnostics and cross-tab recovery without Web Locks. Keep automatic historical repair and index migration out of scope.
