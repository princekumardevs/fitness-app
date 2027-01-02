import React, { useEffect, useRef, useState } from 'react';
import {
  loadLabel,
  gymUnit,
  gymLoadLabel,
  type ParsedSetItem,
  type ParseLogResponse,
} from '@fitness-app/shared';
import { api } from '../api/client.ts';
import { Portal } from './ui/Portal.tsx';

interface LocalRecognition {
  processLocally: boolean;
  lang: string;
  start: () => void;
  abort: () => void;
  onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
  onerror: () => void;
  onend: () => void;
}

type RecognitionConstructor = new () => LocalRecognition;
function localSpeech() {
  const browser = window as Window & {
    SpeechRecognition?: RecognitionConstructor;
    webkitSpeechRecognition?: RecognitionConstructor;
  };
  const Recognition = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
  return Recognition && 'processLocally' in Recognition.prototype ? Recognition : undefined;
}

export interface QuickLogModalProps {
  gymSlugs?: string[];
  isOpen: boolean;
  onClose: () => void;
  onConfirmSets: (sets: ParsedSetItem[]) => void;
  onParseText?: (text: string) => Promise<ParseLogResponse>;
  defaultText?: string;
  unavailable?: string[];
}

export const QuickLogModal: React.FC<QuickLogModalProps> = ({
  gymSlugs,
  isOpen,
  onClose,
  onConfirmSets,
  onParseText,
  defaultText = '',
  unavailable = [],
}) => {
  const [inputText, setInputText] = useState(defaultText);
  const [isLoading, setIsLoading] = useState(false);
  const [parseResponse, setParseResponse] = useState<ParseLogResponse | null>(null);
  const [editedSets, setEditedSets] = useState<ParsedSetItem[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const recognition = useRef<LocalRecognition | null>(null);
  const Recognition = localSpeech();
  const changeText = (text: string) => {
    setInputText(text);
    setEditedSets([]);
    setParseResponse(null);
    setErrorMsg(null);
  };
  const cancelVoice = () => {
    const current = recognition.current;
    recognition.current = null;
    current?.abort();
    setListening(false);
  };
  useEffect(() => {
    if (!isOpen) setListening(false);
    return () => {
      const current = recognition.current;
      recognition.current = null;
      current?.abort();
    };
  }, [isOpen]);
  const dictate = () => {
    if (!Recognition || isLoading || recognition.current) return;
    const unavailable = () => {
      setErrorMsg(
        'On-device dictation unavailable. Check microphone access and your English speech pack, or type the set.',
      );
      cancelVoice();
    };
    try {
      const speech = new Recognition();
      speech.processLocally = true;
      speech.lang = 'en-US';
      recognition.current = speech;
      speech.onresult = (event) => {
        if (recognition.current !== speech) return;
        const words = event.results[0]?.[0]?.transcript.trim();
        if (words) changeText([inputText.trim(), words].filter(Boolean).join('\n'));
        cancelVoice();
      };
      speech.onerror = () => {
        if (recognition.current === speech) unavailable();
      };
      speech.onend = () => {
        if (recognition.current === speech) {
          recognition.current = null;
          setListening(false);
        }
      };
      setErrorMsg(null);
      setListening(true);
      speech.start();
    } catch {
      unavailable();
    }
  };

  if (!isOpen) return null;

  const handleParse = async () => {
    if (!inputText.trim() || listening || isLoading) return;
    setEditedSets([]);
    setParseResponse(null);
    setIsLoading(true);
    setErrorMsg(null);

    try {
      const response = onParseText
        ? await onParseText(inputText.trim())
        : await api.parseQuickLog(inputText.trim(), gymSlugs);

      setParseResponse(response);
      setEditedSets(response.sets);
      if (response.sets.length === 0 && (response.warnings?.length ?? 0) === 0) {
        setErrorMsg(
          gymSlugs
            ? 'Could not detect any sets. Use the exercise name, kg, reps and actual RIR.'
            : 'Could not detect any sets. Try: "incline 15kg 15, 14, 12 RIR 1"',
        );
      }
    } catch {
      setErrorMsg('Could not parse this workout. Check your connection and try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleRemoveSet = (index: number) => {
    setEditedSets((prev) => prev.filter((_, i) => i !== index));
  };

  const blocked = editedSets.find(
    (s) =>
      unavailable.includes(s.exerciseSlug) ||
      (gymSlugs && (!gymSlugs.includes(s.exerciseSlug) || s.loadUnit !== gymUnit(s.exerciseSlug))),
  );
  const handleConfirm = () => {
    if (editedSets.length === 0 || blocked || listening || isLoading) return;
    onConfirmSets(editedSets);
    changeText('');
    onClose();
  };

  return (
    <Portal onEscape={onClose} trapFocus lockScroll>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="quick-log-title"
        className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/60"
      >
        <div className="w-full max-w-md bg-surface border border-border rounded-lg overflow-hidden flex flex-col max-h-[90dvh] pb-safe">
          {/* Header */}
          <div className="flex items-center justify-between p-4 border-b border-border bg-surface">
            <div className="flex items-center gap-2">
              <h2
                id="quick-log-title"
                className="text-sm font-semibold text-primary uppercase tracking-wider font-mono"
              >
                Quick Log with AI
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="text-muted hover:text-primary text-base p-2 min-h-[48px] min-w-[48px] flex items-center justify-center transition active:scale-95 rounded-md"
            >
              ✕
            </button>
          </div>

          {/* Content Body */}
          <div className="p-4 overflow-y-auto flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="quick-log-input"
                className="text-xs font-semibold text-muted uppercase tracking-wider font-mono"
              >
                Enter Workout Shorthand
              </label>
              {gymSlugs && (
                <p className="text-sm text-muted">
                  Use total plates across both sides, excluding the Smith bar. For stacks, enter the
                  displayed weight. For paired dumbbells, enter kg per hand.
                </p>
              )}
              <textarea
                id="quick-log-input"
                rows={3}
                placeholder={
                  gymSlugs
                    ? 'Exercise, load in kg, reps and actual RIR'
                    : 'e.g. Incline 15kg 15, 14, 12 RIR 1 or Pullups 4x8'
                }
                value={inputText}
                disabled={listening || isLoading}
                onChange={(e) => changeText(e.target.value)}
                className="w-full text-base font-mono bg-surface-raised border border-border rounded-md p-3 text-primary focus:outline-none focus:border-primary placeholder:text-muted resize-none transition-colors"
              />
              {Recognition ? (
                <button
                  type="button"
                  className="min-h-11 text-sm text-primary"
                  disabled={isLoading}
                  onClick={listening ? cancelVoice : dictate}
                >
                  {listening ? 'Listening… Cancel' : 'Dictate on device'}
                </button>
              ) : (
                <p className="text-xs text-muted">Type a set or use your keyboard’s microphone.</p>
              )}
              <p className="text-xs text-muted">
                Check the text before sending it to AI for parsing. Review the sets before logging.
              </p>
            </div>

            <button
              type="button"
              onClick={handleParse}
              disabled={listening || isLoading || !inputText.trim()}
              className="w-full min-h-[48px] py-2.5 px-4 bg-primary hover:opacity-90 active:scale-[0.98] disabled:opacity-50 text-on-primary text-xs font-semibold rounded-md transition-colors flex items-center justify-center gap-2"
            >
              {isLoading ? (
                <>
                  <span>Parsing with AI...</span>
                </>
              ) : (
                <>
                  <span>Parse</span>
                </>
              )}
            </button>

            {/* Error / Warning Alert */}
            {errorMsg && (
              <div className="p-3 rounded-md bg-danger/10 border border-danger/30 text-danger text-xs font-mono">
                {errorMsg}
              </div>
            )}

            {parseResponse?.warnings && parseResponse.warnings.length > 0 && (
              <div className="p-3 rounded-md bg-surface-raised border border-border text-muted text-xs font-mono flex flex-col gap-1">
                {parseResponse.warnings.map((w, idx) => (
                  <div key={idx}>{w}</div>
                ))}
              </div>
            )}

            {/* Parsed Sets Review Section */}
            {editedSets.length > 0 && (
              <div className="flex flex-col gap-3 pt-2 border-t border-border">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-muted font-mono">
                    Review Parsed Sets ({editedSets.length})
                  </span>
                  {parseResponse?.matchedExercise && (
                    <span className="text-[10px] font-mono font-medium text-primary bg-surface-raised border border-border px-2.5 py-0.5 rounded-full">
                      {parseResponse.matchedExercise.name}
                    </span>
                  )}
                </div>

                <div className="flex flex-col gap-2">
                  {editedSets.map((set, idx) => (
                    <div
                      key={idx}
                      className="flex flex-wrap items-center justify-between p-3 rounded-md bg-surface-raised border border-border text-xs font-mono"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-muted">#{idx + 1}</span>
                        <span className="font-semibold text-primary">
                          {set.exerciseName || set.exerciseSlug}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        <span className="font-mono text-primary font-bold tabular-nums">
                          {set.load != null
                            ? `${set.load} ${gymSlugs ? gymLoadLabel(set.exerciseSlug) : loadLabel(set.exerciseSlug, set.loadUnit)}`
                            : 'No load given'}
                        </span>
                        <span className="font-mono text-primary tabular-nums">{set.reps} reps</span>
                        {set.rir != null && (
                          <span className="text-xs font-mono text-muted tabular-nums">
                            @{set.rir} RIR
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => handleRemoveSet(idx)}
                          aria-label={`Remove set ${idx + 1}`}
                          className="text-muted hover:text-danger p-2 min-h-[40px] min-w-[40px] flex items-center justify-center transition active:scale-95 rounded-md"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Footer Actions */}
          {blocked && (
            <p role="alert" className="px-4 py-2 text-sm text-danger">
              {blocked.exerciseName || blocked.exerciseSlug}{' '}
              {gymSlugs ? 'does not match this workout and its load units.' : 'was replaced today.'}{' '}
              Remove that row or correct the exercise and parse again.
            </p>
          )}
          <div className="p-4 border-t border-border bg-surface flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 min-h-[48px] py-2.5 text-xs font-semibold text-muted hover:text-primary bg-surface-raised hover:bg-surface rounded-md transition active:scale-[0.98] border border-border"
            >
              Cancel
            </button>
            {editedSets.length > 0 && (
              <button
                type="button"
                onClick={handleConfirm}
                disabled={!!blocked || listening || isLoading}
                className="flex-1 min-h-[48px] py-2.5 text-xs font-semibold text-on-primary bg-primary hover:opacity-90 active:scale-[0.98] rounded-md transition-colors"
              >
                {`Confirm & Log (${editedSets.length})`}
              </button>
            )}
          </div>
        </div>
      </div>
    </Portal>
  );
};
