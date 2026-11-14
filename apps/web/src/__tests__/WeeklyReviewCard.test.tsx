import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import type { WeeklyReviewMetrics } from '@fitness-app/shared';
import { WeeklyReviewCard } from '../components/WeeklyReviewCard.tsx';

const mockMetrics: WeeklyReviewMetrics = {
  weekStart: '2026-11-02',
  weekEnd: '2026-11-08',
  totalWorkouts: 4,
  totalHardSets: 42,
  avgSleep: 7.8,
  avgCalories: 2650,
  avgProteinPerKg: 2.1,
  weightChangeKg: 0.25,
  weeklyRateKg: 0.25,
  prsHit: [{ exerciseName: 'Incline DB Press', load: 17.5, reps: 10, estimated1RM: 23.3 }],
  topMusclesByVolume: [
    { muscle: 'chest', hardSets: 14 },
    { muscle: 'quads', hardSets: 12 },
  ],
  readinessAvg: 85,
};

describe('WeeklyReviewCard Component', () => {
  it('renders review header, metrics summary tiles, and coaching commentary', () => {
    render(
      <WeeklyReviewCard
        metrics={mockMetrics}
        summary="Strong training consistency this week with 4 completed workouts and 42 hard sets. Recovery was on point with 7.8 hours average sleep."
        aiGenerated={true}
      />,
    );

    expect(screen.getByText(/weekly review/i)).toBeDefined();
    expect(screen.getByText(/2026-11-02 – 2026-11-08/i)).toBeDefined();
    expect(screen.getByText('4')).toBeDefined();
    expect(screen.getByText('42')).toBeDefined();
    expect(screen.getByText(/7\.8 hrs/i)).toBeDefined();
    expect(screen.getByText(/ai coach/i)).toBeDefined();
    expect(screen.getByText(/strong training consistency/i)).toBeDefined();
  });

  it('toggles formula and computation transparency disclosure', () => {
    render(<WeeklyReviewCard metrics={mockMetrics} summary="Summary text" aiGenerated={false} />);

    const toggleBtn = screen.getByRole('button', { name: /how this review is generated/i });
    expect(screen.queryByText(/all numbers are computed deterministically/i)).toBeNull();

    fireEvent.click(toggleBtn);
    expect(screen.getByText(/all numbers are computed deterministically/i)).toBeDefined();
  });

  it('renders fallback badge when review was generated deterministically', () => {
    render(<WeeklyReviewCard metrics={mockMetrics} summary="Summary text" aiGenerated={false} />);

    expect(screen.getByText(/computed review/i)).toBeDefined();
  });
});
