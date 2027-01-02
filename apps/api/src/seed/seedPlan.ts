import { gymExercises, type IExercise } from '@fitness-app/shared';
import { Exercise } from '../models/Exercise.js';
import { Settings } from '../models/Settings.js';
import { PlanDay, type IPlanDay } from '../models/PlanDay.js';

// ─── Exercises ────────────────────────────────────────────────────────────────

const EXERCISES = [
  // Push A / B
  {
    slug: 'incline-db-press',
    name: 'Incline DB Press',
    primaryMuscle: 'chest',
    secondaryMuscles: ['front delts', 'triceps'],
    type: 'load' as const,
    increment: 2.5,
  },
  {
    slug: 'lateral-raise',
    name: 'Lateral Raise',
    primaryMuscle: 'side delts',
    secondaryMuscles: [],
    type: 'load' as const,
    increment: 2.5,
  },
  {
    slug: 'seated-db-shoulder-press',
    name: 'Seated DB Shoulder Press',
    primaryMuscle: 'front delts',
    secondaryMuscles: ['triceps', 'side delts'],
    type: 'load' as const,
    increment: 2.5,
  },
  {
    slug: 'db-fly',
    name: 'DB Fly',
    primaryMuscle: 'chest',
    secondaryMuscles: ['front delts'],
    type: 'load' as const,
    increment: 2.5,
  },
  {
    slug: 'overhead-db-triceps-extension',
    name: 'Overhead DB Triceps Extension',
    primaryMuscle: 'triceps',
    secondaryMuscles: [],
    type: 'load' as const,
    increment: 2.5,
  },
  {
    slug: 'single-arm-overhead-extension',
    name: 'Single-Arm Overhead Extension',
    primaryMuscle: 'triceps',
    secondaryMuscles: [],
    type: 'load' as const,
    increment: 2.5,
  },
  {
    slug: 'low-incline-db-press',
    name: 'Low-Incline DB Press',
    primaryMuscle: 'chest',
    secondaryMuscles: ['front delts', 'triceps'],
    type: 'load' as const,
    increment: 2.5,
  },
  {
    slug: 'deficit-push-up',
    name: 'Deficit Push-Up',
    primaryMuscle: 'chest',
    secondaryMuscles: ['front delts', 'triceps'],
    type: 'bodyweight' as const,
    increment: 0,
  },
  {
    slug: 'db-skullcrusher',
    name: 'DB Skullcrusher',
    primaryMuscle: 'triceps',
    secondaryMuscles: [],
    type: 'load' as const,
    increment: 2.5,
  },
  // Pull A / B
  {
    slug: 'weighted-pull-up',
    name: 'Weighted Pull-Up',
    primaryMuscle: 'lats',
    secondaryMuscles: ['biceps', 'rear delts'],
    type: 'load' as const,
    increment: 2.5,
    notes: 'Load is total added weight (backpack)',
  },
  {
    slug: 'one-arm-db-row',
    name: 'One-Arm DB Row',
    primaryMuscle: 'lats',
    secondaryMuscles: ['rear delts', 'biceps'],
    type: 'load' as const,
    increment: 2.5,
  },
  {
    slug: 'db-pullover',
    name: 'DB Pullover',
    primaryMuscle: 'lats',
    secondaryMuscles: ['chest'],
    type: 'load' as const,
    increment: 2.5,
  },
  {
    slug: 'rear-delt-raise',
    name: 'Rear Delt Raise',
    primaryMuscle: 'rear delts',
    secondaryMuscles: [],
    type: 'load' as const,
    increment: 2.5,
  },
  {
    slug: 'incline-style-db-curl',
    name: 'Incline-Style DB Curl',
    primaryMuscle: 'biceps',
    secondaryMuscles: [],
    type: 'load' as const,
    increment: 2.5,
  },
  {
    slug: 'hammer-curl',
    name: 'Hammer Curl',
    primaryMuscle: 'biceps',
    secondaryMuscles: ['forearms'],
    type: 'load' as const,
    increment: 2.5,
  },
  {
    slug: 'pull-up-bw',
    name: 'Pull-Up (Bodyweight)',
    primaryMuscle: 'lats',
    secondaryMuscles: ['biceps', 'rear delts'],
    type: 'bodyweight' as const,
    increment: 2.5,
    notes: 'Progress by reps then add load',
  },
  {
    slug: 'two-arm-bent-over-db-row',
    name: 'Two-Arm Bent-Over DB Row',
    primaryMuscle: 'lats',
    secondaryMuscles: ['rear delts', 'biceps'],
    type: 'load' as const,
    increment: 2.5,
  },
  {
    slug: 'paused-single-arm-row',
    name: 'Paused Single-Arm Row',
    primaryMuscle: 'lats',
    secondaryMuscles: ['rear delts', 'biceps'],
    type: 'load' as const,
    increment: 2.5,
  },
  {
    slug: 'rear-delt-fly',
    name: 'Rear Delt Fly',
    primaryMuscle: 'rear delts',
    secondaryMuscles: [],
    type: 'load' as const,
    increment: 2.5,
  },
  {
    slug: 'db-shrug',
    name: 'DB Shrug',
    primaryMuscle: 'traps',
    secondaryMuscles: [],
    type: 'load' as const,
    increment: 2.5,
  },
  {
    slug: 'standing-db-curl',
    name: 'Standing DB Curl',
    primaryMuscle: 'biceps',
    secondaryMuscles: [],
    type: 'load' as const,
    increment: 2.5,
  },
  {
    slug: 'reverse-curl',
    name: 'Reverse Curl',
    primaryMuscle: 'forearms',
    secondaryMuscles: ['biceps'],
    type: 'load' as const,
    increment: 2.5,
  },
  // Legs A / B
  {
    slug: 'bulgarian-split-squat',
    name: 'Bulgarian Split Squat',
    primaryMuscle: 'quads',
    secondaryMuscles: ['glutes', 'hamstrings'],
    type: 'load' as const,
    increment: 2.5,
  },
  {
    slug: 'heel-elevated-goblet-squat',
    name: 'Heel-Elevated Goblet Squat',
    primaryMuscle: 'quads',
    secondaryMuscles: ['glutes'],
    type: 'load' as const,
    increment: 2.5,
  },
  {
    slug: 'sissy-squat',
    name: 'Sissy Squat',
    primaryMuscle: 'quads',
    secondaryMuscles: [],
    type: 'bodyweight' as const,
    increment: 2.5,
    notes: 'Can add load via backpack',
  },
  {
    slug: 'single-leg-calf-raise',
    name: 'Single-Leg Calf Raise',
    primaryMuscle: 'calves',
    secondaryMuscles: [],
    type: 'bodyweight' as const,
    increment: 2.5,
    notes: 'Can add load via dumbbell',
  },
  {
    slug: 'lying-leg-raise',
    name: 'Lying Leg Raise',
    primaryMuscle: 'abs',
    secondaryMuscles: [],
    type: 'bodyweight' as const,
    increment: 0,
  },
  {
    slug: 'weighted-crunch',
    name: 'Weighted Crunch',
    primaryMuscle: 'abs',
    secondaryMuscles: [],
    type: 'load' as const,
    increment: 2.5,
  },
  {
    slug: 'staggered-rdl',
    name: 'Staggered / Single-Leg DB Romanian Deadlift',
    primaryMuscle: 'hamstrings',
    secondaryMuscles: ['glutes'],
    type: 'load' as const,
    increment: 2.5,
  },
  {
    slug: 'sliding-leg-curl',
    name: 'Sliding Leg Curl',
    primaryMuscle: 'hamstrings',
    secondaryMuscles: ['glutes'],
    type: 'bodyweight' as const,
    increment: 0,
  },
  {
    slug: 'db-hip-thrust',
    name: 'DB Hip Thrust (Backpack + Dumbbell)',
    primaryMuscle: 'glutes',
    secondaryMuscles: ['hamstrings'],
    type: 'load' as const,
    increment: 2.5,
  },
];

