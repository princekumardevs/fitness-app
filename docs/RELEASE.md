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

- Pre-stage a compatible immutable API and web fallback. Local `main` at `38a477f` calls `seedPlan()` with overwriting updates. **Never boot it against customized data**, including automatic fallback, old workers or a dashboard rollback. Historical dependency checkpoints are not release targets. Verify the currently running fallback before any rollout. If unsafe, block rollout until a separately reviewed safe build is available.
- Candidate fallback `7a6f3e6` contains the insert-only startup fix from `9409996`. Verify the exact artifact calls `initializePlan()`, with no seed or migration hooks. It lacks `/ready`, so prepare its original health configuration and independent database checks. For older code, prepare and validate a separate build with the safe startup fix first.
- Rehearse candidate and fallback on disposable copies with synthetic custom exercises, reordered plan items, missing defaults and soft deletes. Start each twice. Compare existing values, IDs and timestamps after each boot. Only missing defaults should be inserted. Account for automatic purge of expired records. Never run administrative reseeding. Test mixed client versions and queue replay before allowing writes.
- After approval, keep writes paused through startup checks. Verify JSON health and readiness, API 404s, SPA deep links, cookie authentication, protected reads and plan integrity at the public origin. Exercise logging, offline reload, reconnect and export with synthetic staging data. Check old tabs and service worker updates. Require a verified backup and rollback artifact before releasing the write freeze.
- On readiness, auth, plan, routing or sync regression freeze writes and stop affected instances. Preserve queues and capture a separate incident snapshot. Restore the verified application pair and configuration on the same origin, then repeat checks before reopening. Keep the database intact for application rollback. For suspected corruption, keep writes blocked, restore separately, reconcile post-backup changes and pending operation IDs, and require explicit approval for a database cutover. If no safe fallback exists, remain offline and fix forward.
