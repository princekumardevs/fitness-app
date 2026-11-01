import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { RestTimer } from '../components/RestTimer.tsx';

describe('RestTimer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders initial formatted time and counts down', () => {
    render(<RestTimer seconds={90} onDismiss={vi.fn()} />);

    expect(screen.getByText('01:30')).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(5000);
    });

    expect(screen.getByText('01:25')).toBeTruthy();
  });

  it('adds 30 seconds when +30s is clicked', () => {
    render(<RestTimer seconds={60} onDismiss={vi.fn()} />);

    const plusBtn = screen.getByRole('button', { name: /\+30s/i });
    fireEvent.click(plusBtn);

    expect(screen.getByText('01:30')).toBeTruthy();
  });

  it('subtracts 15 seconds when -15s is clicked', () => {
    render(<RestTimer seconds={60} onDismiss={vi.fn()} />);

    const minusBtn = screen.getByRole('button', { name: /-15s/i });
    fireEvent.click(minusBtn);

    expect(screen.getByText('00:45')).toBeTruthy();
  });

  it('calls onDismiss when Skip is clicked', () => {
    const onDismiss = vi.fn();
    render(<RestTimer seconds={60} onDismiss={onDismiss} />);

    const skipBtn = screen.getByRole('button', { name: /skip/i });
    fireEvent.click(skipBtn);

    expect(onDismiss).toHaveBeenCalled();
  });
});
