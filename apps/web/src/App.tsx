import React, { useState, useEffect, useMemo } from 'react';
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  useMutation,
  useQueryClient,
  useInfiniteQuery,
} from '@tanstack/react-query';
import {
  getTodayDateIST,
  getDayKeyFromDate,
  type PlanDayKey,
  type ISession,
  type ISetLog,
  type IDailyLog,
  type ProgressionSuggestion,
  type IMeasurement,
  checkPainSkipWarnings,
  type PainWarning,
  type PainLogItem,
} from '@fitness-app/shared';
import { api, ApiError } from './api/client.ts';
import { TodayView } from './components/TodayView.tsx';
import { RestTimer } from './components/RestTimer.tsx';
import { SyncStatusBadge } from './components/SyncStatusBadge.tsx';
import { TabBar, CardSkeleton, UndoSnackbar, ConfirmDialog } from './components/ui/index.ts';
import { type SkipConfirmData } from './components/SkipBottomSheet.tsx';
import { CATALOG_EXERCISES } from './constants/exercises.ts';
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
const HistoryView = React.lazy(() =>
  import('./components/HistoryView.tsx').then((m) => ({ default: m.HistoryView })),
);
const SessionDetailView = React.lazy(() =>
  import('./components/SessionDetailView.tsx').then((m) => ({ default: m.SessionDetailView })),
);
const AddPastSessionModal = React.lazy(() =>
  import('./components/AddPastSessionModal.tsx').then((m) => ({ default: m.AddPastSessionModal })),
);
const RecycleBinView = React.lazy(() =>
  import('./components/RecycleBinView.tsx').then((m) => ({ default: m.RecycleBinView })),
);
const CoachChatView = React.lazy(() =>
  import('./components/CoachChatView.tsx').then((m) => ({ default: m.CoachChatView })),
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      networkMode: 'always',
      staleTime: 5 * 60 * 1000, // 5 minutes cache — prevents aggressive background refetch loops
      refetchOnWindowFocus: false, // Don't trigger refetch loops when focusing browser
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

type ActiveSessionWithDetails = ISession & {
  sets: ISetLog[];
  lastSetsByExercise?: Record<string, { sessionDate: string | null; sets: ISetLog[] }>;
};

function MainApp() {
  const qc = useQueryClient();
  const [todayDate] = useState(() => getTodayDateIST());
  const [selectedKey, setSelectedKey] = useState<PlanDayKey>(() => getDayKeyFromDate(todayDate));
  const [mainTab, setMainTab] = useState<
    'training' | 'volume' | 'progress' | 'daily' | 'history' | 'coach'
  >('training');
  const [coachPrefill, setCoachPrefill] = useState<string | undefined>(undefined);

  const handleAskCoach = (question?: string) => {
    setCoachPrefill(question);
    setView('today');
    setMainTab('coach');
  };
  const [view, setView] = useState<'today' | 'session'>('today');
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [restSeconds, setRestSeconds] = useState<number | null>(() => {
    if (typeof window === 'undefined') return null;
    const storedEndsAt = localStorage.getItem('rest_timer_ends_at');
    if (storedEndsAt) {
      const endsAt = parseInt(storedEndsAt, 10);
      const remaining = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      return remaining > 0 ? remaining : 0;
    }
    return null;
  });

  // History state & filters
  const [historyPlanDay, setHistoryPlanDay] = useState<string>('');
  const [historyExercise, setHistoryExercise] = useState<string>('');
  const [historyDateRange, setHistoryDateRange] = useState<{ from?: string; to?: string }>({});
  const [selectedHistorySessionId, setSelectedHistorySessionId] = useState<string | null>(null);
  const [showAddPastSession, setShowAddPastSession] = useState(false);
  const [isViewingRecycleBin, setIsViewingRecycleBin] = useState(false);
  const [sessionToDeleteId, setSessionToDeleteId] = useState<string | null>(null);
  const [undoSessionId, setUndoSessionId] = useState<string | null>(null);
  const [restoringSessionId, setRestoringSessionId] = useState<string | null>(null);
  // UndoSnackbar for set deletes in history
  const [undoSetId, setUndoSetId] = useState<string | null>(null);
  // UndoSnackbar for skip actions
  const [undoSnackbarInfo, setUndoSnackbarInfo] = useState<{
    message: string;
    onUndo: () => void | Promise<void>;
  } | null>(null);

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
  const {
    data: planDays = [],
    isLoading: isPlanLoading,
    error: planError,
  } = useQuery({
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

  // Today's session matching selected day key
  const todaySessionForSelectedKey = todaySessions.find((s) => s.planDayKey === selectedKey);
  const isTodaySkipped = todaySessionForSelectedKey?.status === 'skipped';
  const todaySkipReason = todaySessionForSelectedKey?.skipReason;
  const todaySkipNote = todaySessionForSelectedKey?.skipNote;

  // Query recent 14 days of sessions to compute 14-day pain warnings
  const { data: recentSessionsForPain = [] } = useQuery({
    queryKey: ['recent-sessions-pain', todayDate],
    queryFn: async () => {
      const fromD = new Date(todayDate);
      fromD.setDate(fromD.getDate() - 14);
      return api.getSessions(fromD.toISOString().slice(0, 10), todayDate);
    },
    enabled: isAuthenticated,
    staleTime: 5 * 60 * 1000,
  });

  const painWarnings: PainWarning[] = useMemo(() => {
    const painLogs: PainLogItem[] = [];
    for (const s of recentSessionsForPain) {
      if (s.skipReason === 'injury_pain' || s.bodyArea) {
        painLogs.push({
          date: s.date,
          skipReason: s.skipReason,
          bodyArea: s.bodyArea,
          severity: s.severity,
        });
      }
    }
    return checkPainSkipWarnings(painLogs, todayDate);
  }, [recentSessionsForPain, todayDate]);

  useEffect(() => {
    if (ongoingTodaySession?._id && !activeSessionId && view === 'session') {
      setActiveSessionId(ongoingTodaySession._id);
    }
  }, [ongoingTodaySession, activeSessionId, view]);

  // Fetch active session with sets (stale-while-revalidate via IndexedDB)
  const { data: activeSessionData } = useQuery<ActiveSessionWithDetails>({
    queryKey: ['session', activeSessionId],
    queryFn: async () => {
      try {
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          const cached = await db.cachedSessions.get(activeSessionId!);
          if (cached) return cached as unknown as ActiveSessionWithDetails;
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
            sets: session.sets,
            lastSetsByExercise: session.lastSetsByExercise,
            updatedAt: new Date().toISOString(),
          });
        }
        return session;
      } catch {
        const cached = await db.cachedSessions.get(activeSessionId!);
        if (cached) return cached as unknown as ActiveSessionWithDetails;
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

  // Fetch weekly stats (trend band, projection, weekly rows, maintenance)
  const { data: weeklyStats = null } = useQuery({
    queryKey: ['insights', 'weekly-stats'],
    queryFn: () => api.getWeeklyStats(),
    enabled: isAuthenticated && mainTab === 'daily',
  });

  // Fetch weekly volume insights
  const { data: volumeSummary = null, isLoading: isVolumeLoading } = useQuery({
    queryKey: ['insights', 'volume', selectedVolumeWeek],
    queryFn: () => api.getVolumeInsights(selectedVolumeWeek),
    enabled: isAuthenticated && mainTab === 'volume',
  });

  // Fetch effort & balance insights (Batch C)
  const { data: effortAndBalance = null } = useQuery({
    queryKey: ['insights', 'effort-balance', selectedVolumeWeek],
    queryFn: () => api.getEffortAndBalance(selectedVolumeWeek),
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

  // Fetch per-exercise detail analytics (Batch B)
  const { data: exerciseDetail = null, isLoading: isDetailLoading } = useQuery({
    queryKey: ['insights', 'exercise-detail', selectedProgressLift],
    queryFn: () => api.getExerciseDetail(selectedProgressLift),
    enabled: isAuthenticated && mainTab === 'progress',
  });

  // Fetch training readiness (Batch D)
  const { data: readinessData = null } = useQuery({
    queryKey: ['insights', 'readiness'],
    queryFn: () => api.getReadiness(),
    enabled: isAuthenticated && (mainTab === 'training' || mainTab === 'daily'),
  });

  // Fetch PR timeline feed across exercises (Batch D)
  const { data: prTimelineData = null } = useQuery({
    queryKey: ['insights', 'pr-timeline'],
    queryFn: () => api.getPRTimeline(),
    enabled: isAuthenticated && mainTab === 'progress',
  });

  // Fetch weekly coaching review (Batch D)
  const { data: weeklyReview = null, isLoading: isReviewLoading } = useQuery({
    queryKey: ['insights', 'weekly-review', selectedDailyDate],
    queryFn: () => api.getWeeklyReview(selectedDailyDate),
    enabled: isAuthenticated && mainTab === 'daily',
  });

  // Fetch paginated workout history
  const {
    data: historyData,
    isLoading: isHistoryLoading,
    fetchNextPage: fetchNextHistoryPage,
    hasNextPage: hasNextHistoryPage,
    isFetchingNextPage: isFetchingNextHistoryPage,
  } = useInfiniteQuery({
    queryKey: [
      'history',
      historyPlanDay,
      historyExercise,
      historyDateRange.from,
      historyDateRange.to,
    ],
    queryFn: ({ pageParam }) =>
      api.getHistory({
        planDay: historyPlanDay || undefined,
        exercise: historyExercise || undefined,
        from: historyDateRange.from || undefined,
        to: historyDateRange.to || undefined,
        cursor: pageParam as string | undefined,
        limit: 20,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled: isAuthenticated && mainTab === 'history',
  });

  const historySessions = useMemo(() => {
    return historyData?.pages.flatMap((page) => page.sessions) ?? [];
  }, [historyData]);

  // Fetch individual session detail when inspected in history view
  const { data: historySessionDetail = null, isLoading: isHistoryDetailLoading } = useQuery({
    queryKey: ['session', selectedHistorySessionId],
    queryFn: () => api.getSession(selectedHistorySessionId!),
    enabled: isAuthenticated && Boolean(selectedHistorySessionId),
  });

  // Fetch soft-deleted sessions in recycle bin (30-day retention)
  const { data: recycleBinSessions = [], isLoading: isRecycleBinLoading } = useQuery({
    queryKey: ['recycle-bin'],
    queryFn: () => api.getRecycleBin(),
    enabled: isAuthenticated && mainTab === 'history',
  });

  // Available exercises derived from plan and catalog
  const availableExercises = useMemo(() => {
    const map = new Map<string, string>();
    map.set('incline-db-press', 'Incline DB Press');
    map.set('weighted-pull-up', 'Weighted Pull-Up');
    map.set('pull-up', 'Pull-up');
    map.set('pull-up-bw', 'Pull-Up (BW)');
    map.set('bulgarian-split-squat', 'Bulgarian Split Squat');
    map.set('lateral-raise', 'Lateral Raise');
    map.set('seated-db-shoulder-press', 'Seated DB Press');

    for (const day of planDays) {
      for (const item of day.items ?? []) {
        if (!map.has(item.exercise)) {
          const label = item.exercise
            .split('-')
            .map((w) => {
              const u = w.toUpperCase();
              if (u === 'DB' || u === 'BW' || u === 'RDL') return u;
              return w.charAt(0).toUpperCase() + w.slice(1);
            })
            .join(' ');
          map.set(item.exercise, label);
        }
      }
    }

    return Array.from(map.entries()).map(([slug, label]) => ({ slug, label }));
  }, [planDays]);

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
      const matchingOngoing = todaySessions.find((s) => !s.finishedAt && s.planDayKey === key);
      if (matchingOngoing) {
        return matchingOngoing;
      }

      // 2. If there's an ongoing session for today with a different key that has NO sets logged,
      // update its planDayKey to the newly requested key instead of locking the user to the old key
      const emptyOngoing = todaySessions.find((s) => !s.finishedAt && s.planDayKey !== key);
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
        isNew: true,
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
      const previous = qc.getQueryData<ISession & { sets: ISetLog[] }>([
        'session',
        activeSessionId,
      ]);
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
      const previous = qc.getQueryData<ISession & { sets: ISetLog[] }>([
        'session',
        activeSessionId,
      ]);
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

  // ─── Skip Mutations ────────────────────────────────────────────────────────

  const skipDayMutation = useMutation({
    mutationFn: async (data: SkipConfirmData) => {
      return api.skipDay({
        date: todayDate,
        planDayKey: selectedKey,
        skipReason: data.skipReason,
        skipNote: data.skipNote,
        bodyArea: data.bodyArea,
        severity: data.severity,
        shiftRestOfWeek: data.shiftRestOfWeek,
        multiDayEnd: data.multiDayEnd,
      });
    },
    onSuccess: (session) => {
      qc.invalidateQueries({ queryKey: ['sessions'] });
      qc.invalidateQueries({ queryKey: ['history'] });
      qc.invalidateQueries({ queryKey: ['insights'] });
      setUndoSnackbarInfo({
        message: 'Day marked as skipped',
        onUndo: async () => {
          if (session._id) {
            await api.updateSession(session._id, { status: 'planned' });
            qc.invalidateQueries({ queryKey: ['sessions'] });
            qc.invalidateQueries({ queryKey: ['history'] });
            qc.invalidateQueries({ queryKey: ['insights'] });
          }
        },
      });
    },
  });

  const undoSkipDayMutation = useMutation({
    mutationFn: async (sessionId: string) => {
      return api.updateSession(sessionId, { status: 'planned' });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['sessions'] });
      qc.invalidateQueries({ queryKey: ['history'] });
      qc.invalidateQueries({ queryKey: ['insights'] });
    },
  });

  const skipSessionMutation = useMutation({
    mutationFn: async (data: SkipConfirmData) => {
      if (!activeSessionId) throw new Error('No active session to skip');
      return api.skipSession(activeSessionId, {
        skipReason: data.skipReason,
        skipNote: data.skipNote,
        bodyArea: data.bodyArea,
        severity: data.severity,
        shiftRestOfWeek: data.shiftRestOfWeek,
        multiDayEnd: data.multiDayEnd,
      });
    },
    onSuccess: () => {
      const skippedId = activeSessionId;
      setView('today');
      setActiveSessionId(null);
      qc.invalidateQueries({ queryKey: ['sessions'] });
      qc.invalidateQueries({ queryKey: ['history'] });
      qc.invalidateQueries({ queryKey: ['insights'] });
      setUndoSnackbarInfo({
        message: 'Workout rest marked as skipped',
        onUndo: async () => {
          if (skippedId) {
            await api.updateSession(skippedId, { status: 'in_progress' });
            setActiveSessionId(skippedId);
            setView('session');
            qc.invalidateQueries({ queryKey: ['sessions'] });
            qc.invalidateQueries({ queryKey: ['history'] });
            qc.invalidateQueries({ queryKey: ['insights'] });
          }
        },
      });
    },
  });

  const skipExerciseMutation = useMutation({
    mutationFn: async ({
      sessionId,
      exerciseSlug,
      data,
    }: {
      sessionId: string;
      exerciseSlug: string;
      data: SkipConfirmData;
    }) => {
      return api.skipExercise(sessionId, exerciseSlug, {
        skipReason: data.skipReason,
        skipNote: data.skipNote,
        bodyArea: data.bodyArea,
        severity: data.severity,
      });
    },
    onSuccess: (_session, vars) => {
      qc.invalidateQueries({ queryKey: ['session', vars.sessionId] });
      qc.invalidateQueries({ queryKey: ['sessions'] });
      qc.invalidateQueries({ queryKey: ['insights'] });
    },
  });

  const unskipExerciseMutation = useMutation({
    mutationFn: async ({
      sessionId,
      exerciseSlug,
    }: {
      sessionId: string;
      exerciseSlug: string;
    }) => {
      return api.unskipExercise(sessionId, exerciseSlug);
    },
    onSuccess: (_session, vars) => {
      qc.invalidateQueries({ queryKey: ['session', vars.sessionId] });
      qc.invalidateQueries({ queryKey: ['sessions'] });
      qc.invalidateQueries({ queryKey: ['insights'] });
    },
  });

  const skipSetMutation = useMutation({
    mutationFn: async ({ setId, data }: { setId: string; data: SkipConfirmData }) => {
      return api.skipSet(setId, {
        skipReason: data.skipReason,
        skipNote: data.skipNote,
        bodyArea: data.bodyArea,
        severity: data.severity,
      });
    },
    onSuccess: () => {
      if (activeSessionId) {
        qc.invalidateQueries({ queryKey: ['session', activeSessionId] });
      }
      if (selectedHistorySessionId) {
        qc.invalidateQueries({ queryKey: ['session', selectedHistorySessionId] });
      }
      qc.invalidateQueries({ queryKey: ['insights'] });
    },
  });

  const unskipSetMutation = useMutation({
    mutationFn: async (setId: string) => {
      return api.unskipSet(setId);
    },
    onSuccess: () => {
      if (activeSessionId) {
        qc.invalidateQueries({ queryKey: ['session', activeSessionId] });
      }
      if (selectedHistorySessionId) {
        qc.invalidateQueries({ queryKey: ['session', selectedHistorySessionId] });
      }
      qc.invalidateQueries({ queryKey: ['insights'] });
    },
  });

  const undoSkipSessionMutation = useMutation({
    mutationFn: async (sessionId: string) => {
      return api.updateSession(sessionId, { status: 'completed' });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['sessions'] });
      qc.invalidateQueries({ queryKey: ['history'] });
      qc.invalidateQueries({ queryKey: ['insights'] });
      if (selectedHistorySessionId) {
        qc.invalidateQueries({ queryKey: ['session', selectedHistorySessionId] });
      }
    },
  });

  // ─── History CRUD mutations ───────────────────────────────────────────────

  // Create a past session
  const createPastSessionMutation = useMutation({
    mutationFn: async (data: {
      date: string;
      planDayKey: string;
      notes?: string;
      prefillFromPlan?: boolean;
    }) => {
      const clientId = `sess-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const updatedAt = new Date().toISOString();

      await enqueueOperation({
        opId: `session-${clientId}-${Date.now()}`,
        entity: 'session',
        action: 'upsert',
        clientId,
        updatedAt,
        isNew: true,
        payload: {
          date: data.date,
          planDayKey: data.planDayKey,
          notes: data.notes,
          clientId,
        },
      });

      const session = await api.createSession({
        date: data.date,
        planDayKey: data.planDayKey,
        notes: data.notes,
        clientId,
      });

      // Prefill sets from plan if requested
      if (data.prefillFromPlan && session._id) {
        const pd = planDays.find((p) => p.key === data.planDayKey);
        if (pd?.items) {
          for (const item of pd.items) {
            const numSets = item.sets ?? 3;
            for (let i = 1; i <= numSets; i++) {
              const setClientId = `client-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
              const setUpdatedAt = new Date().toISOString();
              try {
                await api.createSet(session._id, {
                  exercise: item.exercise,
                  setIndex: i,
                  load: 0,
                  loadUnit: 'perHand',
                  reps: item.repMin ?? 10,
                  rir: 2,
                  isWarmup: false,
                  clientId: setClientId,
                  updatedAt: setUpdatedAt,
                });
              } catch {
                await enqueueOperation({
                  opId: `set-${setClientId}-${Date.now()}`,
                  entity: 'set',
                  action: 'upsert',
                  clientId: setClientId,
                  updatedAt: setUpdatedAt,
                  payload: {
                    sessionId: session._id,
                    exercise: item.exercise,
                    setIndex: i,
                    load: 0,
                    loadUnit: 'perHand',
                    reps: item.repMin ?? 10,
                    rir: 2,
                    isWarmup: false,
                    clientId: setClientId,
                  },
                });
              }
            }
          }
        }
      }

      return session;
    },
    onSuccess: (session) => {
      setShowAddPastSession(false);
      qc.invalidateQueries({ queryKey: ['history'] });
      qc.invalidateQueries({ queryKey: ['insights'] });
      if (session._id) {
        qc.invalidateQueries({ queryKey: ['session', session._id] });
        setSelectedHistorySessionId(session._id);
      }
    },
  });

  // Update a history session (date, planDayKey, notes, fatigue)
  const updateHistorySessionMutation = useMutation({
    mutationFn: async ({
      sessionId,
      data,
    }: {
      sessionId: string;
      data: Parameters<typeof api.updateSession>[1];
    }) => {
      const updatedAt = new Date().toISOString();
      await enqueueOperation({
        opId: `session-${sessionId}-${Date.now()}`,
        entity: 'session',
        action: 'upsert',
        clientId: sessionId,
        updatedAt,
        payload: { ...data, updatedAt },
      });
      if (typeof navigator !== 'undefined' && navigator.onLine) {
        return api.updateSession(sessionId, data);
      }
      return null;
    },
    onMutate: async ({ sessionId, data }) => {
      await qc.cancelQueries({ queryKey: ['session', sessionId] });
      const previous = qc.getQueryData(['session', sessionId]);
      qc.setQueryData(['session', sessionId], (old: typeof previous) =>
        old ? { ...(old as object), ...data } : old,
      );
      return { previous, sessionId };
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) {
        qc.setQueryData(['session', context.sessionId], context.previous);
      }
    },
    onSettled: (_data, _err, vars) => {
      qc.invalidateQueries({ queryKey: ['session', vars.sessionId] });
      qc.invalidateQueries({ queryKey: ['history'] });
      qc.invalidateQueries({ queryKey: ['insights'] });
    },
  });

  // Add a set to a history session
  const historyAddSetMutation = useMutation({
    mutationFn: async ({
      sessionId,
      exerciseSlug,
    }: {
      sessionId: string;
      exerciseSlug: string;
    }) => {
      const clientId = `client-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const updatedAt = new Date().toISOString();
      await enqueueOperation({
        opId: `set-${clientId}-${Date.now()}`,
        entity: 'set',
        action: 'upsert',
        clientId,
        updatedAt,
        isNew: true,
        payload: {
          sessionId,
          exercise: exerciseSlug,
          setIndex: 1,
          load: 10,
          reps: 10,
          rir: 2,
          isWarmup: false,
          clientId,
        },
      });
      if (typeof navigator !== 'undefined' && navigator.onLine) {
        return api.createSet(sessionId, {
          exercise: exerciseSlug,
          setIndex: 1,
          load: 10,
          loadUnit: 'perHand' as const,
          reps: 10,
          rir: 2,
          isWarmup: false,
          clientId,
          updatedAt,
        });
      }
      return null;
    },
    onSettled: (_data, _err, vars) => {
      qc.invalidateQueries({ queryKey: ['session', vars.sessionId] });
      qc.invalidateQueries({ queryKey: ['history'] });
      qc.invalidateQueries({ queryKey: ['insights'] });
    },
  });

  // Update a set within a history session
  const historyUpdateSetMutation = useMutation({
    mutationFn: async ({
      setId,
      data,
    }: {
      setId: string;
      sessionId: string;
      data: Partial<ISetLog>;
    }) => {
      const updatedAt = new Date().toISOString();
      await enqueueOperation({
        opId: `set-${setId}-${Date.now()}`,
        entity: 'set',
        action: 'upsert',
        clientId: setId,
        updatedAt,
        payload: { ...data, updatedAt },
      });
      if (typeof navigator !== 'undefined' && navigator.onLine) {
        return api.updateSet(setId, data);
      }
      return null;
    },
    onMutate: async ({ setId, sessionId, data }) => {
      await qc.cancelQueries({ queryKey: ['session', sessionId] });
      const previous = qc.getQueryData(['session', sessionId]);
      qc.setQueryData(['session', sessionId], (old: typeof previous) => {
        if (!old) return old;
        const session = old as { sets?: ISetLog[] };
        return {
          ...session,
          sets: (session.sets ?? []).map((s: ISetLog) => (s._id === setId ? { ...s, ...data } : s)),
        };
      });
      return { previous, sessionId };
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) {
        qc.setQueryData(['session', context.sessionId], context.previous);
      }
    },
    onSettled: (_data, _err, vars) => {
      qc.invalidateQueries({ queryKey: ['session', vars.sessionId] });
      qc.invalidateQueries({ queryKey: ['history'] });
      qc.invalidateQueries({ queryKey: ['insights'] });
    },
  });

  // Soft-delete a set from a history session (with undo)
  const historyDeleteSetMutation = useMutation({
    mutationFn: async ({ setId }: { setId: string; sessionId: string }) => {
      const updatedAt = new Date().toISOString();
      await enqueueOperation({
        opId: `set-del-${setId}-${Date.now()}`,
        entity: 'set',
        action: 'delete',
        clientId: setId,
        updatedAt,
        payload: {},
      });
      if (typeof navigator !== 'undefined' && navigator.onLine) {
        return api.deleteSet(setId);
      }
      return null;
    },
    onMutate: async ({ setId, sessionId }) => {
      await qc.cancelQueries({ queryKey: ['session', sessionId] });
      const previous = qc.getQueryData(['session', sessionId]);
      qc.setQueryData(['session', sessionId], (old: typeof previous) => {
        if (!old) return old;
        const session = old as { sets?: ISetLog[] };
        return {
          ...session,
          sets: (session.sets ?? []).filter((s: ISetLog) => s._id !== setId),
        };
      });
      return { previous, sessionId };
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) {
        qc.setQueryData(['session', context.sessionId], context.previous);
      }
    },
    onSuccess: (_data, vars) => {
      setUndoSetId(vars.setId);
      qc.invalidateQueries({ queryKey: ['history'] });
      qc.invalidateQueries({ queryKey: ['insights'] });
    },
    onSettled: (_data, _err, vars) => {
      qc.invalidateQueries({ queryKey: ['session', vars.sessionId] });
    },
  });

  // Reorder sets in a history session
  const historyReorderSetsMutation = useMutation({
    mutationFn: ({
      sessionId,
      exerciseSlug,
      orderedSetIds,
    }: {
      sessionId: string;
      exerciseSlug: string;
      orderedSetIds: string[];
    }) => api.reorderSets(sessionId, exerciseSlug, orderedSetIds),
    onSettled: (_data, _err, vars) => {
      qc.invalidateQueries({ queryKey: ['session', vars.sessionId] });
    },
  });

  // Duplicate a history session
  const duplicateSessionMutation = useMutation({
    mutationFn: (sessionId: string) => api.duplicateSession(sessionId),
    onSuccess: (newSession) => {
      qc.invalidateQueries({ queryKey: ['history'] });
      if (newSession._id) {
        setSelectedHistorySessionId(newSession._id);
      }
    },
  });

  // Soft-delete a whole history session (with confirm & 30-day recycle bin)
  const deleteSessionMutation = useMutation({
    mutationFn: async (sessionId: string) => {
      const updatedAt = new Date().toISOString();
      await enqueueOperation({
        opId: `session-del-${sessionId}-${Date.now()}`,
        entity: 'session',
        action: 'delete',
        clientId: sessionId,
        updatedAt,
        payload: {},
      });
      if (typeof navigator !== 'undefined' && navigator.onLine) {
        return api.deleteSession(sessionId);
      }
      return { ok: true };
    },
    onSuccess: (_data, sessionId) => {
      setSessionToDeleteId(null);
      setSelectedHistorySessionId(null);
      setUndoSessionId(sessionId);
      qc.invalidateQueries({ queryKey: ['history'] });
      qc.invalidateQueries({ queryKey: ['recycle-bin'] });
      qc.invalidateQueries({ queryKey: ['insights'] });
    },
  });

  // Restore a soft-deleted session from recycle bin
  const restoreSessionMutation = useMutation({
    mutationFn: async (sessionId: string) => {
      setRestoringSessionId(sessionId);
      const updatedAt = new Date().toISOString();
      await enqueueOperation({
        opId: `session-restore-${sessionId}-${Date.now()}`,
        entity: 'session',
        action: 'upsert',
        clientId: sessionId,
        updatedAt,
        payload: { deletedAt: null },
      });
      if (typeof navigator !== 'undefined' && navigator.onLine) {
        return api.restoreSession(sessionId);
      }
      return null;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['history'] });
      qc.invalidateQueries({ queryKey: ['recycle-bin'] });
      qc.invalidateQueries({ queryKey: ['insights'] });
    },
    onSettled: () => {
      setRestoringSessionId(null);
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
        qc.invalidateQueries({ queryKey: ['insights', 'weekly-stats'] });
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
      <main className="min-h-screen bg-background flex flex-col items-center justify-center p-6 text-primary">
        <div className="w-full max-w-xs flex flex-col gap-6 bg-surface border border-border p-6 rounded-lg text-center">
          <div className="flex flex-col items-center gap-1">
            <span className="text-4xl" role="img" aria-label="flexed biceps">
              💪
            </span>
            <h1 className="text-xl font-bold text-primary mt-2">Personal Fitness Tracker</h1>
            <p className="text-xs text-muted">Enter your passcode to unlock your log.</p>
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
              className="w-full text-center tracking-widest text-lg font-mono font-bold bg-surface-raised border border-border rounded-md py-3 px-4 text-primary focus:outline-none focus:border-primary"
            />

            {authError && <p className="text-xs text-danger font-medium">{authError}</p>}

            <button
              type="submit"
              disabled={loginMutation.isPending}
              className="w-full min-h-[48px] py-3 bg-primary text-on-primary font-semibold rounded-md transition-colors flex items-center justify-center"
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
    <main className="min-h-screen bg-background text-primary px-3 sm:px-4 py-3 sm:py-5 pb-28 max-w-full overflow-x-hidden">
      {/* Top App Header & Branding */}
      <div className="max-w-xl mx-auto mb-4 flex items-center justify-between border-b border-border pb-3">
        <div className="flex items-center gap-2">
          <span role="img" aria-label="flexed biceps" className="flex items-center">
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="text-primary"
            >
              <path d="M6 4v16M18 4v16M3 8h3m12 0h3M3 16h3m12 0h3M6 8h12M6 16h12" />
            </svg>
          </span>
          <span className="font-bold tracking-widest text-xs text-primary uppercase font-mono">
            FITTRACK
          </span>
        </div>
        <div className="flex items-center gap-3">
          <SyncStatusBadge />
          {view === 'session' && (
            <span className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold px-2.5 py-1 rounded-full bg-surface-raised border border-border text-primary">
              <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />
              Live
            </span>
          )}
        </div>
      </div>

      {/* PWA Install Prompt */}
      {canInstall && (
        <div className="max-w-xl mx-auto mb-4 flex items-center justify-between bg-surface-raised border border-border rounded-lg px-4 py-3 gap-3">
          <div className="flex items-center gap-2.5 flex-1 min-w-0">
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              className="text-muted shrink-0"
            >
              <rect x="5" y="2" width="14" height="20" rx="2" ry="2" />
              <line x1="12" y1="18" x2="12.01" y2="18" />
            </svg>
            <p className="text-xs text-primary font-medium leading-snug">
              Install FitTrack as an app for offline access
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => void install()}
              className="text-xs font-semibold text-on-primary bg-primary hover:opacity-90 px-3 py-1.5 rounded-md transition min-h-[44px]"
            >
              Install
            </button>
            <button
              onClick={dismiss}
              aria-label="Dismiss install prompt"
              className="text-muted hover:text-primary text-base p-1 min-h-[44px] min-w-[44px] flex items-center justify-center"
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
        <React.Suspense
          fallback={
            <div className="max-w-xl mx-auto space-y-4 pt-4">
              <CardSkeleton className="h-48" />
              <CardSkeleton className="h-64" />
            </div>
          }
        >
          <VolumeView
            summary={volumeSummary}
            selectedWeek={selectedVolumeWeek}
            onPrevWeek={handlePrevVolumeWeek}
            onNextWeek={handleNextVolumeWeek}
            onCurrentWeek={handleCurrentVolumeWeek}
            isLoading={isVolumeLoading}
            effortAndBalance={effortAndBalance}
            onNavigateToCoach={handleAskCoach}
          />
        </React.Suspense>
      ) : mainTab === 'progress' ? (
        <React.Suspense
          fallback={
            <div className="max-w-xl mx-auto space-y-4 pt-4">
              <CardSkeleton className="h-48" />
              <CardSkeleton className="h-64" />
            </div>
          }
        >
          <ProgressView
            deload={deloadRecommendation}
            liftProgress={liftProgress}
            selectedExercise={selectedProgressLift}
            onSelectExercise={setSelectedProgressLift}
            isLoading={isLiftLoading}
            exerciseDetail={exerciseDetail}
            isDetailLoading={isDetailLoading}
            prTimelineEvents={prTimelineData?.events ?? []}
            availableExercises={availableExercises}
            onAskCoach={handleAskCoach}
          />
        </React.Suspense>
      ) : mainTab === 'history' ? (
        <React.Suspense
          fallback={
            <div className="max-w-xl mx-auto space-y-4 pt-4">
              <CardSkeleton className="h-48" />
              <CardSkeleton className="h-64" />
            </div>
          }
        >
          {isViewingRecycleBin ? (
            <RecycleBinView
              items={recycleBinSessions}
              planDays={planDays}
              isLoading={isRecycleBinLoading}
              isRestoring={restoreSessionMutation.isPending}
              restoringId={restoringSessionId}
              onRestore={(id) => restoreSessionMutation.mutate(id)}
              onBack={() => setIsViewingRecycleBin(false)}
            />
          ) : selectedHistorySessionId ? (
            <SessionDetailView
              session={historySessionDetail}
              planDays={planDays}
              exercises={availableExercises.map((ex) => ({
                slug: ex.slug,
                name: ex.label,
              }))}
              isLoading={isHistoryDetailLoading}
              onBack={() => setSelectedHistorySessionId(null)}
              onDuplicate={(id) => duplicateSessionMutation.mutate(id)}
              onDelete={(id) => setSessionToDeleteId(id)}
              onUpdateSession={(sessionId, data) =>
                updateHistorySessionMutation.mutate({ sessionId, data })
              }
              onAddSet={(exerciseSlug) => {
                if (selectedHistorySessionId) {
                  historyAddSetMutation.mutate({
                    sessionId: selectedHistorySessionId,
                    exerciseSlug,
                  });
                }
              }}
              onUpdateSet={(setId, data) => {
                if (selectedHistorySessionId) {
                  historyUpdateSetMutation.mutate({
                    setId,
                    sessionId: selectedHistorySessionId,
                    data,
                  });
                }
              }}
              onDeleteSet={(setId) => {
                if (selectedHistorySessionId) {
                  historyDeleteSetMutation.mutate({ setId, sessionId: selectedHistorySessionId });
                }
              }}
              onReorderSets={(exerciseSlug, orderedSetIds) => {
                if (selectedHistorySessionId) {
                  historyReorderSetsMutation.mutate({
                    sessionId: selectedHistorySessionId,
                    exerciseSlug,
                    orderedSetIds,
                  });
                }
              }}
              onAddExercise={(exerciseSlug) => {
                if (selectedHistorySessionId) {
                  historyAddSetMutation.mutate({
                    sessionId: selectedHistorySessionId,
                    exerciseSlug,
                  });
                }
              }}
              onUndoSkipSession={(id) => undoSkipSessionMutation.mutate(id)}
              onSkipExercise={(exerciseSlug, data) => {
                if (selectedHistorySessionId) {
                  skipExerciseMutation.mutate({
                    sessionId: selectedHistorySessionId,
                    exerciseSlug,
                    data,
                  });
                }
              }}
              onUnskipExercise={(exerciseSlug) => {
                if (selectedHistorySessionId) {
                  unskipExerciseMutation.mutate({
                    sessionId: selectedHistorySessionId,
                    exerciseSlug,
                  });
                }
              }}
              onSkipSet={(setId, data) => skipSetMutation.mutate({ setId, data })}
              onUnskipSet={(setId) => unskipSetMutation.mutate(setId)}
            />
          ) : (
            <HistoryView
              sessions={historySessions}
              planDays={planDays}
              exercises={availableExercises.map((ex) => ({
                slug: ex.slug,
                name: ex.label,
              }))}
              isLoading={isHistoryLoading}
              hasNextPage={hasNextHistoryPage}
              isFetchingNextPage={isFetchingNextHistoryPage}
              onFetchNextPage={fetchNextHistoryPage}
              selectedPlanDay={historyPlanDay}
              onSelectPlanDay={setHistoryPlanDay}
              selectedExercise={historyExercise}
              onSelectExercise={setHistoryExercise}
              dateRange={historyDateRange}
              onChangeDateRange={setHistoryDateRange}
              onSelectSession={(sessionId) => setSelectedHistorySessionId(sessionId)}
              onAddPastSession={() => setShowAddPastSession(true)}
              onOpenRecycleBin={() => setIsViewingRecycleBin(true)}
              recycleBinCount={recycleBinSessions.length}
              onUndoSkipSession={(id) => undoSkipSessionMutation.mutate(id)}
            />
          )}

          {/* Add Past Session Modal */}
          {showAddPastSession && (
            <AddPastSessionModal
              isOpen={showAddPastSession}
              onClose={() => setShowAddPastSession(false)}
              planDays={planDays}
              existingSessionDates={historySessions.map((s) => s.date).filter(Boolean) as string[]}
              onSubmit={async (data) => {
                await createPastSessionMutation.mutateAsync(data);
              }}
              isSubmitting={createPastSessionMutation.isPending}
            />
          )}

          {/* Confirm Delete Session Dialog */}
          <ConfirmDialog
            isOpen={Boolean(sessionToDeleteId)}
            title="Delete Workout Session"
            message="This workout will be moved to the Recycle Bin and can be restored within 30 days."
            confirmLabel="Delete Workout"
            cancelLabel="Cancel"
            isLoading={deleteSessionMutation.isPending}
            onConfirm={() => {
              if (sessionToDeleteId) {
                deleteSessionMutation.mutate(sessionToDeleteId);
              }
            }}
            onCancel={() => setSessionToDeleteId(null)}
          />

          {/* Undo Snackbar for whole session delete */}
          {undoSessionId && (
            <UndoSnackbar
              message="Workout moved to Recycle Bin"
              onUndo={async () => {
                const id = undoSessionId;
                setUndoSessionId(null);
                await restoreSessionMutation.mutateAsync(id);
              }}
              onDismiss={() => setUndoSessionId(null)}
            />
          )}

          {/* Undo Snackbar for set deletes */}
          {undoSetId && (
            <UndoSnackbar
              message="Set deleted"
              onUndo={async () => {
                await api.restoreSet(undoSetId);
                setUndoSetId(null);
                if (selectedHistorySessionId) {
                  qc.invalidateQueries({ queryKey: ['session', selectedHistorySessionId] });
                  qc.invalidateQueries({ queryKey: ['insights'] });
                }
              }}
              onDismiss={() => setUndoSetId(null)}
            />
          )}
        </React.Suspense>
      ) : mainTab === 'daily' ? (
        <React.Suspense
          fallback={
            <div className="max-w-xl mx-auto space-y-4 pt-4">
              <CardSkeleton className="h-48" />
              <CardSkeleton className="h-64" />
            </div>
          }
        >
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
            trendBand={weeklyStats?.trendBand}
            projection4={weeklyStats?.projection4}
            weeklyRows={weeklyStats?.rows}
            maintenance={weeklyStats?.maintenance}
            weeklyReview={weeklyReview}
            isReviewLoading={isReviewLoading}
            onAskCoach={handleAskCoach}
          />
        </React.Suspense>
      ) : mainTab === 'coach' ? (
        <React.Suspense
          fallback={
            <div className="max-w-xl mx-auto space-y-4 pt-4">
              <CardSkeleton className="h-48" />
              <CardSkeleton className="h-64" />
            </div>
          }
        >
          <CoachChatView
            initialPrompt={coachPrefill}
            onClearInitialPrompt={() => setCoachPrefill(undefined)}
          />
        </React.Suspense>
      ) : view === 'today' ? (
        <div className="animate-fade-in w-full">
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
            readiness={readinessData?.readiness ?? null}
            isSkipped={isTodaySkipped}
            skipReason={todaySkipReason}
            skipNote={todaySkipNote}
            onSkipDay={(data) => skipDayMutation.mutate(data)}
            onUndoSkipDay={() =>
              todaySessionForSelectedKey?._id &&
              undoSkipDayMutation.mutate(todaySessionForSelectedKey._id)
            }
            painWarnings={painWarnings}
          />
        </div>
      ) : (
        currentPlanDay &&
        activeSessionData && (
          <React.Suspense
            fallback={
              <div className="max-w-xl mx-auto space-y-4 pt-4">
                <CardSkeleton className="h-48" />
                <CardSkeleton className="h-64" />
              </div>
            }
          >
            <div className="animate-fade-in w-full">
              <SessionLogger
                session={activeSessionData}
                planDay={currentPlanDay}
                sets={activeSessionData.sets}
                lastSetsByExercise={activeSessionData.lastSetsByExercise ?? {}}
                onAddSet={(exerciseSlug) => {
                  const exerciseSets = activeSessionData.sets.filter(
                    (s) => s.exercise === exerciseSlug,
                  );
                  const lastSet = exerciseSets[exerciseSets.length - 1];
                  const progression = qc.getQueryData<ProgressionSuggestion>([
                    'progression',
                    exerciseSlug,
                  ]);
                  const priorWorkingSet = activeSessionData.lastSetsByExercise?.[
                    exerciseSlug
                  ]?.sets?.find((s: ISetLog) => !s.isWarmup);
                  const defaultLoad =
                    lastSet?.load ?? progression?.suggestedLoad ?? priorWorkingSet?.load ?? 10;
                  const defaultReps =
                    lastSet?.reps ?? progression?.suggestedRepsMin ?? priorWorkingSet?.reps ?? 12;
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
                onSkipRestOfSession={(data) => skipSessionMutation.mutate(data)}
                onSkipExercise={(exerciseSlug, data) => {
                  if (activeSessionId) {
                    skipExerciseMutation.mutate({ sessionId: activeSessionId, exerciseSlug, data });
                  }
                }}
                onUnskipExercise={(exerciseSlug) => {
                  if (activeSessionId) {
                    unskipExerciseMutation.mutate({ sessionId: activeSessionId, exerciseSlug });
                  }
                }}
                onSkipSet={(clientId, data) => {
                  const s = activeSessionData.sets.find((x) => x.clientId === clientId);
                  if (s?._id) {
                    skipSetMutation.mutate({ setId: s._id, data });
                  }
                }}
                onUnskipSet={(clientId) => {
                  const s = activeSessionData.sets.find((x) => x.clientId === clientId);
                  if (s?._id) {
                    unskipSetMutation.mutate(s._id);
                  }
                }}
                allExercises={CATALOG_EXERCISES}
              />
            </div>
          </React.Suspense>
        )
      )}

      {/* Docked Floating Rest Timer */}
      {restSeconds !== null && (
        <RestTimer seconds={restSeconds} onDismiss={() => setRestSeconds(null)} />
      )}

      {/* Undo Snackbar for Skip Actions */}
      {undoSnackbarInfo && (
        <UndoSnackbar
          message={undoSnackbarInfo.message}
          onUndo={async () => {
            await undoSnackbarInfo.onUndo();
            setUndoSnackbarInfo(null);
          }}
          onDismiss={() => setUndoSnackbarInfo(null)}
        />
      )}

      {/* Bottom Tab Bar */}
      <TabBar
        activeTab={
          view === 'session'
            ? 'training'
            : mainTab === 'coach'
              ? 'coach'
              : mainTab === 'history'
                ? 'history'
                : mainTab === 'volume'
                  ? 'more'
                  : mainTab === 'progress'
                    ? 'progress'
                    : mainTab === 'daily'
                      ? 'daily'
                      : 'today'
        }
        onSelectTab={(tab) => {
          if (tab !== 'history') {
            setIsViewingRecycleBin(false);
          }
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
          } else if (tab === 'history') {
            setView('today');
            setMainTab('history');
          } else if (tab === 'progress') {
            setView('today');
            setMainTab('progress');
          } else if (tab === 'daily') {
            setView('today');
            setMainTab('daily');
          } else if (tab === 'coach') {
            setView('today');
            setMainTab('coach');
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
