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

## Equipment preferences

- [Equipment](V2_4.md) syncs both profiles and the active location as one revision. Compare the server revision on writes and the local pending change on acknowledgments. Require explicit resolution of competing edits. A reset advances the revision.
- Keep `FitTrackEquipment` separate from `FitnessAppDB` v5. Equipment availability never changes a saved prescription, block choice or recorded set. Warm-ups use the existing set queue. Include the `equipment` collection in database backup and recovery checks.

## Session replacements

- Keep the saved Hybrid prescription immutable. Derive the performed plan from the session’s optional `replacements` history. Any set, tombstone or skip locks the pair. A reversal advances the revision. Credit work to the performed slug.
- Only enable replacements with [transaction support](V2_4.md#storage-and-replay). Serialize first sets and replacement writes on the session document. Preserve operation receipts, guard dependent writes and hold conflicts for explicit review. Keep all server writers compatible with existing mappings.

## Adaptive nutrition

- Keep versioned nutrition settings optional on the existing Settings singleton. Missing means disabled. Update only the nutrition field with a revision predicate. Concurrent first inserts use the same reserved ObjectId and the existing primary key. Existing settings retain their IDs and other fields.
- Keep DailyLog identity and indexes and Dexie v5. No backfill. Only a true `caloriesComplete` paired with matching numeric `confirmedCalories` qualifies. REST and sync calorie writes atomically unset both fields and `confirmationAt`. Other metric patches preserve them.
- Send daily confirmations separately from metrics, with the same daily client ID. Preserve ordered delivery and never merge across the two payload kinds. Each calorie write carries a fresh `calorieRevision` UUID (server generated for REST and legacy clients). Missing revisions match legacy records only. The server checks the exact intake, revision and timestamps in one conditional update without upsert. A separate confirmation clock orders toggles without advancing the metrics clock. Conflicts remain in the queue for review.
- Settings edits are online only. Recalibrate after changes as described in [Phase 7D](PHASE_7.md#7d--saved-goals-and-daily-completeness). Local preview evidence cannot authorize a target change.
- [Phase 7E](PHASE_7.md#7e--online-review-and-decision-history) keeps the active kcal target solely in Settings. History is immutable evidence. Use the server's versioned calculation and revision, revalidate inside the transaction and accept only a nonzero explicit online change. An exact retry returns its receipt. Conflicting choices fail.
- Use snapshot transactions and majority writes for decisions. Daily writes on transaction-capable deployments and decisions touch the same enabled Settings document to prevent concurrent evidence changes from escaping snapshot checks. Keep the internal version counter separate from the public goal revision. Use the evidence revision as the history primary key. No new secondary index or backfill.
- Route all daily mutations through the transaction-aware writers. Rotate weight revisions on explicit writes. Do not mix old API writers with new decisions. Standalone MongoDB supports legacy logging. Decisions require transaction support.
- Manual changes to an existing calorie target require transaction-capable MongoDB. Append a distinct manual decision with the settings update and compare the public revision. Preserve prior interval boundaries when known. Exclude change dates and leave adherence unavailable across unknown intervals. Do not infer a target from future values.
- Weekly context uses consecutive closed IST weeks. Match exercise, unit and load, disclose coverage and keep descriptive observations outside the adaptive engine. Historical training adherence still uses the current plan.
- Adaptive coach access is read-only and on demand. Reuse the existing provider, budgets and error handling. Render recommendation amounts and explanation sections from authoritative facts. Model output never authorizes a write.
