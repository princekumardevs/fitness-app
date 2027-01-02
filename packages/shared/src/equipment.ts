import { bodyweight, hybridLoadCap, hybridLoadReady, isSkill, totalLoad } from './hybrid.js';
import { suggestNext, usesTotalLoad } from './progression.js';
import { gymExercise, gymLoadLabel, gymUnit } from './gym.js';
import type { IPlanItem, ISetLog } from './types.js';

export type LocationName = 'Home' | 'Park' | 'Gym';
export interface GymStation {
  increment?: number;
  note?: string;
}
export type GymProfile = Record<string, GymStation>;
export interface EquipmentProfile {
  perHand: number[];
  total: number[];
  added: number[];
  bench: boolean;
  pullUpBar: boolean;
  parallelBars: boolean;
}
export interface EquipmentSettings {
  active: LocationName | null;
  Home: EquipmentProfile | null;
  Park: EquipmentProfile | null;
  Gym?: GymProfile | null;
}
export interface EquipmentSnapshot {
  revision: number;
  settings: EquipmentSettings;
}
export const defaultEquipment: EquipmentSettings = { active: null, Home: null, Park: null };

export function validStation(slug: string, station: GymStation) {
  if (!gymExercise(slug) || !station || typeof station !== 'object' || Array.isArray(station))
    return false;
  const { increment, note } = station;
  return (
    Object.keys(station).every((k) => k === 'increment' || k === 'note') &&
    (increment === undefined ||
      (Number.isFinite(increment) &&
        increment > 0 &&
        increment <= 200 &&
        +increment.toFixed(2) === increment)) &&
    (note === undefined || (typeof note === 'string' && note.length <= 120))
  );
}

// Match the logger's supported load range. Never silently drop bad entries.
export function normalizeLoads(values: number[]) {
  if (values.length > 100 || values.some((n) => !Number.isFinite(n) || n <= 0 || n > 200))
    throw new Error('Use up to 100 weights greater than 0 and at most 200 kg per list.');
  return [...new Set(values)].sort((a, b) => a - b);
}

export interface PriorWork {
  sessionDate: string | null;
  sets: ISetLog[];
  completeForProgression?: boolean;
  increment?: number;
  target?: Pick<IPlanItem, 'sets' | 'repMin' | 'repMax' | 'rir'>;
}

export interface EquipmentAdvice {
  message: string;
  load?: number;
  recommendedLoad?: number;
  unit?: ISetLog['loadUnit'];
  repMin?: number;
  repMax?: number;
}

// In the Gym the recommendation is informational. Never populate a new set
// with an increased load, or infer a station increment from the home catalog.
export function gymAdvice(
  item: IPlanItem,
  station: GymStation | undefined,
  prior: PriorWork | undefined,
  current: ISetLog[],
): EquipmentAdvice {
  const slug = item.exercise;
  const unit = gymUnit(slug);
  const label = gymLoadLabel(slug);
  const working = current.filter((s) => !s.isWarmup && !s.deletedAt);
  const previous = prior?.sets.filter((s) => !s.isWarmup && !s.deletedAt) ?? [];
  const rows = working.length ? working : previous;
  const load = rows.at(-1)?.load;
  if (
    load == null ||
    !Number.isFinite(load) ||
    rows.some(
      (s) =>
        s.exercise !== slug ||
        s.loadUnit !== unit ||
        s.assistance ||
        (s.status && s.status !== 'done'),
    )
  )
    return { unit, message: `Choose a comfortable load · ${label}.` };
  const repeat = (message: string): EquipmentAdvice => ({
    unit,
    load,
    message: `${load} ${label} · ${message}`,
  });
  if (working.length) return repeat('Current set load');
  const target = prior?.target;
  if (
    !prior?.completeForProgression ||
    !target?.rir ||
    previous.length < Math.max(target.sets, item.sets) ||
    target.repMin !== item.repMin ||
    target.repMax !== item.repMax ||
    !hybridLoadReady({ ...item, ...target }, previous)
  )
    return repeat('Build reps at the target RIR.');
  const increment = station?.increment;
  if (!increment || !validStation(slug, station))
    return repeat('Enter the load manually. No confirmed increment.');
  const next = +(load + increment).toFixed(2);
  if (next <= load || next > 200) return repeat('Check available weights.');
  return {
    unit,
    load,
    recommendedLoad: next,
    message: `All targets met. Try ${next} ${label} × ${item.repMin}${item.perSide ? ' per side' : ''} if available.`,
  };
}

const presses = [
  'incline-db-press',
  'low-incline-db-press',
  'seated-db-shoulder-press',
  'flat-db-press',
];
const compounds = new Set([
  ...presses,
  'one-arm-db-row',
  'two-arm-bent-over-db-row',
  'paused-single-arm-row',
  'lat-focused-db-row',
  'chest-supported-db-row',
  'staggered-rdl',
  'rdl-db',
  'single-leg-rdl',
  'heel-elevated-goblet-squat',
]);
const supported = new Set([
  ...compounds,
  'lateral-raise',
  'db-fly',
  'overhead-db-triceps-extension',
  'single-arm-overhead-extension',
  'db-skullcrusher',
  'weighted-pull-up',
  'db-pullover',
  'rear-delt-raise',
  'incline-style-db-curl',
  'incline-db-curl',
  'hammer-curl',
  'rear-delt-fly',
  'db-shrug',
  'standing-db-curl',
  'reverse-curl',
  'bulgarian-split-squat',
  'single-leg-calf-raise',
  'weighted-crunch',
  'db-hip-thrust',
  'db-reverse-lunge',
]);
const needsBench = new Set([...presses, 'db-fly', 'chest-supported-db-row', 'incline-db-curl']);
const needsBar = new Set([
  'weighted-pull-up',
  'pull-up-bw',
  'explosive-high-pull-up',
  'feet-assisted-muscle-up-transition',
  'straight-bar-dip',
]);

