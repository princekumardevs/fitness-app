import { shiftDateIST, type PlanDayKey } from './date.js';
import type { IExercise, IPlanDay, IPlanItem } from './types.js';

export const gymStart = '2027-01-04';
export const gymEnd = shiftDateIST(gymStart, 83);
export const gymVersion = 1;

type Load = 'dumbbell' | 'smith' | 'machine' | 'cable' | 'total';
interface Movement extends IExercise {
  load: Load;
  perSide: boolean;
}

function movement(
  name: string,
  primaryMuscle: string,
  load: Load,
  secondaryMuscles: string[] = [],
  perSide = false,
) {
  // Zero means unknown. The actual increment comes from the confirmed station.
  return {
    name,
    primaryMuscle,
    secondaryMuscles,
    type: 'load' as const,
    increment: 0,
    load,
    perSide,
  };
}

const press = ['front delts', 'triceps'];
const row = ['rhomboids', 'biceps'];
const movements = {
  'incline-smith-press': movement('Incline Smith Press', 'chest', 'smith', press),
  'incline-db-press': movement('Incline DB Press', 'chest', 'dumbbell', press),
  'overhand-lat-pulldown': movement('Overhand Lat Pulldown', 'lats', 'machine', ['biceps']),
  'one-arm-cable-pulldown': movement('One-Arm Cable Pulldown', 'lats', 'cable', ['biceps'], true),
  'chest-supported-machine-row': movement('Chest-Supported Row', 'lats', 'machine', row),
  'chest-supported-db-row': movement('Chest-Supported DB Row', 'lats', 'dumbbell', row),
  'pec-deck-fly': movement('Pec Deck Fly', 'chest', 'machine'),
  'standing-cable-fly': movement('Standing Cable Fly', 'chest', 'cable'),
  'single-arm-cable-lateral-raise': movement(
    'Single-Arm Cable Lateral Raise',
    'side delts',
    'cable',
    [],
    true,
  ),
  'lateral-raise': movement('Lateral Raise', 'side delts', 'dumbbell'),
  'incline-db-curl': movement('Incline DB Curl', 'biceps', 'dumbbell'),
  'behind-body-cable-curl': movement('Behind-Body Cable Curl', 'biceps', 'cable'),
  'overhead-cable-extension': movement('Overhead Cable Extension', 'triceps', 'cable'),
  // One dumbbell held with both hands, matching the historical total-load convention.
  'overhead-db-triceps-extension': movement('Overhead DB Triceps Extension', 'triceps', 'total'),
  'hack-squat': movement('Hack Squat', 'quads', 'machine', ['glutes']),
  'leg-press': movement('Leg Press', 'quads', 'machine', ['glutes']),
  'smith-squat': movement('Smith Squat', 'quads', 'smith', ['glutes']),
  'leg-extension': movement('Leg Extension', 'quads', 'machine'),
  'single-leg-extension': movement('Single-Leg Extension', 'quads', 'machine', [], true),
  'seated-leg-curl': movement('Seated Leg Curl', 'hamstrings', 'machine'),
  'lying-leg-curl': movement('Lying Leg Curl', 'hamstrings', 'machine'),
  'standing-calf-raise': movement('Standing Calf Raise', 'calves', 'machine'),
  'leg-press-calf-press': movement('Calf Press on Secure Leg Press', 'calves', 'machine'),
  'kneeling-cable-crunch': movement('Kneeling Cable Crunch', 'abs', 'cable'),
  'weighted-crunch': movement('Weighted Crunch', 'abs', 'total'),
  'machine-shoulder-press': movement('Machine Shoulder Press', 'front delts', 'machine', [
    'triceps',
    'side delts',
  ]),
  'seated-db-shoulder-press': movement('Seated DB Shoulder Press', 'front delts', 'dumbbell', [
    'triceps',
    'side delts',
  ]),
  'neutral-grip-pulldown': movement('Neutral-Grip Pulldown', 'lats', 'machine', ['biceps']),
  'incline-machine-press': movement('Incline Machine Press', 'chest', 'machine', press),
  'machine-lateral-raise': movement('Machine Lateral Raise', 'side delts', 'machine'),
  'reverse-pec-deck': movement('Reverse Pec Deck', 'rear delts', 'machine', ['rhomboids']),
  'cable-rear-delt-fly': movement('Cable Rear-Delt Fly', 'rear delts', 'cable'),
  'single-arm-db-preacher-curl': movement(
    'Single-Arm DB Preacher Curl',
    'biceps',
    'dumbbell',
    [],
    true,
  ),
  'machine-preacher-curl': movement('Machine Preacher Curl', 'biceps', 'machine'),
  'cable-triceps-pushdown': movement('Cable Triceps Pushdown', 'triceps', 'cable'),
  'single-arm-cable-pushdown': movement('Single-Arm Cable Pushdown', 'triceps', 'cable', [], true),
  'chest-supported-t-bar-row': movement('Chest-Supported T-Bar Row', 'lats', 'machine', row),
  'seated-cable-row': movement('Seated Cable Row', 'lats', 'cable', row),
  'flat-machine-chest-press': movement('Flat Machine Chest Press', 'chest', 'machine', press),
  'flat-db-press': movement('Flat DB Press', 'chest', 'dumbbell', press),
  'flat-smith-press': movement('Flat Smith Press', 'chest', 'smith', press),
  'rear-delt-fly': movement('Rear Delt Fly', 'rear delts', 'dumbbell', ['rhomboids']),
  'hammer-curl': movement('Hammer Curl', 'biceps', 'dumbbell', ['forearms']),
  'rope-hammer-curl': movement('Rope Hammer Curl', 'biceps', 'cable', ['forearms']),
  'lying-ez-bar-extension': movement('Lying EZ-Bar Extension', 'triceps', 'total'),
  'smith-rdl': movement('Smith Romanian Deadlift', 'hamstrings', 'smith', ['glutes']),
  'rdl-db': movement('DB RDL', 'hamstrings', 'dumbbell', ['glutes']),
  'seated-calf-raise': movement('Seated Calf Raise', 'calves', 'machine'),
  'machine-abdominal-crunch': movement('Machine Abdominal Crunch', 'abs', 'machine'),
};

