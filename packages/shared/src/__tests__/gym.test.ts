import { expect, it } from 'vitest';
import {
  changeReplacement,
  getDayKeyFromDate,
  getTodayDateIST,
  gymAdvice,
  gymAlternatives,
  gymDays,
  gymEnd,
  gymExercise,
  gymExercises,
  gymIntro,
  gymStart,
  loadLabel,
  mappingKey,
  performedPlan,
  plannedTrainingWeek,
  scheduledDays,
  shiftDateIST,
  trainingPeriod,
  trainingSchedule,
  type ISession,
  type ISetLog,
  type TrainingSchedule,
  isHardSet,
} from '../index.js';

const schedule: TrainingSchedule = trainingSchedule({
  training: { revision: 1, choices: [{ from: gymStart, program: 'gym' }] },
});
// Independent transcription of each row: exercise, four set counts, reps,
// rest, week-four effort and alternatives (slash-separated).
const matrix = [
  `incline-smith-press 2333 6-10 180 1–2 incline-db-press
overhand-lat-pulldown 2233 8-12 150 1–2 one-arm-cable-pulldown
chest-supported-machine-row 1222 8-12 120 1–2 chest-supported-db-row
pec-deck-fly 1112 10-15 90 1–2 standing-cable-fly
single-arm-cable-lateral-raise 2233 12-20 75 1–2 lateral-raise
incline-db-curl 1222 10-15 90 1–2 behind-body-cable-curl
overhead-cable-extension 1122 10-15 90 1–2 overhead-db-triceps-extension`,
  `hack-squat 2233 8-12 180 2 leg-press/smith-squat
leg-extension 1112 12-15 90 1–2 single-leg-extension
seated-leg-curl 2222 10-15 90 1–2 lying-leg-curl
standing-calf-raise 1222 10-15 90 1–2 leg-press-calf-press
kneeling-cable-crunch 1122 10-15 90 1–2 weighted-crunch`,
  `machine-shoulder-press 2222 6-10 150 1–2 seated-db-shoulder-press
neutral-grip-pulldown 2333 8-12 120 1–2 one-arm-cable-pulldown
incline-machine-press 1222 8-12 120 1–2 incline-db-press
machine-lateral-raise 2233 12-20 75 1–2 single-arm-cable-lateral-raise/lateral-raise
reverse-pec-deck 1112 12-20 75 1–2 cable-rear-delt-fly
single-arm-db-preacher-curl 2223 8-12 90 1–2 machine-preacher-curl
cable-triceps-pushdown 2223 10-15 90 1–2 single-arm-cable-pushdown`,
  '',
  `chest-supported-t-bar-row 2233 8-12 150 1–2 seated-cable-row
flat-machine-chest-press 2233 6-10 180 1–2 flat-db-press/flat-smith-press
pec-deck-fly 1122 10-15 90 1–2 standing-cable-fly
single-arm-cable-lateral-raise 2223 12-20 75 1–2 lateral-raise
reverse-pec-deck 1112 12-20 75 1–2 rear-delt-fly
hammer-curl 1222 10-15 90 1–2 rope-hammer-curl
overhead-cable-extension 1122 10-15 90 1–2 lying-ez-bar-extension`,
  `smith-rdl 2222 8-12 180 2 rdl-db
leg-press 2223 10-15 150 2 hack-squat
lying-leg-curl 1222 10-15 90 1–2 seated-leg-curl
standing-calf-raise 1222 10-15 90 1–2 seated-calf-raise
machine-abdominal-crunch 1122 10-15 90 1–2 kneeling-cable-crunch`,
  '',
];
const perSide = [
  'single-arm-cable-lateral-raise',
  'single-arm-db-preacher-curl',
  'one-arm-cable-pulldown',
  'single-leg-extension',
  'single-arm-cable-pushdown',
];

