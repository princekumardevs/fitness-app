import { useState } from 'react';
import {
  defaultEquipment,
  DUMBBELL_LOAD_LADDER,
  normalizeLoads,
  gymExercises,
  gymExercise,
  gymLoadLabel,
  exerciseName,
  validStation,
  type EquipmentProfile,
  type EquipmentSettings,
  type LocationName,
} from '@fitness-app/shared';
import { sameSettings, type useEquipment } from '../db/equipment.ts';
import { Button } from './ui/Button.tsx';

type Controls = ReturnType<typeof useEquipment>;
const locations = ['Home', 'Park'] as const;
const stations = [...gymExercises].sort((a, b) => a.name.localeCompare(b.name));
type LegacyLocation = (typeof locations)[number];
const weights = [
  ['perHand', 'Dumbbells · kg per hand'],
  ['total', 'Total kg · e.g. goblet squat'],
  ['added', 'Added kg · e.g. pull-up'],
] as const;
const gear = [
  ['bench', 'Bench'],
  ['pullUpBar', 'Pull-up bar'],
  ['parallelBars', 'Parallel bars'],
] as const;

function example(location: LegacyLocation): EquipmentProfile {
  const home = location === 'Home';
  return {
    perHand: home ? [...DUMBBELL_LOAD_LADDER] : [],
    total: [],
    added: [],
    bench: home,
    pullUpBar: !home,
    parallelBars: !home,
  };
}

function describe(profile: EquipmentProfile | null) {
  if (!profile) return 'Not set up';
  const parts = [
    ...weights.map(([key]) =>
      profile[key].length
        ? `${profile[key].join(', ')} kg ${key === 'perHand' ? 'per hand' : key}`
        : '',
    ),
    ...gear.map(([key, label]) => (profile[key] ? label : '')),
  ];
  return parts.filter(Boolean).join(' · ') || 'No equipment';
}

function overview(settings: EquipmentSettings) {
  return (
    <>
      {locations.map((location) => (
        <p key={location} className="text-sm break-words">
          <strong>
            {location}
            {settings.active === location && ' (active)'}
          </strong>{' '}
          · {describe(settings[location])}
        </p>
      ))}
      <GymOverview settings={settings} />
    </>
  );
}

function GymOverview({ settings }: { settings: EquipmentSettings }) {
  const entries = Object.entries(settings.Gym ?? {});
  return (
    <div className="grid gap-1 break-words">
      <strong>Gym{settings.active === 'Gym' ? ' · Active' : ''}</strong>
      {entries.length ? (
        entries.map(([slug, station]) => (
          <p key={slug} className="text-sm text-muted">
            {exerciseName(slug)} ·{' '}
            {station.increment ? `+${station.increment} ${gymLoadLabel(slug)}` : 'Manual load'}
            {station.note ? ` · ${station.note}` : ''}
          </p>
        ))
      ) : (
        <p className="text-sm text-muted">No stations confirmed</p>
      )}
    </div>
  );
}

