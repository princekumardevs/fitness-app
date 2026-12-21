import { it, expect } from 'vitest';
import {
  hybridDays,
  hybridTraining,
  changeReplacement,
  mappingKey,
  performedPlan,
  replacementChoice,
  type ISession,
} from '../index.js';

function workout(key: string, reverse = false, easy = false): ISession {
  const date = easy ? '2027-01-25' : hybridTraining.start;
  const prescription = hybridDays({ ...hybridTraining, bars: !reverse, pike: reverse }, date, {
    easy,
  }).find((d) => d.key === key)!;
  return { date, planDayKey: key, prescription, status: 'in_progress' };
}
it.each([
  ['D1', 1, 'weighted-pull-up', 'db-pullover'],
  ['D4', 1, 'pull-up-bw', 'lat-focused-db-row'],
  ['D4', 4, 'seated-db-shoulder-press', 'pike-push-up'],
] as const)('uses both Hybrid variants and saved easy weeks for %s slot %i', (key, index, a, b) => {
  for (const reverse of [true, false])
    for (const easy of [true, false]) {
      const s = workout(key, reverse, easy);
      const original = reverse ? b : a,
        target = reverse ? a : b;
      const replacements = changeReplacement(s, [], 'first', { index, original, target })!;
      const swapped = { ...s, replacements };
      expect(performedPlan(swapped)?.items[index]).toEqual(
        workout(key, !reverse, easy).prescription!.items[index],
      );
      expect(s.prescription?.items[index]?.exercise).toBe(original);
      expect(replacementChoice(swapped, index, [])?.undo).toBe(true);
      const undo = { index, original, target: original, mapping: mappingKey(swapped) };
      expect(
        changeReplacement(swapped, [], 'second', { ...undo, mapping: '1:other' }),
      ).toBeUndefined();
      expect(changeReplacement(swapped, [target], 'second', undo)).toBeUndefined();
      const restored = { ...s, replacements: changeReplacement(swapped, [], 'second', undo) };
      expect(performedPlan(restored)).toEqual(s.prescription);
      expect(mappingKey(restored)).toBe('2:second');
    }
});
it('rejects duplicates, wrong days, inactive sessions, skips and extra rows', () => {
  const s = workout('D1');
  for (const exercise of ['weighted-pull-up', 'db-pullover']) {
    expect(replacementChoice(s, 1, [exercise])).toBeUndefined();
    expect(
      replacementChoice(
        { ...s, exercises: [{ exercise, status: 'skipped', skipReason: 'injury_pain' }] },
        1,
        [],
      ),
    ).toBeUndefined();
    const prescription = {
      ...s.prescription!,
      items: [...s.prescription!.items, { ...s.prescription!.items[1]!, exercise }],
    };
    expect(replacementChoice({ ...s, prescription }, 1, [])).toBeUndefined();
  }
  expect(replacementChoice({ ...s, planDayKey: 'D4' }, 1, [])).toBeUndefined();
  expect(replacementChoice({ ...s, status: 'completed' }, 1, [])).toBeUndefined();
  expect(replacementChoice({ ...s, deletedAt: 'now' }, 1, [])).toBeUndefined();
  expect(replacementChoice({ ...s, prescription: undefined }, 1, [])).toBeUndefined();
});
