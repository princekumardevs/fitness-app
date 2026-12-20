import React, { useState, useEffect, useRef, useCallback } from 'react';

interface RestTimerProps {
  seconds: number;
  onDismiss: () => void;
  previewRef?: React.Ref<HTMLDivElement>;
}

const STORAGE_KEY = 'rest_timer_ends_at';

export function readRestTimer() {
  if (typeof window === 'undefined') return null;
  const value = localStorage.getItem(STORAGE_KEY);
  if (!value) return null;
  const paused = value.startsWith('paused:');
  const ms = Number(paused ? value.slice(7) : value);
  if (!Number.isSafeInteger(ms) || ms < 0) return null;
  return { deadline: paused ? 0 : ms, pausedMs: paused ? ms : null };
}

export function startRestTimer(seconds: number) {
  localStorage.setItem(STORAGE_KEY, String(Date.now() + seconds * 1000));
  return { seconds };
}

/**
 * Rest timer — DESIGN.md spec:
 * - Floating pill above tab bar: surface-raised, 48px tall, 1px border, radius-full
 * - Timestamp-based: stores endsAt (epoch ms) in localStorage
 * - Resyncs on visibilitychange, focus and pageshow
 * - Shows "Rest complete" if ended while hidden
 * - Stores paused milliseconds independently of elapsed wall time
 * - Re-acquires screen Wake Lock on visibilitychange
 */
export const RestTimer: React.FC<RestTimerProps> = ({ seconds, onDismiss, previewRef }) => {
  const dock = useRef<HTMLElement>(null);
  React.useLayoutEffect(() => {
    const timer = dock.current;
    if (!timer || typeof ResizeObserver === 'undefined') return;
    const root = document.documentElement;
    const observer = new ResizeObserver(() => {
      root.style.setProperty('--rest-height', `${timer.offsetHeight}px`);
    });
    observer.observe(timer);
    return () => {
      observer.disconnect();
      root.style.removeProperty('--rest-height');
    };
  }, []);
  const [initial] = useState(
    () => readRestTimer() ?? { deadline: Date.now() + seconds * 1000, pausedMs: null },
  );
  const endsAtRef = useRef(initial.deadline);
  const [pausedMs, setPausedMs] = useState(initial.pausedMs);
  const isPaused = pausedMs !== null;
  const calculateRemaining = useCallback((targetEndsAt: number) => {
    return Math.max(0, Math.ceil((targetEndsAt - Date.now()) / 1000));
  }, []);

  const [timeLeft, setTimeLeft] = useState(() =>
    isPaused ? Math.ceil(pausedMs / 1000) : calculateRemaining(initial.deadline),
  );
  const isFinished = timeLeft === 0;
  const audioPlayedRef = useRef(false);
  const totalRef = useRef(Math.max(seconds, timeLeft));
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);

  const wakeRequest = useRef(0);
  // Screen Wake Lock helper
  const acquireWakeLock = useCallback(async () => {
    try {
      if (
        typeof navigator !== 'undefined' &&
        'wakeLock' in navigator &&
        navigator.wakeLock?.request
      ) {
        const request = ++wakeRequest.current;
        const lock = await navigator.wakeLock.request('screen');
        if (request !== wakeRequest.current) await lock.release();
        else wakeLockRef.current = lock;
      }
    } catch {
      /* Wake lock request failed or unsupported */
    }
  }, []);

  const releaseWakeLock = useCallback(() => {
    try {
      wakeRequest.current++;
      if (wakeLockRef.current) {
        void wakeLockRef.current.release().catch(() => {});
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

  useEffect(() => {
    if (isPaused) {
      localStorage.setItem(STORAGE_KEY, 'paused:' + pausedMs);
      return;
    }
    localStorage.setItem(STORAGE_KEY, String(endsAtRef.current));
    if (isFinished) {
      playBeep();
      return;
    }
    const sync = () => setTimeLeft(calculateRemaining(endsAtRef.current));
    const onVisible = () => {
      sync();
      if (
        document.visibilityState === 'visible' &&
        endsAtRef.current > Date.now() &&
        (!wakeLockRef.current || wakeLockRef.current.released)
      )
        void acquireWakeLock();
    };
    onVisible();
    const timer = setInterval(sync, 500);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    window.addEventListener('pageshow', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
      window.removeEventListener('pageshow', onVisible);
      releaseWakeLock();
    };
  }, [
    isPaused,
    pausedMs,
    isFinished,
    calculateRemaining,
    playBeep,
    acquireWakeLock,
    releaseWakeLock,
  ]);

  const togglePause = () => {
    if (isPaused) {
      endsAtRef.current = Date.now() + pausedMs;
      setPausedMs(null);
    } else {
      const remaining = Math.max(0, endsAtRef.current - Date.now());
      setTimeLeft(Math.ceil(remaining / 1000));
      if (remaining) setPausedMs(remaining);
    }
  };

  const addTime = (deltaSeconds: number) => {
    const now = Date.now();
    const remaining = pausedMs ?? Math.max(0, endsAtRef.current - now);
    const next = Math.max(0, remaining + deltaSeconds * 1000);
    if (isPaused && next > 0) {
      setPausedMs(next);
    } else {
      endsAtRef.current = now + next;
      localStorage.setItem(STORAGE_KEY, String(endsAtRef.current));
      setPausedMs(null);
    }
    if (next > 0) audioPlayedRef.current = false;
    const display = Math.ceil(next / 1000);
    totalRef.current = Math.max(totalRef.current, display);
    setTimeLeft(display);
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
      ref={dock}
      aria-label="Rest timer"
      className="fixed inset-x-3 max-w-sm mx-auto z-40 flex flex-wrap items-center gap-x-1 px-2 pt-1 sm:gap-x-2 sm:px-3"
      style={{
        bottom: 'calc(var(--tab-bar-height) + env(safe-area-inset-bottom, 0px) + 8px)',
        minHeight: '56px',
        background: 'var(--color-surface-raised)',
        border: '1px solid var(--color-border)',
        borderRadius: 'var(--radius-lg)',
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
        className="hidden min-[370px]:block shrink-0 -rotate-90"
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
        onClick={togglePause}
        disabled={isFinished}
        className="flex flex-col justify-center min-h-[44px] items-start flex-1 hover:opacity-70 transition-opacity"
        style={{ transitionDuration: 'var(--duration-fast)' }}
        aria-label={
          isFinished ? 'Rest complete' : isPaused ? 'Resume rest timer' : 'Pause rest timer'
        }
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
          aria-live="polite"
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

      <button type="button" className="min-w-11 text-sm font-semibold" onClick={() => addTime(30)}>
        +30s
      </button>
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
      <div ref={previewRef} className="rest-preview w-full empty:hidden" aria-live="polite" />
    </aside>
  );
};
