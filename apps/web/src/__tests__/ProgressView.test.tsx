import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import type { DeloadRecommendation, ExercisePRs } from '@fitness-app/shared';
import { ProgressView } from '../components/ProgressView.tsx';

const mockLiftProgress: ExercisePRs = {
  exerciseSlug: 'incline-db-press',
  maxLoad: 15,
  best1RM: 21,
  history: [
    {
      sessionId: 's1',
      date: '2026-10-15',
      topLoad: 12.5,
      topReps: 15,
      estimated1RM: 18.8,
      isPR: true,
    },
    {
      sessionId: 's2',
      date: '2026-10-22',
      topLoad: 15,
      topReps: 12,
      estimated1RM: 21,
      isPR: true,
    },
  ],
};

const mockDeloadActive: DeloadRecommendation = {
  suggestDeload: true,
  reason:
    'Total reps dropped on 3 exercises over consecutive sessions with elevated fatigue (4/5). Suggest a 1-week deload: cut working sets by ~40% and keep RIR 2–3.',
  dropCount: 3,
  fatigue: 4,
};

const mockDeloadInactive: DeloadRecommendation = {
  suggestDeload: false,
  reason: 'Recovery indicators normal.',
  dropCount: 0,
};

describe('ProgressView Component', () => {
  it('separates hammer curls from hamstring exercises', () => {
    render(
      <ProgressView
        deload={mockDeloadInactive}
        liftProgress={mockLiftProgress}
        selectedExercise="incline-db-press"
        onSelectExercise={vi.fn()}
        availableExercises={[
          { slug: 'hammer-curl', label: 'Hammer Curl' },
          { slug: 'db-ham-curl', label: 'Ham Curl' },
          { slug: 'hamstring-curl', label: 'Hamstring Curl' },
        ]}
      />,
    );
    fireEvent.click(screen.getByText('Lower'));
    expect(screen.queryByText('Hammer Curl')).toBeNull();
    expect(screen.getByText('Ham Curl')).toBeTruthy();
    expect(screen.getByText('Hamstring Curl')).toBeTruthy();
    fireEvent.click(screen.getByText('Upper'));
    expect(screen.getByText('Hammer Curl')).toBeTruthy();
    expect(screen.queryByText('Hamstring Curl')).toBeNull();
  });
  it('renders key lift selector chips and fires callback on click', () => {
    const handleSelect = vi.fn();
    render(
      <ProgressView
        deload={mockDeloadInactive}
        liftProgress={mockLiftProgress}
        selectedExercise="incline-db-press"
        onSelectExercise={handleSelect}
      />,
    );

    expect(screen.getByText(/incline db press/i)).toBeDefined();
    expect(screen.queryByText(/^pull-up$/i)).toBeNull();
    expect(screen.getByText(/weighted pull-up/i)).toBeDefined();
    expect(screen.getByText(/bulgarian split squat/i)).toBeDefined();

    const pullUpBtn = screen.getByRole('button', { name: /pull-up \(bw\)/i });
    fireEvent.click(pullUpBtn);
    expect(handleSelect).toHaveBeenCalledWith('pull-up-bw');
  });

  it('renders PR milestone cards with max load and best estimated 1RM', () => {
    // Value and unit are now in separate spans — use container text or individual number check
    const { container } = render(
      <ProgressView
        deload={mockDeloadInactive}
        liftProgress={mockLiftProgress}
        selectedExercise="incline-db-press"
        onSelectExercise={vi.fn()}
      />,
    );

    const text = container.textContent ?? '';
    expect(text).toContain('15');
    expect(text).toContain('21');
    expect(screen.getByText(/max load/i)).toBeDefined();
    expect(screen.getByText(/best est\. 1rm/i)).toBeDefined();
  });

  it('renders deload alert card when suggestDeload is true', () => {
    render(
      <ProgressView
        deload={mockDeloadActive}
        liftProgress={mockLiftProgress}
        selectedExercise="incline-db-press"
        onSelectExercise={vi.fn()}
      />,
    );

    const alert = screen.getByRole('alert');
    expect(alert).toBeDefined();
    expect(alert.textContent).toMatch(/deload suggested/i);
    expect(alert.textContent).toContain(mockDeloadActive.reason);
  });

  it('does not render deload alert card when suggestDeload is false', () => {
    render(
      <ProgressView
        deload={mockDeloadInactive}
        liftProgress={mockLiftProgress}
        selectedExercise="incline-db-press"
        onSelectExercise={vi.fn()}
      />,
    );

    expect(screen.queryByRole('alert')).toBeNull();
  });
});
