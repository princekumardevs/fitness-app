import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { SessionDetailView } from '../components/SessionDetailView.tsx';
import type { SessionDetailResponse } from '../api/client.ts';
import type { IPlanDay } from '@fitness-app/shared';

describe('SessionDetailView', () => {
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
  ];

  const mockSession: SessionDetailResponse = {
    _id: 'sess-current',
    date: '2026-11-10',
    planDayKey: 'D1',
    startedAt: '2026-11-10T10:00:00.000Z',
    finishedAt: '2026-11-10T10:55:00.000Z',
    notes: 'Pushed hard on the last set of incline press.',
    fatigue: 3,
    editedAt: '2026-11-10T12:00:00.000Z',
    sets: [
      {
        _id: 'set-1',
        sessionId: 'sess-current',
        exercise: 'incline-db-press',
        setIndex: 1,
        load: 12,
        loadUnit: 'perHand',
        reps: 15,
        rir: 2,
        isWarmup: true,
        clientId: 'c-set-1',
        updatedAt: '2026-11-10T10:05:00.000Z',
      },
      {
        _id: 'set-2',
        sessionId: 'sess-current',
        exercise: 'incline-db-press',
        setIndex: 2,
        load: 15,
        loadUnit: 'perHand',
        reps: 14,
        rir: 1,
        isWarmup: false,
        clientId: 'c-set-2',
        updatedAt: '2026-11-10T10:10:00.000Z',
      },
      {
        _id: 'set-3',
        sessionId: 'sess-current',
        exercise: 'lateral-raise',
        setIndex: 1,
        load: 7.5,
        loadUnit: 'perHand',
        reps: 18,
        rir: 0,
        isWarmup: false,
        clientId: 'c-set-3',
        updatedAt: '2026-11-10T10:20:00.000Z',
      },
    ],
    previousSession: {
      _id: 'sess-prev',
      date: '2026-11-03',
      planDayKey: 'D1',
      startedAt: '2026-11-03T10:00:00.000Z',
      finishedAt: '2026-11-03T11:00:00.000Z',
      fatigue: 4,
      notes: 'High fatigue from poor sleep.',
      sets: [
        {
          _id: 'prev-set-1',
          sessionId: 'sess-prev',
          exercise: 'incline-db-press',
          setIndex: 1,
          load: 14,
          loadUnit: 'perHand',
          reps: 12,
          rir: 1,
          isWarmup: false,
          clientId: 'prev-c-1',
          updatedAt: '2026-11-03T10:10:00.000Z',
        },
        {
          _id: 'prev-set-2',
          sessionId: 'sess-prev',
          exercise: 'lateral-raise',
          setIndex: 1,
          load: 6,
          loadUnit: 'perHand',
          reps: 15,
          rir: 1,
          isWarmup: false,
          clientId: 'prev-c-2',
          updatedAt: '2026-11-03T10:20:00.000Z',
        },
      ],
    },
  };

  it('renders loading skeletons when isLoading is true', () => {
    const { container } = render(
      <SessionDetailView
        session={null}
        planDays={mockPlanDays}
        isLoading={true}
        onBack={vi.fn()}
      />,
    );

    const skeletons = container.querySelectorAll('.animate-pulse');
    expect(skeletons.length).toBeGreaterThan(0);
  });

  it('renders header with date, plan day name, duration, and edited badge', () => {
    render(
      <SessionDetailView
        session={mockSession}
        planDays={mockPlanDays}
        isLoading={false}
        onBack={vi.fn()}
      />,
    );

    expect(screen.getByText(/Push A/i)).toBeTruthy();
    expect(screen.getByText(/Nov 10/i)).toBeTruthy();
    expect(screen.getByText(/55m/i)).toBeTruthy();
    expect(screen.getByText(/Edited/i)).toBeTruthy();
  });

  it('calls onBack when back button is clicked', () => {
    const onBack = vi.fn();
    render(
      <SessionDetailView
        session={mockSession}
        planDays={mockPlanDays}
        isLoading={false}
        onBack={onBack}
      />,
    );

    const backBtn = screen.getByRole('button', { name: /back to history/i });
    fireEvent.click(backBtn);
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('renders fatigue rating and notes', () => {
    render(
      <SessionDetailView
        session={mockSession}
        planDays={mockPlanDays}
        isLoading={false}
        onBack={vi.fn()}
      />,
    );

    expect(screen.getByText(/Pushed hard on the last set of incline press/i)).toBeTruthy();
    expect(screen.getByText(/3 \/ 5/i)).toBeTruthy();
  });

  it('renders exercises and all sets with load, reps, RIR, and warm-up flag', () => {
    render(
      <SessionDetailView
        session={mockSession}
        planDays={mockPlanDays}
        isLoading={false}
        onBack={vi.fn()}
      />,
    );

    // Exercise headings
    expect(screen.getAllByText(/incline-db-press/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/lateral-raise/i).length).toBeGreaterThanOrEqual(1);

    // Warm-up badge for set 1
    expect(screen.getByText(/Warm-up/i)).toBeTruthy();

    // Load & reps values
    expect(screen.getByText(/15 kg per hand/i)).toBeTruthy();
    expect(screen.getByText(/14 reps/i)).toBeTruthy();
    expect(screen.getByText(/RIR 1/i)).toBeTruthy();
  });

  it('renders comparison panel with the previous session of the same plan day', () => {
    render(
      <SessionDetailView
        session={mockSession}
        planDays={mockPlanDays}
        isLoading={false}
        onBack={vi.fn()}
      />,
    );

    // Comparison panel header
    expect(screen.getByText(/Comparison with Previous D1/i)).toBeTruthy();
    expect(screen.getByText(/Nov 3, 2026/i)).toBeTruthy();

    // Volume progression or delta
    expect(screen.getByTestId('comparison-panel')).toBeTruthy();
  });

  it('renders fallback when no previous session exists for comparison', () => {
    const sessionWithoutPrev: SessionDetailResponse = {
      ...mockSession,
      previousSession: null,
    };

    render(
      <SessionDetailView
        session={sessionWithoutPrev}
        planDays={mockPlanDays}
        isLoading={false}
        onBack={vi.fn()}
      />,
    );

    expect(screen.getByText(/First session of this plan day/i)).toBeTruthy();
  });

  it('calls action callbacks: onDuplicate, onEdit, and onDelete', () => {
    const onDuplicate = vi.fn();
    const onEdit = vi.fn();
    const onDelete = vi.fn();

    render(
      <SessionDetailView
        session={mockSession}
        planDays={mockPlanDays}
        onDuplicate={onDuplicate}
        onEdit={onEdit}
        onDelete={onDelete}
        isLoading={false}
        onBack={vi.fn()}
      />,
    );

    const dupBtn = screen.getByRole('button', { name: /use as template/i });
    fireEvent.click(dupBtn);
    expect(onDuplicate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Create workout/i }));
    expect(onDuplicate).toHaveBeenCalledWith('sess-current');

    const editBtn = screen.getByRole('button', { name: /edit workout/i });
    fireEvent.click(editBtn);
    expect(onEdit).toHaveBeenCalledWith('sess-current');

    const delBtn = screen.getByRole('button', { name: /delete/i });
    fireEvent.click(delBtn);
    expect(onDelete).toHaveBeenCalledWith('sess-current');
  });

  it('allows editing session header and saving changes', () => {
    const onUpdateSession = vi.fn();
    render(
      <SessionDetailView
        session={mockSession}
        planDays={mockPlanDays}
        onUpdateSession={onUpdateSession}
        isLoading={false}
        onBack={vi.fn()}
      />,
    );

    // Click edit workout button
    fireEvent.click(screen.getByRole('button', { name: /edit workout/i }));

    // Date input should be visible in edit mode
    const dateInput = screen.getByLabelText(/workout date/i);
    expect(dateInput).toBeTruthy();
    fireEvent.change(dateInput, { target: { value: '2026-11-09' } });

    // Fatigue buttons should be visible
    const fatigue4Btn = screen.getByRole('button', { name: /^4$/ });
    fireEvent.click(fatigue4Btn);

    // Notes textarea
    const notesInput = screen.getByPlaceholderText(/workout notes/i);
    fireEvent.change(notesInput, { target: { value: 'Updated session notes' } });

    // Save changes
    const saveBtn = screen.getByRole('button', { name: /save changes/i });
    fireEvent.click(saveBtn);

    expect(onUpdateSession).toHaveBeenCalledWith(
      'sess-current',
      expect.objectContaining({
        date: '2026-11-09',
        fatigue: 4,
        notes: 'Updated session notes',
      }),
    );
  });

  it('rejects future dates in header edit mode', () => {
    const onUpdateSession = vi.fn();
    render(
      <SessionDetailView
        session={mockSession}
        planDays={mockPlanDays}
        onUpdateSession={onUpdateSession}
        isLoading={false}
        onBack={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /edit workout/i }));

    const dateInput = screen.getByLabelText(/workout date/i);
    fireEvent.change(dateInput, { target: { value: '2099-01-01' } });

    const saveBtn = screen.getByRole('button', { name: /save changes/i });
    fireEvent.click(saveBtn);

    expect(screen.getByText(/cannot be in the future/i)).toBeTruthy();
    expect(onUpdateSession).not.toHaveBeenCalled();
  });

  it('allows adding a set to an exercise', () => {
    const onAddSet = vi.fn();
    render(
      <SessionDetailView
        session={mockSession}
        planDays={mockPlanDays}
        onAddSet={onAddSet}
        isLoading={false}
        onBack={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Edit Workout/i }));
    const addSetBtns = screen.getAllByRole('button', { name: /\+ add set/i });
    expect(addSetBtns.length).toBeGreaterThanOrEqual(1);

    fireEvent.click(addSetBtns[0]!);
    expect(onAddSet).toHaveBeenCalledWith('incline-db-press');
  });

  it('keeps an immediate rep edit when the server assigns a new row its ID', async () => {
    const onUpdateSet = vi.fn();
    const draw = (_id?: string) => (
      <SessionDetailView
        session={{ ...mockSession, sets: [{ ...mockSession.sets[0]!, _id, reps: undefined }] }}
        planDays={mockPlanDays}
        onUpdateSet={onUpdateSet}
        isLoading={false}
        onBack={vi.fn()}
      />
    );
    const view = render(draw());
    fireEvent.click(screen.getByRole('button', { name: /Edit Workout/i }));
    const input = screen.getByLabelText('Reps');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '9' } });
    view.rerender(draw('server-id'));
    expect(screen.getByLabelText('Reps')).toBe(input);
    await vi.waitFor(() => expect(onUpdateSet).toHaveBeenCalledWith('c-set-1', { reps: 9 }));
  });

  it('allows updating a set', () => {
    const onUpdateSet = vi.fn();
    const onDeleteSet = vi.fn();
    render(
      <SessionDetailView
        session={mockSession}
        planDays={mockPlanDays}
        onUpdateSet={onUpdateSet}
        onDeleteSet={onDeleteSet}
        isLoading={false}
        onBack={vi.fn()}
      />,
    );

    // Step load — the SetRow renders +2.5 button directly
    fireEvent.click(screen.getByRole('button', { name: /Edit Workout/i }));
    const plusLoadBtns = screen.getAllByRole('button', { name: /\+2\.5/i });
    expect(plusLoadBtns.length).toBeGreaterThanOrEqual(1);
    fireEvent.click(plusLoadBtns[0]!);

    expect(onUpdateSet).toHaveBeenCalled();
  });

  it('allows deleting a set', () => {
    const onDeleteSet = vi.fn();
    const onUpdateSet = vi.fn();
    render(
      <SessionDetailView
        session={mockSession}
        planDays={mockPlanDays}
        onUpdateSet={onUpdateSet}
        onDeleteSet={onDeleteSet}
        isLoading={false}
        onBack={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Edit Workout/i }));
    const deleteSetBtns = screen.getAllByRole('button', { name: /delete set/i });
    expect(deleteSetBtns.length).toBeGreaterThanOrEqual(1);

    fireEvent.click(deleteSetBtns[0]!);
    expect(onDeleteSet).toHaveBeenCalledWith('set-1');
  });

  it('allows reordering sets up and down', () => {
    const onReorderSets = vi.fn();
    render(
      <SessionDetailView
        session={mockSession}
        planDays={mockPlanDays}
        onReorderSets={onReorderSets}
        isLoading={false}
        onBack={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Edit Workout/i }));
    const moveDownBtns = screen.getAllByRole('button', { name: /move set down/i });
    expect(moveDownBtns.length).toBeGreaterThanOrEqual(1);

    fireEvent.click(moveDownBtns[0]!);
    expect(onReorderSets).toHaveBeenCalledWith('incline-db-press', ['set-2', 'set-1']);
  });

  it('allows adding a new exercise to the workout session', () => {
    const onAddExercise = vi.fn();
    render(
      <SessionDetailView
        session={mockSession}
        planDays={mockPlanDays}
        exercises={[
          { slug: 'incline-db-press', name: 'Incline DB Press' },
          { slug: 'lateral-raise', name: 'Lateral Raise' },
          { slug: 'overhead-tricep-ext', name: 'Overhead Tricep Extension' },
        ]}
        onAddExercise={onAddExercise}
        isLoading={false}
        onBack={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Edit Workout/i }));
    const addExBtn = screen.getByRole('button', { name: /\+ add exercise/i });
    fireEvent.click(addExBtn);

    const select = screen.getByLabelText(/select exercise to add/i);
    fireEvent.change(select, { target: { value: 'overhead-tricep-ext' } });

    const confirmBtn = screen.getByRole('button', { name: /confirm add exercise/i });
    fireEvent.click(confirmBtn);
    expect(onAddExercise).toHaveBeenCalledWith('overhead-tricep-ext');
  });

  it('renders skipped session banner and calls onUndoSkipSession', () => {
    const onUndoSkipSession = vi.fn();
    const skippedSession: SessionDetailResponse = {
      ...mockSession,
      status: 'skipped',
      skipReason: 'injury_pain',
      skipNote: 'Rotator cuff flareup',
      bodyArea: 'Right shoulder',
      severity: 4,
    };

    render(
      <SessionDetailView
        session={skippedSession}
        planDays={mockPlanDays}
        onUndoSkipSession={onUndoSkipSession}
        onBack={vi.fn()}
      />,
    );

    expect(screen.getByTestId('session-detail-skip-banner')).toBeTruthy();
    expect(screen.getByText(/Workout Skipped: Injury \/ Pain/i)).toBeTruthy();
    expect(screen.getByText(/Rotator cuff flareup/i)).toBeTruthy();
    expect(screen.getByText(/Right shoulder/i)).toBeTruthy();

    const undoBtn = screen.getByRole('button', { name: /Undo Skip/i });
    fireEvent.click(undoBtn);
    expect(onUndoSkipSession).toHaveBeenCalledWith('sess-current');
  });

  it('renders skipped badge on exercise entries', () => {
    const sessionWithSkippedEx: SessionDetailResponse = {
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
      <SessionDetailView session={sessionWithSkippedEx} planDays={mockPlanDays} onBack={vi.fn()} />,
    );

    expect(screen.getByText(/Skipped \(Equipment Issue\)/i)).toBeTruthy();
  });
});
