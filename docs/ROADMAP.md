# FitTrack roadmap

## Completed locally

| Phase | Result                                                                       | Checkpoint  |
| ----- | ---------------------------------------------------------------------------- | ----------- |
| 0B–0C | Isolated baseline, deterministic adherence and retention tests               | `a280b37`   |
| 1A    | Non-destructive startup defaults                                             | `9409996`   |
| 1B    | Transactional queue acknowledgment and stale response protection             | `4a6a27e`   |
| 1C.1  | Historical identity resolution and idempotent writes                         | `cfc817f`   |
| 1C.2  | Mutation ownership and optimistic ordering                                   | `ad23023`   |
| 1D    | Durable retries, dependency ordering and bounded batches                     | `71e4927`   |
| 1E    | Compatible security updates and peer resolution                              | `0ff1a0e`   |
| 1E.1  | Mongoose 9, patched driver, rollback checks and safer logs                   | `451ca96`   |
| 1E.2  | Zod 4 migration and contract checks                                          | `d86aa717`  |
| 1E.3  | Node 24 and secure testing toolchain, 711/711 tests passed                   | `c1e9a59`   |
| 2A    | Isolated Playwright and CI, 30/30 mobile checks passed locally               | `d888223`   |
| 2B    | Offline recovery and sync, 711 Vitest and 44 E2E checks passed               | `ed5718b`   |
| 3     | Fitness analytics correctness, 725 Vitest and 44 E2E checks passed           | `b3d0cd3`   |
| 4     | AI coach and progression reliability, 747 Vitest and 44 E2E checks passed    | `ac95f59`   |
| 5     | Performance and workout UX, 753 Vitest, 44 standard and 4 PWA checks passed  | `7a6f3e6`   |
| R1    | Release safeguards, two readiness tests and one legacy v5 regression test    | 8b83c4b     |
| R2    | Draft PR #1 and green hosted Linux CI                                        | 2db7aca0    |
| R3A   | Synthetic cold restore, startup preservation and offline queue rehearsal     | `f493948`   |
| R3C   | Two isolated restores, 621 documents, 10 collections and 29 indexes verified | This commit |

R3C verified the supplied archive on Node 24.24.0 and MongoDB 8.0.40. Four controlled startups preserved every document. The owner accepted unverified disk encryption and a connected host. [Release gates and rollback restrictions](RELEASE.md) remain in effect pending immutable artifact checks, production configuration verification, mixed-client and queue checks, and a consistent cutover backup. Never roll back to the overwrite seed in `38a477f`.

Historical adherence uses the current plan. See [status](STATUS.md) for Phase 5 performance measurements, browser validation and known limitations.

## Deferred

**1E.4** remains deferred. Eight moderate development findings remain in the ESLint and Workbox dependency trees. See [status](STATUS.md) for affected packages and release blockers. Revisit these findings and peer configuration through supported dependency owners.

## Proposed sequence, pending approval

Equipment constraints and password verification remain deferred audit topics.

Track production prerequisites in [status](STATUS.md). Separate follow-ups cover multi-process identity guarantees, read-only duplicate diagnostics, cross-tab recovery without Web Locks and broader error disclosure. No automatic historical repair or index migration.
