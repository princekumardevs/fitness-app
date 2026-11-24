import { describe, it, expect, vi, beforeEach } from 'vitest';
import { parseWorkoutTextWithGemini } from '../services/gemini.js';

const generateContentMock = vi.fn();

vi.mock('@google/genai', () => {
  return {
    GoogleGenAI: class {
      models = {
        generateContent: generateContentMock,
      };
    },
  };
});

describe('Gemini Service unit tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env['GEMINI_MODEL'];
  });

  describe('parseWorkoutTextWithGemini', () => {
    const catalog = [
      { slug: 'incline-db-press', name: 'Incline DB Press' },
      { slug: 'pull-up', name: 'Pull-up' },
    ];

    it('uses GEMINI_MODEL env var or defaults to gemini-3.8-flash', async () => {
      generateContentMock.mockResolvedValueOnce({
        text: JSON.stringify({
          matchedExercise: { slug: 'incline-db-press', name: 'Incline DB Press' },
          sets: [{ reps: 10, load: 15 }],
        }),
      });

      await parseWorkoutTextWithGemini('incline 15kg 10 reps', catalog, 'fake-key');
      expect(generateContentMock).toHaveBeenCalledWith(
        expect.objectContaining({ model: 'gemini-3.8-flash' }),
      );

      // Custom model
      process.env['GEMINI_MODEL'] = 'gemini-custom-model';
      generateContentMock.mockResolvedValueOnce({
        text: JSON.stringify({
          matchedExercise: { slug: 'incline-db-press', name: 'Incline DB Press' },
          sets: [{ reps: 10, load: 15 }],
        }),
      });

      await parseWorkoutTextWithGemini('incline 15kg 10 reps', catalog, 'fake-key');
      expect(generateContentMock).toHaveBeenCalledWith(
        expect.objectContaining({ model: 'gemini-custom-model' }),
      );
    });

    it('returns structured sets on valid strict JSON response with zod validation', async () => {
      generateContentMock.mockResolvedValueOnce({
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
      });

      const result = await parseWorkoutTextWithGemini(
        'incline 15kg 15, 12 reps',
        catalog,
        'fake-key',
      );

      expect(result.raw).toBe('incline 15kg 15, 12 reps');
      expect(result.matchedExercise?.slug).toBe('incline-db-press');
      expect(result.sets).toHaveLength(2);
      expect(result.sets[0]?.load).toBe(15);
      expect(result.sets[0]?.reps).toBe(15);
      expect(result.sets[1]?.reps).toBe(12);
      expect(result.warnings).toHaveLength(0);
    });

    it('handles empty or whitespace-only input without calling Gemini', async () => {
      const result = await parseWorkoutTextWithGemini('   ', catalog, 'fake-key');

      expect(result.sets).toHaveLength(0);
      expect(result.warnings).toContain('Input text is empty');
      expect(generateContentMock).not.toHaveBeenCalled();
    });

    it('handles missing API key gracefully without crashing', async () => {
      const result = await parseWorkoutTextWithGemini('incline 15kg', catalog, '');

      expect(result.sets).toHaveLength(0);
      expect(result.warnings).toContain('GEMINI_API_KEY is not configured on server');
      expect(generateContentMock).not.toHaveBeenCalled();
    });

    it('handles bad JSON from Gemini gracefully with clear warning', async () => {
      generateContentMock.mockResolvedValueOnce({
        text: 'This is not valid JSON at all: { raw',
      });

      const result = await parseWorkoutTextWithGemini('incline 15kg', catalog, 'fake-key');

      expect(result.sets).toHaveLength(0);
      expect(result.warnings).toContain('Failed to parse Gemini response as JSON');
    });

    it('handles schema validation failure gracefully with clear warning', async () => {
      generateContentMock.mockResolvedValueOnce({
        text: JSON.stringify({
          matchedExercise: 'not-an-object',
          sets: 'not-an-array',
        }),
      });

      const result = await parseWorkoutTextWithGemini('incline 15kg', catalog, 'fake-key');

      expect(result.sets).toHaveLength(0);
      expect(result.warnings?.[0]).toContain('Gemini response failed validation');
    });

    it('flags unknown exercise not found in catalog', async () => {
      generateContentMock.mockResolvedValueOnce({
        text: JSON.stringify({
          matchedExercise: {
            slug: 'unicycle-squat',
            name: 'Unicycle Squat',
          },
          sets: [{ reps: 10 }],
        }),
      });

      const result = await parseWorkoutTextWithGemini(
        'unicycle squat 10 reps',
        catalog,
        'fake-key',
      );

      expect(result.warnings).toContain('Exercise "Unicycle Squat" not found in catalog');
    });

    it('handles Gemini API throw without crashing', async () => {
      generateContentMock.mockRejectedValueOnce(new Error('Quota exceeded'));

      const result = await parseWorkoutTextWithGemini('incline 15kg', catalog, 'fake-key');

      expect(result.sets).toHaveLength(0);
      expect(result.warnings).toContain('Quota exceeded');
    });
  });
});
