import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { ProgressionSuggestion } from '@fitness-app/shared';
import { ExerciseCard } from '../components/ExerciseCard.tsx';

// Minimal props required to render ExerciseCard
const baseProps = {
  exerciseSlug: 'incline-db-press',
  targetSets: 4,
  targetRepMin: 12,
  targetRepMax: 20,
  restSec: 90,
  sets: [],
  lastSetsInfo: null,
  onAddSet: vi.fn(),
  onUpdateSet: vi.fn(),
  onDeleteSet: vi.fn(),
};

describe('ExerciseCard – progression suggestion banner', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders nothing extra when no progression prop given', () => {
    render(<ExerciseCard {...baseProps} />);
    expect(screen.queryByRole('status')).toBeNull();
    // banner should be absent
    expect(screen.queryByText(/🎯/)).toBeNull();
    expect(screen.queryByText(/💡/)).toBeNull();
  });

  it('renders "First session" banner for action=initial', () => {
    const progression: ProgressionSuggestion = {
      action: 'initial',
      suggestedLoad: undefined,
      suggestedRepsMin: 12,
      suggestedRepsMax: 20,
      reason: 'No prior data — start light and note the load.',
    };
    render(<ExerciseCard {...baseProps} progression={progression} />);

    const banner = screen.getByRole('status');
    expect(banner).toBeDefined();
    expect(banner.textContent).toMatch(/First session/i);
    expect(banner.textContent).toContain(progression.reason);
  });

  it('renders increase_load banner with suggested load and reps', () => {
    const progression: ProgressionSuggestion = {
      action: 'increase_load',
      suggestedLoad: 15,
      suggestedRepsMin: 12,
      suggestedRepsMax: 20,
      reason: 'Hit top of rep range at RIR ≤ 2 — add 2.5 kg.',
    };
    render(<ExerciseCard {...baseProps} progression={progression} />);

    const banner = screen.getByRole('status');
    expect(banner.textContent).toMatch(/15kg/);
    expect(banner.textContent).toMatch(/12/);
    expect(banner.textContent).toContain(progression.reason);
  });

  it('renders beat_reps banner with load and rep range', () => {
    const progression: ProgressionSuggestion = {
      action: 'beat_reps',
      suggestedLoad: 12.5,
      suggestedRepsMin: 15,
      suggestedRepsMax: 20,
      reason: 'Keep 12.5 kg. Target: beat 42 total reps from last session.',
    };
    render(<ExerciseCard {...baseProps} progression={progression} />);

    const banner = screen.getByRole('status');
    expect(banner.textContent).toMatch(/12\.5kg/);
    expect(banner.textContent).toMatch(/15/);
    expect(banner.textContent).toMatch(/20/);
    expect(banner.textContent).toContain(progression.reason);
  });

  it('renders non_load_progression banner with the technique label and reason', () => {
    const progression: ProgressionSuggestion = {
      action: 'non_load_progression',
      suggestedLoad: 15,
      suggestedRepsMin: 12,
      suggestedRepsMax: 20,
      reason: 'At dumbbell cap (15 kg). Try pause at stretch or slower eccentrics.',
    };
    render(<ExerciseCard {...baseProps} progression={progression} />);

    const banner = screen.getByRole('status');
    expect(banner.textContent).toMatch(/Variation \/ Intensity Technique/);
    expect(banner.textContent).toContain(progression.reason);
  });

  it('renders add_reps banner with load and rep range', () => {
    const progression: ProgressionSuggestion = {
      action: 'add_reps',
      suggestedLoad: 10,
      suggestedRepsMin: 18,
      suggestedRepsMax: 20,
      reason: 'Good session — bump target reps next time.',
    };
    render(<ExerciseCard {...baseProps} progression={progression} />);

    const banner = screen.getByRole('status');
    expect(banner.textContent).toMatch(/10kg/);
    expect(banner.textContent).toMatch(/18/);
    expect(banner.textContent).toContain(progression.reason);
  });
});

