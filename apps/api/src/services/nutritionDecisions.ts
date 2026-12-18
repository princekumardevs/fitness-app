import { createHash } from 'node:crypto';
import { type ClientSession } from 'mongoose';
import {
  phase,
  evaluateNutrition,
  getTodayDateIST,
  getWeekRange,
  shiftDateIST,
  type NutritionChoice,
  type NutritionDecision,
  type NutritionGoal,
  type NutritionReview,
} from '@fitness-app/shared';
import { mongoose } from '../db.js';
import { DailyLog } from '../models/DailyLog.js';
import { Settings } from '../models/Settings.js';
import { transactionOptions } from './nutritionTransaction.js';

const algorithm = 'lean-bulk-v1';
const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

interface RecordEntry extends NutritionDecision {
  _id: string;
  goal: NutritionGoal;
  result?: NutritionReview['result'];
  days?: NutritionReview['days'];
  evidenceKey?: string;
  nextGoal?: NutritionGoal;
  sources?: (string | null)[][];
}
function history() {
  return mongoose.connection.db!.collection<RecordEntry>('nutritiondecisions');
}

export async function recordManualChange(
  previous: NutritionGoal,
  next: NutritionGoal,
  decidedAt: string,
  session: ClientSession,
) {
  const revision = hash(['manual', previous.revision, next.revision, next.config]);
  await history().insertOne(
    {
      _id: revision,
      revision,
      version: 1,
      algorithm: 'manual',
      reason: 'manual',
      outcome: 'manual',
      goal: previous,
      nextGoal: next,
      previousKcal: previous.config!.acceptedKcal,
      proposedKcal: next.config!.acceptedKcal,
      decidedAt,
      ...(previous.enabled && previous.effectiveDate
        ? {
            previousSince: previous.effectiveDate,
            previousProteinPerKg: previous.config!.macros.proteinPerKg,
          }
        : {}),
    },
    { session },
  );
}

export class StaleReview extends Error {}

async function calculate(goal: NutritionGoal | undefined, now: Date, session: ClientSession) {
  if (goal?.version !== 1 || !goal.enabled || !goal.config) throw new StaleReview();
  const today = getTodayDateIST(now);
  const lastAdjustmentAt = goal.lastAdjustmentAt ? new Date(goal.lastAdjustmentAt) : undefined;
  const end = lastAdjustmentAt ? today : getWeekRange(today).weekStart;
  const from = shiftDateIST(end, lastAdjustmentAt ? -14 : -21);
  const to = shiftDateIST(end, -1);
  if (goal.resetDate && from <= goal.resetDate) throw new StaleReview();
  const logs = await DailyLog.find({ date: { $gte: from, $lte: to } })
    .sort({ date: 1 })
    .session(session)
    .lean();
  const days = logs.map((d) => ({
    date: d.date,
    weightKg: d.weightKg ?? null,
    calories: d.calories ?? null,
    caloriesComplete:
      d.calories != null && d.caloriesComplete === true && d.calories === d.confirmedCalories,
  }));
  const evidenceKey = hash([
    algorithm,
    from,
    to,
    goal.revision,
    goal.config,
    goal.lastAdjustmentAt,
    goal.resetDate,
    days,
  ]);
  const sources = logs.map((d) => [
    String(d._id),
    d.weightRevision ?? null,
    d.calorieRevision ?? null,
    d.confirmationAt?.toISOString() ?? null,
  ]);
  const revision = hash([today, evidenceKey, sources]);
  const result = evaluateNutrition({
    ...goal.config,
    days,
    lastAdjustmentAt,
    now,
    revision,
    sync: 'clear',
  });
  const review: NutritionReview = {
    goalRevision: goal.revision,
    from,
    to,
    days,
    result,
    dismissed: Boolean(
      await history().findOne(
        { outcome: 'dismissed', evidenceKey },
        { session, projection: { _id: 1 } },
      ),
    ),
  };
  return { review, evidenceKey, sources };
}

export async function reviewNutrition() {
  return mongoose.connection.transaction(async (session) => {
    const settings = await Settings.findOne().session(session).lean();
    if (phase(settings?.block, getTodayDateIST()) !== 'bulk') throw new StaleReview();
    return (await calculate(settings?.nutrition, new Date(), session)).review;
  }, transactionOptions);
}

function summary({
  previousSince,
  previousProteinPerKg,
  _id,
  version,
  algorithm,
  previousKcal,
  proposedKcal,
  decidedAt,
  outcome,
  reason,
}: RecordEntry): NutritionDecision {
  return {
    revision: _id,
    ...(previousSince ? { previousSince, previousProteinPerKg } : {}),
    version,
    algorithm,
    previousKcal,
    proposedKcal,
    decidedAt,
    outcome,
    reason,
  };
}
export async function listDecisions() {
  const rows = await history()
    .find(
      {},
      {
        projection: { days: 0, result: 0, goal: 0, sources: 0 },
        readConcern: { level: 'majority' },
      },
    )
    .sort({ decidedAt: -1 })
    .toArray();
  return rows.map(summary);
}

export async function decideNutrition(input: NutritionChoice) {
  return mongoose.connection.transaction(async (session) => {
    if (
      phase((await Settings.findOne().session(session).lean())?.block, getTodayDateIST()) !== 'bulk'
    )
      throw new StaleReview();
    const prior = await history().findOne({ _id: input.revision }, { session });
    if (prior) {
      if (prior.outcome !== input.outcome || prior.proposedKcal !== input.proposedKcal)
        throw new StaleReview();
      return summary(prior);
    }
    // Contending decisions, config changes and daily writes conflict on this document.
    const settings = await Settings.findOneAndUpdate(
      {},
      { $inc: { __v: 1 } },
      { session, timestamps: false, returnDocument: 'after' },
    ).lean();
    if (!settings) throw new StaleReview();
    const goal = settings.nutrition;
    if (!goal?.config) throw new StaleReview();
    const now = new Date();
    const { review, evidenceKey, sources } = await calculate(goal, now, session);
    const { result, days, dismissed } = review;
    if (
      dismissed ||
      !result.deltaKcal ||
      result.proposedKcal !== input.proposedKcal ||
      result.evidence.snapshot.revision !== input.revision
    )
      throw new StaleReview();

    const decidedAt = now.toISOString();
    if (input.outcome === 'accepted') {
      const next: NutritionGoal = {
        version: 1,
        enabled: true,
        revision: goal.revision + 1,
        config: { ...goal.config, acceptedKcal: result.proposedKcal },
        lastAdjustmentAt: decidedAt,
        effectiveDate: getTodayDateIST(now),
      };
      const saved = await Settings.updateOne(
        { _id: settings._id, 'nutrition.revision': goal.revision },
        { $set: { nutrition: next } },
        { session },
      );
      if (!saved.matchedCount) throw new StaleReview();
    }
    const entry: RecordEntry = {
      sources,
      ...(goal.effectiveDate
        ? {
            previousSince: goal.effectiveDate,
            previousProteinPerKg: goal.config.macros.proteinPerKg,
          }
        : {}),
      _id: input.revision,
      revision: input.revision,
      version: 1,
      algorithm,
      decidedAt,
      outcome: input.outcome,
      previousKcal: goal.config.acceptedKcal,
      proposedKcal: result.proposedKcal,
      reason: result.reason,
      goal,
      days,
      result,
      evidenceKey,
    };
    await history().insertOne(entry, { session });
    return summary(entry);
  }, transactionOptions);
}
