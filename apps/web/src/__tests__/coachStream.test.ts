import { afterEach, expect, it, vi } from 'vitest';
import { api } from '../api/client.ts';

afterEach(() => vi.unstubAllGlobals());

it('surfaces network failures and incomplete streams once without raw error text', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockRejectedValueOnce(new Error('private upstream info'))
      .mockResolvedValueOnce(new Response('event: delta\ndata: {"text":"partial"}\n\n')),
  );
  const onError = vi.fn(),
    onDone = vi.fn();
  for (const text of ['network', 'truncated']) await api.streamCoachChat(text, { onError, onDone });
  expect(onError).toHaveBeenCalledTimes(2);
  expect(JSON.stringify(onError.mock.calls)).not.toContain('private');
  expect(onDone).not.toHaveBeenCalled();
});

it('closes after the first terminal event with CRLF framing', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          'event: done\r\ndata: {"messageId":"done"}\r\n\r\nevent: error\r\ndata: {"error":"extra"}\r\n\r\n',
        ),
      ),
  );
  const onError = vi.fn(),
    onDone = vi.fn();
  await api.streamCoachChat('review', { onDone, onError });
  expect(onDone).toHaveBeenCalledOnce();
  expect(onError).not.toHaveBeenCalled();
});
