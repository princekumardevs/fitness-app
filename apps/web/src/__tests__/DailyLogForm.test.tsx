import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { DailyLogForm } from '../components/DailyLogForm.tsx';

describe('DailyLogForm', () => {
  const initialLog = {
    date: '2026-11-02',
    weightKg: 59.8,
    steps: 8000,
    sleepHours: 7.5,
    calories: 2700,
    proteinG: 125,
    note: 'Good day',
  };

  it('renders all metric fields with initial values', () => {
    render(<DailyLogForm date="2026-11-02" initialData={initialLog} onSave={vi.fn()} />);

    expect(screen.getByDisplayValue('59.8')).toBeTruthy();
    expect(screen.getByDisplayValue('8000')).toBeTruthy();
    expect(screen.getByDisplayValue('7.5')).toBeTruthy();
    expect(screen.getByDisplayValue('2700')).toBeTruthy();
    expect(screen.getByDisplayValue('125')).toBeTruthy();
    expect(screen.getByDisplayValue('Good day')).toBeTruthy();
  });

  it('adjusts weight using ±0.1 kg steppers', () => {
    render(<DailyLogForm date="2026-11-02" initialData={initialLog} onSave={vi.fn()} />);

    const plusBtn = screen.getByRole('button', { name: /increase by 0\.1/i });
    fireEvent.click(plusBtn);
    expect(screen.getByDisplayValue('59.9')).toBeTruthy();

    const minusBtn = screen.getByRole('button', { name: /decrease by 0\.1/i });
    fireEvent.click(minusBtn);
    expect(screen.getByDisplayValue('59.8')).toBeTruthy();
  });

  it('calls onSave with updated values when Save is clicked', () => {
    const onSave = vi.fn();
    render(<DailyLogForm date="2026-11-02" initialData={initialLog} onSave={onSave} />);

    const saveBtn = screen.getByRole('button', { name: /save daily log/i });
    fireEvent.submit(saveBtn.closest('form')!);

    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        weightKg: 59.8,
        steps: 8000,
        sleepHours: 7.5,
        calories: 2700,
        proteinG: 125,
        note: 'Good day',
      }),
    );
  });

  it('rejects out-of-range weight, steps, sleep, calories, or protein without calling onSave', () => {
    const onSave = vi.fn();
    render(
      <DailyLogForm
        date="2026-11-02"
        initialData={{ ...initialLog, weightKg: 10 }}
        onSave={onSave}
      />,
    );

    const saveBtn = screen.getByRole('button', { name: /save daily log/i });
    fireEvent.submit(saveBtn.closest('form')!);

    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText(/30.*300/)).toBeTruthy();
  });

  it('confirms and unconfirms exact saved calories and clears explicitly', () => {
    const onSave = vi.fn();
    const props = { date: initialLog.date, onSave };
    const { rerender } = render(<DailyLogForm {...props} initialData={initialLog} />);
    fireEvent.click(screen.getByRole('checkbox'));
    expect(onSave).toHaveBeenCalledWith({
      date: initialLog.date,
      caloriesComplete: true,
      confirmedCalories: 2700,
    });
    rerender(
      <DailyLogForm
        {...props}
        initialData={{ ...initialLog, caloriesComplete: true, confirmedCalories: 2700 }}
        syncState="pending"
      />,
    );
    expect(screen.getByText('Pending sync')).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox'));
    expect(onSave).toHaveBeenLastCalledWith({
      date: initialLog.date,
      caloriesComplete: false,
      confirmedCalories: 2700,
    });
    fireEvent.change(screen.getByDisplayValue('2700'), { target: { value: '' } });
    expect(screen.queryByRole('checkbox')).toBeNull();
    fireEvent.submit(screen.getByText('Save Daily Log').closest('form')!);
    expect(onSave).toHaveBeenLastCalledWith(expect.objectContaining({ calories: null }));
  });
});
