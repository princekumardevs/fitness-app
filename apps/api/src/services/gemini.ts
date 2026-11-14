import { GoogleGenAI } from '@google/genai';
import {
  buildGeminiLogPrompt,
  normalizeParsedSets,
  buildWeeklyReviewPrompt,
  generateWeeklyReviewSummary,
  type ParseLogResponse,
  type ExerciseSummary,
  type WeeklyReviewMetrics,
} from '@fitness-app/shared';

export async function parseWorkoutTextWithGemini(
  text: string,
  exercises: ExerciseSummary[],
  apiKey: string = process.env['GEMINI_API_KEY'] || '',
): Promise<ParseLogResponse> {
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

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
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
    const parsed = JSON.parse(cleaned);

    const matchedExercise = parsed.matchedExercise || undefined;
    const defaultSlug = matchedExercise?.slug || '';
    const normalizedSets = normalizeParsedSets(parsed.sets || [], defaultSlug);

    return {
      raw: text,
      matchedExercise,
      sets: normalizedSets,
      warnings: parsed.warnings || [],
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

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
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
