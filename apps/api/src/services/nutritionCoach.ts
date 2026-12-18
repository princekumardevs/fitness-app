import { phase, cutReview, defaultStart, cutEnd } from '@fitness-app/shared';
import { DailyLog } from '../models/DailyLog.js';
import { Settings } from '../models/Settings.js';
import { listDecisions, reviewNutrition, StaleReview } from './nutritionDecisions.js';
import { supportsDecisions } from './nutritionTransaction.js';
import { nutritionContext } from './nutritionContext.js';
import { getTodayDateIST, type NutritionResult } from '@fitness-app/shared';

const explanations: Record<NutritionResult['reason'], string> = {
  below_range: 'Mean and median weight gain agree below the configured range.',
  above_range: 'Mean and median weight gain agree above the configured range.',
  within_range: 'The comparisons agree within the gain range.',
  conflicting_trends: 'The weight comparisons disagree.',
  insufficient_weights: 'Each week needs four valid weigh-ins.',
  insufficient_calories: 'Each week needs five confirmed calorie days.',
  off_target: 'Weekly intake is outside the permitted target tolerance.',
  outlier: 'A flagged weigh-in needs review.',
  cooldown: 'The last adjustment needs fourteen full observation days.',
  infeasible_macros: 'The macro budget does not fit.',
  outside_bounds: 'The target would exceed the configured calorie bounds.',
  invalid_bounds: 'Check the goal bounds.',
  invalid_date: 'Check the logged dates.',
  duplicate_date: 'Duplicate logs need review.',
  stale: 'Refresh the review.',
  sync_unresolved: 'Resolve sync first.',
};

export async function nutritionFacts() {
  const settings = await Settings.findOne().lean();
  const block = settings?.block;
  const today = getTodayDateIST(),
    mode = phase(block, today);
  if (block && mode !== 'bulk') {
    if (mode === 'cut') {
      const rows = await DailyLog.find({ date: { $gte: defaultStart, $lte: cutEnd } }).lean();
      const review = cutReview(rows, today);
      return {
        summary:
          'Mini-cut · ' +
          block.diet.kcal +
          ' kcal/day. ' +
          (review.loss === null ? '' : 'Completed-week loss ' + review.loss.toFixed(2) + ' kg. ') +
          review.advice +
          ' No automatic changes.',
      };
    }
    return {
      summary: block.maintenance
        ? 'Confirmed maintenance · ' + block.maintenance + ' kcal/day.'
        : 'Cut ended. Review maintenance in Daily before changing targets.',
    };
  }
  const goal = settings?.nutrition;
  if (!(await supportsDecisions()))
    return { goal, summary: 'Authoritative nutrition review unavailable.' };
  const history = (await listDecisions()).slice(0, 4).map((d) => ({
    date: d.decidedAt,
    outcome: d.outcome,
    from: d.previousKcal,
    to: d.proposedKcal,
  }));
  if (!goal?.enabled || !goal.config)
    return { goal, history, summary: 'Adaptive nutrition is disabled.' };
  const context = (await nutritionContext())
    .slice(-2)
    .map((w) => ({ ...w, strength: w.strength.slice(0, 2) }));
  const target = 'Saved target ' + goal.config.acceptedKcal + ' kcal/day. ';
  try {
    const { result, goalRevision, dismissed } = await reviewNutrition();
    if (goalRevision !== goal.revision) throw new StaleReview();
    const { weeks, rates } = result.evidence;
    const summary =
      target +
      (dismissed
        ? 'This review was dismissed.'
        : (result.action === 'hold'
            ? 'No adjustment. '
            : result.action === 'maintain'
              ? 'Maintain the saved target. '
              : 'The current proposal is ' + result.proposedKcal + ' kcal/day. ') +
          explanations[result.reason]);
    return {
      goal,
      summary,
      action: dismissed ? 'dismissed' : result.action,
      reason: result.reason,
      proposedKcal: dismissed ? null : result.proposedKcal,
      weeks: weeks.map(({ start, weightDays, calorieDays, meanKg, meanKcal }) => ({
        start,
        weightDays,
        calorieDays,
        meanKg,
        meanKcal,
      })),
      rates,
      history,
      context,
    };
  } catch (error) {
    if (!(error instanceof StaleReview)) throw error;
    return {
      goal,
      history,
      context,
      summary: 'No current recommendation. Check calibration and refresh Daily.',
    };
  }
}

// The provider selects supporting sections. Only server-derived text reaches chat.
export function explainNutrition(
  data: Awaited<ReturnType<typeof nutritionFacts>>,
  selection: string,
) {
  const lines = [data.summary];
  if (data.goal?.config && /goal|range/i.test(selection)) {
    const s = data.goal.config.strategy;
    lines.push('Weekly gain range ' + s.minPct + '–' + s.maxPct + '%.');
  }
  if (data.weeks?.length)
    lines.push(
      data.weeks
        .map(
          (w) =>
            w.start +
            ' · ' +
            w.weightDays +
            '/7 weights, ' +
            w.calorieDays +
            '/7 confirmed days' +
            (w.meanKg == null ? '' : ', ' + w.meanKg.toFixed(2) + ' kg mean'),
        )
        .join('\n'),
    );
  if (data.history?.length && /history|decision/i.test(selection))
    lines.push(
      data.history
        .map(
          (h) =>
            getTodayDateIST(new Date(h.date)) +
            ' IST · ' +
            h.outcome +
            ' ' +
            h.from +
            ' → ' +
            h.to +
            ' kcal',
        )
        .join('\n'),
    );
  if (data.context?.length && /context|sleep|training/i.test(selection)) {
    lines.push(
      data.context
        .map(
          (w) =>
            w.start +
            ' · sleep ' +
            (w.sleep.mean ?? 'unavailable') +
            ' h (' +
            w.sleep.days +
            '/7), steps ' +
            (w.steps.mean ?? 'unavailable') +
            ' (' +
            w.steps.days +
            '/7), training ' +
            (w.training ? w.training.completed + '/' + w.training.planned : 'unavailable'),
        )
        .join('\n'),
    );
    const [previous, current] = data.context;
    if (previous && current) {
      const match = current.strength[0];
      lines.push(
        match
          ? 'Best reps for ' +
              match.exercise +
              ' at ' +
              match.load +
              ' kg ' +
              match.unit +
              ' went from ' +
              match.before +
              ' to ' +
              match.after +
              ' across ' +
              match.priorSessions +
              ' and ' +
              match.sessions +
              ' sessions.'
          : 'No comparable working sets.',
      );
      const paired = current.measurements.flatMap((m) => {
        const prior = previous.measurements.find((p) => p.site === m.site);
        return prior
          ? [
              m.site +
                ' ' +
                prior.cm +
                ' → ' +
                m.cm +
                ' cm (' +
                prior.days +
                ' and ' +
                m.days +
                ' readings)',
            ]
          : [];
      });
      lines.push(paired.join(', ') || 'No paired measurements.');
    }
    lines.push('Weekly context does not determine the calorie proposal.');
  }
  return (
    lines.join('\n\n') +
    '\n\nSource: synchronized Daily records. Only you can confirm a change in Daily.'
  );
}
