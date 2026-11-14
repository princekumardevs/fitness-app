import React from 'react';
import { Card } from './ui/index.ts';

export const ExportSection: React.FC = () => {
  return (
    <Card className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center gap-3 pb-3 border-b border-border">
        <div className="w-10 h-10 rounded-md bg-surface-raised border border-border flex items-center justify-center text-base shrink-0">
          📦
        </div>
        <div>
          <h3 className="text-sm font-semibold text-primary">Data Export</h3>
          <p className="text-xs text-muted mt-0.5 leading-relaxed">
            Download your full history — sessions, sets, daily logs, and measurements.
          </p>
        </div>
      </div>

      {/* Export buttons */}
      <div className="grid grid-cols-2 gap-3">
        <a
          href="/api/v1/export?format=csv"
          download
          className="flex-1 min-h-[48px] bg-surface-raised hover:bg-surface active:scale-[0.98] border border-border text-primary font-medium text-xs py-3 px-3 rounded-md flex items-center justify-center gap-2 transition-colors"
        >
          <span aria-hidden="true" className="text-base">
            📊
          </span>
          Export CSV
        </a>

        <a
          href="/api/v1/export?format=json"
          download
          className="flex-1 min-h-[48px] bg-surface-raised hover:bg-surface active:scale-[0.98] border border-border text-primary font-medium text-xs py-3 px-3 rounded-md flex items-center justify-center gap-2 transition-colors"
        >
          <span aria-hidden="true" className="text-base">
            📋
          </span>
          Export JSON
        </a>
      </div>

      <p className="text-xs text-muted text-center">
        Your data is yours — export anytime, no lock-in.
      </p>
    </Card>
  );
};
