# FitTrack release and rollback

**Hold rollout.** The repository establishes application behavior only. Record the approved commit, previous artifact IDs, public origin, configuration version references, backup ID and rehearsal results privately. Obtain separate approval for external changes and deployment.

## R2 configuration verified manually on 2026-12-14

- Render runs one Node web service on the Free tier in Singapore, linked to `princekumardevs/fitness-app`. The live commit is `38a477f`. Auto-deploy is **On Commit** for `main`. PR previews are off. A merge to main can deploy immediately.
- GitHub showed only CI and no repository webhooks. The feature branch and draft PR are approved for hosted checks only.
- Required environment variable names were present. Values remain unverified. The health check path was empty and no explicit `NODE_VERSION` was visible. Verify effective runtime versions and routing before rollout.
- The live commit has the startup overwrite risk described below. Avoid restarts and dashboard changes until a safe recovery path is available.

## Before pushing or opening a PR

[CI](../.github/workflows/ci.yml) runs checks on pushes to main and PRs targeting main. A feature push alone has no tracked deployment workflow. A PR to main starts CI including isolated browser tests. No tracked Render Blueprint pins production settings.

- Inspect every service's linked repository, branch, auto-deploy mode (including after CI), build filters, deploy hooks, dashboard overrides, GitHub integrations and external workflows. A feature push **can deploy** if linked or targeted by automation. A PR alone has no repository production deploy step, but can start previews or external automation.
- Verify automatic previews and preview environments are disabled or fully isolated with synthetic data and separate credentials. Even a preview startup can initialize or purge records. Check shared environment groups and database network access. Hold pushes and PRs until triggers and isolation are confirmed. See [Render deploys](https://render.com/docs/deploys) and [service previews](https://render.com/docs/service-previews).

## R3A read-only production checklist (pending separate authorization)

An authorized operator should record UTC time, evidence references and pass, fail or unknown privately. Keep rollout blocked for missing or conflicting evidence. Do not wake a sleeping service, restart, redeploy, change settings, reveal environment values or copy raw logs.

- [ ] Match Render's active deploy ID and commit to its build log. Record the exact build Node version and separately verify the running process version from existing startup evidence. If already available and authorized, compare `node -p "process.version"` in the same runtime with the start command's executable and PATH. A shell alone cannot prove which binary started the service. Compare both versions to the proposed 24.24.0 pin. Check version overrides and root directory.
- [ ] Identify the intended Atlas cluster and database from approved metadata. Record server patch version and upgrade state. With separately authorized read-only database access check `db.version()` and `db.adminCommand({getParameter:1,featureCompatibilityVersion:1})`. If restricted, obtain provider confirmation of FCV. Never infer it from the server version. Check both builds' driver compatibility.
- [ ] Compare the application's approved connection metadata with Atlas Database Access and existing successful authentication evidence. Verify authentication mechanism, authentication database, intended database, least-privilege roles, TLS and network path. Redact identities and addresses. Do not retrieve a URI, test passwords or broaden access.
- [ ] Trace the active JWT binding through service and shared configuration to the approved secret-manager version and generation audit record. Confirm unique cryptographically random material, owner, rotation history and identical version references for release and fallback. Presence and length cannot establish provenance. If untraceable, block and plan separately approved rotation and reauthentication.

Authorize each later operation separately. Production inventory and backup, access to personal data for a protected isolated restore, device queue inspection, write freeze, service changes, secret rotation, staging, merge, deployment, rollback and database cutover are outside R3A. A read-only review grants none of these. The runtime check below also requires separate permission to access secret material.

## Runtime and secrets

- Use the repository root and [Node 24.24.0](../.node-version) for build and API runtime. Check actual versions and any `NODE_VERSION` overrides. npm 10.9.2 was validated locally. Install from the lockfile with build dependencies. Require hosted Linux CI, including optional native dependencies and the CI MongoDB binary.
- Disposable MongoDB 7.0.24 was tested. Confirm actual Atlas server version, feature compatibility version (FCV), driver compatibility, TLS, authentication mechanism, database roles and network access before release. Set `MONGODB_URI` with the intended database explicitly named. Never rely on a default database.
- Inject API variables before process start. Set `NODE_ENV=production`, platform `PORT` (fallback `API_PORT`, then 3001), `CORS_ORIGIN` to the exact HTTPS browser origin without trailing slash, `PASSCODE_HASH` to the intact bcrypt hash and `JWT_SECRET` to a unique random signing key. Keep secrets out of builds, client variables, logs and command arguments.
- Confirm the signing key's approved secret-manager version and generation provenance (e.g. 32 random bytes encoded as hex). The startup guard only checks trimmed length. The README placeholder can pass. In an authorized private runtime, this check emits only an exit code (zero passes the basic check).

```sh
node -e "const s=process.env.JWT_SECRET?.trim() || ''; process.exitCode=Number(process.env.NODE_ENV!=='production' || s.length<32 || /^change_me/i.test(s))"
```

Verify the same key version across instances and rollback targets. In isolation confirm a synthetic login accesses a protected route across restart and an invalid token fails. Never print tokens or key fingerprints. Coordinate rotation separately because it invalidates sessions.

Optional keepalive uses `RENDER_EXTERNAL_URL` or `APP_URL`. AI uses `LLM_PROVIDER_PRIMARY`, `LLM_PROVIDER_FALLBACK`, `GROQ_API_KEY`, `GEMINI_API_KEY`, `GROQ_MODEL_CHAT`, `GROQ_MODEL_PARSER`, `GEMINI_MODEL`, `LLM_DAILY_REQUEST_BUDGET` and `LLM_DAILY_TOKEN_BUDGET`. Keep provider keys out of rehearsals and mock AI.

## Confirm same-origin routing

Keep the installed PWA's exact scheme, host and port. Changing origin strands IndexedDB. The [client](../apps/web/src/api/client.ts) and exports use relative `/api/v1`. Vite proxies only in development. `VITE_API_URL` is unused and CORS cannot route requests. Verify which option is actually configured before proceeding.

1. **One Web Service** — build with `npm ci --include=dev && npm run build`. Start with `npm run start --workspace=apps/api`. Confirm `apps/web/dist/index.html` exists at runtime. [Express](../apps/api/src/app.ts) serves API routes first, then static assets and SPA fallback.
2. **Separate services** — use the same root build, publish `apps/web/dist` on the static service and start the API as above. Require a verified reverse proxy at the browser origin forwarding `/api/*` unchanged before any SPA rewrite. Preserve methods, bodies, query strings, response codes, Cookie and Set-Cookie. Bypass API caching. Verify forwarded protocol and client IP against Express's one trusted hop. Block if the proxy cannot support these requirements.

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
2. Privately inventory all namespaces with `db.getCollectionInfos()`. For every collection record `countDocuments({})` and complete `getIndexes()` output, including empty collections. Expect exercises, plandays, sessions, setlogs, dailylogs, measurements, settings, conversations, messages and llmusages. Include any additional collections, options and view definitions. Investigate discrepancies. The fixture's 29 indexes are a reference only.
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

- **Never use production commit `38a477f` as an automatic rollback target.** Its API startup calls `seedPlan()`, which applies `$set` by exercise slug and day key, replacing customized values and item lists. Avoid restarts, old workers and dashboard rollback. Verify that platform failure handling cannot reactivate it before attempting rollout. Pre-stage a separately reviewed immutable API and web fallback or keep rollout blocked.
- Candidate fallback `7a6f3e6` contains the insert-only startup fix from `9409996`. Verify the exact artifact calls `initializePlan()`, with no seed or migration hooks. It lacks `/ready`, so prepare its original health configuration and independent database checks. For older code, prepare and validate a separate build with the safe startup fix first.
- Rehearse candidate and fallback on disposable copies with synthetic custom exercises, reordered plan items, missing defaults and soft deletes. Start each twice. Compare existing values, IDs and timestamps after each boot. Only missing defaults should be inserted. Account for automatic purge of expired records. Never run administrative reseeding. Test mixed client versions and queue replay before allowing writes.
- After approval, keep writes paused through startup checks. Verify JSON health and readiness, API 404s, SPA deep links, cookie authentication, protected reads and plan integrity at the public origin. Exercise logging, offline reload, reconnect and export with synthetic staging data. Check old tabs and service worker updates. Require a verified backup and rollback artifact before releasing the write freeze.
- On readiness, auth, plan, routing or sync regression freeze writes and stop affected instances. Preserve queues and capture a separate incident snapshot. Restore the verified application pair and configuration on the same origin, then repeat checks before reopening. Keep the database intact for application rollback. For suspected corruption, keep writes blocked, restore separately, reconcile post-backup changes and pending operation IDs, and require explicit approval for a database cutover. If no safe fallback exists, remain offline and fix forward.
