import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { SetRow } from '../components/SetRow.tsx';

describe('SetRow', () => {
  const defaultSet = {
    _id: 'set-1',
    sessionId: 'session-1',
    exercise: 'incline-db-press',
    setIndex: 1,
    load: 12.5,
    loadUnit: 'perHand' as const,
    reps: 15,
    rir: 1,
    isWarmup: false,
    clientId: 'client-1',
    updatedAt: new Date().toISOString(),
  };

  it('renders set index, load, reps, and selected RIR', () => {
    render(
      <SetRow
        set={defaultSet}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />,
    );

    expect(screen.getAllByText('1').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByDisplayValue('12.5')).toBeTruthy();
    expect(screen.getByDisplayValue('15')).toBeTruthy();
  });

  it('increments and decrements load by 2.5 kg via steppers', () => {
    const onUpdate = vi.fn();
    render(
      <SetRow
        set={defaultSet}
        onUpdate={onUpdate}
        onDelete={vi.fn()}
      />,
    );

    const plusLoadBtn = screen.getByRole('button', { name: /\+2\.5/i });
    fireEvent.click(plusLoadBtn);
    expect(onUpdate).toHaveBeenCalledWith(expect.objectContaining({ load: 15 }));

    const minusLoadBtn = screen.getByRole('button', { name: /-2\.5/i });
    fireEvent.click(minusLoadBtn);
    expect(onUpdate).toHaveBeenCalledWith(expect.objectContaining({ load: 10 }));
  });

  it('updates RIR when a chip is tapped', () => {
    const onUpdate = vi.fn();
    render(
      <SetRow
        set={defaultSet}
        onUpdate={onUpdate}
        onDelete={vi.fn()}
      />,
    );

    const rir0Btn = screen.getByRole('button', { name: /^0$/ });
    fireEvent.click(rir0Btn);
    expect(onUpdate).toHaveBeenCalledWith(expect.objectContaining({ rir: 0 }));
  });

  it('toggles warmup mode', () => {
    const onUpdate = vi.fn();
    render(
      <SetRow
        set={defaultSet}
        onUpdate={onUpdate}
        onDelete={vi.fn()}
      />,
    );

    const warmupBtn = screen.getByRole('button', { name: /warmup/i });
    fireEvent.click(warmupBtn);
    expect(onUpdate).toHaveBeenCalledWith(expect.objectContaining({ isWarmup: true }));
  });

  it('calls onDelete when delete button is tapped', () => {
    const onDelete = vi.fn();
    render(
      <SetRow
        set={defaultSet}
        onUpdate={vi.fn()}
        onDelete={onDelete}
      />,
    );

    const deleteBtn = screen.getByRole('button', { name: /delete set/i });
    fireEvent.click(deleteBtn);
    expect(onDelete).toHaveBeenCalled();
  });
});
