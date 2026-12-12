import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { RecycleBinView, type RecycleBinItem } from '../components/RecycleBinView.tsx';
import type { IPlanDay } from '@fitness-app/shared';

describe('RecycleBinView', () => {
  const realDate = Date;

  beforeEach(() => {
    vi.setSystemTime(new Date('2026-11-22T12:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
    expect(Date).toBe(realDate);
  });

  const mockPlanDays: IPlanDay[] = [
    {
      key: 'D1',
      name: 'Push A',
      kind: 'training',
      items: [{ exercise: 'incline-db-press', sets: 4, repMin: 12, repMax: 20, restSec: 90 }],
    },
    {
      key: 'D2',
      name: 'Pull A',
      kind: 'training',
      items: [{ exercise: 'lat-pulldown', sets: 4, repMin: 10, repMax: 15, restSec: 90 }],
    },
  ];

  const mockDeletedItems: RecycleBinItem[] = [
    {
      _id: 'del-sess-1',
      date: '2026-11-05',
      planDayKey: 'D1',
      deletedAt: '2026-11-12T10:00:00.000Z',
      setCount: 6,
    },
    {
      _id: 'del-sess-2',
      date: '2026-11-01',
      planDayKey: 'D2',
      deletedAt: '2026-11-10T15:30:00.000Z',
      setCount: 4,
    },
  ];

  it('renders loading skeletons when isLoading is true', () => {
    const { container } = render(
      <RecycleBinView
        items={[]}
        planDays={mockPlanDays}
        isLoading={true}
        onRestore={vi.fn()}
        onBack={vi.fn()}
      />,
    );

    const skeletons = container.querySelectorAll('.animate-pulse');
    expect(skeletons.length).toBeGreaterThan(0);
  });

  it('renders empty state when recycle bin is empty', () => {
    render(
      <RecycleBinView
        items={[]}
        planDays={mockPlanDays}
        isLoading={false}
        onRestore={vi.fn()}
        onBack={vi.fn()}
      />,
    );

    expect(screen.getByText(/recycle bin is empty/i)).toBeTruthy();
    expect(
      screen.getByText(/deleted workouts from the last 30 days will appear here/i),
    ).toBeTruthy();
  });

  it('renders deleted sessions with date, plan day, set count, and days remaining', () => {
    render(
      <RecycleBinView
        items={mockDeletedItems}
        planDays={mockPlanDays}
        isLoading={false}
        onRestore={vi.fn()}
        onBack={vi.fn()}
      />,
    );

    expect(screen.getByText(/Push A/i)).toBeTruthy();
    expect(screen.getByText(/Pull A/i)).toBeTruthy();
    expect(screen.getByText(/6 sets/i)).toBeTruthy();
    expect(screen.getByText(/4 sets/i)).toBeTruthy();
    // Days remaining badge or info
    expect(screen.getAllByText(/days left|remaining/i).length).toBeGreaterThanOrEqual(1);
  });

  it.each([
    ['newly deleted', '2026-11-12T10:00:00Z', '30 days left'],
    ['day 29', '2026-12-11T10:00:00Z', '1 days left'],
    ['day 30', '2026-12-12T10:00:00Z', 'Expires today'],
    ['expired', '2026-12-13T10:00:00Z', 'Expires today'],
  ])('renders the retention countdown for a %s record', (_, now, label) => {
    vi.setSystemTime(new Date(now));
    render(
      <RecycleBinView
        items={[mockDeletedItems[0]!]}
        planDays={mockPlanDays}
        isLoading={false}
        onRestore={vi.fn()}
        onBack={vi.fn()}
      />,
    );

    // The current view clamps expired items to the same label as day 30.
    expect(screen.getByText(label)).toBeTruthy();
  });

  it('calls onRestore when Restore button is clicked', () => {
    const onRestore = vi.fn();
    render(
      <RecycleBinView
        items={mockDeletedItems}
        planDays={mockPlanDays}
        isLoading={false}
        onRestore={onRestore}
        onBack={vi.fn()}
      />,
    );

    const restoreBtns = screen.getAllByRole('button', { name: /restore/i });
    expect(restoreBtns.length).toBe(2);

    fireEvent.click(restoreBtns[0]!);
    expect(onRestore).toHaveBeenCalledWith('del-sess-1');
  });

  it('calls onBack when back button is clicked', () => {
    const onBack = vi.fn();
    render(
      <RecycleBinView
        items={mockDeletedItems}
        planDays={mockPlanDays}
        isLoading={false}
        onRestore={vi.fn()}
        onBack={onBack}
      />,
    );

    const backBtn = screen.getByRole('button', { name: /back|history/i });
    fireEvent.click(backBtn);
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
