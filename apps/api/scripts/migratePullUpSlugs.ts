/**
 * migratePullUpSlugs — production-safe migration script
 *
 * Re-keys SetLog documents that have exercise slug in
 * ['weighted-pull-up', 'pull-up', 'pull-up-bw'] to the correct variant:
 *
 *   • session.planDayKey === 'D2'  OR  set.load > 0  → 'weighted-pull-up'
 *   • session.planDayKey === 'D5'  OR  load ≤ 0 / undefined  → 'pull-up-bw'
 *   • Already at the right slug  → skip (not counted)
 *
 * Usage:
 *   # Dry run (prints counts, writes nothing)
 *   npx tsx apps/api/scripts/migratePullUpSlugs.ts --dry-run
 *
 *   # Live run
 *   npx tsx apps/api/scripts/migratePullUpSlugs.ts
 *
 * Rollback note:
 *   Before running live, take a MongoDB snapshot:
 *     mongodump --uri="$MONGO_URI" --out=./backups/pre-migration-$(date +%Y%m%dT%H%M%S)
 *   To rollback:
 *     mongorestore --uri="$MONGO_URI" --drop ./backups/pre-migration-<timestamp>
 */
import dotenv from 'dotenv';
import { connectDb, disconnectDb } from '../src/db.js';
import { migratePullUpSlugs, type MigrationResult } from '../src/services/migratePullUpSlugs.js';

export { migratePullUpSlugs, type MigrationResult };

dotenv.config();

// ─── Script entry point ───────────────────────────────────────────────────────

async function run() {
  const isDryRun = process.argv.includes('--dry-run');

  console.log(`\n[migratePullUpSlugs] Starting ${isDryRun ? 'DRY RUN' : 'LIVE'} migration...`);
  if (!isDryRun) {
    console.log(
      '[migratePullUpSlugs] ⚠️  This will write to the database. ' +
        'Ensure you have taken a mongodump snapshot first.\n',
    );
  }

  try {
    await connectDb();
    const result = await migratePullUpSlugs({ dryRun: isDryRun });

    console.log('\n[migratePullUpSlugs] ─── Results ─────────────────────────');
    console.log(`  Mode        : ${result.dryRun ? 'DRY RUN (no writes)' : 'LIVE'}`);
    console.log(`  Scanned     : ${result.scanned} sets`);
    console.log(`  → weighted-pull-up : ${result.toWeighted}`);
    console.log(`  → pull-up-bw       : ${result.toBW}`);
    console.log(`  Already correct    : ${result.skipped}`);
    console.log(`  Errors             : ${result.errors.length}`);
    if (result.errors.length > 0) {
      for (const e of result.errors) {
        console.error(`    ✗ ${e}`);
      }
    }
    console.log('\n[migratePullUpSlugs] Done.');

    if (!isDryRun && result.toWeighted + result.toBW > 0) {
      console.log(
        '\n[migratePullUpSlugs] 📌 Rollback note:\n' +
          '  To undo, restore from your pre-migration mongodump snapshot:\n' +
          '  mongorestore --uri="$MONGO_URI" --drop ./backups/pre-migration-<timestamp>',
      );
    }
  } catch (err) {
    console.error('[migratePullUpSlugs] Fatal error:', err);
    process.exit(1);
  } finally {
    await disconnectDb();
  }
}

// Run only when invoked directly (not when imported in tests)
if (
  process.argv[1]?.endsWith('migratePullUpSlugs.ts') ||
  process.argv[1]?.endsWith('migratePullUpSlugs.js')
) {
  void run();
}
