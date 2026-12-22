import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { CoachChatView } from '../components/CoachChatView.tsx';
import { api } from '../api/client.ts';
import { fetchActivity } from '../db/activity.ts';
vi.mock('../db/activity.ts', () => ({ fetchActivity: vi.fn() }));

vi.mock('../api/client.ts', () => {
  return {
    api: {
      getCoachConversation: vi.fn().mockResolvedValue({
        conversation: { id: 'c1', title: 'Coach Chat' },
        messages: [
          {
            id: 'm1',
            role: 'user',
            content: 'How is my chest volume?',
          },
          {
            id: 'm2',
            role: 'assistant',
            content: 'You did 14 hard sets for chest this week, hitting MEV.',
            toolCalls: [
              {
                name: 'get_volume',
                args: { week: '2026-11-20' },
                result: { muscles: [{ muscle: 'chest', hardSets: 14 }] },
              },
            ],
          },
        ],
      }),
      clearCoachHistory: vi.fn().mockResolvedValue({ ok: true }),
      streamCoachChat: vi.fn(),
    },
  };
});

describe('CoachChatView Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('previews the scheduled plan and asks for confirmation before sending a review', async () => {
    render(
      <CoachChatView
        program="Hybrid"
        today="2026-12-21"
        plan={{ key: 'D1', name: 'Upper A', kind: 'training', items: [] }}
      />,
    );
    const review = screen.getByRole('button', { name: 'Weekly training review' });
    await waitFor(() => expect(review).toHaveProperty('disabled', false));
    fireEvent.click(review);
    expect(screen.getByText(/Upper A · Planned/)).toBeDefined();
    expect(screen.getByDisplayValue('Weekly training review')).toBeDefined();
    expect(api.streamCoachChat).not.toHaveBeenCalled();
  });
  it('shows partial cached activity without requesting chat history offline', async () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    vi.mocked(fetchActivity).mockResolvedValueOnce({ complete: false, sessions: [] });
    try {
      render(<CoachChatView today="2026-12-21" />);
      expect(await screen.findByText(/No finished workouts found/)).toBeDefined();
      expect(fetchActivity).toHaveBeenCalledWith({
        scope: 'range',
        from: '2026-12-15',
        to: '2026-12-21',
      });
      expect(api.getCoachConversation).not.toHaveBeenCalled();
    } finally {
      online.mockRestore();
    }
  });
  it('renders coach header, existing messages, and suggestion chips', async () => {
    render(<CoachChatView />);

    await waitFor(() => {
      expect(screen.getByText(/How is my chest volume\?/i)).toBeDefined();
    });

    expect(screen.getByText(/AI Coach/i)).toBeDefined();
    expect(screen.getByText(/14 hard sets for chest/i)).toBeDefined();

    fireEvent.click(screen.getByText('Review my last Push A'));
    expect(screen.getByDisplayValue('Review my last Push A')).toBeDefined();
    expect(api.streamCoachChat).not.toHaveBeenCalled();
    expect(screen.getByText('Why did my weight stall?')).toBeDefined();
    expect(screen.getByText('What should I change next week?')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Review my last Push A' })).toBeDefined();
  });

  it('renders collapsible Data used section with tool citations', async () => {
    render(<CoachChatView />);

    await waitFor(() => {
      expect(screen.getByText(/Data used \(1 source\)/i)).toBeDefined();
    });

    // Toggle details
    const summary = screen.getByText(/Data used/i);
    fireEvent.click(summary);

    expect(screen.getByText('get_volume')).toBeDefined();
  });

  it('handles prefilled question from initialPrompt prop — waits for explicit Send', async () => {
    const onClear = vi.fn();
    vi.mocked(api.streamCoachChat).mockImplementation(async () => {});

    render(
      <CoachChatView initialPrompt="Why did my weight stall?" onClearInitialPrompt={onClear} />,
    );

    await waitFor(() => expect(onClear).toHaveBeenCalled());
    await screen.findByText(/How is my chest volume/i);
    expect(screen.getByDisplayValue('Why did my weight stall?')).toBeDefined();
    expect(api.streamCoachChat).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(vi.mocked(api.streamCoachChat).mock.calls[0]?.[0]).toBe('Why did my weight stall?');
    expect(onClear).toHaveBeenCalled();
  });

  it('retries missing history without losing or sending a draft', async () => {
    vi.mocked(api.getCoachConversation).mockRejectedValueOnce(new Error('offline'));
    render(<CoachChatView initialPrompt="Review my workout" />);
    fireEvent.click(await screen.findByText('Retry history'));
    expect(await screen.findByText(/How is my chest volume/)).toBeDefined();
    expect(screen.getByDisplayValue('Review my workout')).toBeDefined();
    expect(api.streamCoachChat).not.toHaveBeenCalled();
    expect(api.clearCoachHistory).not.toHaveBeenCalled();
  });
  it('submits a message and handles streaming delta events', async () => {
    let onDeltaCb: ((text: string) => void) | undefined;
    let onDoneCb:
      | ((data: { messageId: string; conversationId: string; toolCalls: unknown[] }) => void)
      | undefined;

    vi.mocked(api.streamCoachChat).mockImplementation(async (_msg, callbacks) => {
      onDeltaCb = callbacks.onDelta;
      onDoneCb = callbacks.onDone;
    });

    render(<CoachChatView />);

    await waitFor(() => {
      expect(screen.getByText(/How is my chest volume\?/i)).toBeDefined();
    });

    const input = screen.getByPlaceholderText(/Ask coach a question/i);
    fireEvent.change(input, { target: { value: 'Review my last session' } });

    const sendBtn = screen.getByRole('button', { name: /Send/i });
    fireEvent.click(sendBtn);

    expect(screen.getByText('Review my last session')).toBeDefined();
    expect(api.streamCoachChat).toHaveBeenCalledWith(
      'Review my last session',
      expect.objectContaining({ conversationId: 'c1' }),
    );

    // Simulate streaming delta
    act(() => onDeltaCb?.('Your last session was Push A.'));
    await waitFor(() => {
      expect(screen.getByText(/Your last session was Push A/i)).toBeDefined();
    });

    // Simulate done
    act(() => {
      onDoneCb?.({
        messageId: 'm3',
        conversationId: 'c1',
        toolCalls: [],
      });
    });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Send/i })).toBeDefined();
    });
  });

  it('displays stop button while streaming and aborts on click', async () => {
    let capturedSignal: AbortSignal | undefined;

    vi.mocked(api.streamCoachChat).mockImplementation(async (_msg, callbacks) => {
      capturedSignal = callbacks.signal;
      callbacks.onDelta?.('Thinking about your plan...');
      // Keep streaming active
      await new Promise(() => {});
    });

    render(<CoachChatView />);

    await waitFor(() => {
      expect(screen.getByText(/How is my chest volume\?/i)).toBeDefined();
    });

    const input = screen.getByPlaceholderText(/Ask coach a question/i);
    fireEvent.change(input, { target: { value: 'Tell me more' } });
    fireEvent.click(screen.getByRole('button', { name: /Send/i }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Stop/i })).toBeDefined();
    });

    const stopBtn = screen.getByRole('button', { name: /Stop/i });
    fireEvent.click(stopBtn);

    expect(capturedSignal?.aborted).toBe(true);
    await waitFor(() => {
      expect(screen.getByText(/Thinking about your plan\.\.\. \[stopped\]/i)).toBeDefined();
    });
  });

  it('clears message history when Clear History is clicked', async () => {
    render(<CoachChatView />);

    await waitFor(() => {
      expect(screen.getByText(/Clear History/i)).toBeDefined();
    });

    const clearBtn = screen.getByText(/Clear History/i);
    const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true);
    vi.stubGlobal('confirm', confirm);
    fireEvent.click(clearBtn);
    expect(api.clearCoachHistory).not.toHaveBeenCalled();
    fireEvent.click(clearBtn);
    vi.unstubAllGlobals();

    expect(api.clearCoachHistory).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(screen.queryByText(/How is my chest volume\?/i)).toBeNull();
    });
  });

  it('displays offline notice when navigator is offline', () => {
    const originalOnLine = navigator.onLine;
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });

    render(<CoachChatView />);

    expect(screen.getByText(/You are currently offline/i)).toBeDefined();

    Object.defineProperty(navigator, 'onLine', { value: originalOnLine, configurable: true });
  });
});
