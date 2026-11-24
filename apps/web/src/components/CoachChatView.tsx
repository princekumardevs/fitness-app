import React, { useState, useEffect, useRef } from 'react';
import { api } from '../api/client.ts';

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
  initialPrompt?: string;
  onClearInitialPrompt?: () => void;
}

export const SUGGESTION_CHIPS = [
  'Why did my weight stall?',
  'What should I change next week?',
  'Review my last Push A',
];

export const CoachChatView: React.FC<CoachChatViewProps> = ({
  initialPrompt,
  onClearInitialPrompt,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingContent, setStreamingContent] = useState('');
  const [currentToolCalls, setCurrentToolCalls] = useState<ToolCallItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  const abortControllerRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  // Monitor online / offline state
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Scroll to bottom on updates
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingContent, currentToolCalls]);

  // Load existing conversation on mount
  useEffect(() => {
    let isMounted = true;
    api
      .getCoachConversation()
      .then((data) => {
        if (!isMounted) return;
        setConversationId(data.conversation.id);
        if (data.messages && data.messages.length > 0) {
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
        // Conversation will be initialized on first message
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const sentInitialRef = useRef<string | null>(null);

  // Handle prefilled question from other views — auto-send it once
  useEffect(() => {
    if (initialPrompt && initialPrompt.trim() && sentInitialRef.current !== initialPrompt) {
      sentInitialRef.current = initialPrompt;
      onClearInitialPrompt?.();
      // slight delay so conversation loads first
      setTimeout(() => {
        handleSend(initialPrompt.trim());
      }, 100);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPrompt]);

  const handleSend = async (overrideText?: string) => {
    const textToSend = (overrideText ?? input).trim();
    if (!textToSend || isStreaming) return;

    if (!isOnline) {
      setError('You are offline. Connect to the internet to talk to your coach.');
      return;
    }

    if (textToSend.length > 1000) {
      setError('Message exceeds the 1,000 character limit.');
      return;
    }

    setError(null);
    setInput('');
    setIsStreaming(true);
    setStreamingContent('');
    setCurrentToolCalls([]);

    // Optimistically append user message
    const tempUserId = `user-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      {
        id: tempUserId,
        role: 'user',
        content: textToSend,
      },
    ]);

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
        setError(err);
        setIsStreaming(false);
        abortControllerRef.current = null;
      },
    });
  };

  const handleStop = () => {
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
    if (isStreaming) return;
    try {
      await api.clearCoachHistory();
      setMessages([]);
      setError(null);
    } catch {
      setError('Failed to clear coach history.');
    }
  };

  return (
    <div className="flex flex-col h-[calc(100vh-var(--tab-bar-height)-env(safe-area-inset-bottom,0px)-4rem)] max-w-xl mx-auto w-full pb-4 animate-in fade-in duration-150">
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-border mb-3 px-1">
        <div className="flex items-center gap-2.5">
          <span className="text-2xl" aria-hidden="true">
            🏋️
          </span>
          <div className="flex flex-col">
            <h1 className="text-base font-bold text-primary flex items-center gap-1.5">
              <span>AI Coach</span>
              <span className="text-[10px] font-mono font-medium px-2 py-0.5 rounded-full border border-border bg-surface-raised text-muted uppercase">
                Context-Aware
              </span>
            </h1>
            <span className="text-xs text-muted font-mono">
              Strength &amp; Hypertrophy Specialist
            </span>
          </div>
        </div>

        {messages.length > 0 && (
          <button
            type="button"
            onClick={handleClearHistory}
            disabled={isStreaming}
            className="text-xs font-mono text-muted hover:text-red-400 disabled:opacity-40 transition-colors p-1"
            title="Clear Chat History"
          >
            Clear History
          </button>
        )}
      </div>

      {/* Offline Alert */}
      {!isOnline && (
        <div
          role="alert"
          className="mb-3 p-3 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-300 text-xs flex items-center gap-2"
        >
          <span aria-hidden="true">⚠️</span>
          <span>You are currently offline. Connect to the internet to talk to your AI coach.</span>
        </div>
      )}

      {/* Error Alert */}
      {error && (
        <div
          role="alert"
          className="mb-3 p-3 rounded-lg border border-red-500/40 bg-red-500/10 text-red-300 text-xs flex items-center justify-between"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-muted hover:text-primary ml-2 font-bold"
          >
            ✕
          </button>
        </div>
      )}

      {/* Messages Scroll Area */}
      <div className="flex-1 overflow-y-auto space-y-3.5 pr-1 py-1">
        {messages.length === 0 && !isStreaming && (
          <div className="h-full flex flex-col items-center justify-center text-center p-6 text-muted gap-2">
            <span className="text-4xl">💡</span>
            <h3 className="font-semibold text-primary text-sm">Ask your strength coach anything</h3>
            <p className="text-xs max-w-xs leading-relaxed">
              I analyze your actual logged sessions, weight trends, volume balance, and readiness
              using real numbers only.
            </p>
          </div>
        )}

        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
          >
            <div
              className={`max-w-[88%] rounded-lg p-3.5 text-xs leading-relaxed ${
                m.role === 'user'
                  ? 'bg-primary text-on-primary font-medium'
                  : 'bg-surface border border-border text-primary'
              }`}
            >
              <div className="whitespace-pre-wrap">{m.content}</div>

              {/* Collapsible Data Used Section */}
              {m.role === 'assistant' && m.toolCalls && m.toolCalls.length > 0 && (
                <details className="mt-2.5 rounded border border-border bg-surface-raised/70 text-xs group">
                  <summary className="cursor-pointer px-2.5 py-1.5 font-mono text-[11px] text-muted hover:text-primary transition-colors select-none flex items-center justify-between">
                    <span>
                      📊 Data used ({m.toolCalls.length} source{m.toolCalls.length > 1 ? 's' : ''})
                    </span>
                    <span className="text-[10px] group-open:rotate-180 transition-transform">
                      ▾
                    </span>
                  </summary>
                  <div className="p-2.5 pt-1.5 flex flex-col gap-2 font-mono text-[10px] border-t border-border/50 text-muted">
                    {m.toolCalls.map((tc, idx) => (
                      <div key={idx} className="flex flex-col gap-0.5">
                        <span className="font-semibold text-primary">{tc.name}</span>
                        {tc.args && Object.keys(tc.args).length > 0 && (
                          <span className="truncate">args: {JSON.stringify(tc.args)}</span>
                        )}
                        {tc.error ? (
                          <span className="text-red-400">error: {tc.error}</span>
                        ) : tc.result ? (
                          <span className="truncate">
                            output: {JSON.stringify(tc.result).slice(0, 120)}...
                          </span>
                        ) : null}
                      </div>
                    ))}
                  </div>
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
                  <span className="animate-spin text-primary">⚙️</span>
                  <span>
                    Fetching data with {currentToolCalls[currentToolCalls.length - 1]?.name}...
                  </span>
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

              {currentToolCalls.length > 0 && (
                <div className="mt-1 font-mono text-[10px] text-muted flex flex-wrap gap-1">
                  {currentToolCalls.map((tc, idx) => (
                    <span
                      key={idx}
                      className="px-1.5 py-0.5 rounded bg-surface-raised border border-border text-[9px]"
                    >
                      ✓ {tc.name}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Suggestion Chips */}
      {!isStreaming && (
        <div className="flex items-center gap-1.5 overflow-x-auto py-2 no-scrollbar">
          {SUGGESTION_CHIPS.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => handleSend(chip)}
              disabled={!isOnline || isStreaming}
              className="shrink-0 px-2.5 py-1 rounded-full text-xs font-mono bg-surface-raised hover:bg-surface border border-border text-muted hover:text-primary transition-colors disabled:opacity-50"
            >
              {chip}
            </button>
          ))}
        </div>
      )}

      {/* Input & Action Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSend();
        }}
        className="flex flex-col gap-1.5 pt-1"
      >
        <div className="flex items-center gap-2">
          <input
            type="text"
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
              className="px-3.5 py-2.5 rounded-lg font-semibold text-xs bg-red-600 text-white hover:bg-red-700 transition-colors"
            >
              Stop
            </button>
          ) : (
            <button
              type="submit"
              disabled={!input.trim() || !isOnline}
              className="px-4 py-2.5 rounded-lg font-semibold text-xs bg-primary text-on-primary hover:opacity-90 disabled:opacity-40 transition-opacity"
            >
              Send
            </button>
          )}
        </div>

        <div className="flex items-center justify-between px-1 text-[10px] font-mono text-muted">
          <span>Numbers cited strictly from logged training data</span>
          <span>{input.length}/1000</span>
        </div>
      </form>
    </div>
  );
};