type Slug = keyof typeof movements;
export const gymExercises: Movement[] = Object.entries(movements).map(([slug, movement]) => ({
  slug,
  ...movement,
}));
const bySlug = new Map(gymExercises.map((exercise) => [exercise.slug, exercise]));
export function gymExercise(slug: string) {
  return bySlug.get(slug);
}

export function gymUnit(slug: string) {
  return gymExercise(slug)?.load === 'dumbbell' ? 'perHand' : 'total';
}

export function gymLoadLabel(slug: string) {
  switch (gymExercise(slug)?.load) {
    case 'dumbbell':
      return 'kg per hand';
    case 'smith':
      return 'kg plates total · exclude bar';
    case 'machine':
      return 'kg on stack or total plates';
    case 'cable':
      return 'kg on stack';
    default:
      return 'kg total';
  }
}

type Slot = [
  slug: Slug,
  sets: [number, number, number, number],
  min: number,
  max: number,
  rest: number,
  alternatives: Slug[],
  effort?: '2',
];
type Day = { key: PlanDayKey; name: string; focus: string; slots: Slot[] };
// Phase 11 v1. The fourth count repeats through week 12. Keep slot order stable:
// saved replacements reference the original day, slot and slug.
const days: Day[] = [
  {
    key: 'D1',
    name: 'Upper A',
    focus: 'Upper chest and back width',
    slots: [
      ['incline-smith-press', [2, 3, 3, 3], 6, 10, 180, ['incline-db-press']],
      ['overhand-lat-pulldown', [2, 2, 3, 3], 8, 12, 150, ['one-arm-cable-pulldown']],
      ['chest-supported-machine-row', [1, 2, 2, 2], 8, 12, 120, ['chest-supported-db-row']],
      ['pec-deck-fly', [1, 1, 1, 2], 10, 15, 90, ['standing-cable-fly']],
      ['single-arm-cable-lateral-raise', [2, 2, 3, 3], 12, 20, 75, ['lateral-raise']],
      ['incline-db-curl', [1, 2, 2, 2], 10, 15, 90, ['behind-body-cable-curl']],
      ['overhead-cable-extension', [1, 1, 2, 2], 10, 15, 90, ['overhead-db-triceps-extension']],
    ],
  },
  {
    key: 'D2',
    name: 'Lower A',
    focus: 'Quads and abs',
    slots: [
      ['hack-squat', [2, 2, 3, 3], 8, 12, 180, ['leg-press', 'smith-squat'], '2'],
      ['leg-extension', [1, 1, 1, 2], 12, 15, 90, ['single-leg-extension']],
      ['seated-leg-curl', [2, 2, 2, 2], 10, 15, 90, ['lying-leg-curl']],
      ['standing-calf-raise', [1, 2, 2, 2], 10, 15, 90, ['leg-press-calf-press']],
      ['kneeling-cable-crunch', [1, 1, 2, 2], 10, 15, 90, ['weighted-crunch']],
    ],
  },
  {
    key: 'D3',
    name: 'Upper B',
    focus: 'Shoulders and arms',
    slots: [
      ['machine-shoulder-press', [2, 2, 2, 2], 6, 10, 150, ['seated-db-shoulder-press']],
      ['neutral-grip-pulldown', [2, 3, 3, 3], 8, 12, 120, ['one-arm-cable-pulldown']],
      ['incline-machine-press', [1, 2, 2, 2], 8, 12, 120, ['incline-db-press']],
      [
        'machine-lateral-raise',
        [2, 2, 3, 3],
        12,
        20,
        75,
        ['single-arm-cable-lateral-raise', 'lateral-raise'],
      ],
      ['reverse-pec-deck', [1, 1, 1, 2], 12, 20, 75, ['cable-rear-delt-fly']],
      ['single-arm-db-preacher-curl', [2, 2, 2, 3], 8, 12, 90, ['machine-preacher-curl']],
      ['cable-triceps-pushdown', [2, 2, 2, 3], 10, 15, 90, ['single-arm-cable-pushdown']],
    ],
  },
  { key: 'D4', name: 'Rest', focus: '', slots: [] },
  {
    key: 'D5',
    name: 'Upper C',
    focus: 'Back thickness and chest',
    slots: [
      ['chest-supported-t-bar-row', [2, 2, 3, 3], 8, 12, 150, ['seated-cable-row']],
      ['flat-machine-chest-press', [2, 2, 3, 3], 6, 10, 180, ['flat-db-press', 'flat-smith-press']],
      ['pec-deck-fly', [1, 1, 2, 2], 10, 15, 90, ['standing-cable-fly']],
      ['single-arm-cable-lateral-raise', [2, 2, 2, 3], 12, 20, 75, ['lateral-raise']],
      ['reverse-pec-deck', [1, 1, 1, 2], 12, 20, 75, ['rear-delt-fly']],
      ['hammer-curl', [1, 2, 2, 2], 10, 15, 90, ['rope-hammer-curl']],
      ['overhead-cable-extension', [1, 1, 2, 2], 10, 15, 90, ['lying-ez-bar-extension']],
    ],
  },
  {
    key: 'D6',
    name: 'Lower B',
    focus: 'Hamstrings, glutes and abs',
    slots: [
      ['smith-rdl', [2, 2, 2, 2], 8, 12, 180, ['rdl-db'], '2'],
      ['leg-press', [2, 2, 2, 3], 10, 15, 150, ['hack-squat'], '2'],
      ['lying-leg-curl', [1, 2, 2, 2], 10, 15, 90, ['seated-leg-curl']],
      ['standing-calf-raise', [1, 2, 2, 2], 10, 15, 90, ['seated-calf-raise']],
      ['machine-abdominal-crunch', [1, 1, 2, 2], 10, 15, 90, ['kneeling-cable-crunch']],
    ],
  },
  { key: 'D7', name: 'Rest', focus: '', slots: [] },
];

