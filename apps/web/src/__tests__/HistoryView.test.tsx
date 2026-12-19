import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { HistoryView } from '../components/HistoryView.tsx';
import type { HistorySessionItem } from '../api/client.ts';
import type { IPlanDay } from '@fitness-app/shared';

describe('HistoryView', () => {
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
      items: [{ exercise: 'pull-up', sets: 4, repMin: 8, repMax: 12, restSec: 90 }],
    },
  ];

  const mockExercises = [
    { slug: 'incline-db-press', name: 'Incline DB Press' },
    { slug: 'pull-up', name: 'Pull Up' },
  ];

  const mockSessions: HistorySessionItem[] = [
    {
      _id: 'sess-1',
      date: '2026-11-10',
      planDayKey: 'D1',
      startedAt: '2026-11-10T10:00:00.000Z',
      finishedAt: '2026-11-10T10:55:00.000Z',
      durationMin: 55,
      totalHardSets: 8,
      hasPR: true,
      editedAt: '2026-11-10T12:00:00.000Z',
    },
    {
      _id: 'sess-2',
      date: '2026-11-05',
      planDayKey: 'D2',
      startedAt: '2026-11-05T10:00:00.000Z',
      finishedAt: '2026-11-05T10:45:00.000Z',
      durationMin: 45,
      totalHardSets: 6,
      hasPR: false,
    },
    {
      _id: 'sess-3',
      date: '2026-10-28',
      planDayKey: 'D1',
      startedAt: '2026-10-28T10:00:00.000Z',
      finishedAt: '2026-10-28T10:50:00.000Z',
      durationMin: 50,
      totalHardSets: 7,
      hasPR: false,
    },
  ];

  it('renders loading skeletons when isLoading is true', () => {
    const { container } = render(
      <HistoryView
        sessions={[]}
        planDays={mockPlanDays}
        isLoading={true}
        onSelectSession={vi.fn()}
      />,
    );

    const pulses = container.querySelectorAll('.animate-pulse');
    expect(pulses.length).toBeGreaterThan(0);
  });

  it('renders empty state when there are no sessions', () => {
    render(
      <HistoryView
        sessions={[]}
        planDays={mockPlanDays}
        isLoading={false}
        onSelectSession={vi.fn()}
      />,
    );

    expect(screen.getByText(/no workout history/i)).toBeTruthy();
  });

  it('groups sessions by month header and displays in order', () => {
    render(
      <HistoryView
        sessions={mockSessions}
        planDays={mockPlanDays}
        isLoading={false}
        onSelectSession={vi.fn()}
      />,
    );

    expect(screen.getByText(/November 2026/i)).toBeTruthy();
    expect(screen.getByText(/October 2026/i)).toBeTruthy();
  });

  it('displays session details including date, plan day name, duration, hard sets, and PR badge', () => {
    render(
      <HistoryView
        sessions={mockSessions}
        planDays={mockPlanDays}
        isLoading={false}
        onSelectSession={vi.fn()}
      />,
    );

    // D1 session details
    expect(screen.getAllByText(/Push A/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/55m/i)).toBeTruthy();
    expect(screen.getByText(/8 hard sets/i)).toBeTruthy();

    // PR badge
    expect(screen.getByTestId('pr-badge')).toBeTruthy();
  });

  it('displays "Edited" badge when editedAt is present', () => {
    render(
      <HistoryView
        sessions={mockSessions}
        planDays={mockPlanDays}
        isLoading={false}
        onSelectSession={vi.fn()}
      />,
    );

    expect(screen.getByText(/Edited/i)).toBeTruthy();
  });

  it('calls onSelectSession when a session row is clicked', () => {
    const onSelect = vi.fn();
    render(
      <HistoryView
        sessions={mockSessions}
        planDays={mockPlanDays}
        isLoading={false}
        onSelectSession={onSelect}
      />,
    );

    const sessionCard = screen.getByTestId('history-session-sess-1');
    fireEvent.click(sessionCard);
    expect(onSelect).toHaveBeenCalledWith('sess-1');
  });

  it('filters by plan day chip click', () => {
    const onSelectPlanDay = vi.fn();
    render(
      <HistoryView
        sessions={mockSessions}
        planDays={mockPlanDays}
        selectedPlanDay=""
        onSelectPlanDay={onSelectPlanDay}
        isLoading={false}
        onSelectSession={vi.fn()}
      />,
    );

    const d1Chip = screen.getByTestId('filter-chip-D1');
    fireEvent.click(d1Chip);
    expect(onSelectPlanDay).toHaveBeenCalledWith('D1');
  });

  it('filters by exercise dropdown selection', () => {
    const onSelectExercise = vi.fn();
    render(
      <HistoryView
        sessions={mockSessions}
        planDays={mockPlanDays}
        exercises={mockExercises}
        selectedExercise=""
        onSelectExercise={onSelectExercise}
        isLoading={false}
        onSelectSession={vi.fn()}
      />,
    );

    const exerciseSelect = screen.getByLabelText(/filter by exercise/i);
    fireEvent.change(exerciseSelect, { target: { value: 'pull-up' } });
    expect(onSelectExercise).toHaveBeenCalledWith('pull-up');
  });

  it('updates date filters on input change', () => {
    const onChangeDateRange = vi.fn();
    render(
      <HistoryView
        sessions={mockSessions}
        planDays={mockPlanDays}
        dateRange={{ from: '', to: '' }}
        onChangeDateRange={onChangeDateRange}
        isLoading={false}
        onSelectSession={vi.fn()}
      />,
    );

    const fromInput = screen.getByLabelText(/from date/i);
    fireEvent.change(fromInput, { target: { value: '2026-11-01' } });
    expect(onChangeDateRange).toHaveBeenCalledWith({ from: '2026-11-01', to: '' });
  });

  it('checks the remaining history pages when filters open and stops on failure', () => {
    const onFetchNextPage = vi.fn();
    const props = {
      planDays: mockPlanDays,
      sessions: mockSessions,
      onSelectSession: vi.fn(),
      hasNextPage: true,
      onFetchNextPage,
    };
    const { rerender } = render(<HistoryView {...props} />);
    const panel = screen.getByText('Filter').closest('details')!;
    panel.open = true;
    fireEvent(panel, new Event('toggle'));
    expect(onFetchNextPage).toHaveBeenCalledTimes(1);
    rerender(<HistoryView {...props} pageError />);
    expect(onFetchNextPage).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('alert').textContent).toContain('Incomplete');
    rerender(
      <HistoryView
        {...props}
        hasNextPage={false}
        sessions={[...mockSessions, { ...mockSessions[0]!, _id: 'older', planDayKey: 'D6' }]}
      />,
    );
    fireEvent.change(screen.getByLabelText('Saved program and workout'), {
      target: { value: 'Legacy · D6' },
    });
    expect(screen.getByTestId('history-session-older')).toBeDefined();
    expect(screen.queryByTestId('history-session-sess-1')).toBeNull();
  });
  it('shows Load More button when hasNextPage is true and fires onFetchNextPage', () => {
    const onFetchNextPage = vi.fn();
    render(
      <HistoryView
        sessions={mockSessions}
        planDays={mockPlanDays}
        hasNextPage={true}
        onFetchNextPage={onFetchNextPage}
        isLoading={false}
        onSelectSession={vi.fn()}
      />,
    );

    const loadMoreBtn = screen.getByRole('button', { name: /load more/i });
    fireEvent.click(loadMoreBtn);
    expect(onFetchNextPage).toHaveBeenCalledTimes(1);
  });

  it('renders "Log Past Workout" action button and fires onAddPastSession', () => {
    const onAddPast = vi.fn();
    render(
      <HistoryView
        sessions={mockSessions}
        planDays={mockPlanDays}
        onAddPastSession={onAddPast}
        isLoading={false}
        onSelectSession={vi.fn()}
      />,
    );

    const addBtn = screen.getByRole('button', { name: /log past workout/i });
    fireEvent.click(addBtn);
    expect(onAddPast).toHaveBeenCalledTimes(1);
  });

  it('renders Recycle Bin button and fires onOpenRecycleBin with count', () => {
    const onOpenRecycleBin = vi.fn();
    render(
      <HistoryView
        sessions={mockSessions}
        planDays={mockPlanDays}
        onOpenRecycleBin={onOpenRecycleBin}
        recycleBinCount={3}
        isLoading={false}
        onSelectSession={vi.fn()}
      />,
    );

    const binBtn = screen.getByRole('button', { name: /open recycle bin/i });
    expect(binBtn).toBeTruthy();
    expect(screen.getByText('3')).toBeTruthy();

    fireEvent.click(binBtn);
    expect(onOpenRecycleBin).toHaveBeenCalledTimes(1);
  });

  it('renders skipped badge and reason on skipped sessions', () => {
    const sessionsWithSkipped: HistorySessionItem[] = [
      {
        _id: 'sess-skip-1',
        date: '2026-11-12',
        planDayKey: 'D1',
        status: 'skipped',
        skipReason: 'sick',
        totalHardSets: 0,
        durationMin: 0,
        hasPR: false,
      },
    ];

    render(
      <HistoryView
        sessions={sessionsWithSkipped}
        planDays={mockPlanDays}
        isLoading={false}
        onSelectSession={vi.fn()}
      />,
    );

    expect(screen.getByTestId('skip-badge')).toBeTruthy();
    expect(screen.getByText(/Skipped: Sick \/ Illness/i)).toBeTruthy();
  });
});
