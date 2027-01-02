import { Router, Request, Response } from 'express';
import { gymExercise } from '@fitness-app/shared';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { apiValidation } from '../validation.js';
import { requireAuth } from '../middleware/auth.js';
import { Exercise } from '../models/Exercise.js';
import { parseWorkoutTextWithGemini } from '../services/gemini.js';

export const logParserRouter = Router();

/**
 * Rate limiter for the AI log-parser endpoint.
 * Allows 20 requests per 10-minute window per IP.
 * Skipped in test environments to keep integration tests unaffected.
 */
const logParserLimiter = rateLimit({
  windowMs: 10 * 60 * 1000, // 10 minutes
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many parse requests — please wait before trying again.' },
  skip: () => process.env['NODE_ENV'] === 'test',
});

const parseLogSchema = z.object({
  text: z.string().trim().min(1, 'Text is required'),
  gymSlugs: z
    .array(z.string().refine((s) => !!gymExercise(s)))
    .min(1)
    .max(7)
    .optional(),
});

logParserRouter.post(
  '/log/parse',
  requireAuth,
  logParserLimiter,
  async (req: Request, res: Response): Promise<void> => {
    const parseResult = parseLogSchema.safeParse(req.body, apiValidation);
    if (!parseResult.success) {
      res.status(400).json({ error: parseResult.error.issues[0]?.message || 'Invalid input' });
      return;
    }

    try {
      const { gymSlugs } = parseResult.data;
      const exercises = await Exercise.find(
        gymSlugs ? { slug: { $in: gymSlugs } } : {},
        'slug name',
      ).lean();
      const exerciseCatalog = exercises.map((e) => ({
        slug: e.slug,
        name: e.name,
      }));

      const parsedResponse = await parseWorkoutTextWithGemini(
        parseResult.data.text,
        exerciseCatalog,
        !!gymSlugs,
      );

      res.status(200).json(parsedResponse);
    } catch {
      res.status(500).json({ error: 'Unable to parse this workout. Try again.' });
    }
  },
);
