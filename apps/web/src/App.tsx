import React, { useState, useEffect } from 'react';
import { QueryClient, QueryClientProvider, useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getTodayDateIST,
  getDayKeyFromDate,
  type PlanDayKey,
  type ISession,
  type ISetLog,
  type IDailyLog,
  type ProgressionSuggestion,
  type IMeasurement,
} from '@fitness-app/shared';
import { api, ApiError } from './api/client.ts';
import { TodayView } from './components/TodayView.tsx';
import { RestTimer } from './components/RestTimer.tsx';
import { SyncStatusBadge } from './components/SyncStatusBadge.tsx';
import { TabBar, CardSkeleton } from './components/ui/index.ts';
import { db } from './db/index.ts';
import { enqueueOperation } from './db/syncManager.ts';
import { usePWAInstall } from './hooks/usePWAInstall.ts';

// Lazy-load secondary views to keep initial bundle tiny and fast
const SessionLogger = React.lazy(() =>
  import('./components/SessionLogger.tsx').then((m) => ({ default: m.SessionLogger })),
);
const VolumeView = React.lazy(() =>
  import('./components/VolumeView.tsx').then((m) => ({ default: m.VolumeView })),
);
const ProgressView = React.lazy(() =>
  import('./components/ProgressView.tsx').then((m) => ({ default: m.ProgressView })),
);
const DailyView = React.lazy(() =>
  import('./components/DailyView.tsx').then((m) => ({ default: m.DailyView })),
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      networkMode: 'always',
      retry: (failureCount, error) => {
        if (error instanceof ApiError && error.status === 401) return false;
        return failureCount < 2;
      },
    },
    mutations: {
      networkMode: 'always',
    },
  },
});

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <MainApp />
    </QueryClientProvider>
  );
}

