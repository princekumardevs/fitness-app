import { getTodayDateIST } from '@fitness-app/shared';
import React from 'react';
import { Card } from './ui/index.ts';

export const ExportSection: React.FC = () => {
  const [status, setStatus] = React.useState('');
  async function download(e: React.MouseEvent<HTMLAnchorElement>, format: string) {
    e.preventDefault();
    setStatus('Preparing ' + format.toUpperCase() + '…');
    try {
      const response = await fetch(e.currentTarget.href);
      if (!response.ok || !response.headers.get('content-type')?.includes(format)) throw Error();
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = 'fittrack-export-' + getTodayDateIST() + '.' + format;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      setStatus('Download started · ' + link.download);
    } catch {
      setStatus('Download failed. Check connection and retry.');
    }
  }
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
            Export synced history — sessions, sets, daily logs, and measurements.
          </p>
        </div>
      </div>

      {/* Export buttons */}
      <div className="grid grid-cols-2 gap-3">
        <a
          href="/api/v1/export?format=csv"
          onClick={(e) => void download(e, 'csv')}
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
          onClick={(e) => void download(e, 'json')}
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
        <span role="status">{status}</span> CSV includes workout sets, daily logs and measurements.
        JSON also includes sessions, nutrition settings and the scheduled plan. Both are partial
        exports and cannot restore the entire app.
      </p>
    </Card>
  );
};
