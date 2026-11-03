import React from 'react';
import { Card } from './ui/index.ts';

export const ExportSection: React.FC = () => {
  return (
    <Card className="p-5 flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center gap-3 pb-3 border-b border-slate-800/80">
        <div className="w-10 h-10 rounded-xl bg-slate-800 border border-slate-700/60 flex items-center justify-center text-lg shrink-0">
          📦
        </div>
        <div>
          <h3 className="text-sm font-black text-slate-100">Data Export</h3>
          <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
            Download your full history — sessions, sets, daily logs, and measurements.
          </p>
        </div>
      </div>

      {/* Export buttons */}
      <div className="grid grid-cols-2 gap-3">
        <a
          href="/api/v1/export?format=csv"
          download
          className="flex-1 min-h-[48px] bg-slate-900/80 hover:bg-slate-800 active:scale-95 border border-slate-800 hover:border-amber-500/30 text-slate-200 font-bold text-xs py-3 px-3 rounded-xl flex items-center justify-center gap-2 transition-all duration-150"
        >
          <span aria-hidden="true" className="text-base">📊</span>
          Export CSV
        </a>

        <a
          href="/api/v1/export?format=json"
          download
          className="flex-1 min-h-[48px] bg-slate-900/80 hover:bg-slate-800 active:scale-95 border border-slate-800 hover:border-amber-500/30 text-slate-200 font-bold text-xs py-3 px-3 rounded-xl flex items-center justify-center gap-2 transition-all duration-150"
        >
          <span aria-hidden="true" className="text-base">📋</span>
          Export JSON
        </a>
      </div>

      <p className="text-[11px] text-slate-600 text-center">
        Your data is yours — export anytime, no lock-in.
      </p>
    </Card>
  );
};