export function availableAlternative(slug: string, profile: EquipmentProfile) {
  if (needsBar.has(slug) && !profile.pullUpBar) return false;
  if (needsBench.has(slug) && !profile.bench) return false;
  if (bodyweight(slug)) return true;
  if (!supported.has(slug)) return false;
  const weights =
    profile[slug === 'weighted-pull-up' ? 'added' : totalLoad(slug) ? 'total' : 'perHand'];
  return weights.some((n) => n <= hybridLoadCap(slug));
}

export function equipmentAdvice(
  item: IPlanItem,
  hybrid: boolean,
  profile: EquipmentProfile,
  history: PriorWork | undefined,
  current: ISetLog[],
): EquipmentAdvice | undefined {
  const slug = item.exercise;
  if (needsBar.has(slug) && !profile.pullUpBar)
    return { message: 'No pull-up bar listed here. Check equipment before starting.' };
  if (item.skill || isSkill(slug) || bodyweight(slug) || slug === 'sissy-squat') return;
  if (!supported.has(slug))
    return { message: 'Check the equipment and load unit before starting.' };
  if (needsBench.has(slug) && !profile.bench)
    return { message: 'No bench listed here. Check equipment before starting.' };

  const added = slug === 'weighted-pull-up';
  const unit = totalLoad(slug) ? 'total' : 'perHand';
  const cap = hybrid ? hybridLoadCap(slug) : usesTotalLoad(slug) ? 200 : 15;
  const available = profile[added ? 'added' : unit].filter((n) => n <= cap);
  const suffix = added ? 'kg added' : unit === 'perHand' ? 'kg per hand' : 'kg total';
  if (!available.length) return { message: `No suitable weights listed here (${suffix}).` };
  const working = current.filter((s) => !s.isWarmup && !s.deletedAt);
  const prior = history?.sets.filter((s) => !s.isWarmup && !s.deletedAt) ?? [];
  const rows = working.length ? working : prior;
  const load = rows[0]?.load;
  if (
    load == null ||
    load <= 0 ||
    rows.some(
      (s) =>
        s.exercise !== slug ||
        s.loadUnit !== unit ||
        s.load !== load ||
        s.assistance ||
        (s.status && s.status !== 'done'),
    )
  )
    return { message: 'Choose a comfortable working load. Check the unit and record each set.' };

  function recommend(weight: number, reason: string, increase = false): EquipmentAdvice {
    const atCap = hybrid && slug === 'incline-db-press' && weight === 15;
    const repMin = atCap ? 12 : item.repMin;
    const repMax = atCap ? 20 : item.repMax;
    return {
      load: weight,
      unit,
      repMin,
      repMax,
      message: `${weight} ${suffix} × ${increase ? repMin : `${repMin}–${repMax}`} reps${item.perSide ? ' per side' : ''}. ${reason}`,
    };
  }
  const repeat = (reason: string) =>
    available.includes(load)
      ? recommend(load, reason)
      : { message: 'Previous load unavailable here. Choose a comfortable weight within the plan.' };
  if (working.length) return repeat('Continue at your chosen load.');
  if (prior.some((s) => s.rir == null)) return repeat('Record RIR on every set first.');
  if (!history?.completeForProgression || prior.length < item.sets)
    return repeat('Complete all prescribed sets before increasing.');
  if (prior.some((s) => (s.reps ?? 0) < item.repMax))
    return repeat(`Reach ${item.repMax} reps on every set first.`);
  if (hybrid) {
    if (!hybridLoadReady(item, prior))
      return repeat(`Stay within RIR ${item.rir ?? '1–2'} on every set first.`);
  } else {
    if (history.increment == null || history.increment <= 0)
      return repeat('Keep the current load.');
    const result = suggestNext({
      exercise: { slug, name: slug, type: 'load', increment: history.increment },
      targetSets: item.sets,
      targetRepMin: item.repMin,
      targetRepMax: item.repMax,
      lastSessionSets: prior,
    });
    if (result.action !== 'increase_load' && result.action !== 'non_load_progression')
      return repeat('Build reps within the plan.');
  }
  const next = available.find((weight) => weight > load);
  return next != null
    ? recommend(next, 'All targets met. Try the next available weight.', true)
    : repeat('At the available limit. Try a pause or a slower lowering phase.');
}

export function warmupSteps(slug: string, profile: EquipmentProfile, advice?: EquipmentAdvice) {
  if (!compounds.has(slug) || !advice?.unit || !advice.load) return;
  const { unit, load } = advice;
  const lighter = profile[unit].filter((n) => n < load);
  if (!lighter.length) return;
  const nearest = (target: number) =>
    lighter.reduce((a, b) => (Math.abs(b - target) < Math.abs(a - target) ? b : a));
  const steps = [
    { load: nearest(load / 3), reps: 8 },
    { load: nearest((2 * load) / 3), reps: 5 },
  ];
  return { unit, load, lighter, steps: steps.filter((s, i) => !i || s.load !== steps[0]!.load) };
}
