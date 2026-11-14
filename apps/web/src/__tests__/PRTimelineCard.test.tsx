import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import type { PRTimelineEvent } from '@fitness-app/shared';
import { PRTimelineCard } from '../components/PRTimelineCard.tsx';

const mockEvents: PRTimelineEvent[] = [
  {
    id: 'e1',
    date: '2026-11-10',
    exerciseSlug: 'incline-db-press',
    exerciseName: 'Incline DB Press',
    type: 'weight_pr',
    load: 17.5,
    reps: 10,
    estimated1RM: 23.3,
    previousRecord: 15,
    improvement: 2.5,
    improvementPercent: 17,
    formula: 'Max Load Record: load > previous max load',
  },
  {
    id: 'e2',
    date: '2026-11-04',
    exerciseSlug: 'pull-up',
    exerciseName: 'Weighted Pull-up',
    type: 'first_recorded',
    load: 10,
    reps: 8,
    estimated1RM: 12.7,
    previousRecord: 10,
    improvement: 0,
    improvementPercent: 0,
    formula: 'Epley: load × (1 + reps/30)',
  },
];

describe('PRTimelineCard Component', () => {
  it('renders chronological PR events with badges and improvements', () => {
    render(<PRTimelineCard events={mockEvents} />);

    expect(screen.getByText('Incline DB Press')).toBeDefined();
    expect(screen.getByText(/17\.5 kg × 10/i)).toBeDefined();
    expect(screen.getByText(/\+2\.5 kg/i)).toBeDefined();

    expect(screen.getByText('Weighted Pull-up')).toBeDefined();
    expect(screen.getByText(/10 kg × 8/i)).toBeDefined();
    expect(screen.getByText(/first record/i)).toBeDefined();
  });

  it('toggles formula explanation for PR calculations', () => {
    render(<PRTimelineCard events={mockEvents} />);

    const toggleBtn = screen.getByRole('button', { name: /how prs are calculated/i });
    expect(screen.queryByText(/epley formula/i)).toBeNull();

    fireEvent.click(toggleBtn);
    expect(screen.getByText(/epley formula/i)).toBeDefined();
  });

  it('renders clean empty state when no PRs have been set yet', () => {
    render(<PRTimelineCard events={[]} />);

    expect(screen.getByText(/no personal records logged yet/i)).toBeDefined();
  });
});
