import dotenv from 'dotenv';
import { connectDb, disconnectDb } from '../src/db.js';
import { seedPlan } from '../src/seed/seedPlan.js';

dotenv.config();

async function run(): Promise<void> {
  try {
    console.log('[seed] Connecting to database...');
    await connectDb();
    console.log('[seed] Seeding plan and exercises...');
    await seedPlan();
    console.log('[seed] Seeding completed successfully!');
  } catch (err) {
    console.error('[seed] Error while seeding:', err);
    process.exit(1);
  } finally {
    await disconnectDb();
  }
}

run();
