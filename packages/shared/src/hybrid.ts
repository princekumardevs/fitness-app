import type { IPlanDay, IPlanItem, ISetLog, IDailyLog } from './types.js';
import { getWeekRange, shiftDateIST, type PlanDayKey } from './date.js';
import { gymDays, gymExercise, gymLoadLabel, gymStart, gymUnit } from './gym.js';

export const defaultStart = '2026-12-21';
export const cutEnd = '2027-01-17';
export interface Block {
  start: string;
  bars: boolean;
  pike: boolean;
  diet: {
    kcal: number;
    protein: number;
    fat: number;
    meals: string[];
    notes: string;
    estimates: string[];
  };
  maintenance?: number;
}
export type TrainingChoice = 'gym' | 'previous' | 'original';
export interface TrainingSelection {
  revision: number;
  choices: { from: string; program: TrainingChoice }[];
}
export type TrainingSchedule = Pick<Block, 'start' | 'bars' | 'pike'> & {
  training?: TrainingSelection;
};
// Training is independent of the optional nutrition block. The opening weekend
// shows the upcoming routines while Saturday and Sunday are rest days.
export const hybridTraining: TrainingSchedule = { start: defaultStart, bars: true, pike: false };
export const trainingSwitch = '2026-12-19';

export function trainingSchedule(
  settings?: {
    block?: Pick<Block, 'start' | 'bars' | 'pike'>;
    training?: TrainingSelection;
  } | null,
): TrainingSchedule {
  const { start, bars, pike } = settings?.block ?? hybridTraining;
  return { start, bars, pike, training: settings?.training };
}

type Program = 'gym' | 'original' | 'hybrid';
function baselineProgram(schedule: TrainingSchedule, date: string): Program {
  const original =
    date < schedule.start && (date < trainingSwitch || schedule.start !== defaultStart);
  return original ? 'original' : 'hybrid';
}
function programAt(
  schedule: TrainingSchedule,
  date: string,
  choices: NonNullable<TrainingSelection['choices']>,
): Program {
  const choice = choices.filter((c) => c.from <= date).at(-1);
  if (!choice) return baselineProgram(schedule, date);
  if (choice.program === 'original') return 'original';
  if (choice.program === 'gym') return date >= gymStart ? 'gym' : baselineProgram(schedule, date);
  const gym = choices.filter((c) => c.program === 'gym' && c.from < choice.from).at(-1);
  return gym
    ? programAt(schedule, shiftDateIST(gym.from, -1), choices)
    : baselineProgram(schedule, date);
}
// Only explicit changes have dates. Earlier weeks retain the schedule that applied then.
export function trainingPeriod(schedule: TrainingSchedule, date: string) {
  const program = programAt(schedule, date, schedule.training?.choices ?? []);
  const start = program === 'gym' ? gymStart : schedule.start;
  return { program, start, week: program === 'original' ? 0 : trainingWeek(start, date) };
}
export function scheduledDays(
  saved: TrainingSchedule | null | undefined,
  date: string,
  options: Options = {},
) {
  const schedule = saved ?? hybridTraining;
  const { program, week } = trainingPeriod(schedule, date);
  if (program === 'original') return null;
  if (program === 'gym') return gymDays(week);
  return hybridDays(schedule, date < schedule.start ? schedule.start : date, options);
}

// Count only sessions prescribed for the selected calendar week. The preview
// replaces the last PPL weekend with rest without moving week 1 into that week.
export function plannedTrainingWeek<T extends { key: string }>(
  saved: TrainingSchedule | null | undefined,
  date: string,
  legacy: T[],
  options: Options = {},
) {
  const { weekStart, weekEnd } = getWeekRange(date);
  const schedule = saved ?? hybridTraining;
  if (schedule.training?.choices.some((c) => c.from > weekStart && c.from <= weekEnd)) {
    const result: (T | IPlanDay)[] = [];
    for (let i = 0; i < 7; i++) {
      const days = scheduledDays(schedule, shiftDateIST(weekStart, i), options) ?? legacy;
      const day = days.find((d) => d.key === `D${i + 1}`);
      if (day) result.push(day);
    }
    return result;
  }
  if (schedule.start === defaultStart && weekStart < trainingSwitch && weekEnd >= trainingSwitch)
    return legacy.filter((d) => d.key !== 'D6' && d.key !== 'D7');
  return scheduledDays(schedule, weekStart, options) ?? legacy;
}

export function phase(block: Block | null | undefined, date: string) {
  if (!block || date < defaultStart) return 'bulk';
  if (date <= cutEnd) return 'cut';
  return block.maintenance ? 'maintenance' : 'review';
}
export function trainingWeek(start: string, date: string) {
  return 1 + Math.floor((Date.parse(date) - Date.parse(start)) / 604800000);
}

