import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { TodayView } from '../components/TodayView.tsx';
import type { IPlanDay } from '@fitness-app/shared';

describe('TodayView', () => {
  const mockPlanDays: IPlanDay[] = [
    {
      key: 'D1',
      name: 'Push A',
      kind: 'training',
      items: [
        { exercise: 'incline-db-press', sets: 4, repMin: 12, repMax: 20, restSec: 90 },
        { exercise: 'lateral-raise', sets: 4, repMin: 12, repMax: 20, restSec: 60 },
      ],
    },
    {
      key: 'D7',
      name: 'Rest',
      kind: 'rest',
      items: [],
    },
  ];

  it('renders today workout information and exercises', () => {
    render(
      <TodayView
        dateStr="2026-11-02"
        planDays={mockPlanDays}
        selectedKey="D1"
        onSelectKey={vi.fn()}
        onStartSession={vi.fn()}
      />,
    );

    expect(screen.getByText(/Push A/i)).toBeTruthy();
    expect(screen.getByText(/incline db press/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /start workout/i })).toBeTruthy();
  });

  it('allows overriding the plan day via selector buttons', () => {
    const onSelectKey = vi.fn();
    render(
      <TodayView
        dateStr="2026-11-02"
        planDays={mockPlanDays}
        selectedKey="D1"
        onSelectKey={onSelectKey}
        onStartSession={vi.fn()}
      />,
    );

    const d7Btn = screen.getByRole('button', { name: /D7/i });
    fireEvent.click(d7Btn);
    expect(onSelectKey).toHaveBeenCalledWith('D7');
  });

  it('shows rest day card on rest days', () => {
    render(
      <TodayView
        dateStr="2026-11-01"
        planDays={mockPlanDays}
        selectedKey="D7"
        onSelectKey={vi.fn()}
        onStartSession={vi.fn()}
      />,
    );

    expect(screen.getByText(/Rest & Recover/i)).toBeTruthy();
  });
});
