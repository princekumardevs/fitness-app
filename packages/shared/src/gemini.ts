export interface ParsedSetItem {
  exerciseSlug: string;
  exerciseName?: string;
  load?: number;
  loadUnit: 'perHand' | 'total';
  reps: number;
  rir?: number;
  isWarmup?: boolean;
}

export interface ParseLogResponse {
  raw: string;
  matchedExercise?: {
    slug: string;
    name: string;
  };
  sets: ParsedSetItem[];
  warnings?: string[];
}

export interface ExerciseSummary {
  slug: string;
  name: string;
}

/**
 * Normalizes and validates raw parsed sets from Gemini output.
 * Inherits previous set's load if not specified on subsequent sets,
 * clamps RIR between 0 and 3 when supplied,
 * and discards sets without valid positive reps.
 */
export function normalizeParsedSets(
  rawSets: (Omit<Partial<ParsedSetItem>, 'load'> & { load?: number | null })[],
  defaultExerciseSlug: string = '',
): ParsedSetItem[] {
  const result: ParsedSetItem[] = [];
  let lastLoad: number | undefined = undefined;

  let previousSlug: string | undefined;
  for (const set of rawSets) {
    const slug = set.exerciseSlug || defaultExerciseSlug;
    if (slug !== previousSlug || set.load === null) lastLoad = undefined;
    previousSlug = slug;
    const reps = typeof set.reps === 'number' && !Number.isNaN(set.reps) ? Math.floor(set.reps) : 0;
    if (reps <= 0) {
      continue;
    }

    const load: number | undefined =
      typeof set.load === 'number' && !Number.isNaN(set.load) ? set.load : lastLoad;
    if (load !== undefined) {
      lastLoad = load;
    }

    const rir =
      typeof set.rir === 'number' && Number.isFinite(set.rir)
        ? Math.max(0, Math.min(3, Math.floor(set.rir)))
        : undefined;

    result.push({
      exerciseSlug: slug,
      exerciseName: set.exerciseName,
      load,
      loadUnit: set.loadUnit || 'perHand',
      reps,
      rir,
      isWarmup: Boolean(set.isWarmup),
    });
  }

  return result;
}

/**
 * Validates parsed exercise slugs against the known catalog and returns warnings for any unknown exercise.
 */
export function flagUnknownExercises(
  parsed: ParseLogResponse,
  catalog: ExerciseSummary[],
): string[] {
  const knownSlugs = new Set(catalog.map((e) => e.slug));
  const warnings = [...(parsed.warnings ?? [])];

  if (parsed.matchedExercise?.slug && !knownSlugs.has(parsed.matchedExercise.slug)) {
    warnings.push(
      `Unknown exercise slug: "${parsed.matchedExercise.slug}". Please select a valid exercise.`,
    );
  }

  for (const set of parsed.sets) {
    if (!set.exerciseSlug || !knownSlugs.has(set.exerciseSlug)) {
      const msg = `Unknown exercise in set: "${set.exerciseSlug || 'empty'}".`;
      if (!warnings.includes(msg)) {
        warnings.push(msg);
      }
    }
  }

  return warnings;
}

/**
 * Builds the structured prompt instructing Gemini to parse workout notes into JSON.
 */
export function buildGeminiLogPrompt(text: string, exerciseCatalog: ExerciseSummary[]): string {
  const catalogList = exerciseCatalog.map((e) => `- ${e.name} (slug: "${e.slug}")`).join('\n');

  return `You are an AI assistant for a workout logging PWA.
The user enters freeform workout log text, for example:
"incline 15kg 15, 14, 12 RIR 1"
"pullups 4x8"
"bulgarian split squat 12.5 10 10 10 rir 2"

Available exercises:
${catalogList}

User input text:
"${text}"

Omit unknown RIR. Do not invent sets, loads or reps.
Parse this into a valid JSON object matching this schema:
{
  "matchedExercise": {
    "slug": "<matched exercise slug or best match from catalog>",
    "name": "<exercise display name>"
  },
  "sets": [
    {
      "exerciseSlug": "<slug>",
      "load": <number or null if bodyweight>,
      "loadUnit": "perHand" or "total",
      "reps": <number>,
      "rir": <number between 0 and 3>,
      "isWarmup": <boolean>
    }
  ],
  "warnings": ["<optional warning notes if any>"]
}

Return ONLY valid JSON. No markdown backticks, no explanations.`;
}