it('matches all 84 IST dates, each ordered prescription and every alternative', () => {
  const sessions: string[] = [];
  const weekly: number[] = [];
  const seen = new Set<string>();
  for (let n = 0; n < 84; n++) {
    const date = shiftDateIST('2027-01-04', n);
    const week = Math.floor(n / 7);
    const days = scheduledDays(schedule, date, {
      easy: true,
      one: true,
      cap: true,
      saturday: 'Rest',
      minimum: true,
    })!;
    expect(days).toEqual(plannedTrainingWeek(schedule, date, []));
    const day = days[n % 7]!;
    const rows = matrix[n % 7]!.split('\n').filter(Boolean);
    expect(day).toMatchObject({
      key: getDayKeyFromDate(date),
      version: 1,
      program: 'gym',
      kind: rows.length ? 'training' : 'rest',
    });
    expect(day.items).toHaveLength(rows.length);
    if (rows.length) sessions.push(date);
    const work = day.items.reduce((s, i) => s + i.sets, 0);
    weekly[week] = (weekly[week] ?? 0) + work;
    rows.forEach((row, index) => {
      const [slug, sets, reps, rest, rir, alts] = row.split(' ');
      const item = day.items[index]!;
      seen.add(item.exercise);
      expect(item).toEqual({
        exercise: slug,
        sets: Number(sets![Math.min(week, 3)]),
        repMin: Number(reps!.split('-')[0]),
        repMax: Number(reps!.split('-')[1]),
        restSec: Number(rest),
        rir: ['3–4', '3', '2'][week] ?? rir,
        perSide: perSide.includes(slug!),
      });
      const swaps = gymAlternatives(day, index);
      expect(swaps.map((a) => a.exercise)).toEqual(alts!.split('/'));
      for (const target of swaps) {
        seen.add(target.exercise);
        expect(target).toEqual({
          ...item,
          exercise: target.exercise,
          perSide: perSide.includes(target.exercise),
          ...(target.exercise === 'one-arm-cable-pulldown' ? { repMin: 10, repMax: 15 } : {}),
        });
        const session: ISession = {
          date,
          planDayKey: day.key,
          status: 'in_progress',
          prescription: day,
        };
        const input = { index, original: item.exercise, target: target.exercise };
        const replacements = changeReplacement(session, [], 'a', input)!;
        const swapped = { ...session, replacements };
        expect(performedPlan(swapped)?.items[index]).toEqual(target);
        expect(changeReplacement(session, [target.exercise], 'a', input)).toBeUndefined();
        const undo = changeReplacement(swapped, [], 'b', {
          ...input,
          target: item.exercise,
          mapping: mappingKey(swapped),
        });
        expect(undo?.revision).toBe(2);
        expect(performedPlan({ ...session, replacements: undo })).toEqual(day);
      }
    });
  }
  expect(seen).toEqual(new Set(gymExercises.map((e) => e.slug)));
  expect(gymEnd).toBe('2027-03-28');
  expect(sessions).toHaveLength(60);
  expect(84 - sessions.length).toBe(24);
  expect(sessions.filter((d) => d <= '2027-03-03')).toHaveLength(43);
  expect(weekly).toEqual([46, 55, 66, ...Array(9).fill(74)]);
  expect(weekly.reduce((s, n) => s + n)).toBe(833);
});

it('describes only scheduled Gym introduction sets, including a late start', () => {
  for (const [i, expected] of [
    '46 working sets planned at RIR 3–4',
    '55 working sets planned at RIR 3.',
    '66 working sets planned at RIR 2.',
  ].entries()) {
    const intro = gymIntro(shiftDateIST(gymStart, i * 7), gymDays(i + 1));
    expect(intro).toContain(expected);
    expect(intro?.includes('Zero hard sets')).toBe(i < 2);
  }
  expect(gymIntro(gymStart, gymDays(1).slice(1))).toContain('36 working sets');
  expect(gymIntro(gymStart, [])).toBeUndefined();
  expect(gymIntro('2027-01-25', gymDays(4))).toBeUndefined();
});

