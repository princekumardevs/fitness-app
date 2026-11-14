import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { AddPastSessionModal } from '../components/AddPastSessionModal.tsx';
import type { IPlanDay } from '@fitness-app/shared';

describe('AddPastSessionModal', () => {
  const mockPlanDays: IPlanDay[] = [
    {
      key: 'D1',
      name: 'Push A',
      kind: 'training',
      items: [{ exercise: 'incline-db-press', sets: 4, repMin: 12, repMax: 20, restSec: 90 }],
    },
    {
      key: 'D2',
      name: 'Pull A',
      kind: 'training',
      items: [{ exercise: 'lat-pulldown', sets: 4, repMin: 10, repMax: 15, restSec: 90 }],
    },
  ];

  it('renders nothing when isOpen is false', () => {
    const { container } = render(
      <AddPastSessionModal
        isOpen={false}
        onClose={vi.fn()}
        planDays={mockPlanDays}
        onSubmit={vi.fn()}
      />,
    );
    expect(container.firstChild).toBeNull();
  });

  it('renders modal with title, plan days, date picker, and prefill checkbox', () => {
    render(
      <AddPastSessionModal
        isOpen={true}
        onClose={vi.fn()}
        planDays={mockPlanDays}
        onSubmit={vi.fn()}
      />,
    );

    expect(screen.getByText(/log past workout/i)).toBeTruthy();
    expect(screen.getByLabelText(/workout date/i)).toBeTruthy();
    expect(screen.getByText(/Push A/i)).toBeTruthy();
    expect(screen.getByText(/Pull A/i)).toBeTruthy();
    expect(screen.getByLabelText(/prefill exercises from plan/i)).toBeTruthy();
  });

  it('shows error if a future date is selected', async () => {
    render(
      <AddPastSessionModal
        isOpen={true}
        onClose={vi.fn()}
        planDays={mockPlanDays}
        onSubmit={vi.fn()}
      />,
    );

    const dateInput = screen.getByLabelText(/workout date/i);
    // 2099-01-01 is definitely in the future
    fireEvent.change(dateInput, { target: { value: '2099-01-01' } });

    const submitBtn = screen.getByRole('button', { name: /save workout|create session/i });
    fireEvent.click(submitBtn);

    expect(await screen.findByText(/cannot be in the future/i)).toBeTruthy();
  });

  it('shows non-blocking warning when date matches an existing session', () => {
    render(
      <AddPastSessionModal
        isOpen={true}
        onClose={vi.fn()}
        planDays={mockPlanDays}
        existingSessionDates={['2026-11-08']}
        onSubmit={vi.fn()}
      />,
    );

    const dateInput = screen.getByLabelText(/workout date/i);
    fireEvent.change(dateInput, { target: { value: '2026-11-08' } });

    expect(screen.getByText(/already logged for this date/i)).toBeTruthy();
  });

  it('submits valid data when form is saved', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(
      <AddPastSessionModal
        isOpen={true}
        onClose={vi.fn()}
        planDays={mockPlanDays}
        onSubmit={onSubmit}
      />,
    );

    const dateInput = screen.getByLabelText(/workout date/i);
    fireEvent.change(dateInput, { target: { value: '2026-11-05' } });

    // Select D2
    const d2Chip = screen.getByRole('button', { name: /pull a/i });
    fireEvent.click(d2Chip);

    const notesInput = screen.getByPlaceholderText(/notes/i);
    fireEvent.change(notesInput, { target: { value: 'Great back session' } });

    const submitBtn = screen.getByRole('button', { name: /save workout|create session/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          date: '2026-11-05',
          planDayKey: 'D2',
          notes: 'Great back session',
          prefillFromPlan: true,
        }),
      );
    });
  });

  it('calls onClose when cancel button is clicked', () => {
    const onClose = vi.fn();
    render(
      <AddPastSessionModal
        isOpen={true}
        onClose={onClose}
        planDays={mockPlanDays}
        onSubmit={vi.fn()}
      />,
    );

    const cancelBtn = screen.getByRole('button', { name: /cancel/i });
    fireEvent.click(cancelBtn);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
