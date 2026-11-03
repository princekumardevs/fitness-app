import React, { useState, useEffect, useRef } from 'react';

interface RestTimerProps {
  seconds: number;
  onDismiss: () => void;
}

export const RestTimer: React.FC<RestTimerProps> = ({ seconds, onDismiss }) => {
  const [timeLeft, setTimeLeft] = useState(seconds);
  const [isPaused, setIsPaused] = useState(false);
  const [isFinished, setIsFinished] = useState(false);
  const audioPlayedRef = useRef(false);

  // Play a simple Web Audio tone when timer completes
  const playBeep = () => {
    if (audioPlayedRef.current) return;
    audioPlayedRef.current = true;

    try {
      if (typeof window !== 'undefined' && 'AudioContext' in window) {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(880, ctx.currentTime); // A5 tone
        gain.gain.setValueAtTime(0.2, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.5);
      }
    } catch {
      // AudioContext unavailable or blocked by browser policy
    }

    try {
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        navigator.vibrate([200, 100, 200]);
      }
    } catch {
      // Vibration not supported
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
      }
      return updated;
    });
  };

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <aside
      aria-label="Rest timer"
      className="fixed bottom-20 inset-x-3 max-w-sm mx-auto z-40 bg-slate-900/95 backdrop-blur-md border border-amber-500/30 rounded-2xl p-3 shadow-2xl shadow-black/80 flex flex-col gap-2 transition-all duration-150 animate-fadeIn"
    >
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-2">
          <span
            className={`w-2.5 h-2.5 rounded-full ${
              isFinished
                ? 'bg-emerald-400 animate-ping'
                : isPaused
                ? 'bg-amber-400'
                : 'bg-amber-400 animate-pulse'
            }`}
          />
          <span className="text-[11px] font-black text-slate-300 uppercase tracking-wider">
            {isFinished ? 'Rest Complete!' : isPaused ? 'Rest Paused' : 'Resting'}
          </span>
        </div>

        <button
          type="button"
          onClick={onDismiss}
          aria-label="Skip"
          className="text-xs font-bold text-slate-400 hover:text-white px-2.5 py-1 rounded-lg bg-slate-800/80 min-h-[36px] flex items-center justify-center transition-colors active:scale-95"
        >
          Skip
        </button>
      </div>

      {/* Main Countdown & Quick Adjustment Buttons */}
      <div className="flex items-center justify-between gap-2.5">
        {/* -15s button */}
        <button
          type="button"
          aria-label="-15s"
          onClick={() => addTime(-15)}
          className="text-xs font-black text-slate-300 bg-slate-800 hover:bg-slate-700 active:bg-slate-900 min-h-[44px] px-3 rounded-xl border border-slate-700/60 transition-all select-none active:scale-95"
        >
          -15s
        </button>

        {/* Center Clock Display with Pause toggle */}
        <button
          type="button"
          onClick={() => setIsPaused((prev) => !prev)}
          className={`flex-1 flex flex-col items-center justify-center min-h-[44px] py-1 rounded-xl transition-all active:scale-98 ${
            isFinished
              ? 'bg-emerald-950/40 border border-emerald-500/40 text-emerald-400'
              : 'bg-slate-950/70 border border-slate-800 text-amber-300'
          }`}
        >
          <span className="text-2xl font-black tracking-wider font-mono tabular-nums leading-none">
            {formatTime(timeLeft)}
          </span>
          <span className="text-[9px] uppercase font-bold text-slate-400 tracking-wider mt-0.5">
            {isFinished ? 'Tap to close' : isPaused ? 'Tap to resume' : 'Tap to pause'}
          </span>
        </button>

        {/* +30s button */}
        <button
          type="button"
          aria-label="+30s"
          onClick={() => addTime(30)}
          className="text-xs font-black text-slate-300 bg-slate-800 hover:bg-slate-700 active:bg-slate-900 min-h-[44px] px-3 rounded-xl border border-slate-700/60 transition-all select-none active:scale-95"
        >
          +30s
        </button>
      </div>
    </aside>
  );
};
