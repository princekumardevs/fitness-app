# FitTrack release and rollback

## Phase 11 · Absolute Fitness (pending approval)

### Before cutover

1. Record the reviewed candidate and current Render deploy IDs, source SHAs, configuration references and rollback artifact privately. Confirm automatic deploys and previews are off before any approved push. Require both [CI jobs](../.github/workflows/ci.yml) on the reviewed tree. Keep the same PWA origin, Node pin, signing key and integration settings. No new dependencies, index changes, seed, migration or backfill.
2. After explicit authorization, repeat the [transaction and access checks](#transaction-and-access-gates) on a fresh app connection. The owner confirmed a writable replica set and logical sessions on 21 Dec 2026. Reconfirm the current primary, sessions, version/FCV and role. Check reads and insert/update access for `settings`, `equipment`, `exercises`, `sessions` and `setlogs`, including the first equipment upsert. Keep existing initialization, retention and nutrition permissions. Record pass/fail only. Health and readiness cannot prove transaction support.
3. On an equivalent isolated replica set with synthetic records, verify a replacement, competing set lock, duplicate receipt, transaction abort and majority read after reconnect. Test the fallback against the pre-switch state. Stop if transactions, privileges, client compatibility or the fallback cannot be verified.
4. Freeze edits, settle requests, require zero pending and failed operations on every device, then close all tabs and installed clients. Preserve browser storage. Fence API writers, timers and automatic restarts. Check for records reaching the 30-day retention cutoff during the window: startup and Recycle Bin reads can permanently purge them. Stop for separate review if any are at risk.
5. Take an encrypted [full backup and isolated restore](#backup-and-isolated-restore) under freeze. Record UTC time and verify the checksum and inventory, including `equipment`, `nutritiondecisions` when present, `settings.training`, custom plans, exercises, replacement receipts, deleted records and indexes. Check restored IDs, timestamps, session/set links, historical PRs and nutrition confirmations. A partial export or an untested backup cannot qualify the release. Keep personal backups out of development.

### Approved deployment

1. Deploy the pinned API and PWA together on the existing Render service. Build at the root with `npm ci --include=dev` then `npm run build`. Start with `npm run start --workspace=apps/api`. Verify the exact deploy ID, startup completion, retired predecessor, `/api/v1/health` and `/api/v1/ready` (both 200). Unauthenticated `GET /api/v1/settings/training` must return 401.
2. Keep writes paused. Verify the installed Android PWA updates without clearing storage. Check login, current plan, History, PRs, nutrition, equipment, empty queues and read-only Gym preview. Week 1 Monday is Upper A, 10 working sets at RIR 3–4. Do not select Gym or create a test workout in production. Verify the keyboard, timer, offline resume and reconnect on an isolated device with synthetic data.
3. Reopen one updated client first. Monitor startup, errors, queue counts and history before releasing other clients. Gym activation is a separate owner action: More → Training plan → Select Gym program → Confirm Gym program. Equipment increments use the logged unit: 1.25 kg on each side means +2.5 kg total, excluding the Smith bar.

### If checks fail

Freeze clients and writers again. Preserve queues, the current database and an incident snapshot. Record the failed checks and last known good time. Never clear storage or restore a snapshot over newer work.

- **Before any Phase 11 writes or queued operations:** with rollback approval, return to the qualified previous Render deploy and configuration. Verify its identity, startup, health, authentication, history, nutrition, PWA version and queues before resuming.
- **After Gym selection, station edits, workouts or queued writes:** old writers may reject Gym operations or discard metadata. Keep a Gym-compatible API and client, isolate older clients and repair forward unless a compatible fallback has passed replay and preservation tests. Switching plans does not undo stored data.
- **Suspected corruption:** keep writes paused. Restore to a separate isolated destination, reconcile all later writes and unsynced operations, and require explicit recovery approval before switching. Repeat the same verification gates.

## v2.1.0 release hold (2026-12-15)

**Synthetic fallback passed. Deployment remains blocked.** The R6 rollback instructions below apply only to the v2.0.0 release. Neither R6 pin is cleared for nutrition data. [Phase 7H.2](PHASE_7.md#7h2--database-compatibility-and-recovery-2026-12-15) reproduced stale evidence and lost confirmations on `aea5c0d`. Do not switch back to that writer, even with adaptive nutrition disabled. No production access or change is authorized by this runbook.

### Qualification pins

- [PR #4](https://github.com/princekumardevs/fitness-app/pull/4) candidate `72ee0b91268be5fc7a491c53b8566e04789a4b82` contains runtime `e635ff6c96353c98f8c25021e7c60040c30eac41` and recovery checkpoint `7abfbfb`. Both hosted jobs passed on [candidate CI](https://github.com/princekumardevs/fitness-app/actions/runs/49460406137) and the fallback run below. Use only these full source pins.
- Fallback `release/v2.1-nutrition-fallback` at `dc5cdcf7e66db901cb76a9e74b910cdafc457a50` is a direct child of v2.0.0. [Draft PR #3](https://github.com/princekumardevs/fitness-app/pull/3) is for [qualification CI](https://github.com/princekumardevs/fitness-app/actions/runs/49460144156) only. Keep it unmerged. No adaptive UI or decision endpoints.
- Run the synthetic command below with `-NutritionFallback` in place of `-Nutrition` for this pin. Require successful invalidation, conflict retention, retry, requalification, all three restores and cleanup. Unsupported confirmations return per-operation conflicts. Preserve failed rows, review the actual intake on v2.1.0 and retry only matching confirmations. Reconfirm changed days explicitly. Never dismiss a failed operation just to drain the queue.

### Transaction and access gates

Read-only operator checks after separate authorization. Confirm privately whether `fittrack-app-v2` identifies the database user, role or database. Match the actual app principal and explicit database to the approved configuration. In a private fresh mongosh session using that app connection with primary reads, run these individually. Inspect results locally only.

```js
db.getName();
const h = db.adminCommand({ hello: 1 });
h.ok === 1 &&
  h.logicalSessionTimeoutMinutes != null &&
  h.isWritablePrimary === true &&
  Boolean(h.setName || h.msg === 'isdbgrid');
const a = db.runCommand({ connectionStatus: 1, showPrivileges: true }).authInfo;
a.authenticatedUsers;
a.authenticatedUserRoles;
a.authenticatedUserPrivileges;
```

Require true and compare effective actions below, including inherited, database-wide and wildcard grants. A broad readWrite grant permits ledger mutation. Hold on excess or missing rights. Via the authorized [Atlas cluster GET](https://www.mongodb.com/docs/api/doc/atlas-admin-api-v2/2025-02-19/operation/operation-getgroupcluster) use `GET /api/atlas/v2/groups/{groupId}/clusters/{clusterName}` and inspect `mongoDBVersion`, `featureCompatibilityVersion` and `stateName`. Require stable compatible FCV across members (transaction minimum 4.0 replica set, 4.2 sharded). Resolve unavailable fields or upgrades with Atlas before proceeding. These reads cannot prove commit or abort behavior.

1. In a separately approved window, privately confirm the intended Atlas deployment, database, server version, FCV, storage engine, TLS and SCRAM configuration. Check [MongoDB transaction requirements](https://www.mongodb.com/docs/v8.0/core/transactions-production-consideration/) against the actual topology. Use the provider or an authorized operator for FCV. Do not grant the app cluster administration. Local evidence covers MongoDB 8.0.40, FCV 8.0, single-member WiredTiger only.
2. On a fresh application connection, check `db.adminCommand({ hello: 1 })` for logical sessions and a replica set (`setName`) with a writable primary, or a compatible router (`msg: "isdbgrid"`). For sharding, verify cross-shard transactions and keep the ledger unsharded or guarantee global revision uniqueness. Require primary reads, snapshot transactions and majority commits. The app caches its topology check per connection. A successful ping, readiness or topology check alone cannot qualify writes.
3. Review effective [privilege actions](https://www.mongodb.com/docs/v8.0/reference/privilege-actions/) per namespace using the provider or [connectionStatus](https://www.mongodb.com/docs/v8.0/reference/command/connectionstatus/) with `showPrivileges: true` where permitted. Record pass/fail privately. Keep raw responses, user identities, URLs and secrets out of logs. Check inherited roles too.
   - For nutrition require `find`, `insert` and `update` on both `settings` and `dailylogs`. Daily deletion also requires `remove` on `dailylogs`. Daily REST and sync on supported deployments attempt the Settings serialization update even with no enabled goal. Context reads also use plans, sessions, sets and measurements.
   - Scope `nutritiondecisions` to `find` and `insert`. No ledger update, remove, drop or secondary index privileges are needed. Verify the first insert into a missing ledger in isolation or have an authorized operator provision it with its unique `_id` index before use. The local replica set allowed implicit creation with insert permission.
   - Check existing Mongoose initialization rights separately. The drill allowed `createCollection` and `createIndex` on the ten modeled namespaces and startup reads and insert-only upserts on exercises and plan days. Preserve existing non-nutrition permissions. Keep backup, restore, validation and role administration separate from the application identity.
4. With an equivalent scoped role on an isolated deployment matching the intended configuration, run synthetic daily upsert, confirmation and delete, review, acceptance, receipt retry and manual edit. Confirm majority visibility after reconnect. Deny history insert on a separate test identity and verify the entire Settings write aborts. Check a denied Settings update also blocks daily writes. Never insert probes in personal data. Hold if the real topology, privileges, equivalent commit and abort behavior or fresh artifact startup cannot be verified.

### Recovery and writer isolation

- On the prepared Windows host with the pinned Git objects and installed dependencies, run `powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File .\apps\api\scripts\r3c.ps1 -Nutrition` from the root. This [worker](../apps/api/scripts/nutrition-recovery.mjs) is synthetic only. The launcher rejects combining this mode with archive access. Require exit zero, the expected unsafe v2.0.0 findings, all three restored states and verified cleanup. Qualify deployed artifacts separately.
- Before a switch in either direction, apply [the freeze and fence](#before-the-first-switch) to every instance, purge worker, tab and installed client. Require zero pending and failed operations, no requests in flight and closed old clients. Keep offline devices isolated and preserve their storage. Reconcile through a compatible client and server before releasing them. A server restore cannot recover an acknowledged but discarded confirmation.
- Take a fresh, consistent [full database backup](#backup-and-isolated-restore). Restore separately to a transaction-capable destination. Apply the [nutrition checks](PHASE_7.md#7h-backup-and-restore-checklist) before reopening writes. Protect the incident snapshot and all later changes. If an old writer ran, treat affected confirmations and unsubmitted reviews as suspect even if the calorie value and revision match. Isolate, reconcile and require fresh confirmation under a separately approved recovery plan.
- Until the patched fallback also passes artifact and installed-client checks, keep writes paused on failure and repair forward under separate authorization. Never restore an older archive over newer writes.

### Ordered v2.1.0 cutover after approval

1. Clear the gates above and [build prerequisites](#before-the-first-switch) for both pins. Keep automatic deployment and previews off. Verify installed-client compatibility in isolation.
2. Pause edits, drain and reconcile every queue to zero pending and failed, settle requests and close clients. Stop purges and fence every old writer against overlap and restart.
3. Take a fresh encrypted full backup under freeze. Verify checksum and isolated restore against the complete source inventory, indexes and nutrition checks above.
4. [Deploy by full SHA](#deploy-one-complete-service) with the freeze intact. Deploy fallback first, verify step 5 and retain its rollback ID. Only then deploy candidate and repeat step 5.
5. Match live SHA, retired predecessor, startup and deploy ID. Require GET `/api/v1/health` (200 ok) and `/api/v1/ready` (200 ready). Check routing, login, customized plan, historical lifts and candidate nutrition reads. Keep old clients closed.
6. At the unchanged origin update and relaunch each installed PWA, verify worker and assets against candidate, offline reload, reconnect and zero queues before reopening writes. On failure freeze and [recover](#recover) using only the qualified patched fallback.

## v2.0.0 production handoff (2026-12-14)

[Production](https://fitness-app-qhgk.onrender.com) is live. The owner confirmed functional checks, health, readiness, installed mobile PWA updates, zero pending and zero failed operations, and the retained fallback. Keep Render Auto-Deploy disabled. Git merges and tags record the release. Any future deployment or rollback requires separate approval.

Use the retained Render deploy corresponding to the fallback below for an approved rollback. Match its private deploy ID, source and configuration before switching. Preserve the branch and tag. The fallback supports health only, so verify authentication, plan customization, historical lifts and device queues as well. Keep legacy clients closed. Application rollback does not restore database records or unsynced edits.

## R6 source pins (2026-12-14)

- Candidate `improvement/fittrack-v2` at `aea5c0d51e81a2a3f96a49fd18db7894ecd0e8b6` on [PR #1](https://github.com/princekumardevs/fitness-app/pull/1), [candidate CI](https://github.com/princekumardevs/fitness-app/actions/runs/49275277867).
- Fallback `release/r6-fallback` at `74ff6c0c74c0b866db07889b41711801d0c05f28` on [PR #2](https://github.com/princekumardevs/fitness-app/pull/2), [fallback CI](https://github.com/princekumardevs/fitness-app/actions/runs/49275309059).

Tag `v2.0.0` identifies the deployed candidate. Tag `v2.0.0-fallback` identifies the retained rollback source. Both hosted jobs passed on each code pin. PR #1 carries the engineering history and subsequent documentation. PR #2 was for qualification only and must remain unmerged. Use the exact pins even when branch heads advance.

[Local qualification](STATUS.md#r6-release-qualification-2026-12-14) covered two isolated startup and analytics passes per pin. For future changes, repeat mixed-client and authenticated checks, obtain a current consistent recovery point and fence old writers. See [deferred work](ROADMAP.md#deferred) and [release notes](RELEASE_NOTES_v2.0.0.md).

## Historical analytics release gate (2026-12-14)

R6 supersedes the R4 source identities and rollback instructions. Both `7a6f3e6` and `1e7d3854` return empty strength history on the verified cutover archive. Neither qualifies for deployment or rollback. Never revert to `38a477f` because its startup overwrites customization.

- Use the R6 pins above and verify the deployed client version. Keep the existing freeze, writer isolation, backup and approval requirements. If no qualified fallback exists, keep writes paused and repair forward under separate authorization.
- For both builds, use separately authorized isolated restores. The verified cutover snapshot has 622 documents in 10 collections and 29 indexes. Verify raw BSON, relationships and indexes before and after startup and authenticated analytics reads. Require 31 selector options, 26 exercises with history, 19 with positive estimated 1RM and 110 chart points on this snapshot. Compare later snapshots against their own verified totals. Never restore an older snapshot over newer writes. The checked-in R3C scripts remain pinned to the earlier archive.
- On disposable fixtures check Finish persists both completion fields, the workout appears in Progress, and unfinished work contributes only to live metrics. Verify both pull-up variants, skip and resume, offline replay and historical workouts without a stored status. After an authorized switch or rollback, privately check known historical lift data and the updated selector before lifting the freeze. HTTP 200 alone missed this regression.

## R4 release decision (historical, superseded 2026-12-14)

Owner confirmation supersedes R2. Render runs a single Express API and PWA service (Free, Singapore) from princekumardevs/fitness-app on **main**. Auto-Deploy and PR previews are disabled. Last reported deployment is 38a477f. Atlas is MongoDB 8.0.40 with SCRAM users. The owner confirmed a long randomly generated JWT_SECRET. The previous Node runtime and historical secret equality are unknown. Neither history check is a release gate. Preserve the active signing configuration for both builds and verify authentication.

### Source identities

- Candidate is the full head SHA of the R4 commit on [PR #1](https://github.com/princekumardevs/fitness-app/pull/1) recorded with its successful CI run. Local locator `r4-candidate`. Resolve once with `git rev-parse 'r4-candidate^{commit}'` and match the release report and run head exactly. Never follow a moving branch or substitute the PR test merge SHA. Require both Linux jobs green against the reviewed main base (38a477f48a6364a7955542d4343dd7cbb8e6ee4d). Requalify any changed tree.
- Fallback is **7a6f3e63edba67039e582ea4e123706e9523b7c5** (local locator `r4-fallback`). Both commits include insert-only startup. R4 has the same runtime sources and lockfile as R3C's tested candidate f49394819d2f08c43cac33ed58cae53692241a73. Only the readiness route differs in runtime source from fallback.
- Full Git IDs pin source. A Render build has its own identity. Keep the full SHA pair, CI run URL, approved settings references and successful Render deploy IDs in the private release record. Local tags are convenience pointers only. No Render artifact was created in R4.

### Mixed queues

Six deterministic cases used Node 24.24.0, separate imports of the three actual web queue managers, a shared fake IndexedDB v5 and mocked sync acknowledgments. Export db and api/client.ts from each historical apps/web/src tree into separate directories beside the candidate and use the same installed dependencies. Open all three connections on a fresh database per case. Disable auto-flush.

- Queue a daily upsert and a separate failed row. Flush twice from the receiving client. Legacy to candidate and both candidate/fallback directions sent only the pending operation once and retained the failure.
- Hold the sender's applied reply for operation A, enqueue B for the same daily key from the other client, verify B is pending, then release A. Candidate and fallback as senders each preserved B. **Legacy 38a477f as sender deleted B** even though the candidate cache still showed the edit. Its acknowledgment deletes by row key. Never allow overlapping legacy and upgraded writers. This is a reproduced hazard, not a passing safety guarantee.
- These checks cover storage and replay with synthetic transport. R3A covers API tests separately. They cannot certify installed service workers or device queues.

## Before pushing or opening a PR

[CI](../.github/workflows/ci.yml) runs checks on pushes to main and PRs targeting main. A feature push alone has no tracked deployment workflow. A PR to main starts CI including isolated browser tests. No tracked Render Blueprint pins production settings.

- Inspect every service's linked repository, branch, auto-deploy mode (including after CI), build filters, deploy hooks, dashboard overrides, GitHub integrations and external workflows. A feature push **can deploy** if linked or targeted by automation. A PR alone has no repository production deploy step, but can start previews or external automation.
- Verify automatic previews and preview environments are disabled or fully isolated with synthetic data and separate credentials. Even a preview startup can initialize or purge records. Check shared environment groups and database network access. Hold pushes and PRs until triggers and isolation are confirmed. See [Render deploys](https://render.com/docs/deploys) and [service previews](https://render.com/docs/service-previews).

## Runtime and secrets

- Use the repository root and [Node 24.24.0](../.node-version) for build and API runtime. Check actual versions and any `NODE_VERSION` overrides. npm 10.9.2 was validated locally. Install from the lockfile with build dependencies. Require hosted Linux CI, including optional native dependencies and the CI MongoDB binary.
- R3C used MongoDB 8.0.40. Retain the working Atlas TLS, SCRAM, role and network configuration. Investigate any incompatible FCV or driver settings. Set `MONGODB_URI` with the intended database explicitly named. Never rely on a default database.
- Inject API variables before process start. Set `NODE_ENV=production`, platform `PORT` (fallback `API_PORT`, then 3001), `CORS_ORIGIN` to the exact HTTPS browser origin without trailing slash, `PASSCODE_HASH` to the intact bcrypt hash and `JWT_SECRET` to a unique random signing key. Keep secrets out of builds, client variables, logs and command arguments.
- The startup guard only checks trimmed length. The README placeholder can pass. In an authorized private runtime, this check emits only an exit code (zero passes the basic check).

```sh
node -e "const s=process.env.JWT_SECRET?.trim() || ''; process.exitCode=Number(process.env.NODE_ENV!=='production' || s.length<32 || /^change_me/i.test(s))"
```

Verify the same key version across instances and rollback targets. In isolation confirm a synthetic login accesses a protected route across restart and an invalid token fails. Never print tokens or key fingerprints. Coordinate rotation separately because it invalidates sessions.

Optional keepalive uses `RENDER_EXTERNAL_URL` or `APP_URL`. AI uses `LLM_PROVIDER_PRIMARY`, `LLM_PROVIDER_FALLBACK`, `GROQ_API_KEY`, `GEMINI_API_KEY`, `GROQ_MODEL_CHAT`, `GROQ_MODEL_PARSER`, `GEMINI_MODEL`, `LLM_DAILY_REQUEST_BUDGET` and `LLM_DAILY_TOKEN_BUDGET`. Keep provider keys out of rehearsals and mock AI.

## Single-service routing

Keep the installed PWA's exact scheme, host and port. A new origin strands IndexedDB. The [client](../apps/web/src/api/client.ts) and exports use relative /api/v1. [Express](../apps/api/src/app.ts) handles API routes before apps/web/dist and the SPA fallback. No separate static deploy, Vite proxy or VITE_API_URL is needed.

Keep `GET /api/v1/health` as process liveness (200, status ok and ISO ts). Use `GET /api/v1/ready` as a separate release probe (200 ready after a connected MongoDB ping with a 1500 ms timeout, otherwise 503 unavailable). It does not certify initialization, permissions or data integrity. Check startup completion separately. Changing [Render health checks](https://render.com/docs/health-checks) can trigger restarts during database outages and requires separate review.

## R3A repeatable local drill

Use a clean environment per [testing](TESTING.md), locked dependencies, built shared package and cached MongoDB 7.0.24 with runtime downloads disabled. Keep all application credentials and dotenv files absent. From the root export each revision separately with `git archive` into a fresh directory under the workspace so the same installed dependencies resolve. Include `apps packages package.json tsconfig.base.json`. Copy only the [rehearsal](../apps/api/scripts/rehearse-recovery.ts) into each export at the same path and the [v5 test](../apps/web/src/__tests__/legacyV5.test.ts) into the older export. Run inside each export, using the workspace's installed Vitest executable.

```sh
node --import tsx apps/api/scripts/rehearse-recovery.ts
(cd apps/api && vitest run startupPlan sync.test --maxWorkers=1)
(cd apps/web && vitest run legacyV5 syncRecovery syncRaces --maxWorkers=1)
```

Require zero exits and both success messages. Remove disposable exports afterward. The script uses only generated loopback servers and temporary directories. It inventories all fixture collections, flushes writes before stopping standalone mongod (Windows can terminate it immediately), copies the entire stopped WiredTiger directory and checks SHA-256 for every file in both backup and fresh restore. Before model initialization it compares names, options, counts, ordered index definitions and raw BSON. Two reconnects run startup initialization and purge. Only missing defaults may appear on pass one. Pass two must match exactly. Temporary database copies are removed on exit.

On 2026-12-14 both `2db7aca0` and `7a6f3e6` passed with local Node 22.14.0. Each restored 13 documents, 10 app collections plus one empty collection and 30 indexes including the extra collection's ID index. Edited exercise, custom-first day, linked records and recent tombstones survived. Each passed 16 API and 60 fake-storage tests. The v5 test verifies pending replay once, failed retention and cached data across reopen. Queue and sync implementations match across revisions. Replay uses mocked transport with separate API tests.

This establishes source-level behavior only. Still require immutable artifact startup, mixed-version clients on the same origin and real deployment runtime confirmation. Local file copies apply only to the stopped synthetic standalone. Never use this script for Atlas.

## R3C isolated restore (2026-12-14)

**Passed for the supplied backup.** A synthetic rehearsal preceded two independent restores with Database Tools 100.20.1, MongoDB 8.0.40 and Node 24.24.0. The 26,215-byte archive matched SHA-256 before restoration and remained unchanged afterward.

- Each copy matched all expected collection counts, including three empty collections. All 621 documents across 10 collections passed full MongoDB validation and raw BSON hash comparison. All 29 index definitions matched the archive, including ordered keys and functional options. The comparison ignores legacy background and namespace metadata.
- All 414 set references resolved among 38 sessions. Plan items referenced existing exercises. IDs, timestamps, customized exercises and ordered plan contents survived both startups of each revision without any document changes.
- Separate Git exports of `f493948` and `7a6f3e6` used installed dependencies. Each boot started the Express app on loopback, connected to the restored database, initialized models and ran `initializePlan()`. Health passed on both revisions and readiness passed on the candidate. The harness excludes dotenv, AI, keepalive and purge. Immutable deployment artifacts, Atlas authentication and FCV remain unverified.

The owner accepted unverified disk encryption and a connected host for this drill. Windows denied access to encryption status. Each standalone used a private temporary directory outside the repository. The worker checked loopback destinations, process identity, port and storage location before restore. No production connection was made. Temporary instances stopped and directory removal was verified. Ordinary deletion does not guarantee secure erasure.

The four successful startups establish preservation for this archive only. The drill cannot establish whether writes continued during backup or whether devices hold unsynced changes. Verify device queues and obtain a consistent recovery point before cutover.

### Offline rerun on the prepared Windows host

Keep the pinned Git objects, installed dependencies, built shared package, cached runtimes and Database Tools in place. From the repository root in PowerShell, run the synthetic check first. No network connection is needed. For optional physical isolation, unplug Ethernet, turn off Wi-Fi and disconnect tethering before starting. Reconnect only after the process exits and reports verified cleanup.

```powershell
powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File .\apps\api\scripts\r3c.ps1
```

Only with authorization for a personal-data rerun, append `-RestoreBackup` to that command. Require exit code zero, two preservation passes per revision, confirmation of the unchanged original and verified cleanup. Stop on any failure. The [launcher](../apps/api/scripts/r3c.ps1) and [worker](../apps/api/scripts/r3c.mjs) are specific to this archive inventory and local tool versions.

## Backup and isolated restore

Rehearse with synthetic data first. For any later authorized real backup use an access-controlled encrypted location outside the repository. Never copy personal data into development. CSV, JSON and the CLI export omit collections or metadata. Server backups exclude device queues.

1. Pause edits and sync, verify pending and failed counts on all devices, and resolve outstanding work before cutover. Preserve browser storage. Stop all writers including scheduled purges and prevent restarts. If writes cannot be frozen, require a consistent managed snapshot with a tested point-in-time restore. Record UTC recovery time, source database, server/FCV and tool versions.
2. Privately inventory all namespaces with `db.getCollectionInfos()`. For every collection record `countDocuments({})` and complete `getIndexes()` output, including empty collections. Expect exercises, plandays, sessions, setlogs, dailylogs, measurements, settings, conversations, messages and llmusages. For v2.1.0 also include the native `nutritiondecisions` ledger whenever present. It may be absent before first use. Investigate any missing expected history. Include all additional collections, options and view definitions. Compare against the actual source inventory.
3. For a frozen database use compatible [mongodump](https://www.mongodb.com/docs/database-tools/mongodump/) and [mongorestore](https://www.mongodb.com/docs/database-tools/mongorestore/) versions. Example for a synthetic database named `fittrack_fixture` using private, permission-restricted Database Tools YAML files containing connection URIs. Source access is read-only. The restore URI must identify a separate empty disposable server without a database path, matching server version and FCV. Verify target identity independently and deny the restore host network access to the source. Run the dump and restore on their respective hosts. Transfer the encrypted archive and protected checksum securely.

```sh
mongodump --config=source.yml --db=fittrack_fixture --gzip --archive=full.archive.gz
sha256sum full.archive.gz > full.sha256
# On the isolated restore host, stop on any checksum mismatch.
sha256sum -c full.sha256 &&
mongorestore --config=isolated.yml --gzip --archive=full.archive.gz --stopOnError \
  --nsInclude='fittrack_fixture.*' --nsFrom='fittrack_fixture.*' --nsTo='fittrack_rehearsal.*'
```

4. Use a fresh archive and destination each time. Never use `--drop`, skip index restoration or restore over production. Require successful exits and zero failed documents. Before any app startup compare the entire inventory, BSON types, IDs, relationships, timestamps, deleted records and customized plan contents privately. Check index names, ordered keys, uniqueness, sparse, partial, TTL and collation options. Account for destination namespace and regenerated collection UUIDs. Reject unexplained differences. For managed snapshots restore to an isolated cluster and apply identical checks.
5. Record recovery duration, verification result, retention and access owner. Protect recovery keys separately. Dispose of temporary copies per retention policy. A backup without a successful restore drill blocks release.

## Release and rollback

These are operator instructions for a separately approved change window. The [v2.1.0 hold](#v210-release-hold-2026-12-15) takes precedence over the R6 fallback procedure. Never restart or roll back to **38a477f**. Its startup seed overwrites customized exercises and plan days.

### Before the first switch

1. Obtain release and recovery authorization. Confirm the reviewed Git IDs are available from the linked repository, both CI jobs passed, no other deploy is queued and automatic deploys and previews remain off. Keep main as the production branch. If merging separately, compare the resulting tree to the tested tree before proceeding.
2. Verify the repository root, Node 24.24.0 for build and start, no conflicting overrides, production variables above and no pre-deploy seed or migration. Build with `npm ci --include=dev && npm run build` and start with `npm run start --workspace=apps/api`. Require apps/api/dist/index.js and apps/web/dist/index.html. Check both pinned builds with disposable data, including customized plans, login, logging, offline reload, reconnect and export. Verify fallback can start with the chosen health configuration. Verify readiness support for the newly pinned fallback. Use /api/v1/health for liveness if configured. Treat any settings change as a separate approved action.
3. Stop edits on every device. Resolve pending and failed operations with one active client per browser profile, wait for all requests to settle and confirm zero counts. Close every old tab and installed PWA. Keep offline devices isolated until reconciled. Never clear site storage. If the old service is asleep or unsafe to contact, preserve the queues and arrange isolated recovery before continuing.
4. Freeze external writers and scheduled maintenance. Follow [backup and isolated restore](#backup-and-isolated-restore) for a consistent, verified cutover point. The earlier restore proves recoverability of that archive only. Account for startup purge of records deleted over 30 days ago, which R3C excluded.
5. **Protect the database from the old instance before starting a deploy.** [Render deploys](https://render.com/docs/deploys) overlap instances and a failed deploy can leave the last successful version serving. Auto-Deploy off does not prevent this. Require a verified fence, for example separately provisioned database access for the safe pair with old write access and existing sessions revoked after the freeze. Verify the old process cannot write even on restart and the new pair can access the intended database. If this cannot be guaranteed, hold. Never grant the old build access to the new credential.

### Deploy one complete service

1. With the fence and freeze in place, first establish a safe rollback artifact. In Render Dashboard open the existing service → Deploys → Manual Deploy → Deploy a specific commit. Paste the full **fallback** SHA, verify and select Deploy Commit. This is a production deployment requiring explicit approval. Wait for Live and retirement of the old instance. On failure keep the fence, remain offline and repair forward. Do not restart the old service.
2. Match deployed SHA, build and runtime versions, successful startup and database initialization. At the unchanged HTTPS origin require GET /api/v1/health → 200 JSON status ok, an unknown API path → JSON 404, SPA deep link and assets → 200. Verify cookie login, protected GET /api/v1/plan, customized ordering and expected inventory privately. Listening starts before database initialization. Health alone is insufficient. Record the successful fallback deploy ID and confirm its Rollback action is available.
3. Repeat the same specific-commit action for the **candidate** SHA. Require all checks above plus GET /api/v1/ready → 200 JSON status ready. Record the candidate deploy ID. Verify fallback retention. With edits paused reopen one client per profile, let its worker update, relaunch and verify the loaded assets match the intended build and queues remain empty. Close stale clients before lifting the freeze. Keep Auto-Deploy off.

### Recover

1. On startup, routing, authentication, plan, analytics or sync failure, stop edits and sync, isolate affected writers, preserve device storage and take a protected incident snapshot. Determine the actual active deploy ID. If the verified fallback is still live, recheck it without restarting. If the unsafe original remains active keep it fenced.
2. For approved application rollback use Deploys → the recorded successful **fallback** → Rollback → Rollback to this deploy. [Render rollback](https://render.com/docs/rollbacks) reuses the retained artifact, start command, health path and service variables. Check current environment group values and platform runtime separately. Confirm the database target and active signing configuration are still valid. If unavailable or incompatible, stay offline until a separately authorized rebuild from the full fallback SHA is verified. Never select the previous deploy by position.
3. Repeat fallback checks including the protected database read and client update before resuming. Preserve all post-deploy writes. For suspected corruption keep writes blocked, restore separately, reconcile subsequent changes and queued operation IDs, and require separate approval for database cutover. Application rollback does not undo database writes.