// A midweek switch can leave only part of the Gym prescription in this week.
export function gymIntro(date: string, days: IPlanDay[]) {
  const week = trainingWeek(gymStart, date);
  if (week < 1 || week > 3) return;
  const items = days.flatMap((d) => (d.program === 'gym' && d.kind === 'training' ? d.items : []));
  if (!items.length) return;
  const sets = items.reduce((sum, item) => sum + item.sets, 0);
  return `Gym week ${week}: ${sets} working sets planned at RIR ${items[0]!.rir}. Volume is intentionally reduced. ${
    week < 3 ? 'Zero hard sets can be on plan.' : 'Follow the prescribed sets as volume builds.'
  }`;
}

export function scheduledGymIntro(schedule: TrainingSchedule, date: string) {
  if (!schedule.training?.choices.length) return;
  return gymIntro(date, plannedTrainingWeek<IPlanDay>(schedule, date, []));
}
export function mealDay(diet: Block['diet'], date: string) {
  const day = new Date(date).getUTCDay();
  return {
    meals: [
      diet.meals[day === 2 ? 1 : 0],
      diet.meals[day === 0 ? 3 : 2],
      diet.meals[4],
      diet.meals[5],
    ],
    estimate: diet.estimates[day === 2 ? 1 : day === 0 ? 2 : 0],
  };
}
export function cutReview(logs: Omit<IDailyLog, '_id'>[], date: string, struggling = false) {
  const weeks = Math.min(4, Math.floor((Date.parse(date) - Date.parse(defaultStart)) / 604800000));
  const history = Array.from({ length: weeks }, (_, i) => {
    const rows = Array.from({ length: 7 }, (_, day) =>
      logs.find((l) => l.date === shiftDateIST(defaultStart, i * 7 + day)),
    );
    const complete = rows.every((l) => l?.weightKg != null);
    const accurate = rows.every(
      (l) => l?.caloriesComplete && l.calories != null && l.confirmedCalories === l.calories,
    );
    return { accurate, mean: complete ? rows.reduce((n, l) => n + l!.weightKg!, 0) / 7 : null };
  });
  const change = (i: number) => {
    const prev = history[i - 1],
      now = history[i];
    return prev?.mean != null && now?.mean != null ? prev.mean - now.mean : null;
  };
  const loss = change(weeks - 1),
    last = change(weeks - 2);
  const advice =
    struggling || (loss !== null && loss > 0.550001)
      ? 'Review recovery and consider increasing intake.'
      : weeks < 2
        ? 'Establish a baseline. Early water changes can mask progress.'
        : loss === null
          ? 'Complete two consecutive weeks of daily weights.'
          : last !== null &&
              last < 0.199999 &&
              loss < 0.199999 &&
              history.slice(-3).every((w) => w.accurate)
            ? 'Consider 100 kcal less after checking log accuracy.'
            : 'Keep monitoring. No change suggested.';
  return { loss, advice };
}

export const timed = (slug: string) => ['wall-handstand', 'l-sit'].includes(slug);
export const skills = [
  'wall-handstand',
  'l-sit',
  'assisted-pistol-squat',
  'seated-compression-lifts',
  'explosive-high-pull-up',
  'feet-assisted-muscle-up-transition',
];
export const isSkill = (slug: string) => skills.includes(slug);
export const bodyweight = (slug: string) =>
  isSkill(slug) ||
  [
    'pull-up-bw',
    'sliding-leg-curl',
    'lying-leg-raise',
    'deficit-push-up',
    'pike-push-up',
    'straight-bar-dip',
    'push-up',
  ].includes(slug);
export const totalLoad = (slug: string) =>
  bodyweight(slug) ||
  (!!gymExercise(slug) && gymUnit(slug) === 'total') ||
  [
    'weighted-pull-up',
    'db-pullover',
    'heel-elevated-goblet-squat',
    'overhead-db-triceps-extension',
    'weighted-crunch',
    'db-hip-thrust',
    'single-leg-calf-raise',
  ].includes(slug);
