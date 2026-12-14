import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { RestTimer } from '../components/RestTimer.tsx';

describe('RestTimer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  it('freezes across focus and remount, adjusts while paused and resumes from the remainder', () => {
    const timer = render(<RestTimer seconds={60} onDismiss={vi.fn()} />);
    act(() => {
      vi.advanceTimersByTime(5250);
    });
    fireEvent.click(screen.getByLabelText('Pause rest timer'));
    act(() => {
      vi.advanceTimersByTime(70000);
      window.dispatchEvent(new Event('pageshow'));
    });
    expect(screen.getByText('00:55')).toBeTruthy();
    timer.unmount();
    render(<RestTimer seconds={60} onDismiss={vi.fn()} />);
    fireEvent.click(screen.getByLabelText('+15s'));
    fireEvent.click(screen.getByLabelText('Resume rest timer'));
    act(() => {
      vi.advanceTimersByTime(70000);
    });
    expect(screen.getByText('Rest complete')).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(30000);
    });
    fireEvent.click(screen.getByLabelText('+15s'));
    expect(screen.getByText('00:15')).toBeTruthy();
  });

  it('renders initial formatted time and counts down', () => {
    render(<RestTimer seconds={90} onDismiss={vi.fn()} />);

    expect(screen.getByText('01:30')).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(5000);
    });

    expect(screen.getByText('01:25')).toBeTruthy();
  });

  it('adds 15 seconds when +15s is clicked', () => {
    render(<RestTimer seconds={60} onDismiss={vi.fn()} />);

    const plusBtn = screen.getByRole('button', { name: /\+15s/i });
    fireEvent.click(plusBtn);

    expect(screen.getByText('01:15')).toBeTruthy();
  });

  it('subtracts 15 seconds when -15s is clicked', () => {
    render(<RestTimer seconds={60} onDismiss={vi.fn()} />);

    const minusBtn = screen.getByRole('button', { name: /-15s/i });
    fireEvent.click(minusBtn);

    expect(screen.getByText('00:45')).toBeTruthy();
  });

  it('calls onDismiss and removes key when Skip is clicked', () => {
    const onDismiss = vi.fn();
    render(<RestTimer seconds={60} onDismiss={onDismiss} />);

    expect(localStorage.getItem('rest_timer_ends_at')).toBeTruthy();

    const skipBtn = screen.getByRole('button', { name: /skip/i });
    fireEvent.click(skipBtn);

    expect(onDismiss).toHaveBeenCalled();
    expect(localStorage.getItem('rest_timer_ends_at')).toBeNull();
  });

  it('survives background delay of 90 seconds and displays Rest complete', () => {
    render(<RestTimer seconds={90} onDismiss={vi.fn()} />);

    expect(screen.getByText('Resting')).toBeTruthy();

    // Advance fake timers by 90 seconds simulating backgrounded tab
    act(() => {
      vi.advanceTimersByTime(91000);
      document.dispatchEvent(new Event('visibilitychange'));
    });

    expect(screen.getByText('00:00')).toBeTruthy();
    expect(screen.getByText('Rest complete')).toBeTruthy();
  });
});
