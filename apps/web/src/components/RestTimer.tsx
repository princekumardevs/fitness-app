import React, { useState, useEffect, useRef, useCallback } from 'react';

interface RestTimerProps {
  seconds: number;
  onDismiss: () => void;
}

const STORAGE_KEY = 'rest_timer_ends_at';

/**
 * Rest timer — DESIGN.md spec:
 * - Floating pill above tab bar: surface-raised, 48px tall, 1px border, radius-full
 * - Timestamp-based: stores endsAt (epoch ms) in localStorage
 * - Resyncs on visibilitychange, focus and pageshow
 * - Shows "Rest complete" if ended while hidden
 * - Adjusts endsAt for +/-15s (or +30s)
 * - Re-acquires screen Wake Lock on visibilitychange
 */
export const RestTimer: React.FC<RestTimerProps> = ({ seconds, onDismiss }) => {
  // Initialize endsAt: reuse existing if valid, otherwise create new
  const [endsAtState, setEndsAtState] = useState<number>(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = parseInt(stored, 10);
        if (!isNaN(parsed)) return parsed;
      }
    }
    const newEndsAt = Date.now() + seconds * 1000;
    if (typeof window !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, String(newEndsAt));
    }
    return newEndsAt;
  });

  const endsAtRef = useRef(endsAtState);
  endsAtRef.current = endsAtState;

  const calculateRemaining = useCallback((targetEndsAt: number) => {
    return Math.max(0, Math.ceil((targetEndsAt - Date.now()) / 1000));
  }, []);

  const [timeLeft, setTimeLeft] = useState<number>(() => calculateRemaining(endsAtState));
  const [isPaused, setIsPaused] = useState(false);
  const [isFinished, setIsFinished] = useState(() => calculateRemaining(endsAtState) <= 0);
  const audioPlayedRef = useRef(false);
  const totalRef = useRef(Math.max(seconds, calculateRemaining(endsAtState)));
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);

  // Screen Wake Lock helper
  const acquireWakeLock = useCallback(async () => {
    try {
      if (
        typeof navigator !== 'undefined' &&
        'wakeLock' in navigator &&
        navigator.wakeLock?.request
      ) {
        wakeLockRef.current = await navigator.wakeLock.request('screen');
      }
    } catch {
      /* Wake lock request failed or unsupported */
    }
  }, []);

  const releaseWakeLock = useCallback(() => {
    try {
      if (wakeLockRef.current) {
        wakeLockRef.current.release();
        wakeLockRef.current = null;
      }
    } catch {
      /* Ignored */
    }
  }, []);

  // Play beep + vibrate on completion
  const playBeep = useCallback(() => {
    if (audioPlayedRef.current) return;
    audioPlayedRef.current = true;
    try {
      if (typeof window !== 'undefined' && 'AudioContext' in window) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(880, ctx.currentTime);
        gain.gain.setValueAtTime(0.2, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.5);
      }
    } catch {
      /* AudioContext unavailable */
    }
    try {
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        navigator.vibrate([200, 100, 200]);
      }
    } catch {
      /* Vibration not supported */
    }
  }, []);

  // Sync remaining time against endsAt
  const resyncTimer = useCallback(() => {
    const remaining = calculateRemaining(endsAtRef.current);
    setTimeLeft(remaining);
    if (remaining <= 0) {
      setIsFinished(true);
      playBeep();
      releaseWakeLock();
    } else {
      setIsFinished(false);
    }
  }, [calculateRemaining, playBeep, releaseWakeLock]);

  // Initial wake lock
  useEffect(() => {
    acquireWakeLock();
    return () => {
      releaseWakeLock();
    };
  }, [acquireWakeLock, releaseWakeLock]);

  // Listen to visibilitychange, focus, pageshow
  useEffect(() => {
    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        resyncTimer();
        acquireWakeLock();
      }
    };

    const handlePageShow = () => {
      resyncTimer();
      acquireWakeLock();
    };

    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);
    window.addEventListener('pageshow', handlePageShow);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      window.removeEventListener('pageshow', handlePageShow);
    };
  }, [resyncTimer, acquireWakeLock]);

  // Main countdown interval (timestamp based)
  useEffect(() => {
    if (isPaused) return;

    resyncTimer();

    const timer = setInterval(() => {
      resyncTimer();
    }, 500);

    return () => clearInterval(timer);
  }, [isPaused, resyncTimer]);

  const addTime = (deltaSeconds: number) => {
    const newEndsAt = Math.max(Date.now(), endsAtRef.current + deltaSeconds * 1000);
    setEndsAtState(newEndsAt);
    endsAtRef.current = newEndsAt;
    if (typeof window !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, String(newEndsAt));
    }
    const rem = calculateRemaining(newEndsAt);
    setTimeLeft(rem);
    if (rem > 0) {
      setIsFinished(false);
      audioPlayedRef.current = false;
      totalRef.current = Math.max(totalRef.current, rem);
      acquireWakeLock();
    }
  };

  const handleDismiss = () => {
    if (typeof window !== 'undefined') {
      localStorage.removeItem(STORAGE_KEY);
    }
    releaseWakeLock();
    onDismiss();
  };

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  // Progress ring: circumference = 2π × r where r=20 → ~125.6
  const r = 20;
  const circ = 2 * Math.PI * r;
  const progress = totalRef.current > 0 ? timeLeft / totalRef.current : 0;
  const dash = circ * progress;

  const statusLabel = isFinished ? 'Rest complete' : isPaused ? 'Paused' : 'Resting';

  return (
    <aside
      aria-label="Rest timer"
      aria-live="polite"
      className="fixed inset-x-3 max-w-sm mx-auto z-40 flex items-center gap-3 px-4"
      style={{
        bottom: 'calc(var(--tab-bar-height) + env(safe-area-inset-bottom, 0px) + 8px)',
        height: 'var(--control-height)' /* 48px */,
        background: 'var(--color-surface-raised)',
        border: '1px solid var(--color-border)',
        borderRadius: 'var(--radius-full)',
        transitionProperty: 'opacity',
        transitionDuration: 'var(--duration-base)',
        transitionTimingFunction: 'var(--ease)',
      }}
    >
      {/* Progress ring */}
      <svg
        width="44"
        height="44"
        viewBox="0 0 44 44"
        aria-hidden="true"
        className="shrink-0 -rotate-90"
      >
        {/* Track */}
        <circle cx="22" cy="22" r={r} fill="none" strokeWidth="2" stroke="var(--color-border)" />
        {/* Progress arc */}
        <circle
          cx="22"
          cy="22"
          r={r}
          fill="none"
          strokeWidth="2"
          stroke="var(--color-primary)"
          strokeDasharray={`${dash} ${circ}`}
          strokeLinecap="round"
          style={{
            transitionProperty: 'stroke-dasharray',
            transitionDuration: '0.5s',
            transitionTimingFunction: 'linear',
          }}
        />
      </svg>

      {/* Time display — data typography, tap to pause */}
      <button
        type="button"
        onClick={() => setIsPaused((p) => !p)}
        className="flex flex-col items-start flex-1 hover:opacity-70 transition-opacity"
        style={{ transitionDuration: 'var(--duration-fast)' }}
        aria-label={isPaused ? 'Resume rest timer' : 'Pause rest timer'}
      >
        <span
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: 'var(--text-h3)',
            fontWeight: 600,
            fontVariantNumeric: 'tabular-nums',
            color: 'var(--color-text)',
            lineHeight: 1.1,
          }}
        >
          {formatTime(timeLeft)}
        </span>
        <span
          style={{
            fontSize: 'var(--text-overline)',
            color: 'var(--color-muted)',
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
            lineHeight: 1,
          }}
        >
          {statusLabel}
        </span>
      </button>

      {/* -15s */}
      <button
        type="button"
        aria-label="-15s"
        onClick={() => addTime(-15)}
        className="flex items-center justify-center font-semibold hover:opacity-70 active:opacity-50 transition-opacity"
        style={{
          minHeight: 'var(--tap-min)',
          minWidth: 'var(--tap-min)',
          fontSize: 'var(--text-sm)',
          color: 'var(--color-muted)',
          transitionDuration: 'var(--duration-fast)',
        }}
      >
        −15s
      </button>

      {/* +15s / +30s */}
      <button
        type="button"
        aria-label="+15s"
        onClick={() => addTime(15)}
        className="flex items-center justify-center font-semibold hover:opacity-70 active:opacity-50 transition-opacity"
        style={{
          minHeight: 'var(--tap-min)',
          minWidth: 'var(--tap-min)',
          fontSize: 'var(--text-sm)',
          color: 'var(--color-muted)',
          transitionDuration: 'var(--duration-fast)',
        }}
      >
        +15s
      </button>

      {/* Dismiss / Skip */}
      <button
        type="button"
        aria-label="Skip"
        onClick={handleDismiss}
        className="flex items-center justify-center hover:opacity-70 active:opacity-50 transition-opacity"
        style={{
          minHeight: 'var(--tap-min)',
          minWidth: 'var(--tap-min)',
          color: 'var(--color-muted)',
          transitionDuration: 'var(--duration-fast)',
        }}
      >
        ✕
      </button>
    </aside>
  );
};
