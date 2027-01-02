/**
 * Gemini Service (now LLM Service) unit tests.
 * Tests the parseWorkoutTextWithGemini function which now uses LlmService.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { parseWorkoutTextWithGemini } from '../services/gemini.js';

// Mock the LLM service layer — no SDK or network calls
const jsonOutputMock = vi.fn();

vi.mock('../services/llm/index.js', () => ({
  getLlmService: () => ({ jsonOutput: jsonOutputMock }),
  resetLlmService: vi.fn(),
  setLlmService: vi.fn(),
}));

// Also mock llmUsage to avoid Mongoose in unit tests
vi.mock('../services/llmUsage.js', () => ({
  recordLlmUsage: vi.fn().mockResolvedValue(undefined),
  getTodayUsage: vi.fn().mockResolvedValue({ warning: null }),
  LlmUsage: {},
}));

describe('LLM Service — parseWorkoutTextWithGemini', () => {
  const catalog = [
    { slug: 'incline-db-press', name: 'Incline DB Press' },
    { slug: 'pull-up', name: 'Pull-up' },
    { slug: 'leg-press', name: 'Leg Press' },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    // Set at least one provider key so the function doesn't short-circuit
    process.env['GROQ_API_KEY'] = 'test-groq-key';
    delete process.env['GEMINI_API_KEY'];
  });

  it('rejects incomplete sets atomically and preserves unknown effort and explicit bodyweight', async () => {
    jsonOutputMock.mockResolvedValueOnce('{"sets":[{"reps":10},{}]}');
    expect((await parseWorkoutTextWithGemini('log', catalog)).sets).toEqual([]);
    jsonOutputMock.mockResolvedValueOnce('{"sets":[{"reps":10,"load":5},{"reps":8,"load":null}]}');
    const result = await parseWorkoutTextWithGemini('log', catalog);
    expect(result.sets[1]?.load).toBeUndefined();
    expect(result.sets[1]?.rir).toBeUndefined();
  });
  it('returns structured sets on valid JSON response', async () => {
    jsonOutputMock.mockResolvedValueOnce(
      JSON.stringify({
        matchedExercise: { slug: 'incline-db-press', name: 'Incline DB Press' },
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
    );

    const result = await parseWorkoutTextWithGemini('incline 15kg 15, 12 reps', catalog);

    expect(result.raw).toBe('incline 15kg 15, 12 reps');
    expect(result.matchedExercise?.slug).toBe('incline-db-press');
    expect(result.sets).toHaveLength(2);
    expect(result.sets[0]?.load).toBe(15);
    expect(result.sets[0]?.reps).toBe(15);
    expect(result.sets[1]?.reps).toBe(12);
    expect(result.warnings).toHaveLength(0);
  });

  it('accepts nullable AI loads and rejects numeric strings without partial sets', async () => {
    const set = { exerciseSlug: 'incline-db-press', load: null, reps: 10 };
    jsonOutputMock.mockResolvedValueOnce(JSON.stringify({ sets: [set] }));
    const valid = await parseWorkoutTextWithGemini('incline 10 reps', catalog);
    expect(valid.sets[0]?.reps).toBe(10);
    expect(valid.sets[0]?.load).toBeUndefined();
    jsonOutputMock.mockResolvedValueOnce(JSON.stringify({ sets: [set, { reps: '10' }] }));
    const invalid = await parseWorkoutTextWithGemini('incline twice', catalog);
    expect(invalid.sets).toEqual([]);
    expect(invalid.warnings?.[0]).toContain('AI response failed validation');
  });

  it('normalizes Gym load units and clamps Gym effort to 0–5', async () => {
    jsonOutputMock.mockResolvedValueOnce(
      JSON.stringify({
        matchedExercise: { slug: 'incline-db-press', name: 'Incline DB Press' },
        sets: [
          { exerciseSlug: 'incline-db-press', load: 22.5, loadUnit: 'total', reps: 10, rir: 4 },
          { exerciseSlug: 'leg-press', load: 35, loadUnit: 'perHand', reps: 8, rir: 5 },
        ],
        warnings: [],
      }),
    );

    const result = await parseWorkoutTextWithGemini(
      'incline press 22.5 10, leg press 35 8 RIR 4/5',
      catalog,
      true,
    );

    expect(result.sets).toHaveLength(2);
    expect(result.sets[0]?.loadUnit).toBe('perHand');
    expect(result.sets[1]?.loadUnit).toBe('total');
    expect(result.sets[0]?.rir).toBe(4);
    expect(result.sets[1]?.rir).toBe(5);
  });

  it('rejects a whole Gym entry if a parsed set is outside the performed routine', async () => {
    jsonOutputMock.mockResolvedValueOnce(
      JSON.stringify({
        sets: [
          { exerciseSlug: 'incline-db-press', load: 22.5, reps: 10 },
          { exerciseSlug: 'smith-rdl', load: 40, reps: 10 },
        ],
      }),
    );
    const result = await parseWorkoutTextWithGemini('two exercises', catalog, true);
    expect(result.sets).toEqual([]);
    expect(result.warnings).toContain('Exercise does not match this Gym workout.');
  });

  it('handles empty or whitespace-only input without calling the LLM', async () => {
    const result = await parseWorkoutTextWithGemini('   ', catalog);

    expect(result.sets).toHaveLength(0);
    expect(result.warnings).toContain('Input text is empty');
    expect(jsonOutputMock).not.toHaveBeenCalled();
  });

  it('handles missing API key gracefully without crashing', async () => {
    delete process.env['GROQ_API_KEY'];
    delete process.env['GEMINI_API_KEY'];

    const result = await parseWorkoutTextWithGemini('incline 15kg', catalog);

    expect(result.sets).toHaveLength(0);
    expect(result.warnings).toContain('AI parser is not configured on server (no API key set)');
    expect(jsonOutputMock).not.toHaveBeenCalled();
  });

  it('handles bad JSON from provider gracefully with clear warning', async () => {
    jsonOutputMock.mockResolvedValueOnce('This is not valid JSON at all: { raw');

    const result = await parseWorkoutTextWithGemini('incline 15kg', catalog);

    expect(result.sets).toHaveLength(0);
    expect(result.warnings).toContain('Failed to parse AI response as JSON');
  });

  it('handles schema validation failure gracefully with clear warning', async () => {
    jsonOutputMock.mockResolvedValueOnce(
      JSON.stringify({ matchedExercise: 'not-an-object', sets: 'not-an-array' }),
    );

    const result = await parseWorkoutTextWithGemini('incline 15kg', catalog);

    expect(result.sets).toHaveLength(0);
    expect(result.warnings).toEqual(['AI response failed validation']);
  });

  it('flags unknown exercise not found in catalog', async () => {
    jsonOutputMock.mockResolvedValueOnce(
      JSON.stringify({
        matchedExercise: { slug: 'unicycle-squat', name: 'Unicycle Squat' },
        sets: [{ reps: 10 }],
      }),
    );

    const result = await parseWorkoutTextWithGemini('unicycle squat 10 reps', catalog);

    expect(result.warnings).toContain('Exercise "Unicycle Squat" not found in catalog');
  });

  it('handles LLM service throw without crashing', async () => {
    jsonOutputMock.mockRejectedValueOnce(new Error('AI usage limit reached'));

    const result = await parseWorkoutTextWithGemini('incline 15kg', catalog);

    expect(result.sets).toHaveLength(0);
    expect(result.warnings).toContain('AI usage limit reached');
  });

  it('handles markdown-wrapped JSON by stripping fences', async () => {
    jsonOutputMock.mockResolvedValueOnce(
      '```json\n' +
        JSON.stringify({
          matchedExercise: { slug: 'pull-up', name: 'Pull-up' },
          sets: [{ reps: 8 }],
          warnings: [],
        }) +
        '\n```',
    );

    const result = await parseWorkoutTextWithGemini('pullups 8 reps', catalog);

    expect(result.matchedExercise?.slug).toBe('pull-up');
    expect(result.sets).toHaveLength(1);
  });
});