export function exerciseName(slug: string) {
  const gym = gymExercise(slug);
  if (gym) return gym.name;
  if (slug === 'pull-up-bw') return 'Pull-Up (BW)';
  if (slug === 'rdl-db') return 'DB RDL';
  return slug
    .split('-')
    .map((w) =>
      ['db', 'bw', 'rdl'].includes(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1),
    )
    .join(' ')
    .replace(/\b(Pull|Push|Muscle) Up\b/g, '$1-Up')
    .replace(/\b(One|Two) Arm\b/g, '$1-Arm')
    .replace('L Sit', 'L-Sit');
}
export function loadLabel(slug: string, unit: string) {
  if (timed(slug)) return 'Seconds';
  if (slug === 'weighted-pull-up') return 'Added kg';
  if (bodyweight(slug)) return 'BW + kg';
  if (!unit) return 'kg (unit unknown)';
  // A shared slug may also have older records with a different load unit.
  if (unit === 'total' && gymExercise(slug) && gymUnit(slug) === unit) return gymLoadLabel(slug);
  if (unit === 'perHand' && (totalLoad(slug) || slug.includes('bulgarian')))
    return 'kg per hand (legacy)';
  return unit === 'perHand' ? 'kg per hand' : 'kg total';
}
export const extraMuscles: Record<string, string> = {
  'db-reverse-lunge': 'quads',
  'straight-bar-dip': 'triceps',
  'lat-focused-db-row': 'lats',
  'pike-push-up': 'front delts',
};
export interface Options {
  saturday?: 'Home' | 'Park' | 'Rest';
  minimum?: boolean;
  rdl?: boolean;
  easy?: boolean;
  one?: boolean;
  consistent?: boolean;
  cap?: boolean;
}
function item(
  exercise: string,
  sets: number,
  repMin: number,
  repMax: number,
  restSec: number,
  rir = isSkill(exercise) ? 'Practice' : '1–2',
): IPlanItem {
  const perSide = [
    'assisted-pistol-squat',
    'one-arm-db-row',
    'db-reverse-lunge',
    'single-leg-calf-raise',
    'staggered-rdl',
    'lat-focused-db-row',
  ].includes(exercise);
  return { exercise, sets, repMin, repMax, restSec, rir, perSide, skill: isSkill(exercise) };
}
// The two variants in each slot share the same set count and easy-week
// modifier. A saved prescription supplies those modifiers, never today's block.
const upperPairs = [
  ['D1', item('weighted-pull-up', 3, 4, 6, 180), item('db-pullover', 3, 12, 20, 180)],
  ['D4', item('pull-up-bw', 3, 6, 12, 150), item('lat-focused-db-row', 3, 12, 20, 150)],
  ['D4', item('seated-db-shoulder-press', 3, 8, 15, 120), item('pike-push-up', 3, 6, 12, 120)],
] as const;

export function hybridAlternative(day: IPlanDay, index: number) {
  const source = day.items[index];
  if (
    !source ||
    source.skill ||
    day.program !== 'hybrid' ||
    day.kind !== 'training' ||
    day.sourceId
  )
    return;
  for (const [key, a, b] of upperPairs) {
    if (day.key !== key) continue;
    const target =
      source.exercise === a.exercise ? b : source.exercise === b.exercise ? a : undefined;
    if (!target) continue;
    const easy = source.rir === '3–4';
    const rir = easy ? source.rir : target.rir;
    return {
      ...target,
      sets: easy ? Math.min(2, source.sets) : target.sets,
      rir,
      notes: (target.perSide ? 'Per side · pair counts once · ' : '') + 'RIR ' + rir,
    };
  }
}

