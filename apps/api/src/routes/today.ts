import { Settings } from '../models/Settings.js';
import {
  scheduledDays,
  performedPlan,
  scheduledSession,
  trainingSchedule,
} from '@fitness-app/shared';
import { completedFilter, workingSetFilter } from '../services/workoutHistory.js';
import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { PlanDay } from '../models/PlanDay.js';
import { Session } from '../models/Session.js';
import { SetLog, type ISetLog } from '../models/SetLog.js';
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
    const [original, todaySessions, lastFinishedSession, settings] = await Promise.all([
      PlanDay.find().sort({ key: 1 }).lean(),
      Session.find({ date: dateQuery, deletedAt: { $exists: false } })
        .sort({ startedAt: -1 })
        .lean(),
      Session.findOne(completedFilter).sort({ date: -1, finishedAt: -1 }).lean(),
      Settings.findOne().select('block training').lean(),
    ]);

    // Active session details
    const ongoingSession = todaySessions.find(
      (s) => !s.finishedAt && (s.status === 'in_progress' || (!s.status && s.startedAt)),
    );
    let activeSessionWithSets = null;

    // Determine target day items to pre-compute progression suggestions
    const selected = ongoingSession ?? scheduledSession(todaySessions);
    const currentDayKey = selected?.planDayKey ?? planKey;
    const scheduled = scheduledDays(trainingSchedule(settings), dateQuery) ?? original;
    const saved =
      performedPlan(selected) ??
      (selected ? original.find((d) => d.key === currentDayKey) : undefined);
    const planDays = saved ? scheduled.map((d) => (d.key === saved.key ? saved : d)) : scheduled;
    const currentDay =
      saved ?? (ongoingSession ? original : planDays).find((d) => d.key === currentDayKey);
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

    const gym = currentDay && 'program' in currentDay && currentDay.program === 'gym';
    if (exerciseItems.length > 0 && !gym) {
      const exerciseSlugs = exerciseItems.map((item) => item.exercise);
      const exercises = await Exercise.find({ slug: { $in: exerciseSlugs } }).lean();
      const exerciseMap = new Map(exercises.map((e) => [e.slug, e]));

      // Select the latest completed session with working evidence per exercise,
      // then include its other sets for skip and progression rules.
      const latest = await SetLog.aggregate<{ _id: string; sessionId: ISetLog['sessionId'] }>([
        { $match: { exercise: { $in: exercises.map((e) => e.slug) }, ...workingSetFilter } },
        { $group: { _id: { exercise: '$exercise', sessionId: '$sessionId' } } },
        {
          $lookup: {
            from: Session.collection.name,
            localField: '_id.sessionId',
            foreignField: '_id',
            as: 'session',
          },
        },
        { $unwind: '$session' },
        {
          $replaceRoot: { newRoot: { $mergeObjects: ['$session', { exercise: '$_id.exercise' }] } },
        },
        { $match: completedFilter },
        { $sort: { date: -1, startedAt: -1 } },
        { $group: { _id: '$exercise', sessionId: { $first: '$_id' } } },
      ]);
      const sets = latest.length
        ? await SetLog.find({
            $or: latest.map((row) => ({ exercise: row._id, sessionId: row.sessionId })),
            deletedAt: { $exists: false },
          })
            .sort({ setIndex: 1 })
            .lean()
        : [];
      for (const item of exerciseItems) {
        const exDoc = exerciseMap.get(item.exercise);
        if (!exDoc) continue;
        const lastSessionSets = sets
          .filter((s) => s.exercise === item.exercise)
          .map((s) => ({
            load: s.load,
            reps: s.reps,
            rir: s.rir,
            isWarmup: s.isWarmup,
            status: s.status as SetStatus | undefined,
          }));
        const sessionHadSkips = lastSessionSets.some((s) => s.status === 'skipped');
        const suggestion = suggestNext({
          exercise: {
            slug: exDoc.slug,
            name: exDoc.name,
            type: exDoc.type,
            increment: exDoc.increment ?? 2.5,
          },
          targetSets: item.sets,
          targetRepMin: item.repMin,
          targetRepMax: item.repMax,
          lastSessionSets,
          sessionHadSkips,
        });

        suggestions[item.exercise] = suggestion;
      }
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
  } catch {
    res.status(500).json({ error: 'Could not load today’s workout' });
  }
});
