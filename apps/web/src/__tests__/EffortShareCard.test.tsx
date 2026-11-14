import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { EffortShareCard } from '../components/EffortShareCard.tsx';
import type { EffortShareResult } from '@fitness-app/shared';

describe('EffortShareCard Component', () => {
  it('renders placeholder when no sets are logged', () => {
    const emptyEffort: EffortShareResult = {
      totalWorkingSets: 0,
      hardSets: 0,
      hardSetPercentage: null,
      breakdown: { rir0: 0, rir1: 0, rir2: 0, rir3Plus: 0 },
      status: 'insufficient_data',
    };

    render(<EffortShareCard effortShare={emptyEffort} />);
    expect(screen.getByText(/No Sets Logged/i)).toBeTruthy();
  });

  it('renders hard set percentage, RIR breakdown, status badge, and toggles formula', () => {
    const effort: EffortShareResult = {
      totalWorkingSets: 10,
      hardSets: 8,
      hardSetPercentage: 80,
      breakdown: { rir0: 2, rir1: 3, rir2: 3, rir3Plus: 2 },
      status: 'high_effort',
    };

    render(<EffortShareCard effortShare={effort} />);

    expect(screen.getByText('80%')).toBeTruthy();
    expect(screen.getByText(/8 \/ 10 total working sets/i)).toBeTruthy();
    expect(screen.getByText(/High Intensity/i)).toBeTruthy();

    // RIR breakdown
    expect(screen.getByText('RIR 0 (Max)')).toBeTruthy();

    // Formula toggle
    const howBtn = screen.getByRole('button', { name: /how\?/i });
    fireEvent.click(howBtn);
    expect(screen.getByText(/Hard Set Share/i)).toBeTruthy();
  });
});