export function gymFocus(key: string) {
  return days.find((d) => d.key === key)?.focus;
}

export function gymDays(week: number): IPlanDay[] {
  if (!Number.isInteger(week) || week < 1) return [];
  return days.map(({ key, name, slots }) => ({
    key,
    name: week > 12 ? 'Review training' : name,
    program: 'gym',
    version: gymVersion,
    kind: slots.length && week <= 12 ? 'training' : 'rest',
    items:
      week > 12
        ? []
        : slots.map(([exercise, sets, repMin, repMax, restSec, , effort]) => ({
            exercise,
            sets: sets[Math.min(3, week - 1)]!,
            repMin,
            repMax,
            restSec,
            perSide: movements[exercise].perSide,
            rir: ['3–4', '3', '2'][week - 1] ?? effort ?? '1–2',
          })),
  }));
}

export function gymAlternatives(day: IPlanDay, index: number): IPlanItem[] {
  if (
    day.program !== 'gym' ||
    day.version !== gymVersion ||
    day.kind !== 'training' ||
    day.sourceId
  )
    return [];
  const slot = days.find((d) => d.key === day.key)?.slots[index];
  const original = day.items[index];
  if (!slot || !original || slot[0] !== original.exercise) return [];
  return slot[5].map((exercise) => ({
    ...original,
    exercise,
    perSide: movements[exercise].perSide,
    ...(exercise === 'one-arm-cable-pulldown' ? { repMin: 10, repMax: 15 } : {}),
  }));
}
