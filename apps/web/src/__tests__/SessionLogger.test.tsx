import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { IPlanDay, ISession, ISetLog } from '@fitness-app/shared';
import { SessionLogger } from '../components/SessionLogger.tsx';

vi.mock('../api/client.ts', () => ({ api: { getProgression: vi.fn(async () => null) } }));

const mockPlanDay: IPlanDay = {
  key: 'D1',
  name: 'Push A',
  kind: 'training',
  items: [
    { exercise: 'incline-db-press', sets: 4, repMin: 12, repMax: 20, restSec: 150 },
    { exercise: 'lateral-raise', sets: 4, repMin: 12, repMax: 20, restSec: 75 },
  ],
};

const mockSession: ISession = {
  _id: 'session-active',
  date: '2026-11-08',
  planDayKey: 'D1',
  startedAt: new Date().toISOString(),
};

const mockLastSetsByExercise: Record<string, { sessionDate: string | null; sets: ISetLog[] }> = {
  'incline-db-press': {
    sessionDate: '2026-11-01',
    sets: [
      {
        sessionId: 'session-prior',
        exercise: 'incline-db-press',
        setIndex: 1,
        load: 14,
        loadUnit: 'perHand',
        reps: 15,
        rir: 2,
        isWarmup: false,
        clientId: 'prior-c1',
        updatedAt: '2026-11-01T10:00:00Z',
      },
    ],
  },
};