export function hybridDays(block: TrainingSchedule, date: string, o: Options = {}): IPlanDay[] {
  const week = trainingWeek(block.start, date);
  if (week < 1) return [];
  const day = (key: PlanDayKey, name: string, items: IPlanItem[] = []): IPlanDay => ({
    key,
    name,
    program: 'hybrid',
    kind: items.length ? 'training' : 'rest',
    items: items.map((i, index) => {
      const lower = key === 'D2' || key === 'D5';
      if (!i.skill && lower && week <= 2) {
        i.sets = o.one ? 1 : 2;
        i.rir = '3';
      }
      if (!i.skill && week >= 5 && o.easy) {
        i.sets = Math.max(1, index % 3 === 0 ? Math.floor(i.sets / 2) : Math.ceil(i.sets / 2));
        i.rir = '3–4';
      }
      i.notes = [
        i.skill ? 'Skill' : '',
        i.perSide ? 'Per side · pair counts once' : '',
        i.rir === 'Practice' ? 'Optional RIR' : 'RIR ' + i.rir,
        i.exercise === 'incline-db-press' ? 'At 15 kg/hand use 12–20 reps' : '',
        key === 'D6' && i.exercise === 'lateral-raise' ? 'Optional' : '',
      ]
        .filter(Boolean)
        .join(' · ');
      return i;
    }),
  });
  if (week > 12)
    return (['D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7'] as const).map((k) =>
      day(k, 'Review training'),
    );
  const hand = () => item('wall-handstand', 3, 15, 30, 90);
  const sit = (min = 15, max = 30) => item('l-sit', 3, min, max, 75);
  const pistol = (n: number) => item('assisted-pistol-squat', n, 3, 5, 90, '3+');
  const goblet = (n: number, min = 12) =>
    item('heel-elevated-goblet-squat', n, min, 20, n === 3 ? 150 : 120, '2');
  const rdl = () => item('staggered-rdl', 3, 8, 15, 150, '2');
  const curl = (n: number, min: number, max: number) =>
    item('sliding-leg-curl', n, min, max, n === 3 ? 120 : 90);
  const calf = (n: number, min: number, max: number) =>
    item('single-leg-calf-raise', n, min, max, 75);
  const minimum = (b = false) => [b && o.rdl ? rdl() : goblet(3), curl(2, 10, 15), calf(2, 12, 20)];
  const saturday = week <= 2 || (week <= 4 && !o.consistent) ? 'Rest' : (o.saturday ?? 'Rest');
  return [
    day('D1', 'Upper A', [
      hand(),
      { ...upperPairs[0][block.bars ? 1 : 2] },
      item('incline-db-press', 3, o.cap ? 12 : 8, o.cap ? 20 : 15, 150),
      item('one-arm-db-row', 3, 10, 20, 120),
      item('deficit-push-up', 3, 10, 20, 120),
      item('lateral-raise', 4, 12, 25, 75, '0–2'),
      item('rear-delt-raise', 2, 15, 25, 75),
      item('incline-style-db-curl', 3, 10, 15, 90),
      item('overhead-db-triceps-extension', 3, 10, 15, 90),
    ]),
    day(
      'D2',
      o.minimum ? 'Lower A · minimum' : 'Lower A',
      o.minimum
        ? minimum()
        : [
            pistol(3),
            sit(10, 25),
            goblet(3, 10),
            item('db-reverse-lunge', 2, 8, 15, 120, '2'),
            curl(3, 8, 15),
            calf(3, 10, 20),
            item('weighted-crunch', 2, 10, 20, 60),
          ],
    ),
    day('D3', 'Recovery'),
    day('D4', 'Upper B', [
      hand(),
      { ...upperPairs[1][block.bars ? 1 : 2] },
      item('low-incline-db-press', 4, 12, 20, 150),
      item('two-arm-bent-over-db-row', 3, 10, 20, 120),
      { ...upperPairs[2][block.pike ? 2 : 1] },
      item('lateral-raise', 4, 15, 25, 75, '0–2'),
      item('rear-delt-fly', 3, 15, 25, 75),
      item('hammer-curl', 3, 10, 15, 90),
      item('db-skullcrusher', 3, 10, 15, 90),
    ]),
    day(
      'D5',
      o.minimum ? 'Lower B · minimum' : 'Lower B',
      o.minimum
        ? minimum(true)
        : [
            pistol(2),
            rdl(),
            item('db-hip-thrust', 3, 10, 20, 120),
            goblet(2),
            curl(2, 10, 20),
            calf(3, 12, 25),
            item('lying-leg-raise', 3, 10, 20, 60),
          ],
    ),
    day(
      'D6',
      'Optional · ' + saturday,
      saturday === 'Home'
        ? [
            hand(),
            { ...upperPairs[2][block.pike ? 2 : 1] },
            sit(),
            item('seated-compression-lifts', 3, 8, 15, 60),
            item('lateral-raise', 3, 15, 25, 75),
          ]
        : saturday === 'Park' && block.bars
          ? [
              item('explosive-high-pull-up', 4, 2, 3, 180),
              item('feet-assisted-muscle-up-transition', 3, 3, 5, 120),
              item('straight-bar-dip', 3, 4, 8, 150),
              sit(),
            ]
          : [],
    ),
    day('D7', 'Rest'),
  ];
}
export function hybridLoadReady(i: IPlanItem, prior: ISetLog[]) {
  const sets = prior.filter(
    (s) => !s.isWarmup && !s.deletedAt && (!s.status || s.status === 'done'),
  );
  const load = sets[0]?.load;
  const [min, max] = i.rir?.split('–').map(Number) ?? [];
  return (
    load != null &&
    !prior.some((s) => !s.deletedAt && !s.isWarmup && s.status && s.status !== 'done') &&
    sets.length >= i.sets &&
    sets.every(
      (s) =>
        s.load === load &&
        s.loadUnit === sets[0]?.loadUnit &&
        (s.reps ?? 0) >= i.repMax &&
        s.rir != null &&
        s.rir >= (min ?? 1) &&
        s.rir <= (max ?? min ?? 2),
    )
  );
}

export const hybridLoadCap = (slug: string) =>
  ['weighted-pull-up', 'db-hip-thrust'].includes(slug) ? 30 : 15;

export function hybridCue(i: IPlanItem, prior: ISetLog[]) {
  if (i.skill) return 'Practice first. Stop before technique breaks.';
  if (bodyweight(i.exercise)) return 'Progress clean reps, pauses or difficulty.';
  const load = prior.find(
    (s) => !s.isWarmup && !s.deletedAt && (!s.status || s.status === 'done'),
  )?.load;
  return hybridLoadReady(i, prior) && load != null && load < hybridLoadCap(i.exercise)
    ? 'Increase only if equipment permits. Stay within 15 kg per hand.'
    : 'Build reps, add pauses or choose a harder variation.';
}
