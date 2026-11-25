import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { PlanDay } from '../models/PlanDay.js';
import { Session } from '../models/Session.js';
import { SetLog } from '../models/SetLog.js';
import { Exercise } from '../models/Exercise.js';
import {
  suggestNext,
  getTodayDateIST,
  getDayKeyFromDate,
  type ProgressionSuggestion,
  type SetStatus,
} from '@fitness-app/shared';
import { computeLastSetsByExercise } from '../services/sessionHelper.js';

export const todayRouter = Router();

// GET /today?date=YYYY-MM-DD
// High-performance consolidated endpoint: fetches plan, today's sessions, active session, and progression suggestions in a single round-trip
todayRouter.get('/today', requireAuth, async (req, res) => {
  try {
    const dateQuery = typeof req.query['date'] === 'string' ? req.query['date'] : getTodayDateIST();
    const planKey = getDayKeyFromDate(dateQuery);

    // Parallel fetch: plan days, today's active sessions, and latest finished session
    const [planDays, todaySessions, lastFinishedSession] = await Promise.all([
      PlanDay.find().sort({ key: 1 }).lean(),
      Session.find({ date: dateQuery, deletedAt: { $exists: false } })
        .sort({ startedAt: -1 })
        .lean(),
      Session.findOne({
        finishedAt: { $exists: true, $ne: null },
        deletedAt: { $exists: false },
      })
        .sort({ date: -1, finishedAt: -1 })
        .lean(),
    ]);

    // Active session details
    const ongoingSession = todaySessions.find((s) => !s.finishedAt);
    let activeSessionWithSets = null;

    // Determine target day items to pre-compute progression suggestions
    const currentDayKey = ongoingSession?.planDayKey ?? planKey;
    const currentDay = planDays.find((d) => d.key === currentDayKey);
    const exerciseItems = currentDay?.items ?? [];

    if (ongoingSession) {
      const sets = await SetLog.find({
        sessionId: ongoingSession._id,
        deletedAt: { $exists: false },
      })
        .sort({ exercise: 1, setIndex: 1 })
        .lean();
      const planSlugs = exerciseItems.map((i) => i.exercise);
      const setSlugs = sets.map((s) => s.exercise);
      const allSlugs = Array.from(new Set([...planSlugs, ...setSlugs]));
      const lastSetsByExercise = await computeLastSetsByExercise(ongoingSession._id, allSlugs);
      activeSessionWithSets = {
        ...ongoingSession,
        sets,
        lastSetsByExercise,
      };
    }

    const suggestions: Record<string, ProgressionSuggestion> = {};

    if (exerciseItems.length > 0) {
      const exerciseSlugs = exerciseItems.map((item) => item.exercise);
      const exercises = await Exercise.find({ slug: { $in: exerciseSlugs } }).lean();
      const exerciseMap = new Map(exercises.map((e) => [e.slug, e]));

      await Promise.all(
        exerciseItems.map(async (item) => {
          const exDoc = exerciseMap.get(item.exercise);
          if (!exDoc) return;

          const candidateSessionIds = await SetLog.distinct('sessionId', {
            exercise: item.exercise,
            deletedAt: { $exists: false },
            isWarmup: false,
            status: { $ne: 'skipped' },
          });

          const sessionQuery: Record<string, unknown> = {
            _id: {
              $in: candidateSessionIds,
              ...(ongoingSession ? { $ne: ongoingSession._id } : {}),
            },
            deletedAt: { $exists: false },
            status: { $ne: 'skipped' },
          };

          const latestSession = await Session.findOne(sessionQuery)
            .sort({ date: -1, startedAt: -1 })
            .lean();

          let lastSessionSets: Array<{
            load?: number;
            reps?: number;
            rir?: number;
            isWarmup?: boolean;
            status?: SetStatus;
          }> = [];
          let sessionHadSkips = false;

          if (latestSession) {
            const allSets = await SetLog.find({
              sessionId: latestSession._id,
              exercise: item.exercise,
              deletedAt: { $exists: false },
            })
              .sort({ setIndex: 1 })
              .lean();

            lastSessionSets = allSets.map((s) => ({
              load: s.load,
              reps: s.reps,
              rir: s.rir,
              isWarmup: s.isWarmup,
              status: s.status as SetStatus | undefined,
            }));
            sessionHadSkips = allSets.some((s) => s.status === 'skipped');
          }

          const suggestion = suggestNext({
            exercise: {
              slug: exDoc.slug,
              name: exDoc.name,
              type: exDoc.type,
              increment: exDoc.increment || 2.5,
            },
            targetSets: item.sets,
            targetRepMin: item.repMin,
            targetRepMax: item.repMax,
            lastSessionSets,
            sessionHadSkips,
          });

          suggestions[item.exercise] = suggestion;
        }),
      );
    }

    res.status(200).json({
      date: dateQuery,
      planKey: currentDayKey,
      planDays,
      todaySessions,
      lastFinishedSession,
      activeSession: activeSessionWithSets,
      suggestions,
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});
