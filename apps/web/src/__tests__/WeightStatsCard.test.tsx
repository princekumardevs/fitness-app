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

    expect(screen.getByText('60.2 kg')).toBeTruthy();
    expect(screen.getByText('60.1 kg')).toBeTruthy();
    expect(screen.getByText('+0.25 kg/wk')).toBeTruthy();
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

    expect(screen.getByText('59.5 kg')).toBeTruthy();
    expect(screen.getByText('Need 4+ entries')).toBeTruthy();
  });
});
