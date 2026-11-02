import React from 'react';

export const ExportSection: React.FC = () => {
  return (
    <section className="bg-slate-800/80 border border-slate-700/60 rounded-2xl p-4 flex flex-col gap-3">
      <div>
        <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
          <span>📦</span> Data Export & Portability
        </h3>
        <p className="text-xs text-slate-400 mt-1">
          Export your entire fitness history (sessions, sets, daily logs, and body measurements) at any time.
        </p>
      </div>

      <div className="flex gap-3 pt-1">
        <a
          href="/api/v1/export?format=csv"
          download
          className="flex-1 min-h-[44px] bg-slate-700 hover:bg-slate-600 active:bg-slate-500 text-slate-100 font-semibold text-xs py-2.5 px-3 rounded-xl flex items-center justify-center gap-2 transition border border-slate-600/50 shadow-sm"
        >
          <span>📊</span> Export CSV
        </a>

        <a
          href="/api/v1/export?format=json"
          download
          className="flex-1 min-h-[44px] bg-slate-700 hover:bg-slate-600 active:bg-slate-500 text-slate-100 font-semibold text-xs py-2.5 px-3 rounded-xl flex items-center justify-center gap-2 transition border border-slate-600/50 shadow-sm"
        >
          <span>📋</span> Export JSON
        </a>
      </div>
    </section>
  );
};
