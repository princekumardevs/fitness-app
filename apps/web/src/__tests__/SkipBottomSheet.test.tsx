import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { SkipBottomSheet } from '../components/SkipBottomSheet.tsx';

describe('SkipBottomSheet', () => {
  it('does not render when isOpen is false', () => {
    const { container } = render(
      <SkipBottomSheet isOpen={false} onClose={vi.fn()} level="day" onConfirm={vi.fn()} />,
    );
    expect(container.firstChild).toBeNull();
  });

  it('renders all 8 skip reasons with accessible role', () => {
    render(<SkipBottomSheet isOpen={true} onClose={vi.fn()} level="day" onConfirm={vi.fn()} />);

    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByText(/Sick \/ Illness/i)).toBeTruthy();
    expect(screen.getByText(/Injury \/ Pain/i)).toBeTruthy();
    expect(screen.getByText(/Fatigue \/ Poor Sleep/i)).toBeTruthy();
    expect(screen.getByText(/No Time \/ Busy/i)).toBeTruthy();
    expect(screen.getByText(/^Travel$/i)).toBeTruthy();
    expect(screen.getByText(/Equipment Issue/i)).toBeTruthy();
    expect(screen.getByText(/Low Motivation/i)).toBeTruthy();
    expect(screen.getByText(/Other Reason/i)).toBeTruthy();
  });

  it('reveals body area and severity inputs when injury_pain is selected', () => {
    render(
      <SkipBottomSheet isOpen={true} onClose={vi.fn()} level="exercise" onConfirm={vi.fn()} />,
    );

    // Click Injury / Pain
    fireEvent.click(screen.getByText(/Injury \/ Pain/i));

    expect(screen.getByPlaceholderText(/e\.g\. Left shoulder/i)).toBeTruthy();
    expect(screen.getByText(/Pain Severity \(1–5\)/i)).toBeTruthy();
  });

  it('reveals shift week and multi-day options for day-level skip', () => {
    render(<SkipBottomSheet isOpen={true} onClose={vi.fn()} level="day" onConfirm={vi.fn()} />);

    expect(screen.getByText(/Shift Week/i)).toBeTruthy();
    expect(screen.getByText(/Skip Only/i)).toBeTruthy();
    expect(screen.getByText(/Skip multiple days/i)).toBeTruthy();
  });

  it('requires an end date and switches a range to Skip Only', () => {
    const onConfirm = vi.fn();
    render(<SkipBottomSheet isOpen onClose={vi.fn()} level="day" onConfirm={onConfirm} />);
    const shift = screen.getByRole('button', { name: /Shift Week/i });
    fireEvent.click(shift);
    fireEvent.click(screen.getByRole('checkbox'));
    expect(shift.hasAttribute('disabled')).toBe(true);
    expect(shift.getAttribute('aria-pressed')).toBe('false');
    const confirm = screen.getByRole('button', { name: /Confirm Skip/i });
    fireEvent.click(confirm);
    expect(onConfirm).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Through'), { target: { value: '2099-01-03' } });
    fireEvent.click(confirm);
    expect(onConfirm).toHaveBeenCalledWith(
      expect.objectContaining({
        shiftRestOfWeek: false,
        multiDayEnd: '2099-01-03',
      }),
    );
  });

  it('calls onConfirm with selected reason and options on Confirm button click', () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();

    render(<SkipBottomSheet isOpen={true} onClose={onClose} level="day" onConfirm={onConfirm} />);

    // Select Sick
    fireEvent.click(screen.getByText(/Sick \/ Illness/i));

    // Select Shift Week
    fireEvent.click(screen.getByText(/Shift Week/i));

    // Click Confirm
    fireEvent.click(screen.getByRole('button', { name: /Confirm Skip/i }));

    expect(onConfirm).toHaveBeenCalledWith({
      skipReason: 'sick',
      skipNote: undefined,
      shiftRestOfWeek: true,
    });
    expect(onClose).toHaveBeenCalled();
  });
});
