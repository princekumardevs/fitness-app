import { describe, it, expect } from 'vitest';
import {
  getTodayDateIST,
  calculatePRTimeline,
  calculateEffortShare,
  calculateLiftProgress,
  cutReview,
  hybridDays,
  hybridTraining,
  plannedTrainingWeek,
  scheduledDays,
  trainingPeriod,
  trainingWeek,
  phase,
  mealDay,
  defaultStart,
  shiftDateIST,
  type Block,
  type TrainingSelection,
} from '../index.js';
const block: Block = {
  start: defaultStart,
  bars: true,
  pike: true,
  diet: {
    kcal: 2000,
    protein: 100,
    fat: 50,
    meals: ['a', 'b', 'c', 'd', 'e', 'f'],
    notes: '',
    estimates: ['A', 'B', 'C'],
  },
};
describe('scheduled switch', () => {
  it('keeps preview days out of volume and uses the confirmed equipment throughout', () => {
    const legacy = [{ key: 'D1' }, { key: 'D6' }];
    expect(plannedTrainingWeek(null, '2026-12-13', legacy)).toEqual(legacy);
    expect(plannedTrainingWeek(null, '2026-12-20', legacy)).toEqual([{ key: 'D1' }]);
    expect(plannedTrainingWeek(null, '2026-12-21', legacy)).toEqual(
      scheduledDays(null, defaultStart),
    );
    for (const date of ['2026-12-21', '2026-12-28', '2027-01-04', '2027-03-14']) {
      const days = scheduledDays(null, date, { saturday: 'Home', consistent: true })!;
      const items = days.slice(0, 5).flatMap((d) => d.items);
      const early = date < '2027-01-04';
      expect(items.filter((i) => !i.skill).reduce((n, i) => n + i.sets, 0)).toBe(early ? 72 : 79);
      expect(items.filter((i) => i.skill).reduce((n, i) => n + i.sets, 0)).toBe(14);
      expect(days[5]!.kind).toBe(early ? 'rest' : 'training');
      const presses = days
        .flatMap((d) => d.items)
        .filter((i) => ['pike-push-up', 'seated-db-shoulder-press'].includes(i.exercise));
      expect(presses.map((i) => i.exercise)).toEqual(
        Array(early ? 1 : 2).fill('seated-db-shoulder-press'),
      );
    }
  });
  it('resolves local weeks and never restarts', () => {
    const dates = [
      '2026-12-20',
      '2026-12-21',
      '2027-01-03',
      '2027-01-04',
      '2027-01-17',
      '2027-01-18',
      '2027-03-14',
      '2027-03-15',
    ];
    expect(dates.map((d) => trainingWeek(block.start, d))).toEqual([0, 1, 2, 3, 4, 5, 12, 13]);
    expect(dates.map((d) => phase(block, d))).toEqual([
      'bulk',
      'cut',
      'cut',
      'cut',
      'cut',
      'review',
      'review',
      'review',
    ]);
    expect(hybridDays(block, dates[7]!).every((d) => !d.items.length)).toBe(true);
    expect(mealDay(block.diet, '2026-12-22').meals).toEqual(['b', 'c', 'e', 'f']);
    expect(mealDay(block.diet, '2027-01-17').meals).toEqual(['a', 'd', 'e', 'f']);
  });
  it('keeps core volume, skills and alternatives distinct', () => {
    const days = hybridDays(block, '2027-01-04');
    expect(days.map((d) => d.name)).toEqual([
      'Upper A',
      'Lower A',
      'Recovery',
      'Upper B',
      'Lower B',
      'Optional · Rest',
      'Rest',
    ]);
    const items = days.flatMap((d) => d.items);
    expect(
      [false, true].map((skill) =>
        items.filter((i) => i.skill === skill).reduce((n, i) => n + i.sets, 0),
      ),
    ).toEqual([79, 14]);
    expect(items.find((i) => i.exercise === 'assisted-pistol-squat')).toMatchObject({
      perSide: true,
      rir: '3+',
    });
    for (const [saturday, n] of [
      ['Home', 5],
      ['Park', 4],
    ] as const) {
      expect(hybridDays(block, '2027-01-18', { saturday })[5]!.items).toHaveLength(n);
      expect(
        hybridDays(block, '2027-01-03', { saturday, consistent: true })[5]!.items,
      ).toHaveLength(0);
    }
    const early = hybridDays({ ...block, bars: false, pike: false }, defaultStart, {
      cap: true,
      minimum: true,
      rdl: true,
    });
    const reduced = hybridDays(block, '2027-01-18', { easy: true })
      .slice(0, 5)
      .flatMap((d) => d.items)
      .filter((i) => !i.skill)
      .reduce((n, i) => n + i.sets, 0);
    expect(reduced).toBeGreaterThanOrEqual(40);
    expect(reduced).toBeLessThanOrEqual(47);
    expect(early[0]!.items[1]?.exercise).toBe('db-pullover');
    expect(early[0]!.items[2]).toMatchObject({ repMin: 12, repMax: 20 });
    expect(early[3]!.items[1]?.exercise).toBe('lat-focused-db-row');
    expect(early[3]!.items[4]?.exercise).toBe('seated-db-shoulder-press');
    expect(early[4]!.items[0]?.exercise).toBe('staggered-rdl');
    expect(early[1]!.items.every((i) => i.sets === 2 && i.rir === '3')).toBe(true);
  });
  it('requires three fully evidenced weeks for two low-loss comparisons', () => {
    const days = Array.from({ length: 21 }, (_, i) => ({
      date: shiftDateIST(defaultStart, i),
      weightKg: 70 - Math.floor(i / 7) * 0.1,
      calories: 2000,
      confirmedCalories: 2000,
      caloriesComplete: true,
    }));
    expect(cutReview(days, '2026-12-27').loss).toBeNull();
    expect(cutReview(days, '2027-01-04').advice).not.toContain('less');
    expect(cutReview(days, '2027-01-11').advice).toContain('100 kcal less');
    days[0]!.caloriesComplete = false;
    expect(cutReview(days, '2027-01-11').advice).not.toContain('less');
    expect(cutReview(days.slice(0, 20), '2027-01-11').loss).toBeNull();
  });
  it('tracks reps, holds, total and added estimates, and rated failure share', () => {
    expect(
      calculateLiftProgress(
        [
          {
            sessionId: 'one',
            date: '2026-12-21',
            sets: [{ load: 20, reps: 8, loadUnit: 'total' }],
          },
          {
            sessionId: 'two',
            date: '2026-12-28',
            sets: [{ load: 11, reps: 8, loadUnit: 'perHand' }],
          },
        ],
        'incline-db-press',
      ).maxLoad,
    ).toBe(11);
    const s = { sessionId: 's', date: defaultStart, sets: [{ reps: 11, load: 0 }] };
    for (const slug of ['pull-up-bw', 'sliding-leg-curl', 'lying-leg-raise'])
      expect(calculateLiftProgress([s], slug).history[0]).toMatchObject({
        topReps: 11,
        totalReps: 11,
      });
    expect(
      calculateLiftProgress([{ ...s, sets: [{ seconds: 19 }] }], 'l-sit').history[0]?.seconds,
    ).toBe(19);
    expect(
      calculateLiftProgress(
        [{ ...s, bodyweightKg: 60.3, sets: [{ reps: 2, load: 12.8 }] }],
        'weighted-pull-up',
      ).history[0],
    ).toMatchObject({ estimated1RM: 78, added1RM: 17.7 });
    expect(
      calculateEffortShare([
        ...Array.from({ length: 222 }, (_, i) => ({ rir: i < 183 ? 0 : 1 })),
        {},
      ]),
    ).toMatchObject({ rated: 222, failurePercentage: 82.4 });
  });
});

