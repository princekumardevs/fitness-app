import 'fake-indexeddb/auto';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  defaultEquipment,
  type EquipmentSettings,
  type EquipmentSnapshot,
} from '@fitness-app/shared';
import { api, ApiError } from '../api/client.ts';
import { editEquipment, readEquipment, syncEquipment } from '../db/equipment.ts';
import { EquipmentPanel } from '../components/EquipmentPanel.tsx';
import { WarmupPreview } from '../components/WarmupPreview.tsx';

const profile = {
  perHand: [5, 5.6, 10, 15],
  total: [],
  added: [],
  bench: true,
  pullUpBar: false,
  parallelBars: false,
};
const settings: EquipmentSettings = { ...defaultEquipment, Home: profile, active: 'Home' };
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('keeps pending edits through failure, lost acknowledgement and duplicate replay', async () => {
  const base = await readEquipment();
  await editEquipment(base, settings);
  const pending = await readEquipment();
  expect(pending.pending).toBeTruthy();
  await expect(editEquipment(base, defaultEquipment)).rejects.toThrow();
  const save = vi
    .spyOn(api, 'saveEquipment')
    .mockRejectedValueOnce(new TypeError())
    .mockRejectedValue(new ApiError('Conflict', 409));
  await expect(syncEquipment()).rejects.toThrow();
  expect(await readEquipment()).toEqual(pending);
  const remote = { revision: base.revision + 1, settings };
  vi.spyOn(api, 'getEquipment').mockResolvedValue(remote);
  await Promise.all([syncEquipment(), syncEquipment()]);
  expect(await readEquipment()).toEqual(remote);
  expect(save).toHaveBeenCalledWith({ revision: base.revision, settings });
});

it('rejects stale acknowledgements and requires an explicit choice after another device saves', async () => {
  const base = await readEquipment();
  await editEquipment(base, settings);
  let release!: (value: EquipmentSnapshot) => void;
  const response = new Promise<EquipmentSnapshot>((resolve) => {
    release = resolve;
  });
  const save = vi
    .spyOn(api, 'saveEquipment')
    .mockReturnValueOnce(response)
    .mockRejectedValue(new ApiError('Conflict', 409));
  const first = syncEquipment();
  await vi.waitFor(() => expect(save).toHaveBeenCalledOnce());
  await editEquipment(await readEquipment(), defaultEquipment);
  const remote = { revision: base.revision + 1, settings };
  release(remote);
  await first;
  expect((await readEquipment()).settings).toEqual(defaultEquipment);
  vi.spyOn(api, 'getEquipment').mockResolvedValue(remote);
  await syncEquipment();
  const conflicted = await readEquipment();
  expect(conflicted.conflict).toEqual(remote);
  await syncEquipment();
  expect(save).toHaveBeenCalledTimes(2);
  await editEquipment(conflicted, 'server');
  expect(await readEquipment()).toEqual(remote);
});

it('rebases a deliberate keep-device choice on the reviewed server revision', async () => {
  const base = await readEquipment();
  await editEquipment(base, settings);
  const remote = { revision: base.revision + 2, settings: defaultEquipment };
  const save = vi
    .spyOn(api, 'saveEquipment')
    .mockRejectedValueOnce(new ApiError('Conflict', 409))
    .mockResolvedValue({ revision: remote.revision + 1, settings });
  vi.spyOn(api, 'getEquipment').mockResolvedValue(remote);
  await syncEquipment();
  await editEquipment(await readEquipment(), settings);
  await syncEquipment();
  expect(save).toHaveBeenLastCalledWith({ revision: remote.revision, settings });
  expect((await readEquipment()).pending).toBeUndefined();
});

it('leaves examples inactive until a valid confirmation, including empty inventory', async () => {
  const save = vi.fn();
  render(
    <EquipmentPanel
      local={{ revision: 0, settings: defaultEquipment }}
      save={save}
      error=""
      refresh={vi.fn()}
    />,
  );
  fireEvent.click(screen.getByText(/Equipment · Default/));
  fireEvent.click(screen.getByText('Set up Home'));
  const field = screen.getByLabelText(/Dumbbells/);
  expect(field).toHaveProperty('value', '2.5, 5, 5.6, 7.5, 10, 12.5, 15');
  fireEvent.change(field, { target: { value: '5, -10' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save and use Home' }));
  expect(screen.getByRole('alert').textContent).toContain('Use commas');
  expect(save).not.toHaveBeenCalled();
  fireEvent.change(field, { target: { value: '' } });
  fireEvent.click(screen.getByLabelText('Bench'));
  fireEvent.click(screen.getByRole('button', { name: 'Save and use Home' }));
  expect(save).toHaveBeenCalledWith({
    ...settings,
    Home: { ...profile, perHand: [], bench: false },
  });
  expect(await screen.findByText('Set up Home')).toBeTruthy();
});

it('keeps an editable warm-up on failure, guards rapid taps and excludes logged steps', async () => {
  const onLog = vi.fn().mockRejectedValueOnce(new Error()).mockResolvedValue(undefined);
  const props = {
    slug: 'incline-db-press',
    profile,
    advice: { unit: 'perHand', load: 15, message: '' },
    onLog,
  } as const;
  const { rerender } = render(<WarmupPreview {...props} sets={[]} />);
  fireEvent.click(screen.getByText('Preview warm-up'));
  fireEvent.change(screen.getByLabelText('Warm-up 1 reps'), { target: { value: '0' } });
  expect(screen.getByText('Log warm-up 1').closest('button')).toHaveProperty('disabled', true);
  fireEvent.change(screen.getByLabelText('Warm-up 1 reps'), { target: { value: '7' } });
  fireEvent.change(screen.getByLabelText('Warm-up 1 kg per hand'), { target: { value: '5.6' } });
  expect(onLog).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Log warm-up 1'));
  await screen.findByText(/Couldn’t log/);
  fireEvent.click(screen.getByText('Log warm-up 1'));
  fireEvent.click(screen.getByText('Log warm-up 1'));
  expect(onLog).toHaveBeenCalledTimes(2);
  expect(onLog).toHaveBeenCalledWith({
    exercise: props.slug,
    load: 5.6,
    loadUnit: 'perHand',
    reps: 7,
  });
  const row = {
    exercise: props.slug,
    sessionId: 'id',
    clientId: 'first',
    updatedAt: '',
    setIndex: 1,
    isWarmup: true,
    load: 5.6,
    loadUnit: 'perHand',
    reps: 7,
  } as const;
  rerender(<WarmupPreview {...props} sets={[row]} />);
  expect(screen.queryByText('Log warm-up 1')).toBeNull();
  expect(screen.getByText('Log warm-up 2')).toBeTruthy();
  rerender(<WarmupPreview {...props} sets={[]} />);
  fireEvent.click(screen.getByText('Log warm-up 1'));
  expect(onLog).toHaveBeenCalledTimes(3);
  rerender(<WarmupPreview {...props} sets={[row, { ...row, clientId: 'next', load: 10 }]} />);
  expect(screen.queryByText('Preview warm-up')).toBeNull();
});