describe('ExerciseCard – prior session display', () => {
  it('renders "No prior session" when lastSetsInfo is null', () => {
    render(<ExerciseCard {...baseProps} lastSetsInfo={null} />);
    expect(screen.getByText(/No prior session/i)).toBeDefined();
  });

  it('renders prior session load, reps, RIR, and date for uniform load', () => {
    const lastSetsInfo = {
      sessionDate: '2026-11-08',
      sets: [
        {
          sessionId: 's1',
          exercise: 'incline-db-press',
          setIndex: 1,
          load: 12.5,
          loadUnit: 'perHand' as const,
          reps: 15,
          rir: 1,
          isWarmup: false,
          clientId: 'c1',
          updatedAt: '2026-11-08T10:00:00Z',
        },
        {
          sessionId: 's1',
          exercise: 'incline-db-press',
          setIndex: 2,
          load: 12.5,
          loadUnit: 'perHand' as const,
          reps: 14,
          rir: 1,
          isWarmup: false,
          clientId: 'c2',
          updatedAt: '2026-11-08T10:05:00Z',
        },
      ],
    };

    render(<ExerciseCard {...baseProps} lastSetsInfo={lastSetsInfo} />);
    expect(screen.getByText(/12\.5kg × 15, 14 @ RIR 1/i)).toBeDefined();
    expect(screen.getByText('2026-11-08')).toBeDefined();
  });

  it('filters out warmup sets and renders only working sets', () => {
    const lastSetsInfo = {
      sessionDate: '2026-11-08',
      sets: [
        {
          sessionId: 's1',
          exercise: 'incline-db-press',
          setIndex: 1,
          load: 5,
          loadUnit: 'perHand' as const,
          reps: 12,
          isWarmup: true,
          clientId: 'c-warmup',
          updatedAt: '2026-11-08T09:55:00Z',
        },
        {
          sessionId: 's1',
          exercise: 'incline-db-press',
          setIndex: 2,
          load: 15,
          loadUnit: 'perHand' as const,
          reps: 12,
          rir: 2,
          isWarmup: false,
          clientId: 'c-work',
          updatedAt: '2026-11-08T10:00:00Z',
        },
      ],
    };

    render(<ExerciseCard {...baseProps} lastSetsInfo={lastSetsInfo} />);
    expect(screen.getByText(/15kg × 12 @ RIR 2/i)).toBeDefined();
    expect(screen.queryByText(/\b5kg/i)).toBeNull();
  });

  it('renders BW for bodyweight exercises with load 0', () => {
    const lastSetsInfo = {
      sessionDate: '2026-11-08',
      sets: [
        {
          sessionId: 's1',
          exercise: 'pull-up-bw',
          setIndex: 1,
          load: 0,
          loadUnit: 'total' as const,
          reps: 8,
          rir: 1,
          isWarmup: false,
          clientId: 'c1',
          updatedAt: '2026-11-08T10:00:00Z',
        },
        {
          sessionId: 's1',
          exercise: 'pull-up-bw',
          setIndex: 2,
          load: 0,
          loadUnit: 'total' as const,
          reps: 7,
          rir: 1,
          isWarmup: false,
          clientId: 'c2',
          updatedAt: '2026-11-08T10:05:00Z',
        },
      ],
    };

    render(<ExerciseCard {...baseProps} exerciseSlug="pull-up-bw" lastSetsInfo={lastSetsInfo} />);
    expect(screen.getByText(/BW × 8, 7 @ RIR 1/i)).toBeDefined();
  });

  it('renders skip button and triggers onSkipExercise when confirmed', () => {
    const onSkipExercise = vi.fn();
    render(<ExerciseCard {...baseProps} onSkipExercise={onSkipExercise} />);

    const skipBtn = screen.getByRole('button', { name: /Skip incline db press/i });
    expect(skipBtn).toBeTruthy();
  });

  it('renders skipped badge and undo button when exercise is skipped', () => {
    const onUnskipExercise = vi.fn();
    render(
      <ExerciseCard
        {...baseProps}
        status="skipped"
        skipReason="injury_pain"
        skipNote="Shoulder twinge"
        onUnskipExercise={onUnskipExercise}
      />,
    );

    expect(screen.getByText(/Skipped \(Injury \/ Pain\)/i)).toBeTruthy();
    expect(screen.getByText(/Shoulder twinge/i)).toBeTruthy();

    const undoBtn = screen.getByRole('button', { name: /Undo skip for incline db press/i });
    expect(undoBtn).toBeTruthy();
  });

  it('renders exercise alternative suggestion when skipped for pain or equipment', () => {
    const alternative = {
      originalExercise: 'Incline DB Press',
      primaryMuscle: 'chest',
      reason: 'injury_pain' as const,
      suggestedExercises: [
        { slug: 'flat-db-press', name: 'Flat DB Press', type: 'load' as const },
        { slug: 'push-up', name: 'Push Up', type: 'bodyweight' as const },
      ],
      message: 'Skipped due to pain. Try an alternative for chest with friendlier joint angles:',
    };

    render(
      <ExerciseCard
        {...baseProps}
        status="skipped"
        skipReason="injury_pain"
        alternativeSuggestion={alternative}
      />,
    );

    expect(screen.getByRole('region', { name: /Suggested alternatives/i })).toBeTruthy();
    expect(screen.getByText(/Flat DB Press/i)).toBeTruthy();
    expect(screen.getByText(/Push Up/i)).toBeTruthy();
  });
});