type EditorProps = {
  settings: EquipmentSettings;
  save: (value: EquipmentSettings) => Promise<void>;
  cancel: () => void;
};
function GymEditor({ settings, save, cancel }: EditorProps) {
  const [initial] = useState(settings);
  const [slug, setSlug] = useState('incline-smith-press');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const current = initial.Gym?.[slug];
  const load = gymExercise(slug)?.load;
  async function submit(data: FormData | null) {
    if (busy) return;
    if (!sameSettings(initial, settings)) {
      setError('Equipment changed. Cancel and review the latest profiles.');
      return;
    }
    const Gym = { ...initial.Gym };
    if (!data) delete Gym[slug];
    else {
      const value = String(data.get('increment')).trim();
      const note = String(data.get('note')).trim();
      const station = { ...(value ? { increment: Number(value) } : {}), ...(note ? { note } : {}) };
      if (!validStation(slug, station)) {
        setError(
          'Enter a positive step up to 200 kg with at most two decimal places, or leave it blank.',
        );
        return;
      }
      Gym[slug] = station;
    }
    setBusy(true);
    await save({ ...settings, active: 'Gym', Gym });
    setBusy(false);
  }
  return (
    <form
      className="grid gap-3 min-w-0 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        void submit(new FormData(e.currentTarget));
      }}
    >
      <h3 className="font-semibold">Gym stations</h3>
      <p className="text-muted">
        Confirm each movement you can do here. You can log any load manually. Leave unknown
        increments blank.
      </p>
      <label className="grid gap-1 min-w-0">
        Exercise
        <select
          className="w-full min-w-0 rounded-md bg-surface-raised min-h-12 px-2 text-base"
          value={slug}
          onChange={(e) => {
            setSlug(e.target.value);
            setError('');
          }}
        >
          {stations.map((s) => (
            <option key={s.slug} value={s.slug}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <p id="gym-increment-help">
        {load === 'smith' || load === 'machine'
          ? `${load === 'smith' ? 'Exclude the Smith bar.' : 'For a stack, use the displayed weight and the gap between settings.'} For plates, enter the total across both sides. Adding 1.25 kg per side increases the load by 2.5 kg.`
          : load === 'dumbbell'
            ? 'Enter the increase per hand. Going from 10 to 12 kg in each hand is a 2 kg increase.'
            : load === 'cable'
              ? 'Use the weight shown on the stack and the gap between settings.'
              : 'Use the total weight and the smallest increase in that total.'}
      </p>
      <div key={slug} className="grid gap-3">
        <label className="grid gap-1 min-w-0">
          Smallest increase (kg)
          <input
            name="increment"
            aria-describedby="gym-increment-help"
            type="number"
            inputMode="decimal"
            min="0.01"
            max="200"
            step="0.01"
            defaultValue={current?.increment}
            className="w-full min-w-0 rounded-md border border-border bg-background p-3 text-base"
          />
        </label>
        <label className="grid gap-1 min-w-0">
          Setup notes (optional)
          <input
            name="note"
            autoComplete="off"
            maxLength={120}
            defaultValue={current?.note}
            placeholder="Seat, grip or machine number"
            className="w-full min-w-0 rounded-md border border-border bg-background p-3 text-base"
          />
        </label>
      </div>
      {error && <p role="alert">{error}</p>}
      <Button type="submit" variant="primary" disabled={busy}>
        Save station and use Gym
      </Button>
      {current && (
        <Button type="button" disabled={busy} onClick={() => void submit(null)}>
          Remove station
        </Button>
      )}
      <Button type="button" variant="ghost" onClick={cancel}>
        Cancel
      </Button>
    </form>
  );
}

function Editor({ location, settings, save, cancel }: EditorProps & { location: LegacyLocation }) {
  const profile = settings[location] ?? example(location);
  const [initial] = useState(settings);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="grid gap-3 min-w-0"
      onSubmit={async (event) => {
        event.preventDefault();
        if (busy) return;
        if (!sameSettings(initial, settings)) {
          setProblem('Equipment changed while editing. Cancel and review the latest profiles.');
          return;
        }
        const data = new FormData(event.currentTarget);
        const next = { ...profile };
        try {
          for (const [key] of weights) {
            const raw = String(data.get(key)).trim();
            const parts = raw ? raw.split(',').map((s) => s.trim()) : [];
            if (parts.some((s) => !/^(?:\d+\.?\d*|\.\d+)$/.test(s))) throw new Error();
            next[key] = normalizeLoads(parts.map(Number));
          }
        } catch {
          setProblem(
            'Use commas between weights. Enter up to 100 values per list, above 0 and up to 200 kg.',
          );
          return;
        }
        for (const [key] of gear) next[key] = data.has(key);
        setBusy(true);
        await save({ ...settings, active: location, [location]: next });
        setBusy(false);
      }}
    >
      <h3 className="font-semibold">
        {settings[location] ? 'Edit' : 'Set up'} {location}
      </h3>
      <p className="text-sm text-muted">
        {!settings[location] && 'Check the examples before saving. '}
        Separate weights with commas. Leave a list blank for none.
      </p>
      {weights.map(([key, label]) => (
        <label key={key} className="grid gap-1 min-w-0 text-sm">
          {label}
          <input
            className="w-full min-w-0 rounded-md border border-border bg-background p-3 text-base"
            name={key}
            defaultValue={profile[key].join(', ')}
            autoComplete="off"
          />
        </label>
      ))}
      <div className="flex flex-wrap gap-x-4">
        {gear.map(([key, label]) => (
          <label key={key} className="flex items-center gap-2 min-h-12 text-sm">
            <input
              type="checkbox"
              name={key}
              defaultChecked={profile[key]}
              className="size-5 accent-current"
            />
            {label}
          </label>
        ))}
      </div>
      {problem && (
        <p role="alert" className="text-sm">
          {problem}
        </p>
      )}
      <Button type="submit" variant="primary" disabled={busy}>
        Save and use {location}
      </Button>
      <Button type="button" variant="ghost" onClick={cancel}>
        Cancel
      </Button>
    </form>
  );
}

