import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { TodayView } from '../components/TodayView.tsx';
import type { IPlanDay, PainWarning } from '@fitness-app/shared';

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

  it('keeps selection available without offering a false start while loading, missing or failed', () => {
    const props = {
      dateStr: '2026-11-02',
      planDays: mockPlanDays,
      selectedKey: 'D1' as const,
      onSelectKey: vi.fn(),
      onStartSession: vi.fn(),
      onRetry: vi.fn(),
    };
    const { rerender } = render(<TodayView {...props} loading />);
    expect(screen.getByText(/Checking today/)).toBeTruthy();
    expect(screen.queryByText('Start Workout')).toBeNull();
    rerender(<TodayView {...props} unavailable />);
    fireEvent.click(screen.getByText('Retry'));
    expect(props.onRetry).toHaveBeenCalledOnce();
    rerender(<TodayView {...props} planDays={[]} />);
    expect(screen.getByText(/No plan available/)).toBeTruthy();
    expect(screen.queryByText('Start Workout')).toBeNull();
    fireEvent.click(screen.getByText('D7'));
    expect(props.onSelectKey).toHaveBeenCalledWith('D7');
  });

  it('distinguishes push and pull in the week strip', () => {
    render(
      <TodayView
        dateStr="2026-11-02"
        planDays={[...mockPlanDays, { key: 'D2', name: 'Pull A', kind: 'training', items: [] }]}
        selectedKey="D1"
        onSelectKey={vi.fn()}
        onStartSession={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: 'D1' }).textContent).toContain('PsA');
    expect(screen.getByRole('button', { name: 'D2' }).textContent).toContain('PlA');
  });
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

    const d7Button = screen.getByRole('button', { name: 'D7' });
    fireEvent.click(d7Button);
    expect(onSelectKey).toHaveBeenCalledWith('D7');
  });

  it('renders Rest card when current selected day kind is rest', () => {
    render(
      <TodayView
        dateStr="2026-11-08"
        planDays={mockPlanDays}
        selectedKey="D7"
        onSelectKey={vi.fn()}
        onStartSession={vi.fn()}
      />,
    );

    expect(screen.getByText(/Rest & Recover/i)).toBeTruthy();
  });

  it('renders Skip Today button and opens bottom sheet on click', () => {
    const onSkipDay = vi.fn();
    render(
      <TodayView
        dateStr="2026-11-02"
        planDays={mockPlanDays}
        selectedKey="D1"
        onSelectKey={vi.fn()}
        onStartSession={vi.fn()}
        onSkipDay={onSkipDay}
      />,
    );

    const skipBtn = screen.getByRole('button', { name: /Skip Today/i });
    expect(skipBtn).toBeTruthy();
    fireEvent.click(skipBtn);

    // Bottom sheet is now open
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByText(/Sick \/ Illness/i)).toBeTruthy();
  });

  it('renders skipped state with badge and undo button when isSkipped is true', () => {
    const onUndoSkipDay = vi.fn();
    render(
      <TodayView
        dateStr="2026-11-02"
        planDays={mockPlanDays}
        selectedKey="D1"
        onSelectKey={vi.fn()}
        onStartSession={vi.fn()}
        isSkipped={true}
        skipReason="sick"
        skipNote="Fever and chills"
        onUndoSkipDay={onUndoSkipDay}
      />,
    );

    expect(screen.getByText(/Workout Skipped/i)).toBeTruthy();
    expect(screen.getByText(/Sick \/ Illness/i)).toBeTruthy();
    expect(screen.getByText(/Fever and chills/i)).toBeTruthy();

    const undoBtn = screen.getByRole('button', { name: /Undo Skip/i });
    expect(undoBtn).toBeTruthy();
    fireEvent.click(undoBtn);
    expect(onUndoSkipDay).toHaveBeenCalled();
  });

  it('renders pain warning alert banner when painWarnings are provided', () => {
    const warnings: PainWarning[] = [
      {
        bodyArea: 'shoulder',
        count: 3,
        severityAvg: 3.5,
        dates: ['2026-11-01', '2026-11-05', '2026-11-10'],
        warning:
          'Warning: Pain in shoulder has been logged 3 times in the last 14 days (avg severity 3.5/5).',
      },
    ];

    render(
      <TodayView
        dateStr="2026-11-14"
        planDays={mockPlanDays}
        selectedKey="D1"
        onSelectKey={vi.fn()}
        onStartSession={vi.fn()}
        painWarnings={warnings}
      />,
    );

    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.getByText(/Recurring Pain Warning/i)).toBeTruthy();
    expect(screen.getByText(/Pain in shoulder has been logged 3 times/i)).toBeTruthy();
  });
});
