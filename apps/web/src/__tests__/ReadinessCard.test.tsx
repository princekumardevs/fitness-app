import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import type { ReadinessScoreResult } from '@fitness-app/shared';
import { ReadinessCard } from '../components/ReadinessCard.tsx';

const mockReadiness: ReadinessScoreResult = {
  score: 88,
  rating: 'optimal',
  summary: 'Prime recovery status. Primed to attack progressive overload.',
  formula:
    'Readiness = Σ(component score × normalized weight). 80+ Optimal, 60–79 Moderate, <60 Low.',
  components: [
    {
      name: 'Sleep',
      score: 94,
      weight: 0.45,
      rawValue: '7.5 hrs',
      formula: 'min(100, round((sleep / 8.0h target) * 100))',
    },
    {
      name: 'Fatigue',
      score: 75,
      weight: 0.35,
      rawValue: '2 / 5',
      formula: 'round(((5 - fatigue) / 4) * 100)',
    },
    {
      name: 'Spacing',
      score: 100,
      weight: 0.2,
      rawValue: '2d rest',
      formula: '0d=60%, 1d=85%, 2d=100%, 3d=90%, 4d+=80%',
    },
  ],
};

describe('ReadinessCard Component', () => {
  it('renders readiness score, optimal badge, and component metrics', () => {
    render(<ReadinessCard readiness={mockReadiness} />);

    expect(screen.getByText('88')).toBeDefined();
    expect(screen.getByText(/Higher estimate/i)).toBeDefined();
    expect(screen.getByText(/prime recovery status/i)).toBeDefined();

    // Components
    expect(screen.getByText('Sleep')).toBeDefined();
    expect(screen.getByText('7.5 hrs')).toBeDefined();
    expect(screen.getByText('Fatigue')).toBeDefined();
    expect(screen.getByText('2 / 5')).toBeDefined();
  });

  it('toggles transparent formula explanation on button click', () => {
    render(<ReadinessCard readiness={mockReadiness} />);

    const toggleBtn = screen.getByRole('button', { name: /how readiness is calculated/i });
    expect(screen.queryByText(/80\+ Optimal/i)).toBeNull();

    fireEvent.click(toggleBtn);
    expect(screen.getByText(/80\+ Optimal/i)).toBeDefined();
    expect(screen.getByText(/8\.0h target/i)).toBeDefined();
  });

  it('renders empty prompt when readiness is null', () => {
    render(<ReadinessCard readiness={null} />);

    expect(screen.getByText(/no recovery data yet/i)).toBeDefined();
  });
});
