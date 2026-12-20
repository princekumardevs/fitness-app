import { fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, it, vi } from 'vitest';
import type { IPlanDay, ISetLog } from '@fitness-app/shared';
import { SessionLogger } from '../components/SessionLogger.tsx';
import { nextSetIndex } from '../workoutSummary.ts';

const press: ISetLog = {
  sessionId: 'workout',
  clientId: 'first',
  _id: 'server-first',
  exercise: 'incline-db-press',
  load: 12.5,
  loadUnit: 'perHand',
  reps: 10,
  rir: 2,
  setIndex: 1,
  isWarmup: false,
  updatedAt: '2026-12-21T06:00:00Z',
  skipNote: 'old note',
  status: 'done',
};
const hold: ISetLog = {
  ...press,
  exercise: 'wall-handstand',
  load: undefined,
  loadUnit: 'total',
  reps: undefined,
  seconds: 20,
  rir: undefined,
  assistance: 'prior variation',
};
const plan: IPlanDay = {
  key: 'D1',
  name: 'Upper',
  kind: 'training',
  program: 'hybrid',
  items: [press, hold].map(({ exercise }) => ({
    exercise,
    skill: exercise === hold.exercise,
    sets: 3,
    repMin: 8,
    repMax: 15,
    restSec: 90,
  })),
};

function logger(sets: ISetLog[]) {
  const save = vi.fn(async (_copy: unknown, _queued: (id: string) => void) => {});
  const timer = vi.fn();
  const update = vi.fn();
  const add = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SessionLogger
        session={{ _id: 'workout', date: '2026-12-21', planDayKey: 'D1', status: 'in_progress' }}
        planDay={plan}
        sets={sets}
        lastSetsByExercise={{}}
        onAddSet={add}
        onUpdateSet={update}
        onDeleteSet={vi.fn()}
        onFinishSession={vi.fn()}
        onBackToToday={vi.fn()}
        onTriggerTimer={timer}
        onLogCopy={save}
      />
    </QueryClientProvider>,
  );
  return { save, timer, update, add };
}

function openCopy() {
  fireEvent.click(screen.getByRole('button', { name: 'Copy set' }));
  return within(screen.getByRole('dialog', { name: /Copy set/ }));
}

it('requires a fresh rating, accepts zero and submits edited values once without source metadata', () => {
  const { save, timer, update } = logger([press]);
  const dialog = openCopy();
  expect(dialog.getByLabelText('kg per hand')).toHaveProperty('value', '12.5');
  expect(dialog.getByLabelText('Reps')).toHaveProperty('value', '10');
  expect(dialog.queryByRole('button', { pressed: true })).toBeNull();
  const log = dialog.getByRole('button', { name: 'Log set' });
  expect(log).toHaveProperty('disabled', true);
  fireEvent.change(dialog.getByLabelText('Reps'), { target: { value: '11' } });
  fireEvent.click(dialog.getByText('0'));
  expect(save).not.toHaveBeenCalled();
  fireEvent.click(log);
  fireEvent.submit(screen.getByRole('dialog'));
  expect(save).toHaveBeenCalledOnce();
  expect(save.mock.calls[0]![0]).toStrictEqual({
    exercise: press.exercise,
    loadUnit: 'perHand',
    load: 12.5,
    reps: 11,
    rir: 0,
  });
  expect(timer).not.toHaveBeenCalled();
  expect(update).not.toHaveBeenCalled();
  expect(press.reps).toBe(10);
});

it('keeps holds outside totals until logging and discards a cancelled draft', () => {
  const { save, timer, add } = logger([hold]);
  const draft = openCopy();
  expect(draft.getByLabelText('Seconds')).toHaveProperty('value', '20');
  expect(draft.getByLabelText('Assistance (optional)')).toHaveProperty('value', '');
  expect(draft.queryByText(/RIR/)).toBeNull();
  fireEvent.change(draft.getByLabelText('Seconds'), { target: { value: '34' } });
  expect(screen.getByText(/1\/6 sets/)).toBeTruthy();
  fireEvent.click(draft.getByText('Cancel'));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(save).not.toHaveBeenCalled();
  expect(timer).not.toHaveBeenCalled();
  const retry = openCopy();
  expect(retry.getByLabelText('Seconds')).toHaveProperty('value', '20');
  fireEvent.click(retry.getByRole('button', { name: 'Log attempt' }));
  expect(save.mock.calls[0]![0]).toStrictEqual({
    exercise: hold.exercise,
    loadUnit: 'total',
    seconds: 20,
  });
  expect(add).not.toHaveBeenCalled();
});

it('retains a failed draft for retry and starts rest only on local commit', async () => {
  const { save, timer } = logger([{ ...press, loadUnit: 'total' }]);
  save.mockRejectedValueOnce(new Error('private storage diagnostic'));
  save.mockImplementationOnce(async (_, queued) => queued('fresh'));
  const draft = openCopy();
  const load = draft.getByLabelText('kg total');
  fireEvent.click(draft.getByText('3+'));
  fireEvent.change(load, { target: { value: '201' } });
  expect(draft.getByText('Log set').closest('button')).toHaveProperty('disabled', true);
  fireEvent.change(load, { target: { value: '0' } });
  fireEvent.click(draft.getByRole('button', { name: 'Log set' }));
  expect((await draft.findByRole('alert')).textContent).toMatch(/Couldn’t save/);
  expect(timer).not.toHaveBeenCalled();
  fireEvent.click(draft.getByRole('button', { name: 'Log set' }));
  expect(save.mock.calls[1]![0]).toMatchObject({ loadUnit: 'total', load: 0, rir: 3 });
  expect(timer).toHaveBeenCalledWith(90, press.exercise);
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('excludes incomplete, planned, skipped, warm-up and deleted rows and keeps Add Set', () => {
  const rows: Partial<ISetLog>[] = [
    { rir: undefined },
    { reps: undefined },
    { status: 'planned' },
    { status: 'skipped' },
    { isWarmup: true },
    { deletedAt: press.updatedAt },
    { ...hold, seconds: 0 },
  ];
  const { add } = logger(rows.map((row, i) => ({ ...press, ...row, clientId: String(i) })));
  expect(screen.queryByRole('button', { name: 'Copy set' })).toBeNull();
  fireEvent.click(screen.getAllByText('Add Set')[0]!);
  expect(add).toHaveBeenCalledWith(press.exercise);
});

it('appends after the highest surviving index even after an earlier set was deleted', () => {
  expect(nextSetIndex([])).toBe(1);
  expect(nextSetIndex([{ ...press, setIndex: 3 }, press])).toBe(4);
});
