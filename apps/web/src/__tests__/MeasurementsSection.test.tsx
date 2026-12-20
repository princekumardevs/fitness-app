import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MeasurementsSection } from '../components/MeasurementsSection.tsx';
import type { IMeasurement } from '@fitness-app/shared';

describe('MeasurementsSection', () => {
  const currentMeasurement: IMeasurement = {
    date: '2026-11-02',
    waist: 78.5,
    chest: 98,
    arm: 34.5,
    shoulders: 115,
    notes: 'Morning measurement',
  };

  const history: IMeasurement[] = [
    {
      date: '2026-10-26',
      waist: 79.5,
      chest: 97.5,
      arm: 34.0,
      shoulders: 114,
    },
    {
      date: '2026-11-02',
      waist: 78.5,
      chest: 98,
      arm: 34.5,
      shoulders: 115,
      notes: 'Morning measurement',
    },
  ];

  it('renders all measurement inputs with initial values', () => {
    render(
      <MeasurementsSection
        date="2026-11-02"
        currentMeasurement={currentMeasurement}
        history={history}
        onSave={vi.fn()}
      />,
    );

    expect(screen.getByDisplayValue('78.5')).toBeTruthy();
    expect(screen.getByDisplayValue('98')).toBeTruthy();
    expect(screen.getByDisplayValue('34.5')).toBeTruthy();
    expect(screen.getByDisplayValue('115')).toBeTruthy();
    expect(screen.getByDisplayValue('Morning measurement')).toBeTruthy();
  });

  it('calls onSave with updated values when Save Measurements is clicked', () => {
    const onSave = vi.fn();
    render(
      <MeasurementsSection
        date="2026-11-02"
        currentMeasurement={currentMeasurement}
        history={history}
        onSave={onSave}
      />,
    );

    const waistInput = screen.getByDisplayValue('78.5');
    fireEvent.change(waistInput, { target: { value: '78' } });

    const saveBtn = screen.getByRole('button', { name: /save measurements/i });
    fireEvent.submit(saveBtn.closest('form')!);

    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        waist: 78,
        chest: 98,
        arm: 34.5,
        shoulders: 115,
        notes: 'Morning measurement',
      }),
    );
  });

  it('keeps failed edits through a refresh and retries the draft without a saved badge', () => {
    const onSave = vi.fn();
    const props = { date: currentMeasurement.date, currentMeasurement, onSave };
    const view = render(<MeasurementsSection {...props} />);
    fireEvent.change(screen.getByDisplayValue('78.5'), { target: { value: '80' } });
    fireEvent.submit(screen.getByText('Save Measurements').closest('form')!);
    view.rerender(
      <MeasurementsSection {...props} currentMeasurement={{ ...currentMeasurement }} saveFailed />,
    );
    expect(screen.getByRole('alert').textContent).toMatch(/couldn’t save/i);
    expect(screen.queryByText(/✓ Saved/)).toBeNull();
    expect(screen.getByDisplayValue('80')).toBeTruthy();
    fireEvent.submit(screen.getByRole('button', { name: /retry/i }).closest('form')!);
    expect(onSave).toHaveBeenCalledTimes(2);
    expect(onSave).toHaveBeenLastCalledWith(expect.objectContaining({ waist: 80 }));
  });

  it('displays measurement history with calculated deltas', () => {
    render(
      <MeasurementsSection
        date="2026-11-02"
        currentMeasurement={currentMeasurement}
        history={history}
        onSave={vi.fn()}
      />,
    );

    expect(screen.getByText('2026-10-26')).toBeTruthy();
    // Delta waist: 78.5 - 79.5 = -1.0 cm
    expect(screen.getByText(/-1(\.0)? cm/i)).toBeTruthy();
    // Delta arm & chest: 34.5 - 34.0 = +0.5 cm, 98 - 97.5 = +0.5 cm
    expect(screen.getAllByText(/\+0\.5 cm/i).length).toBe(2);
  });

  it('rejects out-of-range measurements without calling onSave', () => {
    const onSave = vi.fn();
    render(
      <MeasurementsSection
        date="2026-11-02"
        currentMeasurement={{ ...currentMeasurement, waist: 10 }}
        history={history}
        onSave={onSave}
      />,
    );

    const saveBtn = screen.getByRole('button', { name: /save measurements/i });
    fireEvent.submit(saveBtn.closest('form')!);

    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toMatch(/40 and 200/i);
  });
});