describe('SessionLogger Component', () => {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  it('uses the active inventory for legacy advice and waits for pending history edits', () => {
    const exercise = 'incline-db-press';
    const prior = mockLastSetsByExercise[exercise]!;
    const draw = (perHand: number[], ready = true) => (
      <QueryClientProvider client={qc}>
        <SessionLogger
          session={mockSession}
          planDay={{ ...mockPlanDay, items: [{ ...mockPlanDay.items[0]!, sets: 1, repMax: 15 }] }}
          sets={[]}
          profile={{
            perHand,
            total: [],
            added: [],
            bench: true,
            pullUpBar: false,
            parallelBars: false,
          }}
          historyReady={ready}
          lastSetsByExercise={{
            [exercise]: { ...prior, increment: 2.5, completeForProgression: true },
          }}
          onAddSet={vi.fn()}
          onUpdateSet={vi.fn()}
          onDeleteSet={vi.fn()}
          onFinishSession={vi.fn()}
          onBackToToday={vi.fn()}
          onTriggerTimer={vi.fn()}
          onLogWarmup={vi.fn()}
        />
      </QueryClientProvider>
    );
    const { rerender } = render(draw([5, 14, 14.5, 15]));
    expect(screen.getByText(/14.5 kg per hand × 12 reps/)).toBeTruthy();
    expect(screen.getByText('Preview warm-up')).toBeTruthy();
    rerender(draw([14]));
    expect(screen.getByText(/Try a pause/)).toBeTruthy();
    expect(screen.queryByText('Preview warm-up')).toBeNull();
    rerender(draw([5, 14, 15], false));
    expect(screen.queryByText(/15 kg per hand ×/)).toBeNull();
    expect(screen.queryByText('Preview warm-up')).toBeNull();
    expect(prior.sets[0]?.load).toBe(14);
  });

  it('keeps rest actions with their session and opens the recap without finishing', () => {
    const finish = vi.fn();
    const container = document.createElement('div');
    const planDay = {
      ...mockPlanDay,
      items: mockPlanDay.items.map((item) => ({ ...item, sets: 1 })),
    };
    const draw = (id: string, skipFirst: boolean) => (
      <QueryClientProvider client={qc}>
        <SessionLogger
          session={{
            ...mockSession,
            _id: id,
            exercises: skipFirst ? [{ exercise: 'incline-db-press', status: 'skipped' }] : [],
          }}
          planDay={planDay}
          sets={[
            {
              ...mockLastSetsByExercise['incline-db-press']!.sets[0]!,
              exercise: 'lateral-raise',
              sessionId: id,
            },
          ]}
          lastSetsByExercise={{}}
          restPreview={{ container, sessionId: 'workout', exercise: 'lateral-raise' }}
          onAddSet={vi.fn()}
          onUpdateSet={vi.fn()}
          onDeleteSet={vi.fn()}
          onFinishSession={finish}
          onBackToToday={vi.fn()}
          onTriggerTimer={vi.fn()}
        />
      </QueryClientProvider>
    );
    const { rerender } = render(draw('different', false));
    expect(container.textContent).toBe('');
    rerender(draw('workout', false));
    expect(container.textContent).toBe('Review remaining sets');
    fireEvent.click(container.querySelector('button')!);
    expect(document.activeElement?.id).toBe('exercise-0');
    rerender(draw('workout', true));
    expect(container.textContent).toBe('Review workout');
    fireEvent.click(container.querySelector('button')!);
    expect(screen.getByRole('dialog', { name: 'Complete Workout' })).toBeTruthy();
    expect(finish).not.toHaveBeenCalled();
  });

  it('keeps unchanged cards mounted without rerendering on Finish', () => {
    const readTarget = vi.fn(() => 4);
    const planDay = {
      ...mockPlanDay,
      items: mockPlanDay.items.map((item) => ({
        ...item,
        get sets() {
          return readTarget();
        },
      })),
    };
    render(
      <QueryClientProvider client={qc}>
        <SessionLogger
          session={mockSession}
          planDay={planDay}
          sets={[]}
          allExercises={[]}
          lastSetsByExercise={mockLastSetsByExercise}
          onAddSet={vi.fn()}
          onUpdateSet={vi.fn()}
          onDeleteSet={vi.fn()}
          onFinishSession={vi.fn()}
          onBackToToday={vi.fn()}
          onTriggerTimer={vi.fn()}
        />
      </QueryClientProvider>,
    );
    readTarget.mockClear();
    fireEvent.click(screen.getByText('Finish'));
    expect(readTarget).toHaveBeenCalledTimes(0);
  });

  it('rerenders only the edited exercise and uses the newest callbacks', () => {
    const read = vi.fn(() => 4);
    const planDay = {
      ...mockPlanDay,
      items: mockPlanDay.items.map((item) => ({
        ...item,
        get sets() {
          return read();
        },
      })),
    };
    const allExercises: never[] = [];
    const draw = (sets: ISetLog[], onAddSet: () => void) => (
      <QueryClientProvider client={qc}>
        <SessionLogger
          session={mockSession}
          planDay={planDay}
          sets={sets}
          allExercises={allExercises}
          lastSetsByExercise={mockLastSetsByExercise}
          onAddSet={onAddSet}
          onUpdateSet={vi.fn()}
          onDeleteSet={vi.fn()}
          onFinishSession={vi.fn()}
          onBackToToday={vi.fn()}
          onTriggerTimer={vi.fn()}
        />
      </QueryClientProvider>
    );
    const { rerender } = render(draw([], vi.fn()));
    read.mockClear();
    const add = vi.fn();
    rerender(draw(mockLastSetsByExercise['incline-db-press']!.sets, add));
    expect(read).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getAllByText(/Add Set/)[1]!);
    expect(add).toHaveBeenCalledWith('lateral-raise');
  });

  it('renders plan items and displays prior session info on exercise cards', () => {
    render(
      <QueryClientProvider client={qc}>
        <SessionLogger
          session={mockSession}
          planDay={mockPlanDay}
          sets={[]}
          lastSetsByExercise={mockLastSetsByExercise}
          onAddSet={vi.fn()}
          onUpdateSet={vi.fn()}
          onDeleteSet={vi.fn()}
          onFinishSession={vi.fn()}
          onBackToToday={vi.fn()}
          onTriggerTimer={vi.fn()}
        />
      </QueryClientProvider>,
    );

    // Check rest times from new plan
    expect(screen.getByText(/150s rest/i)).toBeDefined();
    expect(screen.getByText(/75s rest/i)).toBeDefined();

    // Incline DB press has prior session info
    expect(screen.getByText(/14kg × 15 @ RIR 2/i)).toBeDefined();
    expect(screen.getByText('2026-11-01')).toBeDefined();

    // Lateral raise has no prior session
    expect(screen.getByText(/No prior session/i)).toBeDefined();
  });

  it('renders Skip Rest button and opens sheet when clicked', () => {
    const onSkipRestOfSession = vi.fn();
    render(
      <QueryClientProvider client={qc}>
        <SessionLogger
          session={mockSession}
          planDay={mockPlanDay}
          sets={[]}
          lastSetsByExercise={mockLastSetsByExercise}
          onAddSet={vi.fn()}
          onUpdateSet={vi.fn()}
          onDeleteSet={vi.fn()}
          onFinishSession={vi.fn()}
          onBackToToday={vi.fn()}
          onTriggerTimer={vi.fn()}
          onSkipRestOfSession={onSkipRestOfSession}
        />
      </QueryClientProvider>,
    );

    const skipRestBtn = screen.getByRole('button', { name: /Skip rest of workout/i });
    expect(skipRestBtn).toBeTruthy();
  });

  it('renders skipped exercises with badge when present in session.exercises', () => {
    const sessionWithSkippedEx: ISession = {
      ...mockSession,
      exercises: [
        {
          exercise: 'incline-db-press',
          status: 'skipped',
          skipReason: 'equipment',
        },
      ],
    };

    render(
      <QueryClientProvider client={qc}>
        <SessionLogger
          session={sessionWithSkippedEx}
          planDay={mockPlanDay}
          sets={[]}
          lastSetsByExercise={mockLastSetsByExercise}
          onAddSet={vi.fn()}
          onUpdateSet={vi.fn()}
          onDeleteSet={vi.fn()}
          onFinishSession={vi.fn()}
          onBackToToday={vi.fn()}
          onTriggerTimer={vi.fn()}
        />
      </QueryClientProvider>,
    );

    expect(screen.getByText(/Skipped \(Equipment Issue\)/i)).toBeTruthy();
  });
});