it('uses midnight IST for the same saved plan and independent nutrition schedule', () => {
  const before = getTodayDateIST(new Date('2026-12-20T18:29:59Z')),
    after = getTodayDateIST(new Date('2026-12-20T18:30:00Z'));
  expect([before, after].map((d) => [trainingWeek(block.start, d), phase(block, d)])).toEqual([
    [0, 'bulk'],
    [1, 'cut'],
  ]);
  expect(phase({ ...block, start: '2026-12-28' }, after)).toBe('cut');
});
it('records only comparable rep and hold improvements once per workout', () => {
  const rows = [12, 15, 16].map((reps, i) => ({
    sessionId: String(i),
    date: shiftDateIST(defaultStart, i),
    sets: [
      {
        exercise: 'incline-db-press',
        load: 15,
        loadUnit: i === 2 ? ('total' as const) : ('perHand' as const),
        reps,
      },
      { exercise: 'wall-handstand', seconds: reps },
      { exercise: 'wall-handstand', seconds: reps - 2 },
      { exercise: 'wall-handstand', seconds: 44, isWarmup: true },
    ],
  }));
  const events = calculatePRTimeline([...rows, rows[2]!], {});
  expect(events.filter((e) => e.type === 'rep_pr').map((e) => e.reps)).toEqual([15]);
  expect(events.filter((e) => e.type === 'duration_pr').map((e) => e.seconds)).toEqual([16, 15]);
  expect(events.every((e) => e.estimated1RM === undefined)).toBe(true);
});

it('resolves recursive previous choices back to the pre-Gym schedule', () => {
  const selection: TrainingSelection = {
    revision: 3,
    choices: [
      { from: '2026-12-18', program: 'original' },
      { from: '2027-01-04', program: 'gym' },
      { from: '2027-01-10', program: 'previous' },
    ],
  };
  const schedule = { ...hybridTraining, training: selection };
  expect(trainingPeriod(schedule, '2027-01-12').program).toBe('original');
  expect(scheduledDays(schedule, '2027-01-12')).toBeNull();

  const pending: TrainingSelection = {
    revision: 1,
    choices: [{ from: '2027-01-04', program: 'gym' }],
  };
  expect(trainingPeriod({ ...hybridTraining, training: pending }, '2027-01-03').program).toBe(
    'hybrid',
  );
  expect(
    scheduledDays({ ...hybridTraining, training: pending }, '2027-01-03')!.some(
      (d) => d.key === 'D1',
    ),
  ).toBe(true);

  const previousOnly: TrainingSelection = {
    revision: 1,
    choices: [{ from: '2027-01-10', program: 'previous' }],
  };
  expect(trainingPeriod({ ...hybridTraining, training: previousOnly }, '2027-01-12').program).toBe(
    'hybrid',
  );
});