// ─── Plan days ────────────────────────────────────────────────────────────────

const PLAN_DAYS: IPlanDay[] = [
  {
    key: 'D1',
    name: 'Push A',
    kind: 'training' as const,
    items: [
      { exercise: 'incline-db-press', sets: 4, repMin: 12, repMax: 20, restSec: 150 },
      { exercise: 'lateral-raise', sets: 4, repMin: 12, repMax: 20, restSec: 75 },
      { exercise: 'seated-db-shoulder-press', sets: 2, repMin: 8, repMax: 12, restSec: 120 },
      { exercise: 'db-fly', sets: 3, repMin: 12, repMax: 15, restSec: 90 },
      { exercise: 'overhead-db-triceps-extension', sets: 3, repMin: 10, repMax: 15, restSec: 90 },
      { exercise: 'single-arm-overhead-extension', sets: 2, repMin: 12, repMax: 15, restSec: 75 },
    ],
  },
  {
    key: 'D2',
    name: 'Pull A',
    kind: 'training' as const,
    items: [
      { exercise: 'weighted-pull-up', sets: 4, repMin: 4, repMax: 6, restSec: 180 },
      { exercise: 'one-arm-db-row', sets: 3, repMin: 12, repMax: 20, restSec: 120 },
      { exercise: 'db-pullover', sets: 3, repMin: 12, repMax: 15, restSec: 90 },
      { exercise: 'rear-delt-raise', sets: 4, repMin: 15, repMax: 25, restSec: 75 },
      { exercise: 'incline-style-db-curl', sets: 3, repMin: 10, repMax: 15, restSec: 90 },
      { exercise: 'hammer-curl', sets: 2, repMin: 10, repMax: 15, restSec: 75 },
    ],
  },
  {
    key: 'D3',
    name: 'Legs A',
    kind: 'training' as const,
    items: [
      { exercise: 'bulgarian-split-squat', sets: 3, repMin: 8, repMax: 12, restSec: 150 },
      { exercise: 'heel-elevated-goblet-squat', sets: 3, repMin: 12, repMax: 20, restSec: 120 },
      { exercise: 'sissy-squat', sets: 2, repMin: 8, repMax: 15, restSec: 90 },
      { exercise: 'single-leg-calf-raise', sets: 4, repMin: 12, repMax: 20, restSec: 75 },
      { exercise: 'lying-leg-raise', sets: 3, repMin: 10, repMax: 20, restSec: 60 },
      { exercise: 'weighted-crunch', sets: 3, repMin: 12, repMax: 20, restSec: 60 },
    ],
  },
  {
    key: 'D4',
    name: 'Push B',
    kind: 'training' as const,
    items: [
      { exercise: 'low-incline-db-press', sets: 4, repMin: 12, repMax: 20, restSec: 150 },
      { exercise: 'lateral-raise', sets: 4, repMin: 15, repMax: 25, restSec: 75 },
      { exercise: 'seated-db-shoulder-press', sets: 2, repMin: 10, repMax: 15, restSec: 120 },
      { exercise: 'deficit-push-up', sets: 2, repMin: 1, repMax: 999, restSec: 120 },
      { exercise: 'db-skullcrusher', sets: 2, repMin: 10, repMax: 15, restSec: 90 },
      { exercise: 'single-arm-overhead-extension', sets: 2, repMin: 12, repMax: 15, restSec: 75 },
    ],
  },
  {
    key: 'D5',
    name: 'Pull B',
    kind: 'training' as const,
    items: [
      { exercise: 'pull-up-bw', sets: 4, repMin: 6, repMax: 10, restSec: 150 },
      { exercise: 'two-arm-bent-over-db-row', sets: 4, repMin: 8, repMax: 15, restSec: 150 },
      { exercise: 'paused-single-arm-row', sets: 2, repMin: 12, repMax: 20, restSec: 90 },
      { exercise: 'rear-delt-fly', sets: 4, repMin: 15, repMax: 25, restSec: 75 },
      { exercise: 'db-shrug', sets: 3, repMin: 12, repMax: 20, restSec: 75 },
      { exercise: 'standing-db-curl', sets: 3, repMin: 8, repMax: 12, restSec: 90 },
      { exercise: 'reverse-curl', sets: 2, repMin: 10, repMax: 15, restSec: 75 },
    ],
  },
  {
    key: 'D6',
    name: 'Legs B',
    kind: 'training' as const,
    items: [
      { exercise: 'staggered-rdl', sets: 3, repMin: 8, repMax: 12, restSec: 150 },
      { exercise: 'sliding-leg-curl', sets: 4, repMin: 8, repMax: 15, restSec: 90 },
      { exercise: 'db-hip-thrust', sets: 3, repMin: 12, repMax: 20, restSec: 120 },
      { exercise: 'single-leg-calf-raise', sets: 4, repMin: 12, repMax: 20, restSec: 75 },
      { exercise: 'weighted-crunch', sets: 3, repMin: 12, repMax: 20, restSec: 60 },
      { exercise: 'lying-leg-raise', sets: 2, repMin: 10, repMax: 20, restSec: 60 },
    ],
  },
  {
    key: 'D7',
    name: 'Rest',
    kind: 'rest' as const,
    items: [],
  },
];

