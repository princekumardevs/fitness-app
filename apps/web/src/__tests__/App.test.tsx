import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import App from '../App.tsx';

describe('App', () => {
  it('renders the hello heading', () => {
    render(<App />);
    expect(screen.getByRole('heading', { level: 1 })).toBeTruthy();
    expect(screen.getByText(/Hello, Fitness Tracker/i)).toBeTruthy();
  });

  it('renders the biceps emoji', () => {
    render(<App />);
    expect(screen.getByRole('img', { name: /flexed biceps/i })).toBeTruthy();
  });
});