it('counts the 74 full-volume sets once by primary slot, including paired work', () => {
  const totals: Record<string, number> = {};
  let upper = 0;
  let legs = 0;
  for (const day of gymDays(4)) {
    for (const { exercise, sets } of day.items) {
      const muscle = gymExercise(exercise)!.primaryMuscle;
      totals[muscle] = (totals[muscle] ?? 0) + sets;
      if (day.name.startsWith('Upper')) upper += sets;
      else if (muscle !== 'abs') legs += sets;
    }
  }
  expect(upper).toBe(52);
  expect(legs).toBe(18);
  expect(totals).toEqual({
    chest: 12,
    lats: 11,
    'side delts': 9,
    'rear delts': 4,
    'front delts': 2,
    biceps: 7,
    triceps: 7,
    quads: 8,
    hamstrings: 6,
    calves: 4,
    abs: 4,
  });
});

it('uses IST midnight, keeps prior weeks and never restarts or stops on the membership date', () => {
  const before = getTodayDateIST(new Date('2027-01-03T18:29:59.999Z'));
  const start = getTodayDateIST(new Date('2027-01-03T18:30:00.000Z'));
  expect(before).toBe('2027-01-03');
  expect(scheduledDays(schedule, before)).toEqual(scheduledDays(null, before));
  expect(scheduledDays(null, start)?.[0]?.program).toBe('hybrid');
  expect(scheduledDays(schedule, start)).toEqual(gymDays(1));
  expect(trainingPeriod(schedule, '2027-03-04').week).toBe(9);
  expect(
    scheduledDays(schedule, '2027-03-29')?.every(
      (d) => d.kind === 'rest' && d.name === 'Review training',
    ),
  ).toBe(true);
  const switched: TrainingSchedule = {
    ...schedule,
    training: {
      revision: 2,
      choices: [...schedule.training!.choices, { from: '2027-01-07', program: 'previous' }],
    },
  };
  expect(plannedTrainingWeek(switched, '2027-01-06', []).map((d) => d.program)).toEqual([
    'gym',
    'gym',
    'gym',
    'hybrid',
    'hybrid',
    'hybrid',
    'hybrid',
  ]);
});

it('labels historical loads using the recorded unit, including shared and unknown units', () => {
  expect(loadLabel('incline-db-press', '')).toBe('kg (unit unknown)');
  expect(loadLabel('incline-db-press', 'total')).toBe('kg total');
  expect(loadLabel('incline-db-press', 'perHand')).toBe('kg per hand');
  expect(loadLabel('incline-smith-press', 'total')).toBe('kg plates total · exclude bar');
  expect(loadLabel('standing-cable-fly', 'total')).toBe('kg on stack');
});

it('requires comparable completed sets, confirmed increments and actual effort without a home cap', () => {
  const item = gymDays(1)[0]!.items[5]!;
  const set: ISetLog = {
    sessionId: 'x',
    exercise: item.exercise,
    load: 20,
    loadUnit: 'perHand',
    reps: 15,
    setIndex: 1,
    rir: 3,
    isWarmup: false,
    clientId: 'a',
    updatedAt: '',
  };
  const prior = { sessionDate: gymStart, target: item, completeForProgression: true, sets: [set] };
  const advise = (patch: Partial<ISetLog>) =>
    gymAdvice(item, { increment: 1.25 }, { ...prior, sets: [{ ...set, ...patch }] }, []);
  expect(isHardSet(set)).toBe(false);
  expect(advise({}).message).toContain('21.25 kg per hand');
  expect(advise({}).load).toBe(20);
  for (const change of [
    { rir: undefined },
    { rir: 2 },
    { reps: 14 },
    { loadUnit: 'total' as const },
    { isWarmup: true },
    { exercise: 'other' },
  ])
    expect(advise(change).message).not.toContain('Try');
  expect(gymAdvice(item, undefined, prior, []).message).toContain('manually');
  expect(gymAdvice(item, undefined, undefined, []).load).toBeUndefined();
  expect(
    gymAdvice(item, { increment: 1.25 }, { ...prior, completeForProgression: false }, []).message,
  ).not.toContain('Try');
});
