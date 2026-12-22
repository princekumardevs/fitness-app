import { afterEach, describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import App from '../App.tsx';

describe('App', () => {
  afterEach(() => vi.restoreAllMocks());

  it('renders the brand title and biceps emoji before prompting for a passcode', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      async () => new Response(null, { status: 401 }),
    );
    render(<App />);
    expect(screen.getAllByRole('img', { name: /flexed biceps/i }).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/FITTRACK/i)).toBeTruthy();
    expect(await screen.findByLabelText('Passcode')).toBeTruthy();
  });
});
