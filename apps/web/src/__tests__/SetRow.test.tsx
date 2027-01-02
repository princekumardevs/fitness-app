import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { SetRow } from '../components/SetRow.tsx';
import type { ISetLog } from '@fitness-app/shared';

describe('SetRow', () => {
  const defaultSet: ISetLog = {
    _id: 'set-1',
    sessionId: 'session-1',
    exercise: 'incline-db-press',
    setIndex: 1,
    load: 12.5,
    loadUnit: 'perHand' as const,
    reps: 15,
    rir: 1,
    isWarmup: false,
    status: 'done',
    clientId: 'client-1',
    updatedAt: new Date().toISOString(),
  };

  it('clears optional values without writing zero or replaying stale input', () => {
    const onUpdate = vi.fn();
    render(<SetRow set={defaultSet} onUpdate={onUpdate} onDelete={vi.fn()} />);
    for (const value of ['12.5', '15']) {
      const input = screen.getByDisplayValue(value);
      fireEvent.change(input, { target: { value: '22' } });
      fireEvent.change(input, { target: { value: '' } });
      fireEvent.blur(input);
    }
    expect(onUpdate.mock.calls).toStrictEqual([[{ load: undefined }], [{ reps: undefined }]]);
  });

  it('renders set index, load, reps, and selected RIR', () => {
    render(<SetRow set={defaultSet} onUpdate={vi.fn()} onDelete={vi.fn()} />);

    expect(screen.getAllByText('1').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByDisplayValue('12.5')).toBeTruthy();
    expect(screen.getByDisplayValue('15')).toBeTruthy();
  });

  it('preserves irregular inventory loads when checking the prefilled field', () => {
    const onUpdate = vi.fn();
    render(<SetRow set={{ ...defaultSet, load: 6.25 }} onUpdate={onUpdate} onDelete={vi.fn()} />);
    const field = screen.getByLabelText('Load (kg)');
    fireEvent.focus(field);
    fireEvent.blur(field);
    expect(onUpdate).not.toHaveBeenCalled();
    expect(field).toHaveProperty('value', '6.25');
  });

  it('steps from the visible Gym draft before the parent acknowledges blur', () => {
    const onUpdate = vi.fn();
    render(<SetRow gymStep={1.25} set={defaultSet} onUpdate={onUpdate} onDelete={vi.fn()} />);
    const load = screen.getByLabelText('Load (kg)');
    fireEvent.change(load, { target: { value: '40' } });
    fireEvent.blur(load);
    fireEvent.click(screen.getByLabelText('+1.25'));
    expect(onUpdate).toHaveBeenLastCalledWith({ load: 41.25 });
    fireEvent.click(screen.getByLabelText('-1.25'));
    expect(onUpdate).toHaveBeenLastCalledWith({ load: 40 });
    const reps = screen.getByLabelText('Reps');
    fireEvent.change(reps, { target: { value: '9' } });
    fireEvent.blur(reps);
    fireEvent.click(screen.getByLabelText('+1'));
    expect(onUpdate).toHaveBeenLastCalledWith({ reps: 10 });
  });

  it('increments and decrements load by 2.5 kg via steppers', () => {
    const onUpdate = vi.fn();
    render(<SetRow set={defaultSet} onUpdate={onUpdate} onDelete={vi.fn()} />);

    const plusLoadBtn = screen.getByRole('button', { name: /\+2\.5/i });
    fireEvent.click(plusLoadBtn);
    expect(onUpdate).toHaveBeenCalledWith(expect.objectContaining({ load: 15 }));

    const minusLoadBtn = screen.getByRole('button', { name: /-2\.5/i });
    fireEvent.click(minusLoadBtn);
    expect(onUpdate).toHaveBeenCalledWith(expect.objectContaining({ load: 10 }));
  });

  it('calls onSkip when Skip button is clicked', () => {
    const onSkip = vi.fn();
    render(<SetRow set={defaultSet} onUpdate={vi.fn()} onDelete={vi.fn()} onSkip={onSkip} />);

    const skipBtn = screen.getByRole('button', { name: /Skip set/i });
    expect(skipBtn).toBeTruthy();
    fireEvent.click(skipBtn);
    expect(onSkip).toHaveBeenCalled();
  });

  it('renders skipped state with badge and undo button when set.status is skipped', () => {
    const skippedSet: ISetLog = {
      ...defaultSet,
      status: 'skipped',
      skipReason: 'injury_pain',
      skipNote: 'Shoulder twinge',
    };
    const onUnskip = vi.fn();

    render(<SetRow set={skippedSet} onUpdate={vi.fn()} onDelete={vi.fn()} onUnskip={onUnskip} />);

    expect(screen.getByText(/Skipped \(Injury \/ Pain\)/i)).toBeTruthy();
    expect(screen.getByText(/Shoulder twinge/i)).toBeTruthy();

    const undoBtn = screen.getByRole('button', { name: /Undo set skip/i });
    expect(undoBtn).toBeTruthy();
    fireEvent.click(undoBtn);
    expect(onUnskip).toHaveBeenCalled();
  });
});
