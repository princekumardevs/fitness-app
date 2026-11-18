import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import {
  buildGeminiLogPrompt,
  normalizeParsedSets,
  buildWeeklyReviewPrompt,
  generateWeeklyReviewSummary,
  type ParseLogResponse,
  type ExerciseSummary,
  type WeeklyReviewMetrics,
} from '@fitness-app/shared';

const geminiLogResponseSchema = z.object({
  matchedExercise: z
    .object({
      slug: z.string().optional(),
      name: z.string().optional(),
    })
    .optional(),
  sets: z
    .array(
      z.object({
        exerciseSlug: z.string().optional(),
        exerciseName: z.string().optional(),
        load: z.number().nullable().optional(),
        loadUnit: z.enum(['perHand', 'total']).optional(),
        reps: z.number().optional(),
        rir: z.number().optional(),
        isWarmup: z.boolean().optional(),
      }),
    )
    .optional(),
  warnings: z.array(z.string()).optional(),
});

export async function parseWorkoutTextWithGemini(
  text: string,
  exercises: ExerciseSummary[],
  apiKey: string = process.env['GEMINI_API_KEY'] || '',
): Promise<ParseLogResponse> {
  if (!text || !text.trim()) {
    return {
      raw: text,
      sets: [],
      warnings: ['Input text is empty'],
    };
  }

  if (!apiKey) {
    return {
      raw: text,
      sets: [],
      warnings: ['GEMINI_API_KEY is not configured on server'],
    };
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const prompt = buildGeminiLogPrompt(text, exercises);
    const model = process.env['GEMINI_MODEL'] || 'gemini-3.8-flash';

    const response = await ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
      },
    });

    const responseText = response.text || '';
    if (!responseText) {
      return {
        raw: text,
        sets: [],
        warnings: ['Empty response received from Gemini'],
      };
    }

    const cleaned = responseText
      .replace(/```(?:json)?/gi, '')
      .replace(/```/g, '')
      .trim();

    let parsedRaw: unknown;
    try {
      parsedRaw = JSON.parse(cleaned);
    } catch {
      return {
        raw: text,
        sets: [],
        warnings: ['Failed to parse Gemini response as JSON'],
      };
    }

    const zodResult = geminiLogResponseSchema.safeParse(parsedRaw);
    if (!zodResult.success) {
      return {
        raw: text,
        sets: [],
        warnings: ['Gemini response failed validation: ' + zodResult.error.message],
      };
    }

    const parsed = zodResult.data;
    const warnings = [...(parsed.warnings || [])];
    const matchedExercise = parsed.matchedExercise?.slug
      ? {
          slug: parsed.matchedExercise.slug,
          name: parsed.matchedExercise.name || parsed.matchedExercise.slug,
        }
      : undefined;
    const defaultSlug = matchedExercise?.slug || '';

    if (defaultSlug && exercises.length > 0) {
      const isKnown = exercises.some((e) => e.slug === defaultSlug);
      if (!isKnown) {
        warnings.push(`Exercise "${matchedExercise?.name || defaultSlug}" not found in catalog`);
      }
    }

    const setsInput = (parsed.sets || []).map((s) => ({
      ...s,
      load: s.load ?? undefined,
    }));
    const normalizedSets = normalizeParsedSets(setsInput, defaultSlug);

    return {
      raw: text,
      matchedExercise,
      sets: normalizedSets,
      warnings,
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to parse workout text with Gemini';
    return {
      raw: text,
      sets: [],
      warnings: [message],
    };
  }
}

export async function generateWeeklyReviewPhrasing(
  metrics: WeeklyReviewMetrics,
  apiKey: string = process.env['GEMINI_API_KEY'] || '',
): Promise<{ summary: string; aiGenerated: boolean }> {
  if (!apiKey) {
    return {
      summary: generateWeeklyReviewSummary(metrics),
      aiGenerated: false,
    };
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const prompt = buildWeeklyReviewPrompt(metrics);
    const model = process.env['GEMINI_MODEL'] || 'gemini-3.8-flash';

    const response = await ai.models.generateContent({
      model,
      contents: prompt,
    });

    const responseText = response.text?.trim() || '';
    if (!responseText) {
      return {
        summary: generateWeeklyReviewSummary(metrics),
        aiGenerated: false,
      };
    }

    return {
      summary: responseText,
      aiGenerated: true,
    };
  } catch {
    return {
      summary: generateWeeklyReviewSummary(metrics),
      aiGenerated: false,
    };
  }
}