export function EquipmentPanel({ local, error, refresh, save }: Controls) {
  const [editing, setEditing] = useState<LocationName>();
  const [reset, setReset] = useState(false);
  const [problem, setProblem] = useState('');
  const settings = local?.settings ?? defaultEquipment;
  async function commit(value: EquipmentSettings | 'server') {
    try {
      await save(value);
      setEditing(undefined);
      setReset(false);
      setProblem('');
    } catch {
      setProblem('Could not save. Check storage and review the latest profiles before retrying.');
    }
  }
  return (
    <details className="min-w-0 rounded-md border border-border bg-surface p-3">
      <summary className="cursor-pointer font-medium">
        Equipment · {settings.active ?? 'Default'}
        {local?.conflict ? ' · Review conflict' : local?.pending ? ' · Pending' : ''}
      </summary>
      <div className="mt-3 grid gap-3 min-w-0">
        <p className="text-sm text-muted">
          Your choice syncs across devices. It changes suggestions only. Your training plan stays
          the same.
        </p>
        {error && (
          <p role="status" className="text-sm">
            {error}
          </p>
        )}
        {problem && (
          <p role="alert" className="text-sm">
            {problem}
          </p>
        )}
        {local?.conflict ? (
          <>
            <p role="alert">
              Equipment changed elsewhere. Choose which profiles to keep on all devices.
            </p>
            {overview(settings)}
            <Button onClick={() => commit(settings)}>Keep this device</Button>
            {overview(local.conflict.settings)}
            <Button onClick={() => commit('server')}>Use server copy</Button>
          </>
        ) : local && editing === 'Gym' ? (
          <GymEditor settings={settings} save={commit} cancel={() => setEditing(undefined)} />
        ) : local && editing && editing !== 'Gym' ? (
          <Editor
            key={editing}
            location={editing}
            settings={settings}
            save={commit}
            cancel={() => setEditing(undefined)}
          />
        ) : (
          local && (
            <>
              <div className="grid gap-2 border-t border-border pt-2 min-w-0">
                <GymOverview settings={settings} />
                <div className="flex flex-wrap gap-2">
                  {settings.Gym && settings.active !== 'Gym' && (
                    <Button onClick={() => commit({ ...settings, active: 'Gym' })}>Use Gym</Button>
                  )}
                  <Button onClick={() => setEditing('Gym')}>
                    {settings.Gym ? 'Edit Gym' : 'Set up Gym'}
                  </Button>
                </div>
              </div>
              {locations.map((location) => (
                <div key={location} className="grid gap-1 border-t border-border pt-2 min-w-0">
                  <strong>
                    {location}
                    {settings.active === location && ' · Active'}
                  </strong>
                  <p className="text-sm text-muted break-words">{describe(settings[location])}</p>
                  <div className="flex flex-wrap gap-2">
                    {settings[location] && settings.active !== location && (
                      <Button onClick={() => commit({ ...settings, active: location })}>
                        Use {location}
                      </Button>
                    )}
                    <Button onClick={() => setEditing(location)}>
                      {settings[location] ? 'Edit' : 'Set up'} {location}
                    </Button>
                  </div>
                </div>
              ))}
              {local.pending && (
                <p role="status" className="text-sm">
                  Saved here. Waiting to sync.
                </p>
              )}
              <Button onClick={refresh}>Sync equipment</Button>
              {(settings.Home || settings.Park || settings.Gym) &&
                (reset ? (
                  <>
                    <p>
                      Clear {settings.Gym ? 'all' : 'both'} profiles on all devices and restore
                      default suggestions?
                    </p>
                    <Button
                      onClick={() =>
                        commit(settings.Gym ? { ...defaultEquipment, Gym: null } : defaultEquipment)
                      }
                    >
                      Clear {settings.Gym ? 'all' : 'both'} profiles
                    </Button>
                    <Button onClick={() => setReset(false)}>Cancel</Button>
                  </>
                ) : (
                  <Button variant="ghost" onClick={() => setReset(true)}>
                    Reset equipment
                  </Button>
                ))}
            </>
          )
        )}
      </div>
    </details>
  );
}
