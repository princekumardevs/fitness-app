import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { BalanceRatiosCard } from '../components/BalanceRatiosCard.tsx';
import type { BalanceRatiosResult } from '@fitness-app/shared';

describe('BalanceRatiosCard Component', () => {
  it('renders insufficient data states when data is scarce', () => {
    const scarceRatios: BalanceRatiosResult = {
      pushPull: {
        pushSets: 1,
        pullSets: 1,
        ratio: null,
        status: 'insufficient_data',
        suggestion: 'Log at least 4 push/pull sets.',
      },
      quadHamstring: {
        quadSets: 1,
        hamstringSets: 1,
        ratio: null,
        status: 'insufficient_data',
        suggestion: 'Log at least 3 leg sets.',
      },
    };

    render(<BalanceRatiosCard balanceRatios={scarceRatios} />);
    expect(screen.getAllByText(/Need More Data/i).length).toBe(2);
  });

  it('renders balanced ratios and toggles formula explanations', () => {
    const balancedRatios: BalanceRatiosResult = {
      pushPull: {
        pushSets: 14,
        pullSets: 14,
        ratio: 1.0,
        status: 'balanced',
        suggestion: 'Optimal ~1:1 push to pull balance.',
      },
      quadHamstring: {
        quadSets: 8,
        hamstringSets: 6,
        ratio: 1.33,
        status: 'balanced',
        suggestion: 'Optimal quad-to-hamstring balance.',
      },
    };

    render(<BalanceRatiosCard balanceRatios={balancedRatios} />);

    expect(screen.getByText('1')).toBeTruthy();
    expect(screen.getByText('1.33')).toBeTruthy();
    expect(screen.getByText(/Balanced \(1:1\)/i)).toBeTruthy();
    expect(screen.getByText(/Balanced \(1–1.5\)/i)).toBeTruthy();

    const howBtn = screen.getByRole('button', { name: /how\?/i });
    fireEvent.click(howBtn);
    expect(screen.getByText(/Formulas & Balance Benchmarks/i)).toBeTruthy();
  });
});
