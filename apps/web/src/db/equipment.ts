import Dexie, { liveQuery, type Table } from 'dexie';
import { useCallback, useEffect, useState } from 'react';
import {
  defaultEquipment,
  validStation,
  type EquipmentSettings,
  type EquipmentSnapshot,
} from '@fitness-app/shared';
import { api, ApiError } from '../api/client.ts';

// A single atomic preference, independent of workout replay and its sync badge.
interface LocalEquipment extends EquipmentSnapshot {
  pending?: string;
  conflict?: EquipmentSnapshot;
}
const empty: LocalEquipment = { revision: 0, settings: defaultEquipment };
const db = new Dexie('FitTrackEquipment');
db.version(1).stores({ preferences: '' });
const preferences: Table<LocalEquipment, string> = db.table('preferences');
const key = 'profiles';

function validSnapshot(value: EquipmentSnapshot) {
  if (!Number.isSafeInteger(value?.revision) || value.revision < 0 || !value.settings) return false;
  const { active, Home, Park, Gym } = value.settings;
  if (
    active !== null &&
    ((active !== 'Home' && active !== 'Park' && active !== 'Gym') || !value.settings[active])
  )
    return false;
  if (
    Gym != null &&
    (typeof Gym !== 'object' ||
      Array.isArray(Gym) ||
      !Object.entries(Gym).every(([slug, station]) => validStation(slug, station)))
  )
    return false;
  return [Home, Park].every(
    (profile) =>
      profile === null ||
      (profile &&
        [profile.pullUpBar, profile.bench, profile.parallelBars].every(
          (v) => typeof v === 'boolean',
        ) &&
        [profile.perHand, profile.total, profile.added].every(
          (weights) =>
            Array.isArray(weights) &&
            weights.length <= 100 &&
            weights.every((n, i) => Number.isFinite(n) && n > (weights[i - 1] ?? 0) && n <= 200),
        )),
  );
}

export async function readEquipment() {
  const value = await preferences.get(key);
  if (!value) return empty;
  if (!validSnapshot(value) || (value.conflict && !validSnapshot(value.conflict)))
    throw new Error('Equipment storage unavailable');
  return value;
}

function sameVersion(a: LocalEquipment, b: LocalEquipment) {
  return (
    a.revision === b.revision &&
    a.pending === b.pending &&
    a.conflict?.revision === b.conflict?.revision
  );
}

export function editEquipment(base: LocalEquipment, settings: EquipmentSettings | 'server') {
  return db.transaction('rw', preferences, async () => {
    const local = await readEquipment();
    if (!sameVersion(base, local))
      throw new Error('Equipment changed. Review the latest profiles.');
    if (settings === 'server') {
      if (local.conflict) await preferences.put(local.conflict, key);
      return;
    }
    if (!validSnapshot({ revision: local.revision, settings }))
      throw new Error('Invalid equipment settings');
    await preferences.put(
      {
        settings,
        revision: local.conflict?.revision ?? local.revision,
        pending: crypto.randomUUID(),
      },
      key,
    );
  });
}

export function sameSettings(a: EquipmentSettings, b: EquipmentSettings) {
  if (a.active !== b.active) return false;
  if (!!a.Gym !== !!b.Gym || Object.keys(a.Gym ?? {}).length !== Object.keys(b.Gym ?? {}).length)
    return false;
  for (const [slug, station] of Object.entries(a.Gym ?? {})) {
    const other = b.Gym?.[slug];
    if (!other || station.increment !== other.increment || station.note !== other.note)
      return false;
  }
  return (['Home', 'Park'] as const).every((location) => {
    const x = a[location];
    const y = b[location];
    if (!x || !y) return x === y;
    return (
      x.bench === y.bench &&
      x.parallelBars === y.parallelBars &&
      x.pullUpBar === y.pullUpBar &&
      (['perHand', 'total', 'added'] as const).every((unit) => x[unit].join() === y[unit].join())
    );
  });
}

export async function syncEquipment() {
  const sent = await readEquipment();
  if (!navigator.onLine || sent.conflict) return;
  let remote: EquipmentSnapshot;
  if (sent.pending) {
    try {
      remote = await api.saveEquipment({ revision: sent.revision, settings: sent.settings });
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 409)) throw error;
      // A lost acknowledgement may already have applied precisely this edit.
      remote = await api.getEquipment();
    }
  } else {
    remote = await api.getEquipment();
  }
  if (!validSnapshot(remote)) throw new Error('Invalid equipment response');
  await db.transaction('rw', preferences, async () => {
    const local = await readEquipment();
    if (!sameVersion(local, sent)) return;
    if (
      (local.pending || local.revision > remote.revision) &&
      !sameSettings(local.settings, remote.settings)
    ) {
      await preferences.put({ ...local, conflict: remote }, key);
    } else if (local.pending || local.revision !== remote.revision) {
      await preferences.put(remote, key);
    }
  });
}

export function useEquipment(enabled: boolean) {
  const [local, setLocal] = useState<LocalEquipment>();
  const [error, setError] = useState('');
  const refresh = useCallback(async () => {
    if (!enabled) return;
    try {
      await syncEquipment();
      setError('');
    } catch {
      setError('Equipment sync unavailable. Retry when connected.');
    }
  }, [enabled]);
  useEffect(() => {
    if (!enabled) return;
    const sub = liveQuery(readEquipment).subscribe({
      next: setLocal,
      error: () => setError('Local equipment storage unavailable.'),
    });
    void refresh();
    window.addEventListener('online', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      sub.unsubscribe();
      window.removeEventListener('online', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [enabled, refresh]);
  async function save(settings: EquipmentSettings | 'server') {
    if (!local) return;
    await editEquipment(local, settings);
    void refresh();
  }
  return { local, error, refresh, save };
}