// ─── Seed function ─────────────────────────────────────────────────────────────

/** Explicit administrative reseed. Overwrites matching exercises and plan days. */
export async function seedPlan(): Promise<void> {
  // Upsert all exercises
  for (const ex of EXERCISES) {
    await Exercise.updateOne({ slug: ex.slug }, { $set: ex }, { upsert: true });
  }

  // Upsert all plan days
  for (const day of PLAN_DAYS) {
    await PlanDay.updateOne({ key: day.key }, { $set: day }, { upsert: true });
  }

  console.log('[seed] Plan and exercises seeded.');
}

async function addMissingExercises(exercises: IExercise[]) {
  await Exercise.init();
  const slugs = new Set(await Exercise.distinct('slug'));
  // The reads avoid unnecessary writes. A concurrent insert must also leave updatedAt
  // untouched, so supply both timestamps only on insert instead of using Mongoose's $set.
  const now = new Date();
  const timestamps = { createdAt: now, updatedAt: now };
  const options = { upsert: true, timestamps: false };
  for (const { slug, ...exercise } of exercises) {
    if (slugs.has(slug)) continue;
    await Exercise.updateOne({ slug }, { $setOnInsert: { ...exercise, ...timestamps } }, options);
  }
}

// Only add Gym stations after an explicit selection. Keep every original slug
// and customized increment, even when also used in the Gym block.
export async function initializeGymExercises() {
  await addMissingExercises(
    gymExercises.map(({ slug, name, primaryMuscle, secondaryMuscles, type, increment }) => ({
      slug,
      name,
      primaryMuscle,
      secondaryMuscles,
      type,
      increment,
    })),
  );
}

/** Startup fills missing records only. An existing day owns its entire item list. */
export async function initializePlan(): Promise<void> {
  await Promise.all([addMissingExercises(EXERCISES), PlanDay.init()]);
  if (await Settings.exists({ 'training.choices.program': 'gym' })) await initializeGymExercises();
  const keys = await PlanDay.distinct('key');
  const now = new Date();
  const timestamps = { createdAt: now, updatedAt: now };
  const options = { upsert: true, timestamps: false };
  for (const { key, ...day } of PLAN_DAYS) {
    if (keys.includes(key)) continue;
    await PlanDay.updateOne({ key }, { $setOnInsert: { ...day, ...timestamps } }, options);
  }
}
