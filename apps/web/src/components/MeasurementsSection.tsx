import React, { useState, useEffect } from 'react';
import type { IMeasurement } from '@fitness-app/shared';

export interface MeasurementsSectionProps {
  date: string;
  currentMeasurement?: IMeasurement | null;
  history?: IMeasurement[];
  onSave: (data: Partial<IMeasurement>) => void;
  isSaving?: boolean;
}

export const MeasurementsSection: React.FC<MeasurementsSectionProps> = ({
  date,
  currentMeasurement,
  history = [],
  onSave,
  isSaving = false,
}) => {
  const [waist, setWaist] = useState<string>('');
  const [chest, setChest] = useState<string>('');
  const [arm, setArm] = useState<string>('');
  const [shoulders, setShoulders] = useState<string>('');
  const [notes, setNotes] = useState<string>('');

  useEffect(() => {
    setWaist(currentMeasurement?.waist !== undefined ? String(currentMeasurement.waist) : '');
    setChest(currentMeasurement?.chest !== undefined ? String(currentMeasurement.chest) : '');
    setArm(currentMeasurement?.arm !== undefined ? String(currentMeasurement.arm) : '');
    setShoulders(currentMeasurement?.shoulders !== undefined ? String(currentMeasurement.shoulders) : '');
    setNotes(currentMeasurement?.notes ?? '');
  }, [currentMeasurement, date]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      waist: waist ? parseFloat(waist) : undefined,
      chest: chest ? parseFloat(chest) : undefined,
      arm: arm ? parseFloat(arm) : undefined,
      shoulders: shoulders ? parseFloat(shoulders) : undefined,
      notes: notes.trim() || undefined,
    });
  };

  // Sort history chronologically to compute deltas
  const sortedHistory = [...history].sort((a, b) => a.date.localeCompare(b.date));

  // Compute delta to previous measurement for each record
  const historyWithDeltas = sortedHistory.map((item, idx) => {
    const prev = idx > 0 ? sortedHistory[idx - 1] : undefined;
    return {
      ...item,
      waistDelta: prev?.waist !== undefined && item.waist !== undefined ? item.waist - prev.waist : null,
      chestDelta: prev?.chest !== undefined && item.chest !== undefined ? item.chest - prev.chest : null,
      armDelta: prev?.arm !== undefined && item.arm !== undefined ? item.arm - prev.arm : null,
      shouldersDelta: prev?.shoulders !== undefined && item.shoulders !== undefined ? item.shoulders - prev.shoulders : null,
    };
  }).reverse(); // display newest first in the list

  const formatDelta = (delta: number | null): string | null => {
    if (delta === null) return null;
    const sign = delta > 0 ? '+' : '';
    return `${sign}${delta.toFixed(1)} cm`;
  };

  return (
    <section className="bg-slate-800/80 border border-slate-700/60 rounded-2xl p-4 flex flex-col gap-4">
      <div>
        <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
          <span>📏</span> Body Measurements ({date})
        </h3>
        <p className="text-xs text-slate-400 mt-0.5">
          Track circumference measurements (cm) to monitor body composition.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-3">
          {/* Waist */}
          <div className="flex flex-col gap-1">
            <label htmlFor="input-waist" className="text-xs font-semibold text-slate-300">
              Waist (cm)
            </label>
            <input
              id="input-waist"
              type="number"
              step="0.1"
              value={waist}
              onChange={(e) => setWaist(e.target.value)}
              placeholder="e.g. 78.5"
              className="bg-slate-900/90 border border-slate-700 rounded-xl px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-1 focus:ring-indigo-500 min-h-[44px]"
            />
          </div>

          {/* Chest */}
          <div className="flex flex-col gap-1">
            <label htmlFor="input-chest" className="text-xs font-semibold text-slate-300">
              Chest (cm)
            </label>
            <input
              id="input-chest"
              type="number"
              step="0.1"
              value={chest}
              onChange={(e) => setChest(e.target.value)}
              placeholder="e.g. 98.0"
              className="bg-slate-900/90 border border-slate-700 rounded-xl px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-1 focus:ring-indigo-500 min-h-[44px]"
            />
          </div>

          {/* Arms */}
          <div className="flex flex-col gap-1">
            <label htmlFor="input-arm" className="text-xs font-semibold text-slate-300">
              Arm (cm)
            </label>
            <input
              id="input-arm"
              type="number"
              step="0.1"
              value={arm}
              onChange={(e) => setArm(e.target.value)}
              placeholder="e.g. 34.5"
              className="bg-slate-900/90 border border-slate-700 rounded-xl px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-1 focus:ring-indigo-500 min-h-[44px]"
            />
          </div>

          {/* Shoulders */}
          <div className="flex flex-col gap-1">
            <label htmlFor="input-shoulders" className="text-xs font-semibold text-slate-300">
              Shoulders (cm)
            </label>
            <input
              id="input-shoulders"
              type="number"
              step="0.1"
              value={shoulders}
              onChange={(e) => setShoulders(e.target.value)}
              placeholder="e.g. 115.0"
              className="bg-slate-900/90 border border-slate-700 rounded-xl px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-1 focus:ring-indigo-500 min-h-[44px]"
            />
          </div>
        </div>

        {/* Notes */}
        <div className="flex flex-col gap-1">
          <label htmlFor="input-notes" className="text-xs font-semibold text-slate-300">
            Notes
          </label>
          <input
            id="input-notes"
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g. Morning fasted baseline"
            className="bg-slate-900/90 border border-slate-700 rounded-xl px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-1 focus:ring-indigo-500 min-h-[44px]"
          />
        </div>

        <button
          type="submit"
          disabled={isSaving}
          className="min-h-[44px] bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 disabled:opacity-50 text-white font-bold text-sm py-2 px-4 rounded-xl transition shadow-sm mt-1"
        >
          {isSaving ? 'Saving...' : 'Save Measurements'}
        </button>
      </form>

      {/* History List */}
      {historyWithDeltas.length > 0 && (
        <div className="flex flex-col gap-2 pt-2 border-t border-slate-700/60">
          <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider">
            Measurement History
          </h4>

          <div className="flex flex-col gap-2 max-h-56 overflow-y-auto pr-1">
            {historyWithDeltas.map((item) => (
              <div
                key={item.date}
                className="bg-slate-900/60 border border-slate-800 rounded-xl p-2.5 text-xs flex flex-col gap-1"
              >
                <div className="flex justify-between font-bold text-slate-200">
                  <span>{item.date}</span>
                  {item.notes && <span className="text-slate-400 font-normal italic">{item.notes}</span>}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-slate-300">
                  {item.waist !== undefined && (
                    <div>
                      <span className="text-slate-400">Waist:</span> {item.waist} cm{' '}
                      {item.waistDelta !== null && (
                        <span className={`font-semibold ${item.waistDelta <= 0 ? 'text-emerald-400' : 'text-amber-400'}`}>
                          ({formatDelta(item.waistDelta)})
                        </span>
                      )}
                    </div>
                  )}

                  {item.chest !== undefined && (
                    <div>
                      <span className="text-slate-400">Chest:</span> {item.chest} cm{' '}
                      {item.chestDelta !== null && (
                        <span className={`font-semibold ${item.chestDelta >= 0 ? 'text-emerald-400' : 'text-amber-400'}`}>
                          ({formatDelta(item.chestDelta)})
                        </span>
                      )}
                    </div>
                  )}

                  {item.arm !== undefined && (
                    <div>
                      <span className="text-slate-400">Arm:</span> {item.arm} cm{' '}
                      {item.armDelta !== null && (
                        <span className={`font-semibold ${item.armDelta >= 0 ? 'text-emerald-400' : 'text-amber-400'}`}>
                          ({formatDelta(item.armDelta)})
                        </span>
                      )}
                    </div>
                  )}

                  {item.shoulders !== undefined && (
                    <div>
                      <span className="text-slate-400">Shoulders:</span> {item.shoulders} cm{' '}
                      {item.shouldersDelta !== null && (
                        <span className={`font-semibold ${item.shouldersDelta >= 0 ? 'text-emerald-400' : 'text-amber-400'}`}>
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
    </section>
  );
};
