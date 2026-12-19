import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ExerciseDetailView } from '../components/ExerciseDetailView.tsx';
import type { ExerciseDetailResult } from '@fitness-app/shared';

describe('ExerciseDetailView Component', () => {
  it('renders skeleton cards while loading', () => {
    const { container } = render(<ExerciseDetailView detail={null} isLoading={true} />);
    expect(container.getElementsByClassName('animate-pulse').length).toBeGreaterThan(0);
  });

  it('renders empty placeholder when no session data exists', () => {
    render(
      <ExerciseDetailView
        detail={{
          exerciseSlug: 'incline-db-press',
          bestSet: null,
          volumeTrend: [],
          repsAtLoad: [],
          pullUp1RM: null,
          stallInfo: { isStalled: false, sessionsChecked: 0, reason: 'No data', suggestions: [] },
          fatigueProfile: [],
          restAdherence: {
            prescribedRestSec: 90,
            averageActualRestSec: null,
            adherencePercentage: null,
            status: 'no_data',
          },
        }}
      />,
    );

    expect(screen.getByText(/No session data for this exercise/i)).toBeTruthy();
  });

  it('renders best set, stall alert, fatigue profile, rest adherence, and pull-up 1RM', () => {
    const mockDetail: ExerciseDetailResult = {
      exerciseSlug: 'pull-up',
      bestSet: {
        sessionId: 's1',
        date: '2026-11-01',
        load: 10,
        reps: 8,
        rir: 1,
        estimated1RM: 12.7,
      },
      volumeTrend: [
        { sessionId: 's1', date: '2026-11-01', totalVolume: 80, totalReps: 8, totalSets: 1 },
      ],
      repsAtLoad: [
        {
          load: 10,
          history: [{ sessionId: 's1', date: '2026-11-01', reps: [8], maxReps: 8, totalReps: 8 }],
        },
      ],
      pullUp1RM: {
        bodyweightKg: 70,
        addedLoad: 10,
        effectiveLoad: 80,
        reps: 8,
        total1RM: 101.3,
        added1RM: 31.3,
      },
      stallInfo: {
        isStalled: true,
        sessionsChecked: 3,
        reason: 'Performance unchanged across 3 consecutive sessions.',
        suggestions: ['Add external load with a backpack or dip belt (+2.5kg).'],
      },
      fatigueProfile: [
        {
          sessionId: 's1',
          date: '2026-11-01',
          firstSetReps: 10,
          lastSetReps: 7,
          repDrop: 3,
          dropPercentage: 30,
          rating: 'moderate',
        },
      ],
      restAdherence: {
        prescribedRestSec: 90,
        averageActualRestSec: 85,
        adherencePercentage: 94,
        status: 'on_target',
      },
    };

    render(<ExerciseDetailView detail={mockDetail} />);

    // Best set
    expect(screen.getByText(/All-Time Best Set/i)).toBeTruthy();
    expect(screen.getByText('10 kg × 8')).toBeTruthy();

    // Pull-up 1RM
    expect(screen.getByText(/Weighted Pull-Up 1RM/i)).toBeTruthy();
    expect(screen.getByText('101.3')).toBeTruthy();
    expect(screen.getByText('+31.3')).toBeTruthy();

    // Stall detector
    expect(screen.getByText(/Stall Detected/i)).toBeTruthy();
    expect(screen.getByText(/Add external load with a backpack/i)).toBeTruthy();

    // Fatigue profile
    expect(screen.getByText(/30%/i)).toBeTruthy();
    expect(screen.getByText(/Moderate Drop/i)).toBeTruthy();

    // Rest adherence
    expect(screen.getByText('85s')).toBeTruthy();
    expect(screen.getByText(/On Target/i)).toBeTruthy();

    // Toggle formula explanation
    const formulaBtn = screen.getByRole('button', { name: /show formulas/i });
    expect(formulaBtn).toBeTruthy();

    fireEvent.click(formulaBtn);
    expect(screen.getByText(/Epley Formula:/i)).toBeTruthy();
  });
});
