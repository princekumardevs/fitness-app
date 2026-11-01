import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import App from '../App.tsx';

describe('App', () => {
  it('renders the brand title and biceps emoji', () => {
    render(<App />);
    expect(screen.getAllByRole('img', { name: /flexed biceps/i }).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/FITTRACK/i)).toBeTruthy();
  });
});
