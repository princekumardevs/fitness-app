import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { Exercise } from '../models/Exercise.js';
import { parseWorkoutTextWithGemini } from '../services/gemini.js';

export const logParserRouter = Router();

const parseLogSchema = z.object({
  text: z.string().trim().min(1, 'Text is required'),
});

logParserRouter.post(
  '/log/parse',
  requireAuth,
  async (req: Request, res: Response): Promise<void> => {
    const parseResult = parseLogSchema.safeParse(req.body);
    if (!parseResult.success) {
      res.status(400).json({ error: parseResult.error.errors[0]?.message || 'Invalid input' });
      return;
    }

    try {
      const exercises = await Exercise.find({}, 'slug name').lean();
      const exerciseCatalog = exercises.map((e) => ({
        slug: e.slug,
        name: e.name,
      }));

      const parsedResponse = await parseWorkoutTextWithGemini(
        parseResult.data.text,
        exerciseCatalog,
      );

      res.status(200).json(parsedResponse);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Internal server error while parsing log';
      res.status(500).json({ error: message });
    }
  },
);
