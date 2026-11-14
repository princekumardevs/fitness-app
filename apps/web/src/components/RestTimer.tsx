import React, { useState, useEffect, useRef } from 'react';

interface RestTimerProps {
  seconds: number;
  onDismiss: () => void;
}

/**
 * Rest timer — DESIGN.md spec:
 * - Floating pill above tab bar: surface-raised, 48px tall, 1px border, radius-full
 * - Time in `data` typography (JetBrains Mono)
 * - Thin 2px progress ring in `primary`
 * - Tap +15 / -15 to adjust; tap X to dismiss
 * - Pulses once and vibrates when done
 * - aria-live="polite" for screen readers
 */
export const RestTimer: React.FC<RestTimerProps> = ({ seconds, onDismiss }) => {
  const [timeLeft, setTimeLeft] = useState(seconds);
  const [isPaused, setIsPaused] = useState(false);
  const [isFinished, setIsFinished] = useState(false);
  const audioPlayedRef = useRef(false);
  const totalRef = useRef(seconds);

  // Play beep + vibrate on completion
  const playBeep = () => {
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
  };

  useEffect(() => {
    if (isPaused) return;
    if (timeLeft <= 0) {
      setIsFinished(true);
      playBeep();
      return;
    }
    const timer = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          setIsFinished(true);
          playBeep();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [timeLeft, isPaused]);

  const addTime = (delta: number) => {
    setTimeLeft((prev) => {
      const updated = Math.max(0, prev + delta);
      if (updated > 0) {
        setIsFinished(false);
        audioPlayedRef.current = false;
        totalRef.current = Math.max(totalRef.current, updated);
      }
      return updated;
    });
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
            transitionDuration: '1s',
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

      {/* +30s */}
      <button
        type="button"
        aria-label="+30s"
        onClick={() => addTime(30)}
        className="flex items-center justify-center font-semibold hover:opacity-70 active:opacity-50 transition-opacity"
        style={{
          minHeight: 'var(--tap-min)',
          minWidth: 'var(--tap-min)',
          fontSize: 'var(--text-sm)',
          color: 'var(--color-muted)',
          transitionDuration: 'var(--duration-fast)',
        }}
      >
        +30s
      </button>

      {/* Dismiss / Skip */}
      <button
        type="button"
        aria-label="Skip"
        onClick={onDismiss}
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
