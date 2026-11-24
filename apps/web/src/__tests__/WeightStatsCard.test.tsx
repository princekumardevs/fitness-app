import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { WeightStatsCard } from '../components/WeightStatsCard.tsx';

describe('WeightStatsCard', () => {
  it('renders latest weight, 7-day average, and weekly rate', () => {
    render(
      <WeightStatsCard
        latestWeight={60.2}
        movingAverage={60.1}
        weeklyRate={0.25}
        status="on_track"
      />,
    );

    // Number and unit are now in separate spans — check each independently
    expect(screen.getByText('60.2')).toBeTruthy();
    expect(screen.getByText('60.1')).toBeTruthy();
    expect(screen.getByText('+0.25')).toBeTruthy();
    expect(screen.getByText(/On Track/i)).toBeTruthy();
  });

  it('renders gaining fast badge when gaining_fast', () => {
    render(
      <WeightStatsCard
        latestWeight={61.0}
        movingAverage={60.8}
        weeklyRate={0.45}
        status="gaining_fast"
      />,
    );

    expect(screen.getByText(/Gaining Fast/i)).toBeTruthy();
  });

  it('renders placeholder when data is insufficient', () => {
    render(
      <WeightStatsCard
        latestWeight={59.5}
        movingAverage={null}
        weeklyRate={null}
        status="insufficient_data"
      />,
    );

    // Weight number rendered alone; "kg" is a sibling span
    expect(screen.getByText('59.5')).toBeTruthy();
    // Moving average and rate show em-dash placeholder
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(2);
  });

  it('renders "Losing Weight" badge in red when status is losing', () => {
    render(
      <WeightStatsCard
        latestWeight={59.6}
        movingAverage={59.99}
        weeklyRate={-0.8}
        status="losing"
      />,
    );

    expect(screen.getByText(/Losing Weight/i)).toBeTruthy();
    expect(screen.getByText(/increase calories/i)).toBeTruthy();
  });
});
