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

  it('renders non_load_progression banner with reason (amber chip)', () => {
    const progression: ProgressionSuggestion = {
      action: 'non_load_progression',
      suggestedLoad: 15,
      suggestedRepsMin: 12,
      suggestedRepsMax: 20,
      reason: 'At dumbbell cap (15 kg). Try pause at stretch or slower eccentrics.',
    };
    render(<ExerciseCard {...baseProps} progression={progression} />);

    const banner = screen.getByRole('status');
    expect(banner.textContent).toMatch(/💡/);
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

