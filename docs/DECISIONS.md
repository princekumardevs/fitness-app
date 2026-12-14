# FitTrack engineering decisions

## Startup and history

- Ordinary startup uses `initializePlan` with insert-only upserts for missing default exercise slugs and D1–D7 keys. Existing records own their items, including empty lists. Preserve IDs, timestamps, customized names, increments, the split, 5.6 kg dumbbells and separate weighted/bodyweight pull-ups. Explicit reseeding and versioned migrations stay separate.
- Keep MongoDB identities, collection names, indexes and legacy timestamp representations. Use `returnDocument: 'after'` for updated responses. Only the fixed set-restore pipeline opts into `updatePipeline`. Log safe categories for bootstrap and purge errors.

## Identity and ordering

- `apps/api/src/services/recordIdentity.ts` resolves string client IDs and historical ObjectIds together, including soft-deleted records. Reject ambiguous or mismatched identities. Never turn a stale history edit into a new record. Verify parent references.
- Set client IDs are unique. Session client IDs are sparse and non-unique. First inserts serialize within one API process. Re-resolve relevant duplicate-key races. Never merge duplicates or add uniqueness without prior diagnostics and approval.
- Preserve conditional last-write-wins checks in `routes/sync.ts`, tombstone ordering and 30-day retention. Restore only children deleted by the matching cascade. Set undo advances the clock atomically so replay cannot reverse it.

## Offline writes

- Keep Dexie `FitnessAppDB` v5 and legacy queue rows. Entity IDs identify records, operation IDs identify transmissions and revisions distinguish local replacements. Preserve pending and failed changes across reloads.
- Assign each mutation one owner. Queued edits use `apps/web/src/db/queuedWrites.ts` and immediate online sync. Avoid competing REST writes. Merge pending edits into reads and guard optimistic rollbacks.
- Acquire the flush lock before awaiting. Keep HTTP outside Dexie transactions. Recheck row ID, operation ID, revision and retry state transactionally before sending or reconciling. Only unique applied/skipped acknowledgments remove matching rows. Conflicts remain visible.
- `syncManager.ts` schedules persisted retries at 2/4/8/16 seconds, retaining failure five for manual recovery. Authentication failures pause automatic attempts without spending retries.
- `syncBatch.ts` counts UTF-8 JSON bytes, including the envelope. Group up to 100 operations and 45 KiB. A singleton can use 50 KiB. Split rejected batches, retain invalid singletons and wait for confirmed parent creation/restoration before children.
