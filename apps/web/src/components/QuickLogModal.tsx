import React, { useState } from 'react';
import type { ParsedSetItem, ParseLogResponse } from '@fitness-app/shared';
import { api } from '../api/client.ts';

export interface QuickLogModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirmSets: (sets: ParsedSetItem[]) => void;
  onParseText?: (text: string) => Promise<ParseLogResponse>;
  defaultText?: string;
}

export const QuickLogModal: React.FC<QuickLogModalProps> = ({
  isOpen,
  onClose,
  onConfirmSets,
  onParseText,
  defaultText = '',
}) => {
  const [inputText, setInputText] = useState(defaultText);
  const [isLoading, setIsLoading] = useState(false);
  const [parseResponse, setParseResponse] = useState<ParseLogResponse | null>(null);
  const [editedSets, setEditedSets] = useState<ParsedSetItem[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleParse = async () => {
    if (!inputText.trim()) return;
    setIsLoading(true);
    setErrorMsg(null);

    try {
      const response = onParseText
        ? await onParseText(inputText.trim())
        : await api.parseQuickLog(inputText.trim());

      setParseResponse(response);
      setEditedSets(response.sets);
      if (response.sets.length === 0 && (response.warnings?.length ?? 0) === 0) {
        setErrorMsg('Could not detect any sets. Try: "incline 15kg 15, 14, 12 RIR 1"');
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to parse text with Gemini AI');
    } finally {
      setIsLoading(false);
    }
  };

  const handleRemoveSet = (index: number) => {
    setEditedSets((prev) => prev.filter((_, i) => i !== index));
  };

  const handleConfirm = () => {
    if (editedSets.length === 0) return;
    onConfirmSets(editedSets);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-log-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
    >
      <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-slate-800 bg-slate-850">
          <div className="flex items-center gap-2">
            <span className="text-xl text-amber-400" aria-hidden="true">
              ✨
            </span>
            <h2 id="quick-log-title" className="text-sm font-black text-slate-100 uppercase tracking-wide">
              Quick Log with Gemini
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="text-slate-400 hover:text-slate-100 text-lg p-2 min-h-[44px] min-w-[44px] flex items-center justify-center transition active:scale-95"
          >
            ✕
          </button>
        </div>

        {/* Content Body */}
        <div className="p-4 overflow-y-auto flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="quick-log-input" className="text-xs font-bold text-slate-400 uppercase tracking-wider">
              Enter Workout Shorthand
            </label>
            <textarea
              id="quick-log-input"
              rows={3}
              placeholder="e.g. Incline 15kg 15, 14, 12 RIR 1 or Pullups 4x8"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              className="w-full text-sm font-mono bg-slate-950 border border-slate-700/80 rounded-xl p-3 text-slate-100 focus:outline-none focus:border-amber-500 placeholder:text-slate-600 resize-none transition-colors"
            />
          </div>

          <button
            type="button"
            onClick={handleParse}
            disabled={isLoading || !inputText.trim()}
            className="w-full min-h-[44px] py-2.5 px-4 bg-amber-500 hover:bg-amber-400 active:bg-amber-600 disabled:opacity-50 text-slate-950 text-xs font-black rounded-xl transition-all duration-150 flex items-center justify-center gap-2 shadow-md shadow-amber-500/20 active:scale-[0.99]"
          >
            {isLoading ? (
              <>
                <span className="animate-spin text-sm">⏳</span>
                <span>Parsing with AI...</span>
              </>
            ) : (
              <>
                <span>✨</span>
                <span>Parse</span>
              </>
            )}
          </button>

          {/* Error / Warning Alert */}
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-800/60 text-rose-300 text-xs">
              {errorMsg}
            </div>
          )}

          {parseResponse?.warnings && parseResponse.warnings.length > 0 && (
            <div className="p-3 rounded-xl bg-amber-950/60 border border-amber-800/60 text-amber-300 text-xs flex flex-col gap-1">
              {parseResponse.warnings.map((w, idx) => (
                <div key={idx}>⚠️ {w}</div>
              ))}
            </div>
          )}

          {/* Parsed Sets Review Section */}
          {editedSets.length > 0 && (
            <div className="flex flex-col gap-3 pt-2 border-t border-slate-800/80">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Review Parsed Sets ({editedSets.length})
                </span>
                {parseResponse?.matchedExercise && (
                  <span className="text-[11px] font-bold text-amber-400 bg-amber-950/70 border border-amber-500/30 px-2.5 py-0.5 rounded-full">
                    {parseResponse.matchedExercise.name}
                  </span>
                )}
              </div>

              <div className="flex flex-col gap-2">
                {editedSets.map((set, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between p-3 rounded-xl bg-slate-850 border border-slate-700/60 text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-400">#{idx + 1}</span>
                      <span className="font-semibold text-slate-200">
                        {set.exerciseName || set.exerciseSlug}
                      </span>
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="font-mono text-amber-300 font-bold tabular-nums">
                        {set.load != null ? `${set.load}kg` : 'BW'}
                      </span>
                      <span className="font-mono text-emerald-400 font-bold tabular-nums">
                        {set.reps} reps
                      </span>
                      {set.rir != null && (
                        <span className="text-[11px] font-medium text-slate-400 tabular-nums">
                          @{set.rir} RIR
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => handleRemoveSet(idx)}
                        aria-label={`Remove set ${idx + 1}`}
                        className="text-slate-500 hover:text-rose-400 p-2 min-h-[36px] min-w-[36px] flex items-center justify-center transition active:scale-95"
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
        <div className="p-4 border-t border-slate-800 bg-slate-850 flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 min-h-[44px] py-2.5 text-xs font-bold text-slate-400 hover:text-slate-200 bg-slate-800 hover:bg-slate-700/80 rounded-xl transition active:scale-95 border border-slate-700/60"
          >
            Cancel
          </button>
          {editedSets.length > 0 && (
            <button
              type="button"
              onClick={handleConfirm}
              className="flex-1 min-h-[44px] py-2.5 text-xs font-black text-white bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 rounded-xl transition-all duration-150 shadow-md shadow-emerald-600/20 active:scale-95"
            >
              {`Confirm & Log (${editedSets.length})`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
