import { expect, it } from 'vitest';
import {
  availableAlternative,
  equipmentAdvice,
  normalizeLoads,
  warmupSteps,
  type EquipmentProfile,
  type PriorWork,
} from '../equipment.js';
import { hybridDays } from '../hybrid.js';
import type { ISetLog } from '../types.js';

const home: EquipmentProfile = {
  perHand: [2.5, 5, 5.6, 10, 12.5, 15, 17],
  total: [5, 10, 15, 30],
  added: [5, 10, 11, 32],
  bench: true,
  pullUpBar: true,
  parallelBars: false,
};
const item = hybridDays({ start: '2026-12-21', bars: true, pike: false }, '2026-12-21')[0]!
  .items[2]!;
function prior(patch: Partial<ISetLog> = {}): PriorWork {
  return {
    sessionDate: '2026-12-21',
    completeForProgression: true,
    increment: 2.5,
    sets: [1, 2, 3].map((setIndex) => ({
      setIndex,
      clientId: String(setIndex),
      sessionId: 'previous',
      updatedAt: '',
      exercise: item.exercise,
      isWarmup: false,
      load: 10,
      loadUnit: 'perHand',
      reps: 15,
      rir: 2,
      ...patch,
    })),
  };
}

it('normalizes irregular ladders, preserves empty lists and rejects bad values', () => {
  expect(normalizeLoads([10, 5.6, 2.5, 5.6])).toEqual([2.5, 5.6, 10]);
  expect(normalizeLoads([])).toEqual([]);
  for (const value of [0, -1, NaN, Infinity, 201]) expect(() => normalizeLoads([value])).toThrow();
});
it('filters equipment alternatives and avoids inventing units for custom exercises', () => {
  const park = { ...home, bench: false, perHand: [], added: [] };
  expect(availableAlternative('incline-db-press', park)).toBe(false);
  expect(availableAlternative('weighted-pull-up', park)).toBe(false);
  expect(availableAlternative('pull-up-bw', park)).toBe(true);
  expect(availableAlternative('pull-up-bw', { ...home, pullUpBar: false })).toBe(false);
  expect(availableAlternative('lat-pulldown', home)).toBe(false);
  expect(availableAlternative('hammer-curl', home)).toBe(true);
  expect(
    equipmentAdvice({ ...item, exercise: 'custom' }, false, home, prior({ exercise: 'custom' }), [])
      ?.load,
  ).toBeUndefined();
});
it.each([true, false])(
  'keeps program readiness, caps and unit boundaries (Hybrid: %s)',
  (hybrid) => {
    const suggest = (history: PriorWork, profile = home) =>
      equipmentAdvice(item, hybrid, profile, history, []);
    expect(suggest(prior())?.message).toContain('12.5 kg per hand × 8 reps');
    expect(suggest(prior({ load: 5 }))?.load).toBe(5.6);
    expect(suggest(prior({ load: 12.5 }))?.message).toContain(hybrid ? '× 12 reps' : '× 8 reps');
    expect(suggest(prior({ load: 15, reps: 20 }))?.message).toContain('pause');
    expect(suggest(prior(), { ...home, perHand: [10] })?.load).toBe(10);
    expect(suggest(prior(), { ...home, perHand: [] })?.load).toBeUndefined();
    expect(suggest(prior(), { ...home, bench: false })?.load).toBeUndefined();
    expect(suggest(prior({ loadUnit: 'total' }))?.load).toBeUndefined();
    expect(suggest(prior({ rir: undefined }))?.load).toBe(10);
    expect(suggest(prior({ reps: 14 }))?.load).toBe(10);
    expect(suggest({ ...prior(), completeForProgression: undefined })?.load).toBe(10);
    const history = prior();
    history.sets.push({ ...history.sets[0]!, isWarmup: true, load: 5, rir: undefined });
    expect(suggest(history)?.load).toBe(12.5);
    history.sets[1]!.loadUnit = 'total';
    expect(suggest(history)?.load).toBeUndefined();
    history.sets[1]!.loadUnit = 'perHand';
    history.sets[1]!.status = 'skipped';
    expect(suggest(history)?.load).toBeUndefined();
  },
);
it('respects Hybrid effort, legacy increment settings and an already chosen load', () => {
  expect(equipmentAdvice(item, true, home, prior({ rir: 0 }), [])?.load).toBe(10);
  expect(equipmentAdvice(item, false, home, prior({ rir: 0 }), [])?.load).toBe(12.5);
  expect(equipmentAdvice(item, false, home, { ...prior(), increment: 0 }, [])?.load).toBe(10);
  expect(equipmentAdvice(item, true, home, prior(), prior({ load: 5 }).sets)?.load).toBe(5);
});
it('separates added and total loads and respects the Hybrid 30 kg limit', () => {
  function advice(exercise: string, load = 10) {
    return equipmentAdvice(
      { ...item, exercise },
      true,
      home,
      prior({ exercise, load, loadUnit: 'total' }),
      [],
    );
  }
  expect(advice('weighted-pull-up')?.message).toContain('11 kg added');
  expect(advice('weighted-pull-up', 11)?.load).toBe(11);
  expect(advice('db-hip-thrust')?.message).toContain('15 kg total');
  expect(advice('db-hip-thrust', 15)?.load).toBe(30);
  expect(advice('pull-up-bw')).toBeUndefined();
});
it('rounds compound steps to distinct lighter loads, never creates a skill or unknown warm-up', () => {
  const advice = { load: 15, unit: 'perHand', message: '' } as const;
  expect(warmupSteps(item.exercise, home, advice)?.steps).toEqual([
    { load: 5, reps: 8 },
    { load: 10, reps: 5 },
  ]);
  expect(warmupSteps('staggered-rdl', { ...home, perHand: [5.6, 15] }, advice)?.steps).toEqual([
    { load: 5.6, reps: 8 },
  ]);
  expect(
    warmupSteps('heel-elevated-goblet-squat', home, { ...advice, unit: 'total' })?.lighter,
  ).toEqual([5, 10]);
  expect(warmupSteps('wall-handstand', home, advice)).toBeUndefined();
  expect(warmupSteps('hammer-curl', home, advice)).toBeUndefined();
  expect(warmupSteps(item.exercise, home)).toBeUndefined();
  expect(warmupSteps(item.exercise, home, { ...advice, load: 2.5 })).toBeUndefined();
});
