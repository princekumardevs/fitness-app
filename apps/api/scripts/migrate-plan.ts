import dotenv from 'dotenv';
import { connectDb, disconnectDb } from '../src/db.js';
import { seedPlan } from '../src/seed/seedPlan.js';
import { Exercise } from '../src/models/Exercise.js';
import { PlanDay } from '../src/models/PlanDay.js';

dotenv.config();

/**
 * Migration script to update exercises and plan days in MongoDB to match PRD section 5.
 * Safely upserts all canonical exercises and plan days without altering existing workout logs.
 * Since SetLog and Session store exercise slugs (not muscles), updating the Exercise collection
 * immediately corrects all historical and future volume analytics at read-time.
 */
async function run(): Promise<void> {
  try {
    console.log('[migrate-plan] Connecting to database...');
    await connectDb();
    console.log('[migrate-plan] Upserting exercises and plan days from seed definition...');
    await seedPlan();

    const exercises = await Exercise.find({}, 'slug name primaryMuscle').lean();
    console.log(`[migrate-plan] Successfully verified ${exercises.length} exercises:`);
    for (const ex of exercises) {
      console.log(`  - [${ex.primaryMuscle}] ${ex.slug} (${ex.name})`);
    }

    const days = await PlanDay.find({}, 'key name items').lean();
    console.log(`[migrate-plan] Successfully verified ${days.length} plan days.`);

    console.log('[migrate-plan] Migration finished successfully.');
  } catch (err) {
    console.error('[migrate-plan] Error during migration:', err);
    process.exit(1);
  } finally {
    await disconnectDb();
  }
}

run();
