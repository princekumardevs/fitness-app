import React, { useState, useEffect } from 'react';
import type { IMeasurement } from '@fitness-app/shared';
import { Card, Button } from './ui/index.ts';

export interface MeasurementsSectionProps {
  date: string;
  currentMeasurement?: IMeasurement | null;
  history?: IMeasurement[];
  onSave: (data: Partial<IMeasurement>) => void;
  isSaving?: boolean;
  saveFailed?: boolean;
}

const inputCls =
  'w-full bg-surface-raised border border-border rounded-md px-3 py-3 text-primary font-mono text-base focus:outline-none focus:border-primary min-h-[48px] tabular-nums transition-colors placeholder:text-muted';

export const MeasurementsSection: React.FC<MeasurementsSectionProps> = ({
  date,
  currentMeasurement,
  history = [],
  onSave,
  isSaving = false,
  saveFailed = false,
}) => {
  const [waist, setWaist] = useState<string>('');
  const [chest, setChest] = useState<string>('');
  const [arm, setArm] = useState<string>('');
  const [shoulders, setShoulders] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [error, setError] = useState<string>('');
  const [dirty, setDirty] = useState(false);
  const wasSaving = React.useRef(false);

  useEffect(() => {
    const justSaved = wasSaving.current && !isSaving && !saveFailed;
    wasSaving.current = isSaving;
    if (isSaving || (dirty && !justSaved)) return;
    setDirty(false);
    setError('');
    setWaist(currentMeasurement?.waist !== undefined ? String(currentMeasurement.waist) : '');
    setChest(currentMeasurement?.chest !== undefined ? String(currentMeasurement.chest) : '');
    setArm(currentMeasurement?.arm !== undefined ? String(currentMeasurement.arm) : '');
    setShoulders(
      currentMeasurement?.shoulders !== undefined ? String(currentMeasurement.shoulders) : '',
    );
    setNotes(currentMeasurement?.notes ?? '');
  }, [currentMeasurement, date, isSaving, saveFailed, dirty]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    const w = waist ? parseFloat(waist) : undefined;
    const c = chest ? parseFloat(chest) : undefined;
    const a = arm ? parseFloat(arm) : undefined;
    const s = shoulders ? parseFloat(shoulders) : undefined;

    if (w !== undefined && (isNaN(w) || w < 40 || w > 200)) {
      setError('Waist must be between 40 and 200 cm.');
      return;
    }
    if (c !== undefined && (isNaN(c) || c < 50 || c > 200)) {
      setError('Chest must be between 50 and 200 cm.');
      return;
    }
    if (a !== undefined && (isNaN(a) || a < 15 || a > 80)) {
      setError('Arm must be between 15 and 80 cm.');
      return;
    }
    if (s !== undefined && (isNaN(s) || s < 60 || s > 200)) {
      setError('Shoulders must be between 60 and 200 cm.');
      return;
    }

    setError('');
    onSave({
      waist: w,
      chest: c,
      arm: a,
      shoulders: s,
      notes: notes.trim() || undefined,
    });
  };

  // Sort history chronologically to compute deltas
  const sortedHistory = [...history].sort((a, b) => a.date.localeCompare(b.date));

  const historyWithDeltas = sortedHistory
    .map((item, idx) => {
      const prev = idx > 0 ? sortedHistory[idx - 1] : undefined;
      return {
        ...item,
        waistDelta:
          prev?.waist !== undefined && item.waist !== undefined ? item.waist - prev.waist : null,
        chestDelta:
          prev?.chest !== undefined && item.chest !== undefined ? item.chest - prev.chest : null,
        armDelta: prev?.arm !== undefined && item.arm !== undefined ? item.arm - prev.arm : null,
        shouldersDelta:
          prev?.shoulders !== undefined && item.shoulders !== undefined
            ? item.shoulders - prev.shoulders
            : null,
      };
    })
    .reverse();

  const formatDelta = (delta: number | null): string | null => {
    if (delta === null) return null;
    const sign = delta > 0 ? '+' : '';
    return `${sign}${delta.toFixed(1)} cm`;
  };

  return (
    <Card className="flex flex-col gap-5">
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-border">
        <div>
          <h3 className="text-sm font-semibold text-primary">Body Measurements</h3>
          <p className="text-xs text-muted mt-0.5">
            Track circumference (cm) to monitor body composition.
          </p>
        </div>
        {currentMeasurement && !saveFailed && !isSaving && !dirty && (
          <span className="text-[10px] font-mono font-medium text-primary bg-surface-raised border border-border px-2 py-0.5 rounded-full shrink-0">
            ✓ Saved
          </span>
        )}
      </div>

      {/* Form */}
      <form onSubmit={handleSubmit} onChange={() => setDirty(true)} className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3">
          {/* Waist */}
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="input-waist"
              className="text-xs font-semibold text-muted font-mono uppercase tracking-wider"
            >
              Waist (cm)
            </label>
            <input
              id="input-waist"
              disabled={isSaving}
              type="number"
              step="0.1"
              inputMode="decimal"
              value={waist}
              onChange={(e) => setWaist(e.target.value)}
              placeholder="78.5"
              className={inputCls}
              style={{ fontSize: '16px' }}
            />
          </div>

          {/* Chest */}
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="input-chest"
              className="text-xs font-semibold text-muted font-mono uppercase tracking-wider"
            >
              Chest (cm)
            </label>
            <input
              id="input-chest"
              disabled={isSaving}
              type="number"
              step="0.1"
              inputMode="decimal"
              value={chest}
              onChange={(e) => setChest(e.target.value)}
              placeholder="98.0"
              className={inputCls}
              style={{ fontSize: '16px' }}
            />
          </div>

          {/* Arms */}
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="input-arm"
              className="text-xs font-semibold text-muted font-mono uppercase tracking-wider"
            >
              Arm (cm)
            </label>
            <input
              id="input-arm"
              disabled={isSaving}
              type="number"
              step="0.1"
              inputMode="decimal"
              value={arm}
              onChange={(e) => setArm(e.target.value)}
              placeholder="34.5"
              className={inputCls}
              style={{ fontSize: '16px' }}
            />
          </div>

          {/* Shoulders */}
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="input-shoulders"
              className="text-xs font-semibold text-muted font-mono uppercase tracking-wider"
            >
              Shoulders (cm)
            </label>
            <input
              id="input-shoulders"
              disabled={isSaving}
              type="number"
              step="0.1"
              inputMode="decimal"
              value={shoulders}
              onChange={(e) => setShoulders(e.target.value)}
              placeholder="115.0"
              className={inputCls}
              style={{ fontSize: '16px' }}
            />
          </div>
        </div>

        {/* Notes */}
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="input-notes"
            className="text-xs font-semibold text-muted font-mono uppercase tracking-wider"
          >
            Notes
          </label>
          <input
            id="input-notes"
            disabled={isSaving}
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g. Morning fasted baseline"
            className={inputCls}
            style={{ fontSize: '16px' }}
          />
        </div>

        {saveFailed && !isSaving && (
          <p className="text-sm font-medium text-danger" role="alert">
            Couldn’t save measurements. Check your connection and retry. Measurements don’t sync
            automatically.
          </p>
        )}
        {error && (
          <p className="text-xs font-medium text-danger" role="alert">
            {error}
          </p>
        )}

        <Button
          type="submit"
          variant="primary"
          size="lg"
          disabled={isSaving}
          className="w-full font-semibold"
        >
          {isSaving ? (
            <span className="flex items-center gap-2">
              <span className="w-4 h-4 border-2 border-on-primary/30 border-t-on-primary rounded-full animate-spin" />
              Saving...
            </span>
          ) : saveFailed ? (
            'Retry Save Measurements'
          ) : (
            'Save Measurements'
          )}
        </Button>
      </form>

      {/* History */}
      {historyWithDeltas.length > 0 && (
        <div className="flex flex-col gap-3 pt-4 border-t border-border">
          <h4 className="text-[10px] font-semibold text-muted uppercase tracking-wider font-mono">
            History
          </h4>

          <div className="flex flex-col gap-2 max-h-64 overflow-y-auto pr-1">
            {historyWithDeltas.map((item) => (
              <div
                key={item.date}
                className="bg-surface-raised border border-border rounded-md p-3 flex flex-col gap-2 font-mono"
              >
                <div className="flex justify-between items-center">
                  <span className="text-xs font-bold text-primary tabular-nums">{item.date}</span>
                  {item.notes && (
                    <span className="text-xs text-muted italic truncate max-w-[140px]">
                      {item.notes}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-1">
                  {item.waist !== undefined && (
                    <div className="flex items-center gap-1 text-xs">
                      <span className="text-muted">Waist</span>
                      <span className="font-bold tabular-nums text-primary">{item.waist}</span>
                      {item.waistDelta !== null && (
                        <span className="text-[11px] font-medium tabular-nums text-muted">
                          ({formatDelta(item.waistDelta)})
                        </span>
                      )}
                    </div>
                  )}
                  {item.chest !== undefined && (
                    <div className="flex items-center gap-1 text-xs">
                      <span className="text-muted">Chest</span>
                      <span className="font-bold tabular-nums text-primary">{item.chest}</span>
                      {item.chestDelta !== null && (
                        <span className="text-[11px] font-medium tabular-nums text-muted">
                          ({formatDelta(item.chestDelta)})
                        </span>
                      )}
                    </div>
                  )}
                  {item.arm !== undefined && (
                    <div className="flex items-center gap-1 text-xs">
                      <span className="text-muted">Arm</span>
                      <span className="font-bold tabular-nums text-primary">{item.arm}</span>
                      {item.armDelta !== null && (
                        <span className="text-[11px] font-medium tabular-nums text-muted">
                          ({formatDelta(item.armDelta)})
                        </span>
                      )}
                    </div>
                  )}
                  {item.shoulders !== undefined && (
                    <div className="flex items-center gap-1 text-xs">
                      <span className="text-muted">Shlds</span>
                      <span className="font-bold tabular-nums text-primary">{item.shoulders}</span>
                      {item.shouldersDelta !== null && (
                        <span className="text-[11px] font-medium tabular-nums text-muted">
                          ({formatDelta(item.shouldersDelta)})
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
};
