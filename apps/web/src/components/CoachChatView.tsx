import React, { useState, useEffect, useRef } from 'react';
import { api } from '../api/client.ts';
import {
  exerciseName,
  shiftDateIST,
  timed,
  type IPlanDay,
  type SessionStatus,
} from '@fitness-app/shared';
import { completedWorkout } from '../activity.ts';
import { recordedWork } from '../workoutSummary.ts';
import { fetchActivity } from '../db/activity.ts';

export interface ToolCallItem {
  name: string;
  args?: Record<string, unknown>;
  result?: Record<string, unknown>;
  error?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  toolCalls?: ToolCallItem[];
  createdAt?: string;
}

interface CoachChatViewProps {
  today?: string;
  plan?: IPlanDay;
  dayStatus?: SessionStatus;
  location?: string;
  program?: string;
  nutritionPhase?: string;
  initialPrompt?: string;
  onClearInitialPrompt?: () => void;
}

function OfflineWeek({ today }: { today: string }) {
  const [summary, setSummary] = useState('Reading saved workouts…');
  useEffect(() => {
    let active = true;
    fetchActivity({ scope: 'range', from: shiftDateIST(today, -6), to: today })
      .then(({ sessions }) => {
        if (!active) return;
        const workouts = sessions
          .filter(completedWorkout)
          .sort((a, b) => b.date.localeCompare(a.date));
        const last = workouts[0];
        if (!last)
          return setSummary('No finished workouts found in the last seven days on this device.');
        const sets = last.sets.filter(recordedWork);
        setSummary(
          `Last seven days: ${workouts.length} finished. Latest: ${last.date} · ${sets.length} sets · ${[...new Set(sets.map((s) => exerciseName(s.exercise)))].join(', ')}.`,
        );
      })
      .catch(() => {
        if (active) setSummary('Could not read saved workouts.');
      });
    return () => {
      active = false;
    };
  }, [today]);
  return <p className="text-sm mt-2">Partial history · {summary}</p>;
}

export const SUGGESTION_CHIPS = [
  'Why did my weight stall?',
  'What should I change next week?',
  'Review my last Push A',
];

