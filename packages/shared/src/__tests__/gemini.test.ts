import { describe, it, expect } from 'vitest';
import {
  normalizeParsedSets,
  buildGeminiLogPrompt,
  type ParsedSetItem,
} from '../gemini.ts';

describe('Gemini Quick-Log Shared Utilities', () => {
  describe('normalizeParsedSets', () => {
    it('normalizes valid raw sets and defaults missing fields', () => {
      const raw: Partial<ParsedSetItem>[] = [
        { exerciseSlug: 'incline-db-press', load: 15, reps: 15, rir: 1 },
        { reps: 14, rir: 1 },
        { reps: 12, rir: 2 },
      ];

      const normalized = normalizeParsedSets(raw, 'incline-db-press');

      expect(normalized).toHaveLength(3);
      expect(normalized[0]).toEqual({
        exerciseSlug: 'incline-db-press',
        exerciseName: undefined,
        load: 15,
        loadUnit: 'perHand',
        reps: 15,
        rir: 1,
        isWarmup: false,
      });
      expect(normalized[1].exerciseSlug).toBe('incline-db-press');
      expect(normalized[1].load).toBe(15); // inherits last specified load if not provided
      expect(normalized[1].reps).toBe(14);
      expect(normalized[2].reps).toBe(12);
    });

    it('filters out invalid sets with non-positive or missing reps', () => {
      const raw: Partial<ParsedSetItem>[] = [
        { reps: 0 },
        { reps: -5 },
        { reps: Number.NaN },
        { reps: 10, load: 12.5 },
      ];

      const normalized = normalizeParsedSets(raw, 'lateral-raise');
      expect(normalized).toHaveLength(1);
      expect(normalized[0].reps).toBe(10);
      expect(normalized[0].load).toBe(12.5);
    });

    it('clamps RIR between 0 and 3', () => {
      const raw: Partial<ParsedSetItem>[] = [
        { reps: 10, rir: -1 },
        { reps: 10, rir: 5 },
        { reps: 10, rir: 2 },
      ];

      const normalized = normalizeParsedSets(raw, 'pull-up');
      expect(normalized[0].rir).toBe(0);
      expect(normalized[1].rir).toBe(3);
      expect(normalized[2].rir).toBe(2);
    });

    it('marks warmup if indicated', () => {
      const raw: Partial<ParsedSetItem>[] = [
        { reps: 10, isWarmup: true },
        { reps: 10, isWarmup: false },
      ];

      const normalized = normalizeParsedSets(raw, 'incline-db-press');
      expect(normalized[0].isWarmup).toBe(true);
      expect(normalized[1].isWarmup).toBe(false);
    });
  });

  describe('buildGeminiLogPrompt', () => {
    it('constructs prompt containing available exercises and user text', () => {
      const catalog = [
        { slug: 'incline-db-press', name: 'Incline DB Press' },
        { slug: 'pull-up', name: 'Pull-up' },
      ];

      const prompt = buildGeminiLogPrompt('incline 15kg 12, 10', catalog);

      expect(prompt).toContain('incline-db-press');
      expect(prompt).toContain('Incline DB Press');
      expect(prompt).toContain('incline 15kg 12, 10');
      expect(prompt).toContain('JSON');
    });
  });
});
