import React from 'react';

export type TabKey = 'today' | 'training' | 'history' | 'progress' | 'daily' | 'coach' | 'more';

export interface TabBarProps {
  activeTab: TabKey;
  onSelectTab: (tab: TabKey) => void;
  hasActiveSession?: boolean;
}

/**
 * Tab bar — DESIGN.md spec:
 * - 56px height + safe-area inset at bottom
 * - surface background + 1px top border
 * - Active tab: primary pill (rounded-full) with on-primary icon + label
 * - Inactive tabs: muted icon + overline label
 * - Five tabs: Today, Workout, History, Progress, Weight, More
 * - Icons: Lucide-style inline SVG, 24px, 1.5px stroke
 * - Labels: overline (0.64rem, tracking 0.08em, uppercase)
 */
export const TabBar: React.FC<TabBarProps> = ({
  activeTab,
  onSelectTab,
  hasActiveSession = false,
}) => {
  const tabs: Array<{
    key: TabKey;
    label: string;
    badge?: boolean;
    icon: React.ReactNode;
  }> = [
    {
      key: 'today',
      label: 'Today',
      icon: (
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
          <line x1="16" y1="2" x2="16" y2="6" />
          <line x1="8" y1="2" x2="8" y2="6" />
          <line x1="3" y1="10" x2="21" y2="10" />
        </svg>
      ),
    },
    {
      key: 'training',
      label: 'Workout',
      badge: hasActiveSession,
      icon: (
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M6 4v16M18 4v16M3 8h3m12 0h3M3 16h3m12 0h3M6 8h12M6 16h12" />
        </svg>
      ),
    },
    {
      key: 'history',
      label: 'History',
      icon: (
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="10" />
          <polyline points="12 6 12 12 16 14" />
        </svg>
      ),
    },
    {
      key: 'progress',
      label: 'Progress',
      icon: (
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
        </svg>
      ),
    },
    {
      key: 'daily',
      label: 'Health',
      icon: (
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="3" />
          <path d="M12 1v4M12 19v4M4.22 4.22l2.83 2.83M16.95 16.95l2.83 2.83M1 12h4M19 12h4M4.22 19.78l2.83-2.83M16.95 7.05l2.83-2.83" />
        </svg>
      ),
    },
    {
      key: 'coach',
      label: 'Coach',
      icon: (
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          <path d="M8 9h8M8 13h6" />
        </svg>
      ),
    },
    {
      key: 'more',
      label: 'More',
      icon: (
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <line x1="3" y1="6" x2="21" y2="6" />
          <line x1="3" y1="12" x2="21" y2="12" />
          <line x1="3" y1="18" x2="21" y2="18" />
        </svg>
      ),
    },
  ];

  return (
    <nav
      aria-label="Main navigation"
      className="fixed bottom-0 inset-x-0 z-30 pb-safe"
      style={{
        background: 'var(--color-surface)',
        borderTop: '1px solid var(--color-border)',
        height: 'calc(var(--tab-bar-height) + env(safe-area-inset-bottom, 0px))',
      }}
    >
      <div
        className="max-w-md md:max-w-xl mx-auto flex items-center justify-between px-1 overflow-x-auto"
        style={{ height: 'var(--tab-bar-height)' }}
      >
        {tabs
          .filter(
            (t) =>
              t.key !== 'coach' &&
              (hasActiveSession && activeTab === 'training'
                ? t.key !== 'today'
                : t.key !== 'training'),
          )
          .map((tab) => {
            const isActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                aria-label={tab.label}
                aria-current={isActive ? 'page' : undefined}
                onClick={() => onSelectTab(tab.key)}
                className="relative flex-1 min-w-0 flex flex-col items-center justify-center py-1 px-0.5 rounded-md sm:rounded-full transition-transform active:scale-95 duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2"
                style={{
                  minHeight: 'var(--tap-min)',
                  minWidth: 'var(--tap-min)',
                }}
              >
                {/* Active pill */}
                {isActive && (
                  <span
                    className="absolute inset-x-0.5 sm:inset-x-1 inset-y-1 rounded-md sm:rounded-full transition-all duration-200"
                    style={{ background: 'var(--color-primary)' }}
                    aria-hidden="true"
                  />
                )}

                {/* Badge dot for active session */}
                {tab.badge && !isActive && (
                  <span
                    className="absolute top-1 right-[18%] w-2 h-2 rounded-full ring-2 ring-[var(--color-surface)] animate-pulse"
                    style={{ background: 'var(--color-primary)' }}
                    aria-label="Active session"
                  />
                )}

                {/* Icon */}
                <span
                  className="relative z-10 flex items-center justify-center transition-colors duration-150 shrink-0"
                  style={{
                    color: isActive ? 'var(--color-on-primary)' : 'var(--color-muted)',
                  }}
                  aria-hidden="true"
                >
                  <span className="scale-[0.82] sm:scale-100 flex items-center justify-center">
                    {tab.icon}
                  </span>
                </span>

                {/* Overline label */}
                <span
                  className="relative z-10 font-semibold uppercase leading-none truncate max-w-full px-0.5 transition-colors duration-150"
                  style={{
                    fontFamily: 'var(--font-text)',
                    fontSize: 'clamp(8px, 2.2vw, 10px)',
                    letterSpacing: '0.02em',
                    color: isActive ? 'var(--color-on-primary)' : 'var(--color-muted)',
                  }}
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