function MainApp() {
  const qc = useQueryClient();
  const [todayDate] = useState(() => getTodayDateIST());
  const [selectedKey, setSelectedKey] = useState<PlanDayKey>(() => getDayKeyFromDate(todayDate));
  const [mainTab, setMainTab] = useState<'training' | 'volume' | 'progress' | 'daily'>('training');
  const [view, setView] = useState<'today' | 'session'>('today');
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [restSeconds, setRestSeconds] = useState<number | null>(null);

  // Daily log state
  const [selectedDailyDate, setSelectedDailyDate] = useState<string>(() => todayDate);

  // Weekly volume state
  const [selectedVolumeWeek, setSelectedVolumeWeek] = useState<string>(() => todayDate);

  // Progress lift state
  const [selectedProgressLift, setSelectedProgressLift] = useState<string>('incline-db-press');

  // Auth state
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(true);
  const [passcode, setPasscode] = useState('');
  const [authError, setAuthError] = useState('');

  const { canInstall, install, dismiss } = usePWAInstall();

  // Fetch plan
  const { data: planDays = [], isLoading: isPlanLoading, error: planError } = useQuery({
    queryKey: ['plan'],
    queryFn: api.getPlan,
  });

  // Handle 401 auth error
  useEffect(() => {
    if (planError instanceof ApiError && planError.status === 401) {
      setIsAuthenticated(false);
    }
  }, [planError]);

  // Fetch today's sessions to see if there's an ongoing one
  const { data: todaySessions = [] } = useQuery({
    queryKey: ['sessions', todayDate],
    queryFn: () => api.getSessions(todayDate, todayDate),
    enabled: isAuthenticated,
  });

  const ongoingTodaySession = todaySessions.find((s) => !s.finishedAt);

  useEffect(() => {
    if (ongoingTodaySession?._id && !activeSessionId && view === 'session') {
      setActiveSessionId(ongoingTodaySession._id);
    }
  }, [ongoingTodaySession, activeSessionId, view]);

  // Fetch active session with sets (stale-while-revalidate via IndexedDB)
  const { data: activeSessionData } = useQuery({
    queryKey: ['session', activeSessionId],
    queryFn: async () => {
      try {
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          const cached = await db.cachedSessions.get(activeSessionId!);
          if (cached) return cached as unknown as ISession & { sets: ISetLog[] };
        }
        const session = await api.getSession(activeSessionId!);
        if (session && session._id) {
          await db.cachedSessions.put({
            clientId: session._id,
            id: session._id,
            date: session.date,
            planDayKey: session.planDayKey,
            startedAt: session.startedAt,
            finishedAt: session.finishedAt,
            fatigue: session.fatigue,
            notes: session.notes,
            updatedAt: new Date().toISOString(),
          });
        }
        return session;
      } catch {
        const cached = await db.cachedSessions.get(activeSessionId!);
        if (cached) return cached as unknown as ISession & { sets: ISetLog[] };
        throw new Error('Failed to load session');
      }
    },
    enabled: Boolean(activeSessionId && view === 'session'),
  });

  // Fetch daily log for selected date — falls back to IndexedDB if offline
  const { data: dailyLogs = [] } = useQuery({
    queryKey: ['daily', selectedDailyDate],
    queryFn: async () => {
      try {
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          const cached = await db.cachedDailyLogs.get(selectedDailyDate);
          return cached ? [cached] : [];
        }
        const logs = await api.getDailyLogs(selectedDailyDate, selectedDailyDate);
        if (logs.length > 0) {
          const log = logs[0];
          if (log) {
            await db.cachedDailyLogs.put({ ...log, updatedAt: new Date().toISOString() });
          }
        }
        return logs;
      } catch {
        const cached = await db.cachedDailyLogs.get(selectedDailyDate);
        return cached ? [cached] : [];
      }
    },
    enabled: isAuthenticated && mainTab === 'daily',
  });

  const currentDailyLog = dailyLogs[0] ?? null;

  // Fetch weight insights
  const { data: weightInsights = { points: [], latest: null } } = useQuery({
    queryKey: ['insights', 'weight'],
    queryFn: () => api.getWeightInsights(),
    enabled: isAuthenticated && mainTab === 'daily',
  });

  // Fetch weekly volume insights
  const { data: volumeSummary = null, isLoading: isVolumeLoading } = useQuery({
    queryKey: ['insights', 'volume', selectedVolumeWeek],
    queryFn: () => api.getVolumeInsights(selectedVolumeWeek),
    enabled: isAuthenticated && mainTab === 'volume',
  });

  // Fetch deload recommendation
  const { data: deloadRecommendation = null } = useQuery({
    queryKey: ['insights', 'deload'],
    queryFn: () => api.getDeloadInsights(),
    enabled: isAuthenticated && (mainTab === 'progress' || mainTab === 'training'),
  });

  // Fetch lift progress & PRs
  const { data: liftProgress = null, isLoading: isLiftLoading } = useQuery({
    queryKey: ['insights', 'lifts', selectedProgressLift],
    queryFn: () => api.getLiftInsights(selectedProgressLift),
    enabled: isAuthenticated && mainTab === 'progress',
  });

  const handlePrevVolumeWeek = () => {
    const parts = selectedVolumeWeek.split('-').map(Number);
    const d = new Date(Date.UTC(parts[0] ?? 2026, (parts[1] ?? 1) - 1, parts[2] ?? 1));
    d.setUTCDate(d.getUTCDate() - 7);
    setSelectedVolumeWeek(d.toISOString().slice(0, 10));
  };

  const handleNextVolumeWeek = () => {
    const parts = selectedVolumeWeek.split('-').map(Number);
    const d = new Date(Date.UTC(parts[0] ?? 2026, (parts[1] ?? 1) - 1, parts[2] ?? 1));
    d.setUTCDate(d.getUTCDate() + 7);
    setSelectedVolumeWeek(d.toISOString().slice(0, 10));
  };

  const handleCurrentVolumeWeek = () => {
    setSelectedVolumeWeek(todayDate);
  };

  // Login mutation
  const loginMutation = useMutation({
    mutationFn: (code: string) => api.login(code),
    onSuccess: () => {
      setIsAuthenticated(true);
      setAuthError('');
      qc.invalidateQueries({ queryKey: ['plan'] });
    },
    onError: (err: Error) => {
      setAuthError(err.message || 'Incorrect passcode');
    },
  });

  // Start session mutation
  const startSessionMutation = useMutation({
    mutationFn: async (key: PlanDayKey) => {
      // 1. If there's already an active/unfinished session for this exact day key, resume it
      const matchingOngoing = todaySessions.find(
        (s) => !s.finishedAt && s.planDayKey === key,
      );
      if (matchingOngoing) {
        return matchingOngoing;
      }

      // 2. If there's an ongoing session for today with a different key that has NO sets logged,
      // update its planDayKey to the newly requested key instead of locking the user to the old key
      const emptyOngoing = todaySessions.find(
        (s) => !s.finishedAt && s.planDayKey !== key,
      );
      if (emptyOngoing?._id) {
        try {
          const detail = await api.getSession(emptyOngoing._id);
          if (!detail.sets || detail.sets.length === 0) {
            return await api.updateSession(emptyOngoing._id, { planDayKey: key });
          }
        } catch {
          // fallback to createSession
        }
      }

      // 3. Otherwise create a new session for the selected key
      return api.createSession({ date: todayDate, planDayKey: key });
    },
    onSuccess: (session: ISession) => {
      if (session._id) {
        setActiveSessionId(session._id);
        if (session.planDayKey) {
          setSelectedKey(session.planDayKey as PlanDayKey);
        }
        setView('session');
        setMainTab('training');
        qc.invalidateQueries({ queryKey: ['sessions', todayDate] });
        qc.invalidateQueries({ queryKey: ['session', session._id] });
      }
    },
  });

  // Set mutation: create or update
  const addSetMutation = useMutation({
    mutationFn: async ({
      exerciseSlug,
      load,
      reps,
      setIndex,
      rir = 2,
      isWarmup = false,
    }: {
      exerciseSlug: string;
      load?: number;
      reps?: number;
      setIndex: number;
      rir?: number;
      isWarmup?: boolean;
    }) => {
      if (!activeSessionId) throw new Error('No active session');
      const clientId = `client-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const updatedAt = new Date().toISOString();

      await enqueueOperation({
        opId: `set-${clientId}-${Date.now()}`,
        entity: 'set',
        action: 'upsert',
        clientId,
        updatedAt,
        payload: {
          sessionId: activeSessionId,
          exercise: exerciseSlug,
          setIndex,
          load,
          loadUnit: 'perHand',
          reps,
          rir,
          isWarmup,
          clientId,
        },
      });

      if (typeof navigator !== 'undefined' && navigator.onLine) {
        try {
          return await api.createSet(activeSessionId, {
            exercise: exerciseSlug,
            setIndex,
            load,
            loadUnit: 'perHand',
            reps,
            rir,
            isWarmup,
            clientId,
            updatedAt,
          });
        } catch {
          // offline queue will sync later
        }
      }
      return null;
    },
    onMutate: async (newSet) => {
      await qc.cancelQueries({ queryKey: ['session', activeSessionId] });
      const previous = qc.getQueryData<ISession & { sets: ISetLog[] }>(['session', activeSessionId]);
      if (previous) {
        const optimisticSet: ISetLog = {
          _id: `temp-${Date.now()}`,
          sessionId: activeSessionId!,
          exercise: newSet.exerciseSlug,
          setIndex: newSet.setIndex,
          load: newSet.load,
          loadUnit: 'perHand',
          reps: newSet.reps,
          rir: newSet.rir ?? 2,
          isWarmup: newSet.isWarmup ?? false,
          clientId: `client-${Date.now()}`,
          updatedAt: new Date().toISOString(),
        };
        qc.setQueryData(['session', activeSessionId], {
          ...previous,
          sets: [...(previous.sets ?? []), optimisticSet],
        });
      }
      return { previous };
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) {
        qc.setQueryData(['session', activeSessionId], context.previous);
      }
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['session', activeSessionId] });
    },
  });

  const updateSetMutation = useMutation({
    mutationFn: ({ setId, updated }: { setId: string; updated: Partial<ISetLog> }) =>
      api.updateSet(setId, updated),
    onMutate: async ({ setId, updated }) => {
      await qc.cancelQueries({ queryKey: ['session', activeSessionId] });
      const previous = qc.getQueryData<ISession & { sets: ISetLog[] }>(['session', activeSessionId]);
      if (previous && previous.sets) {
        qc.setQueryData(['session', activeSessionId], {
          ...previous,
          sets: previous.sets.map((s) => (s._id === setId ? { ...s, ...updated } : s)),
        });
      }
      return { previous };
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) {
        qc.setQueryData(['session', activeSessionId], context.previous);
      }
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['session', activeSessionId] });
    },
  });

  const deleteSetMutation = useMutation({
    mutationFn: (setId: string) => api.deleteSet(setId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['session', activeSessionId] });
    },
  });

  const finishSessionMutation = useMutation({
    mutationFn: ({ fatigue, notes }: { fatigue?: number; notes?: string }) => {
      if (!activeSessionId) throw new Error('No active session');
      return api.updateSession(activeSessionId, {
        finishedAt: new Date().toISOString(),
        fatigue,
        notes,
      });
    },
    onSuccess: () => {
      setActiveSessionId(null);
      setView('today');
      qc.invalidateQueries({ queryKey: ['sessions', todayDate] });
      qc.invalidateQueries({ queryKey: ['insights'] });
    },
  });

  // Save daily log mutation — enqueue for offline sync, also try direct save if online
  const saveDailyMutation = useMutation({
    mutationFn: async (data: Partial<IDailyLog>) => {
      const date = data.date ?? selectedDailyDate;
      const clientId = `daily-${date}`;
      const updatedAt = new Date().toISOString();

      // Always write to offline queue (optimistic local cache + background sync)
      await enqueueOperation({
        opId: `daily-${date}-${Date.now()}`,
        entity: 'daily',
        action: 'upsert',
        clientId,
        updatedAt,
        payload: { ...data, date },
      });

      // Optimistically update React Query cache so the UI updates instantaneously
      qc.setQueryData(['daily', date], (old: IDailyLog[] | undefined) => {
        const existing = old?.[0] ?? {};
        return [{ ...existing, ...data, date, updatedAt }];
      });

      // If online, also try direct API call to keep server in sync immediately
      if (typeof navigator !== 'undefined' && navigator.onLine) {
        try {
          return await api.saveDailyLog(date, data);
        } catch {
          // Network error or offline — queued op will sync when online
        }
      }
      return null;
    },
    onSuccess: () => {
      if (typeof navigator !== 'undefined' && navigator.onLine) {
        qc.invalidateQueries({ queryKey: ['daily', selectedDailyDate] });
        qc.invalidateQueries({ queryKey: ['insights', 'weight'] });
      }
    },
  });

  // Body measurements
  const { data: measurements = [] } = useQuery({
    queryKey: ['measurements'],
    queryFn: () => api.getMeasurements(),
    enabled: isAuthenticated,
  });

  const saveMeasurementMutation = useMutation({
    mutationFn: (data: Partial<IMeasurement>) => api.saveMeasurement(selectedDailyDate, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['measurements'] });
    },
  });

  const currentMeasurement = measurements.find((m) => m.date === selectedDailyDate);

  const handleLoginSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!passcode) return;
    loginMutation.mutate(passcode);
  };

  // Passcode Auth Wall
  if (!isAuthenticated) {
    return (
      <main className="min-h-screen bg-slate-900 flex flex-col items-center justify-center p-6 text-slate-100">
        <div className="w-full max-w-xs flex flex-col gap-6 bg-slate-800/90 border border-slate-700/80 p-6 rounded-2xl shadow-xl text-center">
          <div className="flex flex-col items-center gap-1">
            <span className="text-4xl" role="img" aria-label="flexed biceps">
              💪
            </span>
            <h1 className="text-xl font-black text-slate-100 mt-2">Personal Fitness Tracker</h1>
            <p className="text-xs text-slate-400">Enter your passcode to unlock your log.</p>
          </div>

          <form onSubmit={handleLoginSubmit} className="flex flex-col gap-3">
            <input
              type="password"
              inputMode="numeric"
              pattern="[0-9]*"
              autoFocus
              placeholder="Passcode"
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              className="w-full text-center tracking-widest text-lg font-bold bg-slate-950 border border-slate-700 rounded-xl py-3 px-4 text-slate-100 focus:outline-none focus:border-indigo-500"
            />

            {authError && <p className="text-xs text-rose-400 font-semibold">{authError}</p>}

            <button
              type="submit"
              disabled={loginMutation.isPending}
              className="w-full min-h-[48px] py-3 bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 text-white font-bold rounded-xl transition shadow-lg shadow-indigo-600/30 flex items-center justify-center"
            >
              {loginMutation.isPending ? 'Unlocking...' : 'Unlock'}
            </button>
          </form>
        </div>
      </main>
    );
  }

  // Active workout session
  const currentPlanDay = planDays.find(
    (d) => d.key === (activeSessionData?.planDayKey ?? selectedKey),
  );

  return (
    <main className="min-h-screen bg-slate-900 text-slate-100 px-4 py-5 pb-28">
      {/* Top App Header & Branding */}
      <div className="max-w-xl mx-auto mb-4 flex items-center justify-between border-b border-slate-800/60 pb-3">
        <div className="flex items-center gap-2">
          <span className="text-xl" role="img" aria-label="flexed biceps">
            💪
          </span>
          <span className="font-black tracking-widest text-xs text-slate-200 uppercase font-mono">FITTRACK</span>
        </div>
        <div className="flex items-center gap-3">
          <SyncStatusBadge />
          {view === 'session' && (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
              Live
            </span>
          )}
        </div>
      </div>

      {/* PWA Install Prompt */}
      {canInstall && (
        <div className="max-w-md mx-auto mb-4 flex items-center justify-between bg-amber-500/10 border border-amber-500/30 rounded-2xl px-4 py-3 gap-3">
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <span className="text-lg" aria-hidden="true">📲</span>
            <p className="text-xs text-amber-200 font-medium leading-snug">
              Install FitTrack as an app for offline access
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => void install()}
              className="text-xs font-bold text-slate-950 bg-amber-500 hover:bg-amber-400 px-3 py-1.5 rounded-xl transition min-h-[36px]"
            >
              Install
            </button>
            <button
              onClick={dismiss}
              aria-label="Dismiss install prompt"
              className="text-slate-400 hover:text-slate-200 text-base p-1"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {isPlanLoading ? (
        <div className="max-w-xl mx-auto space-y-4 pt-4">
          <CardSkeleton className="h-24" />
          <CardSkeleton className="h-72" />
        </div>
      ) : mainTab === 'volume' ? (
        <React.Suspense fallback={<div className="max-w-xl mx-auto space-y-4 pt-4"><CardSkeleton className="h-48" /><CardSkeleton className="h-64" /></div>}>
          <VolumeView
            summary={volumeSummary}
            selectedWeek={selectedVolumeWeek}
            onPrevWeek={handlePrevVolumeWeek}
            onNextWeek={handleNextVolumeWeek}
            onCurrentWeek={handleCurrentVolumeWeek}
            isLoading={isVolumeLoading}
          />
        </React.Suspense>
      ) : mainTab === 'progress' ? (
        <React.Suspense fallback={<div className="max-w-xl mx-auto space-y-4 pt-4"><CardSkeleton className="h-48" /><CardSkeleton className="h-64" /></div>}>
          <ProgressView
            deload={deloadRecommendation}
            liftProgress={liftProgress}
            selectedExercise={selectedProgressLift}
            onSelectExercise={setSelectedProgressLift}
            isLoading={isLiftLoading}
          />
        </React.Suspense>
      ) : mainTab === 'daily' ? (
        <React.Suspense fallback={<div className="max-w-xl mx-auto space-y-4 pt-4"><CardSkeleton className="h-48" /><CardSkeleton className="h-64" /></div>}>
          <DailyView
            selectedDate={selectedDailyDate}
            onSelectDate={setSelectedDailyDate}
            dailyLog={currentDailyLog}
            onSaveDailyLog={(data) => saveDailyMutation.mutate(data)}
            isSaving={saveDailyMutation.isPending}
            weightPoints={weightInsights.points}
            latestWeightInfo={weightInsights.latest}
            currentMeasurement={currentMeasurement}
            measurementHistory={measurements}
            onSaveMeasurement={(data) => saveMeasurementMutation.mutate(data)}
            isSavingMeasurement={saveMeasurementMutation.isPending}
          />
        </React.Suspense>
      ) : view === 'today' ? (
        <TodayView
          dateStr={todayDate}
          planDays={planDays}
          selectedKey={selectedKey}
          onSelectKey={setSelectedKey}
          onStartSession={(key) => startSessionMutation.mutate(key)}
          activeSessionId={
            todaySessions.find((s) => !s.finishedAt && s.planDayKey === selectedKey)?._id
          }
          onNavigateToDaily={() => setMainTab('daily')}
        />
      ) : (
        currentPlanDay &&
        activeSessionData && (
          <React.Suspense fallback={<div className="max-w-xl mx-auto space-y-4 pt-4"><CardSkeleton className="h-48" /><CardSkeleton className="h-64" /></div>}>
            <SessionLogger
              session={activeSessionData}
              planDay={currentPlanDay}
              sets={activeSessionData.sets}
              lastSetsByExercise={{}}
              onAddSet={(exerciseSlug) => {
                const exerciseSets = activeSessionData.sets.filter((s) => s.exercise === exerciseSlug);
                const lastSet = exerciseSets[exerciseSets.length - 1];
                const progression = qc.getQueryData<ProgressionSuggestion>(['progression', exerciseSlug]);
                const defaultLoad = lastSet?.load ?? progression?.suggestedLoad ?? 10;
                const defaultReps = lastSet?.reps ?? progression?.suggestedRepsMin ?? 12;
                addSetMutation.mutate({
                  exerciseSlug,
                  load: defaultLoad,
                  reps: defaultReps,
                  setIndex: exerciseSets.length + 1,
                });
              }}
              onAddParsedSets={(parsedSets) => {
                parsedSets.forEach((ps, idx) => {
                  const exerciseSets = (activeSessionData.sets ?? []).filter(
                    (s) => s.exercise === ps.exerciseSlug,
                  );
                  addSetMutation.mutate({
                    exerciseSlug: ps.exerciseSlug,
                    load: ps.load,
                    reps: ps.reps,
                    rir: ps.rir ?? 2,
                    isWarmup: ps.isWarmup ?? false,
                    setIndex: exerciseSets.length + 1 + idx,
                  });
                });
              }}
              onUpdateSet={(clientId, updated) => {
                const target = activeSessionData.sets.find((s) => s.clientId === clientId);
                if (target?._id) {
                  updateSetMutation.mutate({ setId: target._id, updated });
                }
              }}
              onDeleteSet={(clientId) => {
                const target = activeSessionData.sets.find((s) => s.clientId === clientId);
                if (target?._id) {
                  deleteSetMutation.mutate(target._id);
                }
              }}
              onFinishSession={(fatigue, notes) =>
                finishSessionMutation.mutate({ fatigue, notes })
              }
              onBackToToday={() => setView('today')}
              onTriggerTimer={(sec) => setRestSeconds(sec)}
            />
          </React.Suspense>
        )
      )}

      {/* Docked Floating Rest Timer */}
      {restSeconds !== null && (
        <RestTimer seconds={restSeconds} onDismiss={() => setRestSeconds(null)} />
      )}

      {/* Bottom Tab Bar */}
      <TabBar
        activeTab={
          view === 'session'
            ? 'training'
            : mainTab === 'volume'
            ? 'more'
            : mainTab === 'progress'
            ? 'progress'
            : mainTab === 'daily'
            ? 'daily'
            : 'today'
        }
        onSelectTab={(tab) => {
          if (tab === 'today') {
            setView('today');
            setMainTab('training');
          } else if (tab === 'training') {
            if (activeSessionId) {
              setView('session');
              setMainTab('training');
            } else {
              setView('today');
              setMainTab('training');
            }
          } else if (tab === 'progress') {
            setView('today');
            setMainTab('progress');
          } else if (tab === 'daily') {
            setView('today');
            setMainTab('daily');
          } else if (tab === 'more') {
            setView('today');
            setMainTab('volume');
          }
        }}
        hasActiveSession={Boolean(activeSessionId && !activeSessionData?.finishedAt)}
      />
    </main>
  );
}
