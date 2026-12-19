import { hybridDays } from '@fitness-app/shared';
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import type { VolumeSummary } from '@fitness-app/shared';
import { VolumeView } from '../components/VolumeView.tsx';

const mockSummary: VolumeSummary = {
  weekStart: '2026-11-02',
  weekEnd: '2026-11-08',
  totalHardSets: 28,
  muscles: [
    {
      muscle: 'chest',
      hardSets: 14,
      targetMin: 12,
      targetMax: 20,
      status: 'optimal',
    },
    {
      muscle: 'biceps',
      hardSets: 4,
      targetMin: 8,
      targetMax: 16,
      status: 'below',
    },
    {
      muscle: 'quads',
      hardSets: 14,
      targetMin: 6,
      targetMax: 12,
      status: 'above',
    },
  ],
};

describe('VolumeView Component', () => {
  it('renders weekly dates header and total hard sets count', () => {
    render(
      <VolumeView
        summary={mockSummary}
        selectedWeek="2026-11-02"
        onPrevWeek={vi.fn()}
        onNextWeek={vi.fn()}
        onCurrentWeek={vi.fn()}
      />,
    );

    expect(screen.getByText(/2026-11-02/)).toBeDefined();
    expect(screen.getByText(/2026-11-08/)).toBeDefined();
    expect(screen.getByText(/28/)).toBeDefined();
    expect(screen.getByText(/hard sets/i)).toBeDefined();
  });

  it('renders muscle groups with current sets, target ranges, and status badges', () => {
    const { container } = render(
      <VolumeView
        summary={mockSummary}
        selectedWeek="2026-11-02"
        onPrevWeek={vi.fn()}
        onNextWeek={vi.fn()}
        onCurrentWeek={vi.fn()}
      />,
    );

    // Muscle names
    expect(screen.getByText(/chest/i)).toBeDefined();
    expect(screen.getByText(/biceps/i)).toBeDefined();
    expect(screen.getByText(/quads/i)).toBeDefined();

    // Status badges
    expect(screen.getByText(/optimal/i)).toBeDefined();
    expect(screen.getByText(/below/i)).toBeDefined();
    expect(screen.getByText(/above/i)).toBeDefined();

    // Set counts — numbers and ranges are split across spans; use container text content
    const text = container.textContent ?? '';
    expect(text).toContain('14');
    expect(text).toContain('12');
    expect(text).toContain('20');
    expect(text).toContain('4');
    expect(text).toContain('8');
    expect(text).toContain('16');
  });

  it('calls navigation callbacks when week switch buttons are clicked', () => {
    const handlePrev = vi.fn();
    const handleNext = vi.fn();
    const handleCurrent = vi.fn();

    render(
      <VolumeView
        summary={mockSummary}
        selectedWeek="2026-11-02"
        onPrevWeek={handlePrev}
        onNextWeek={handleNext}
        onCurrentWeek={handleCurrent}
      />,
    );

    const prevBtn = screen.getByRole('button', { name: /previous week/i });
    const nextBtn = screen.getByRole('button', { name: /next week/i });
    const currentBtn = screen.getByRole('button', { name: /this week/i });

    fireEvent.click(prevBtn);
    expect(handlePrev).toHaveBeenCalledTimes(1);

    fireEvent.click(nextBtn);
    expect(handleNext).toHaveBeenCalledTimes(1);

    fireEvent.click(currentBtn);
    expect(handleCurrent).toHaveBeenCalledTimes(1);
  });
});

it('shows untargeted hard sets without a below-target warning', () => {
  render(
    <VolumeView
      summary={{
        ...mockSummary,
        totalHardSets: 2,
        muscles: [
          { muscle: 'traps', hardSets: 2, targetMin: null, targetMax: null, status: 'unrated' },
        ],
      }}
      selectedWeek="2026-11-02"
      onPrevWeek={vi.fn()}
      onNextWeek={vi.fn()}
      onCurrentWeek={vi.fn()}
    />,
  );
  expect(screen.getByText('traps')).toBeDefined();
  expect(screen.getByText('No target')).toBeDefined();
  expect(screen.queryByText('Below')).toBeNull();
});

it('accounts for every prescribed strength set in the hybrid week', () => {
  const plan = hybridDays({ start: '2026-12-21', bars: true, pike: true }, '2027-01-25', {
    saturday: 'Park',
  });
  render(
    <VolumeView
      plan={plan}
      summary={null}
      selectedWeek="2027-01-25"
      onPrevWeek={() => {}}
      onNextWeek={() => {}}
      onCurrentWeek={() => {}}
    />,
  );
  for (const muscle of [
    'chest',
    'triceps',
    'quads',
    'calves',
    'abs',
    'hamstrings',
    'glutes',
    'lats',
    'rear delts',
    'biceps',
  ])
    expect(screen.getByText(muscle)).toBeTruthy();
  const total = screen
    .getAllByText(/^– \/ \d+$/)
    .reduce((sum, e) => sum + Number(e.textContent?.split('/')[1]), 0);
  expect(total).toBe(
    plan
      .filter((d) => d.key !== 'D6')
      .flatMap((d) => d.items)
      .filter((i) => !i.skill)
      .reduce((sum, i) => sum + i.sets, 0),
  );
});
it('counts non-optional sixth-day exercises and keeps unknown ones visible', () => {
  render(
    <VolumeView
      plan={[
        {
          key: 'D6',
          kind: 'training',
          name: 'Legs B',
          items: ['db-hip-thrust', 'weighted-crunch', 'sliding-leg-curl', 'custom-movement'].map(
            (exercise) => ({ exercise, sets: 3, repMin: 8, repMax: 12, restSec: 90 }),
          ),
        },
      ]}
      summary={null}
      selectedWeek="2026-12-19"
      onPrevWeek={() => {}}
      onNextWeek={() => {}}
      onCurrentWeek={() => {}}
    />,
  );
  for (const name of ['glutes', 'abs', 'hamstrings', 'Unclassified'])
    expect(screen.getByText(name).parentElement?.textContent).toContain('/ 3');
});
