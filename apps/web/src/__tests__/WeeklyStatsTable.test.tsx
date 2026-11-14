import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { WeeklyStatsTable } from '../components/WeeklyStatsTable.tsx';
import type { WeeklyRow } from '@fitness-app/shared';

describe('WeeklyStatsTable', () => {
  it('renders empty state when rows is empty', () => {
    render(<WeeklyStatsTable rows={[]} />);
    expect(screen.getByText(/No weekly data yet/i)).toBeTruthy();
  });

  it('renders weekly row data with correct values and quality flags', () => {
    const rows: WeeklyRow[] = [
      {
        weekStart: '2026-11-02',
        weekEnd: '2026-11-08',
        weightAvg: 70.5,
        calAvg: 2500,
        proteinPerKg: 2.1,
        stepsAvg: 8500,
        sleepAvg: 7.8,
        qualityFlag: false,
        daysLogged: 7,
      },
      {
        weekStart: '2026-11-09',
        weekEnd: '2026-11-15',
        weightAvg: 71.0,
        calAvg: null,
        proteinPerKg: null,
        stepsAvg: null,
        sleepAvg: null,
        qualityFlag: true,
        daysLogged: 2,
      },
    ];

    render(<WeeklyStatsTable rows={rows} />);

    expect(screen.getByText('11-02')).toBeTruthy();
    expect(screen.getByText('11-09')).toBeTruthy();
    expect(screen.getByText('70.5')).toBeTruthy();
    expect(screen.getByText('2,500')).toBeTruthy();
    expect(screen.getByText('2.10')).toBeTruthy();
    expect(screen.getByText('8,500')).toBeTruthy();
    expect(screen.getByText('7.8')).toBeTruthy();
    expect(screen.getByLabelText(/Sparse data/i)).toBeTruthy();
  });
});
