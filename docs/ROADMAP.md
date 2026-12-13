# FitTrack roadmap

## Completed locally

| Phase | Result                                                           | Checkpoint |
| ----- | ---------------------------------------------------------------- | ---------- |
| 0B–0C | Isolated baseline, deterministic adherence and retention tests   | `a280b37`  |
| 1A    | Non-destructive startup defaults                                 | `9409996`  |
| 1B    | Transactional queue acknowledgment and stale response protection | `4a6a27e`  |
| 1C.1  | Historical identity resolution and idempotent writes             | `cfc817f`  |
| 1C.2  | Mutation ownership and optimistic ordering                       | `ad23023`  |
| 1D    | Durable retries, dependency ordering and bounded batches         | `71e4927`  |
| 1E    | Compatible security updates and peer resolution                  | `0ff1a0e`  |
| 1E.1  | Mongoose 9, patched driver, rollback checks and safer logs       | `451ca96`  |

## Proposed sequence, pending approval

1. **1E.2** — Recheck Zod advisories. Capture request and AI output contracts before migrating. Preserve errors, optional and nullable fields, defaults, coercion, unknown properties and sync payload compatibility. Get approval for changed limits.
2. **1E.3** — Validate supported Node versions in CI and deployment. Coordinate Vitest, coverage, Vite, Happy DOM and PWA compatibility.
3. **1E.4** — Address remaining lint, glob, minimatch, Workbox and peer configuration risks through supported dependency owners.
4. **2A** — Confirm scope after security review. Deferred audit topics include equipment constraints, password verification and isolated browser CI.

Track production prerequisites in [status](STATUS.md). Separate follow-ups cover multi-process identity guarantees, read-only duplicate diagnostics, cross-tab recovery and broader error disclosure. No automatic historical repair or index migration.
