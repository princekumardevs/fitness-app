import React from 'react';

export type TabKey = 'today' | 'training' | 'history' | 'progress' | 'daily' | 'more';

export interface TabBarProps {
  activeTab: TabKey;
  onSelectTab: (tab: TabKey) => void;
  hasActiveSession?: boolean;
}

export const TabBar: React.FC<TabBarProps> = ({
  activeTab,
  onSelectTab,
  hasActiveSession = false,
}) => {
  const tabs: Array<{
    key: TabKey;
    label: string;
    icon: (isActive: boolean) => React.ReactNode;
    badge?: boolean;
  }> = [
    {
      key: 'today',
      label: 'Today',
      icon: (active) => (
        <svg
          className={`w-5 h-5 transition-transform duration-150 ${active ? 'scale-110 text-amber-400' : 'text-slate-400'}`}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={active ? 2.5 : 2}
            d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
          />
        </svg>
      ),
    },
    {
      key: 'training',
      label: 'Workout',
      badge: hasActiveSession,
      icon: (active) => (
        <svg
          className={`w-5 h-5 transition-transform duration-150 ${active ? 'scale-110 text-amber-400' : 'text-slate-400'}`}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={active ? 2.5 : 2}
            d="M3 6h3m12 0h3M3 18h3m12 0h3M7 4v16m10-16v16M6 9h12M6 15h12"
          />
        </svg>
      ),
    },
    {
      key: 'history',
      label: 'History',
      icon: (active) => (
        <svg
          className={`w-5 h-5 transition-transform duration-150 ${active ? 'scale-110 text-amber-400' : 'text-slate-400'}`}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={active ? 2.5 : 2}
            d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
          />
        </svg>
      ),
    },
    {
      key: 'progress',
      label: 'Progress',
      icon: (active) => (
        <svg
          className={`w-5 h-5 transition-transform duration-150 ${active ? 'scale-110 text-amber-400' : 'text-slate-400'}`}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={active ? 2.5 : 2}
            d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6"
          />
        </svg>
      ),
    },
    {
      key: 'daily',
      label: 'Weight',
      icon: (active) => (
        <svg
          className={`w-5 h-5 transition-transform duration-150 ${active ? 'scale-110 text-amber-400' : 'text-slate-400'}`}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={active ? 2.5 : 2}
            d="M3 6l3 1m0 0l-3 9a5.002 5.002 0 006.001 0M6 7l3 9M6 7l6-2m6 2l3-1m-3 1l-3 9a5.002 5.002 0 006.001 0M18 7l3 9m-3-9l-6-2m0-2v2m0 16V5m0 16H9m3 0h3"
          />
        </svg>
      ),
    },
    {
      key: 'more',
      label: 'More',
      icon: (active) => (
        <svg
          className={`w-5 h-5 transition-transform duration-150 ${active ? 'scale-110 text-amber-400' : 'text-slate-400'}`}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={active ? 2.5 : 2}
            d="M4 6h16M4 12h16M4 18h16"
          />
        </svg>
      ),
    },
  ];

  return (
    <nav
      aria-label="Bottom Navigation"
      className="fixed bottom-0 inset-x-0 z-30 bg-slate-900/95 backdrop-blur-md border-t border-slate-800/80 pb-safe shadow-2xl"
    >
      <div className="max-w-md md:max-w-xl mx-auto flex items-center justify-around px-2 py-1">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              aria-label={tab.label}
              onClick={() => onSelectTab(tab.key)}
              className={`flex-1 flex flex-col items-center justify-center min-h-[48px] py-1.5 px-1 rounded-xl transition-colors duration-150 relative ${
                isActive ? 'text-amber-400' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab.badge && (
                <span className="absolute top-1.5 right-1/4 w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
              )}
              {tab.icon(isActive)}
              <span
                className={`text-[10px] mt-1 font-semibold tracking-tight transition-colors duration-150 ${
                  isActive ? 'text-amber-400 font-bold' : 'text-slate-400'
                }`}
              >
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
