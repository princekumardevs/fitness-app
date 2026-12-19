import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { BlockPanel } from '../components/BlockPanel.tsx';

it('keeps day options on Today and the read-only offline schedule in More', () => {
  const client = new QueryClient();
  const setOptions = vi.fn();
  const panel = (preview: boolean) => (
    <QueryClientProvider client={client}>
      <BlockPanel
        preview={preview}
        readOnly
        schedule={{ start: '2026-12-21', bars: true, pike: false }}
        today="2026-12-22"
        day="D2"
        block={null}
        options={{}}
        setOptions={setOptions}
      />
    </QueryClientProvider>
  );
  const { rerender } = render(panel(false));
  expect(screen.queryByLabelText(/Program week/)).toBeNull();
  fireEvent.click(screen.getByText(/Workout options/));
  fireEvent.click(screen.getByLabelText(/Minimum leg day/));
  expect(setOptions).toHaveBeenCalledWith({ minimum: true });
  rerender(panel(true));
  expect(screen.getByLabelText(/Program week/)).toBeDefined();
  expect(screen.queryByLabelText(/Minimum leg day/)).toBeNull();
  expect(screen.queryByLabelText(/Private meal reference/)).toBeNull();
});