export const CoachChatView: React.FC<CoachChatViewProps> = ({
  today,
  plan,
  dayStatus,
  location,
  program,
  nutritionPhase,
  initialPrompt,
  onClearInitialPrompt,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingContent, setStreamingContent] = useState('');
  const [currentToolCalls, setCurrentToolCalls] = useState<ToolCallItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState('');
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  const abortControllerRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  // Monitor online / offline state
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => {
      setIsOnline(false);
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
        setIsStreaming(false);
        setError('Connection lost. Reconnect to retry your question.');
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      abortControllerRef.current?.abort();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Scroll to bottom on updates
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ block: 'nearest' });
  }, [messages, streamingContent, currentToolCalls]);

  const [failed, setFailed] = useState('');
  const [copied, setCopied] = useState('');
  const [ready, setReady] = useState(false);
  const [historyAttempt, retryHistory] = useState(0);
  const [historyFailed, setHistoryFailed] = useState(false);
  // Load existing conversation on mount
  useEffect(() => {
    if (!isOnline) {
      setReady(true);
      return;
    }
    let isMounted = true;
    setReady(false);
    api
      .getCoachConversation()
      .then((data) => {
        if (!isMounted) return;
        setConversationId(data.conversation.id);
        if (data.messages) {
          setMessages(
            data.messages.map((m) => ({
              id: m.id,
              role: m.role,
              content: m.content,
              toolCalls: m.toolCalls,
              createdAt: m.createdAt,
            })),
          );
        }
      })
      .catch(() => {
        if (isMounted) setHistoryFailed(true);
      })
      .finally(() => {
        if (isMounted) setReady(true);
      });

    return () => {
      isMounted = false;
    };
  }, [historyAttempt, isOnline]);

  const composer = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (initialPrompt?.trim()) {
      setInput(initialPrompt.trim());
      onClearInitialPrompt?.();
    }
  }, [initialPrompt, onClearInitialPrompt]);

  const handleSend = async (overrideText?: string) => {
    const textToSend = (overrideText ?? input).trim();
    if (!textToSend || isStreaming || abortControllerRef.current) return;
    if (/^remember:$/i.test(textToSend)) {
      setError('Add a training preference after “Remember:”.');
      return;
    }

    if (!isOnline) {
      setError('You are offline. Connect to the internet to talk to your coach.');
      return;
    }

    if (textToSend.length > 1000) {
      setError('Message exceeds the 1,000 character limit.');
      return;
    }

    setError(null);
    setFailed(textToSend);
    setInput('');
    setIsStreaming(true);
    setStreamingContent('');
    setCurrentToolCalls([]);

    // Optimistically append user message
    const tempUserId = `user-${Date.now()}`;
    setMessages((prev) =>
      prev.at(-1)?.role === 'user' && prev.at(-1)?.content === textToSend
        ? prev
        : [
            ...prev,
            {
              id: tempUserId,
              role: 'user',
              content: textToSend,
            },
          ],
    );

    const abortController = new AbortController();
    abortControllerRef.current = abortController;

    const accumulatedTools: ToolCallItem[] = [];
    let accumulatedText = '';

    await api.streamCoachChat(textToSend, {
      conversationId: conversationId ?? undefined,
      signal: abortController.signal,
      onToolCall: (data) => {
        accumulatedTools.push({ name: data.name, args: data.args });
        setCurrentToolCalls([...accumulatedTools]);
      },
      onToolResult: (data) => {
        const target = accumulatedTools.find((t) => t.name === data.name && !t.result && !t.error);
        if (target) {
          target.result = data.result;
          target.error = data.error;
          setCurrentToolCalls([...accumulatedTools]);
        }
      },
      onDelta: (chunk) => {
        accumulatedText += chunk;
        setStreamingContent(accumulatedText);
      },
      onDone: (data) => {
        if (abortController.signal.aborted) return;
        setFailed('');
        setWarning(data.usageWarning ?? '');
        setConversationId(data.conversationId);
        setMessages((prev) => [
          ...prev,
          {
            id: data.messageId,
            role: 'assistant',
            content: accumulatedText,
            toolCalls: (data.toolCalls as ToolCallItem[]) || accumulatedTools,
          },
        ]);
        setStreamingContent('');
        setCurrentToolCalls([]);
        setIsStreaming(false);
        abortControllerRef.current = null;
      },
      onError: (err) => {
        if (abortController.signal.aborted) return;
        setFailed(textToSend);
        setError(err);
        setIsStreaming(false);
        abortControllerRef.current = null;
      },
    });
  };

  const handleStop = () => {
    setFailed('');
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    if (streamingContent) {
      setMessages((prev) => [
        ...prev,
        {
          id: `stopped-${Date.now()}`,
          role: 'assistant',
          content: `${streamingContent} [stopped]`,
          toolCalls: currentToolCalls,
        },
      ]);
    }
    setIsStreaming(false);
    setStreamingContent('');
    setCurrentToolCalls([]);
  };

  const handleClearHistory = async () => {
    if (isStreaming || !window.confirm('Clear all Coach messages? This cannot be undone.')) return;
    try {
      await api.clearCoachHistory();
      setFailed('');
      setMessages([]);
      setError(null);
    } catch {
      setError('Failed to clear coach history.');
    }
  };

  return (
    <div className="flex flex-col coach max-w-xl mx-auto w-full pb-4 animate-in fade-in duration-150">
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-border mb-3 px-1">
        <h1>AI Coach</h1>
        {messages.length > 0 && (
          <button
            type="button"
            onClick={handleClearHistory}
            disabled={isStreaming}
            className="text-sm font-semibold text-danger disabled:opacity-40 transition-colors p-1"
            title="Clear Chat History"
          >
            Clear History
          </button>
        )}
      </div>

      {today && (
        <div className="coach-today shrink-0 max-h-[28dvh] overflow-y-auto rounded-lg bg-surface border border-border p-3 mb-3">
          <p className="text-xs text-muted">
            Today · {today} · {program}
            {location && ` · ${location}`}
          </p>
          <details>
            <summary className="font-semibold text-sm py-3">
              {plan?.name ?? 'Plan unavailable'} · {dayStatus?.replace('_', ' ') ?? 'Planned'}
            </summary>
            {dayStatus !== 'skipped' &&
              plan?.items.map((item) => (
                <p key={item.exercise} className="text-sm">
                  {exerciseName(item.exercise)} · {item.sets} × {item.repMin}–{item.repMax}{' '}
                  {timed(item.exercise) ? 's' : 'reps'}
                  {item.perSide ? ' per side' : ''}
                </p>
              ))}
          </details>
          {!isOnline && <OfflineWeek today={today} />}
        </div>
      )}

      {/* Offline Alert */}
      {!isOnline && (
        <div
          role="alert"
          className="mb-3 p-3 rounded-lg border border-border bg-surface text-primary text-xs flex items-center gap-2"
        >
          <span>You are currently offline. Connect to the internet to talk to your AI coach.</span>
        </div>
      )}

      {/* Error Alert */}
      {error && (
        <div
          role="alert"
          className="mb-3 p-3 rounded-lg border border-border bg-surface text-danger text-xs flex items-center justify-between"
        >
          <span>{error}</span>
          <button
            type="button"
            aria-label="Dismiss error"
            onClick={() => setError(null)}
            className="text-muted hover:text-primary ml-2 font-bold"
          >
            ✕
          </button>
        </div>
      )}

      {/* Messages Scroll Area */}
      <div className="min-h-0 flex-1 overflow-y-auto space-y-3.5 pr-1 py-1">
        {!ready && <p role="status">Loading conversation…</p>}
        {historyFailed && messages.length === 0 && (
          <div role="alert">
            Saved conversation unavailable.{' '}
            <button
              disabled={!isOnline || isStreaming}
              className="underline"
              onClick={() => {
                setReady(false);
                setHistoryFailed(false);
                retryHistory((n) => n + 1);
              }}
            >
              Retry history
            </button>
          </div>
        )}
        {messages.length >= 50 && (
          <p className="text-sm text-muted">
            History opens with the latest 50 messages in this conversation.
          </p>
        )}
        {isOnline && ready && !error && !historyFailed && messages.length === 0 && !isStreaming && (
          <div className="h-full flex flex-col items-center justify-center text-center p-6 text-muted gap-2">
            <h3 className="font-semibold text-primary text-sm">Ask your strength coach anything</h3>
            <p className="text-xs max-w-xs leading-relaxed">
              Choose a question below or write your own.
            </p>
          </div>
        )}

        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
          >
            <div
              className={`max-w-[88%] rounded-lg p-3.5 text-sm break-words leading-relaxed ${
                m.role === 'user'
                  ? 'bg-primary text-on-primary font-medium'
                  : 'bg-surface border border-border text-primary'
              }`}
            >
              <div className="whitespace-pre-wrap">{m.content.replace(/\*\*|^#{1,6}\s/gm, '')}</div>
              {m.role === 'assistant' && (
                <button
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(m.content);
                      setCopied(m.id);
                    } catch {
                      setError('Could not copy. Select the text instead.');
                    }
                  }}
                >
                  {copied === m.id ? 'Copied' : 'Copy'}
                </button>
              )}
              {m.role === 'assistant' && !!m.toolCalls?.length && (
                <details className="mt-2 text-muted">
                  <summary>
                    Data used ({m.toolCalls.length} source{m.toolCalls.length === 1 ? '' : 's'})
                  </summary>
                  {m.toolCalls.map((tool, i) => (
                    <p key={i}>{tool.name}</p>
                  ))}
                </details>
              )}
            </div>
          </div>
        ))}

        {/* Live Streaming Assistant Message */}
        {isStreaming && (
          <div className="flex flex-col items-start">
            <div className="max-w-[88%] rounded-lg p-3.5 text-xs leading-relaxed bg-surface border border-border text-primary flex flex-col gap-2">
              {currentToolCalls.length > 0 && !streamingContent && (
                <div className="flex items-center gap-2 font-mono text-muted text-[11px]">
                  <span>Checking your logs…</span>
                </div>
              )}

              {streamingContent ? (
                <div className="whitespace-pre-wrap">{streamingContent}</div>
              ) : currentToolCalls.length === 0 ? (
                <div className="flex items-center gap-1.5 font-mono text-muted text-[11px]">
                  <span className="animate-pulse">●</span>
                  <span>Coach is analyzing...</span>
                </div>
              ) : null}
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {warning && (
        <p role="status" className="text-xs text-muted">
          {warning}
        </p>
      )}
      {isOnline && (
        <details className="text-sm text-muted">
          <summary className="py-2">Coach uses synced data only.</summary>
          <p>
            Questions and relevant records may go to your configured AI provider. Send “Remember: I
            train for strength” to save a preference for future questions. A new preference replaces
            it. Clearing chat history removes it.
          </p>
        </details>
      )}
      {!isStreaming && isOnline && (
        <div className="flex shrink-0 items-center gap-2 overflow-x-auto py-2 no-scrollbar">
          {(program
            ? [
                "Today's briefing",
                'Review my last workout',
                'Weekly training review',
                'Check my lifts for plateaus',
                program + ' progress',
                'Weekly ' + nutritionPhase + ' nutrition review',
                'Remember: ',
              ]
            : SUGGESTION_CHIPS
          ).map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => {
                setInput(chip);
                composer.current?.focus();
              }}
              disabled={!ready || !isOnline || isStreaming}
              className="shrink-0 min-h-11 px-2.5 py-1 rounded-md text-sm bg-surface-raised hover:bg-surface border border-border text-muted hover:text-primary transition-colors disabled:opacity-50"
            >
              {chip}
            </button>
          ))}
        </div>
      )}

      {failed && !isStreaming && (
        <button disabled={!isOnline || isStreaming} onClick={() => handleSend(failed)}>
          Reply failed · Retry
        </button>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSend();
        }}
        className="flex flex-col gap-1.5 pt-1"
      >
        <div className="flex items-center gap-2">
          <textarea
            ref={composer}
            rows={2}
            aria-label="Ask Coach"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={isOnline ? 'Ask coach a question...' : 'Offline — connect to chat'}
            disabled={isStreaming || !isOnline}
            maxLength={1000}
            className="flex-1 px-3 py-2.5 rounded-lg border border-border bg-surface text-primary text-xs focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-50"
          />

          {isStreaming ? (
            <button
              type="button"
              onClick={handleStop}
              aria-label="Stop generation"
              className="px-3.5 py-2.5 rounded-lg font-semibold text-xs bg-danger text-on-danger transition-colors"
            >
              Stop
            </button>
          ) : (
            <button
              type="submit"
              disabled={!ready || !input.trim() || !isOnline}
              className="px-4 py-2.5 rounded-lg font-semibold text-xs bg-primary text-on-primary hover:opacity-90 disabled:opacity-40 transition-opacity"
            >
              Send
            </button>
          )}
        </div>

        <div className="flex items-center justify-between px-1 text-[10px] font-mono text-muted">
          <span>
            {/^remember:/i.test(input)
              ? 'Saved with chat history'
              : 'Review your question before sending'}
          </span>
          <span>{input.length}/1000</span>
        </div>
      </form>
    </div>
  );
};
