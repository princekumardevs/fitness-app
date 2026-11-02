import { describe, it, expect, vi } from 'vitest';
import { parseWorkoutTextWithGemini } from '../services/gemini.js';

// Mock @google/genai GoogleGenAI client
vi.mock('@google/genai', () => {
  return {
    GoogleGenAI: class {
      models = {
        generateContent: vi.fn(async () => {
          return {
            text: JSON.stringify({
              matchedExercise: {
                slug: 'incline-db-press',
                name: 'Incline DB Press',
              },
              sets: [
                {
                  exerciseSlug: 'incline-db-press',
                  load: 15,
                  loadUnit: 'perHand',
                  reps: 15,
                  rir: 1,
                  isWarmup: false,
                },
                {
                  exerciseSlug: 'incline-db-press',
                  load: 15,
                  loadUnit: 'perHand',
                  reps: 12,
                  rir: 2,
                  isWarmup: false,
                },
              ],
              warnings: [],
            }),
          };
        }),
      };
    },
  };
});

describe('Gemini Service unit test (parseWorkoutTextWithGemini)', () => {
  it('calls Gemini and returns parsed structured JSON response', async () => {
    const exercises = [
      { slug: 'incline-db-press', name: 'Incline DB Press' },
      { slug: 'pull-up', name: 'Pull-up' },
    ];

    const result = await parseWorkoutTextWithGemini(
      'incline 15kg 15, 12 reps',
      exercises,
      'fake-key',
    );

    expect(result.raw).toBe('incline 15kg 15, 12 reps');
    expect(result.matchedExercise?.slug).toBe('incline-db-press');
    expect(result.sets).toHaveLength(2);
    expect(result.sets[0]?.load).toBe(15);
    expect(result.sets[0]?.reps).toBe(15);
    expect(result.sets[1]?.reps).toBe(12);
  });

  it('handles missing API key gracefully without crashing', async () => {
    const result = await parseWorkoutTextWithGemini(
      'incline 15kg',
      [],
      '',
    );

    expect(result.sets).toHaveLength(0);
    expect(result.warnings).toContain('GEMINI_API_KEY is not configured on server');
  });
});
