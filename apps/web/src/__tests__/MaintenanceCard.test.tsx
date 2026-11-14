import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MaintenanceCard } from '../components/MaintenanceCard.tsx';
import type { MaintenanceEstimate } from '@fitness-app/shared';

describe('MaintenanceCard', () => {
  it('returns null when weeksAvailable is 0 and maintenance is null', () => {
    const { container } = render(<MaintenanceCard maintenance={null} weeksAvailable={0} />);
    expect(container.firstChild).toBeNull();
  });

  it('renders progress indicator when weeksAvailable is 1 or 2', () => {
    render(<MaintenanceCard maintenance={null} weeksAvailable={2} />);
    expect(screen.getByText(/1 more qualifying week needed/i)).toBeTruthy();
  });

  it('renders maintenance estimate, context, and toggles formula', () => {
    const maintenance: MaintenanceEstimate = {
      maintenanceKcal: 2470,
      avgCaloriesKcal: 2800,
      weeklyRateKg: 0.3,
      weeksUsed: 3,
    };

    render(<MaintenanceCard maintenance={maintenance} weeksAvailable={3} />);

    expect(screen.getByText('2,470')).toBeTruthy();
    expect(screen.getByText(/Based on 3 weeks of data/i)).toBeTruthy();
    expect(screen.getByText(/~0.30 kg\/wk/i)).toBeTruthy();

    const howButton = screen.getByRole('button', { name: /how\?/i });
    expect(howButton).toBeTruthy();

    fireEvent.click(howButton);
    expect(screen.getByText('Formula')).toBeTruthy();
    expect(screen.getByText(/avgCalories − \(weeklyRate/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /hide formula/i }));
    expect(screen.queryByText('Formula')).toBeNull();
  });
});
