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
  validLogDate,
  performedPlan,
  mappingKey,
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
import { nextSetIndex, summaryLabel, workoutSummary } from './workoutSummary.ts';
import { useWorkoutRecords } from './workoutRecords.ts';
import { useEquipment } from './db/equipment.ts';
import { EquipmentPanel } from './components/EquipmentPanel.tsx';
import { RecordList } from './components/RecordList.tsx';
import { BlockPanel, blockKey } from './components/BlockPanel.tsx';
import {
  phase,
  formatDisplayDate,
  type Options,
  type IPlanDay,
  hybridDays,
  hybridTraining,
  scheduledDays,
  plannedTrainingWeek,
  exerciseName,
  trainingWeek,
  totalLoad,
  timed,
  bodyweight,
} from '@fitness-app/shared';
import { ExportSection } from './components/ExportSection.tsx';
import { TodayView } from './components/TodayView.tsx';
import { RestTimer, readRestTimer, startRestTimer } from './components/RestTimer.tsx';
import { SyncStatusBadge } from './components/SyncStatusBadge.tsx';
import { TabBar, CardSkeleton, UndoSnackbar, ConfirmDialog } from './components/ui/index.ts';
import { type SkipConfirmData } from './components/SkipBottomSheet.tsx';
import { CATALOG_EXERCISES } from './constants/exercises.ts';
import { db } from './db/index.ts';
import { liveQuery } from 'dexie';
import { startSyncManager } from './db/syncManager.ts';
import { newSet, operation, recordId, refreshAfterSync, write } from './db/queuedWrites.ts';
import { fetchWorkoutList, fetchDailyLog, fetchSession } from './db/syncCache.ts';
import { usePWAInstall } from './hooks/usePWAInstall.ts';

function ViewUnavailable() {
  return (
    <div role="alert" className="max-w-xl mx-auto p-4 text-center">
      <p>Couldn’t load this screen. Check your connection and reload FitTrack.</p>
      <button className="min-h-11 px-3 underline" onClick={() => window.location.reload()}>
        Reload FitTrack
      </button>
    </div>
  );
}

// An older tab can request a retired chunk. Keep navigation usable and let the
// user choose when to reload so an active workout isn't interrupted.
function lazyView<P extends object>(load: () => Promise<React.FC<P>>) {
  return React.lazy<React.FC<P>>(async () => ({
    default: await load().catch(() => ViewUnavailable),
  }));
}

const SessionLogger = lazyView(
  async () => (await import('./components/SessionLogger.tsx')).SessionLogger,
);
const VolumeView = lazyView(
  async () => (await import('./components/VolumeView.tsx')).ActivityVolume,
);
const BlockReportView = lazyView(
  async () => (await import('./components/BlockReportView.tsx')).BlockReportView,
);
const ActivityCalendar = lazyView(
  async () => (await import('./components/ActivityCalendar.tsx')).ActivityCalendar,
);
const CachedDay = lazyView(
  async () => (await import('./components/ActivityCalendar.tsx')).CachedDay,
);
const ProgressView = lazyView(
  async () => (await import('./components/ProgressView.tsx')).ProgressView,
);
const DailyView = lazyView(async () => (await import('./components/DailyView.tsx')).DailyView);
const HistoryView = lazyView(
  async () => (await import('./components/HistoryView.tsx')).HistoryView,
);
const SessionDetailView = lazyView(
  async () => (await import('./components/SessionDetailView.tsx')).SessionDetailView,
);
const AddPastSessionModal = lazyView(
  async () => (await import('./components/AddPastSessionModal.tsx')).AddPastSessionModal,
);
const RecycleBinView = lazyView(
  async () => (await import('./components/RecycleBinView.tsx')).RecycleBinView,
);
const CoachChatView = lazyView(
  async () => (await import('./components/CoachChatView.tsx')).CoachChatView,
);

function active(s: ISession) {
  return (
    !s.deletedAt &&
    !s.finishedAt &&
    (!s.startedAt || s.date === getTodayDateIST(new Date(s.startedAt))) &&
    (s.status === 'in_progress' || (!s.status && !!s.startedAt))
  );
}

// Measurements are online-only. Keep a failed submission in this tab for a manual retry.
function measurementDraft(date: string): IMeasurement | undefined {
  try {
    const saved = sessionStorage.getItem('measurement-draft:' + date);
    if (saved) {
      const draft = JSON.parse(saved) as IMeasurement;
      if (draft.date === date) return draft;
    }
  } catch {
    // Tab storage may be unavailable.
  }
}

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
  lastSetsByExercise?: Record<string, import('@fitness-app/shared').PriorWork>;
};

function MainApp() {
  const qc = useQueryClient();
  useEffect(() => refreshAfterSync(qc), [qc]);
  const [todayDate, setToday] = useState(() => getTodayDateIST());
  useEffect(() => {
    const tick = () => setToday(getTodayDateIST());
    const timer = setInterval(tick, 30000);
    window.addEventListener('focus', tick);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', tick);
    };
  }, []);
  const [manualKey, setSelectedKey] = useState<PlanDayKey>();
  const [mainTab, setMainTab] = useState<
    'training' | 'volume' | 'progress' | 'daily' | 'history' | 'coach' | 'more' | 'report'
  >('training');
  const [reportOrigin, setReportOrigin] = useState<'more' | 'training'>('more');
  const reviewBlock = () => {
    setReportOrigin(mainTab === 'training' ? 'training' : 'more');
    setMainTab('report');
  };
  const [progressSection, setProgressSection] = useState('Strength');
  const [coachPrefill, setCoachPrefill] = useState<string | undefined>(undefined);

  const handleAskCoach = (question?: string) => {
    setCoachPrefill(question);
    setView('today');
    setMainTab('coach');
  };
  const [view, setView] = useState<'today' | 'session'>('today');
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [restSlot, setRestSlot] = useState<HTMLDivElement | null>(null);
  const [rest, setRest] = useState<{
    seconds: number;
    run: number;
    context?: { sessionId: string; exercise: string };
  } | null>(() => {
    const saved = readRestTimer();
    if (!saved) return null;
    return {
      seconds: Math.max(0, Math.ceil((saved.pausedMs ?? saved.deadline - Date.now()) / 1000)),
      run: 0,
    };
  });

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [mainTab, view]);

  // History state & filters
  const [historyPlanDay, setHistoryPlanDay] = useState<string>('');
  const [historyExercise, setHistoryExercise] = useState<string>('');
  const [historyDateRange, setHistoryDateRange] = useState<{ from?: string; to?: string }>({});
  const [selectedHistorySessionId, setSelectedHistorySessionId] = useState<string | null>(null);
  const [heldWorkouts, setHeldWorkouts] = useState<string[]>([]);
  useEffect(() => {
    const sub = liveQuery(() =>
      db.syncQueue
        .filter((row) => row.entity === 'replacement' && row.status === 'failed')
        .toArray(),
    ).subscribe((rows) => setHeldWorkouts(rows.map((r) => r.clientId)));
    return () => sub.unsubscribe();
  }, []);
  const [showAddPastSession, setShowAddPastSession] = useState(false);
  const [isViewingRecycleBin, setIsViewingRecycleBin] = useState(false);
  const [sessionToDeleteId, setSessionToDeleteId] = useState<string | null>(null);
  const [undoSession, setUndoSession] = useState<{ id: string; pending: boolean } | null>(null);
  const [lastFinishRecap, setLastFinishRecap] = useState<{
    sessionId: string;
    planDayKey: string;
    name: string;
    summary: string;
    durationMin?: number;
    records?: string[];
  } | null>(null);
  function clearSavedRecords() {
    // History edits may also change the prior sets displayed when resuming.
    if (activeSessionId && view !== 'session')
      void qc.invalidateQueries({ queryKey: ['session', activeSessionId] });
    setLastFinishRecap((recap) =>
      recap?.records?.length ? { ...recap, records: undefined } : recap,
    );
  }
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
  const [dailySyncState, setDailySyncState] = useState<'pending' | 'failed'>();
  useEffect(() => {
    let hadFailure = false;
    const subscription = liveQuery(() =>
      db.syncQueue
        .where('clientId')
        .equals('daily-' + selectedDailyDate)
        .toArray(),
    ).subscribe((rows) => {
      const daily = rows.filter((row) => row.entity === 'daily');
      const failed = daily.some((row) => row.status === 'failed');
      if (hadFailure && !failed)
        void qc.invalidateQueries({ queryKey: ['daily', selectedDailyDate] });
      hadFailure = failed;
      setDailySyncState(failed ? 'failed' : daily.length ? 'pending' : undefined);
    });
    return () => subscription.unsubscribe();
  }, [selectedDailyDate, qc]);

  // Weekly volume state
  const [selectedVolumeWeek, setSelectedVolumeWeek] = useState<string>(() => todayDate);
  const priorDay = React.useRef(todayDate);
  useEffect(() => {
    if (priorDay.current === todayDate) return;
    const prior = priorDay.current;
    priorDay.current = todayDate;
    setSelectedKey(undefined);
    setSelectedVolumeWeek((d) => (d === prior ? todayDate : d));
    if (mainTab !== 'daily') setSelectedDailyDate((d) => (d === prior ? todayDate : d));
    void qc.invalidateQueries();
  }, [todayDate, mainTab, qc]);

  // Progress lift state
  const [selectedProgressLift, setSelectedProgressLift] = useState<string>('incline-db-press');

  // Auth state
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(true);
  const equipment = useEquipment(isAuthenticated);
  const inventory = equipment.local?.settings;
  const profile = inventory?.active ? (inventory[inventory.active] ?? undefined) : undefined;
  useEffect(() => {
    if (isAuthenticated) return startSyncManager();
  }, [isAuthenticated]);
  const [passcode, setPasscode] = useState('');
  const [authError, setAuthError] = useState('');

  const { canInstall, install, dismiss } = usePWAInstall();

  // Fetch plan
  const {
    data: originalDays = [],
    isLoading: isPlanLoading,
    error: planError,
    refetch: refetchPlan,
  } = useQuery({
    queryKey: ['plan'],
    queryFn: async () => {
      if (!navigator.onLine)
        return JSON.parse(localStorage.getItem('workoutPlan') ?? '[]') as Awaited<
          ReturnType<typeof api.getPlan>
        >;
      const days = await api.getPlan();
      try {
        localStorage.setItem('workoutPlan', JSON.stringify(days));
      } catch {
        /* Online logging stays available. */
      }
      return days;
    },
    staleTime: 0,
    refetchOnReconnect: true,
  });

  const blockQuery = useQuery({
    queryKey: blockKey,
    queryFn: api.getBlock,
    refetchOnReconnect: true,
    enabled: isAuthenticated,
    retry: false,
    refetchOnWindowFocus: true,
    staleTime: 0,
  });
  const block =
    blockQuery.data?.start && Number.isFinite(Date.parse(blockQuery.data.start))
      ? blockQuery.data
      : null;
  const savedSchedule = useMemo(() => {
    if (block) return { start: block.start, bars: block.bars, pike: block.pike };
    if (!isAuthenticated || blockQuery.isSuccess) return null;
    try {
      return JSON.parse(localStorage.getItem('training-schedule') ?? 'null') as Pick<
        import('@fitness-app/shared').Block,
        'start' | 'bars' | 'pike'
      > | null;
    } catch {
      return null;
    }
  }, [block, blockQuery.isSuccess, isAuthenticated]);
  useEffect(() => {
    if (!blockQuery.isSuccess) return;
    try {
      if (savedSchedule) localStorage.setItem('training-schedule', JSON.stringify(savedSchedule));
      else localStorage.removeItem('training-schedule');
    } catch {
      /* Optional offline preview. */
    }
  }, [savedSchedule, blockQuery.isSuccess]);
  const schedule = savedSchedule ?? hybridTraining;
  const [options, setOptions] = useState<Options>({});
  const week = trainingWeek(schedule.start, todayDate);
  const easyKey = 'easy-' + schedule.start + '-' + week;
  const planDays = useMemo(
    () =>
      scheduledDays(schedule, todayDate, {
        ...options,
        easy: localStorage.getItem(easyKey) === 'yes',
      }) ?? originalDays,
    [schedule, options, todayDate, originalDays, easyKey],
  );
  const planFor = (date: string) => scheduledDays(schedule, date, options) ?? originalDays;
  // Handle 401 auth error
  useEffect(() => {
    if (planError instanceof ApiError && planError.status === 401) {
      setIsAuthenticated(false);
    }
  }, [planError]);

  // Fetch today's sessions to see if there's an ongoing one
  const {
    data: todaySessions = [],
    isLoading: loadingToday,
    isLoadingError: todayError,
    refetch: refetchToday,
  } = useQuery({
    queryKey: ['sessions', todayDate],
    queryFn: () => fetchWorkoutList(todayDate),
    staleTime: 0,
    refetchOnReconnect: true,
    enabled: isAuthenticated,
  });

  const ongoingTodaySession = todaySessions.find(active);

  // The sessions query also returns older unfinished workouts. Only today's
  // records can override the weekday, and a manual preview wins until rollover.
  const datedSessions = todaySessions.filter((s) => s.date === todayDate && !s.deletedAt);
  function scheduledSession(rows: ISession[]) {
    return (
      rows.find(active) ??
      rows.find((s) => s.status === 'planned') ??
      rows.find((s) => s.status === 'skipped')
    );
  }
  const scheduled = scheduledSession(datedSessions);
  const scheduledKey =
    planDays.find((day) => day.key === scheduled?.planDayKey)?.key ?? getDayKeyFromDate(todayDate);
  const selectedKey = manualKey ?? scheduledKey;
  const todaySessionForSelectedKey = scheduledSession(
    datedSessions.filter((s) => s.planDayKey === selectedKey),
  );
  const savedPlan = performedPlan(todaySessionForSelectedKey);
  const todayPlans = savedPlan
    ? planDays.map((day) => (day.key === savedPlan.key ? savedPlan : day))
    : planDays;
  const selectedPlan = todayPlans.find((d) => d.key === selectedKey);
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
  const {
    data: activeSessionData,
    isLoading: loadingSession,
    refetch: refetchSession,
  } = useQuery<ActiveSessionWithDetails | null>({
    queryKey: ['session', activeSessionId],
    queryFn: () => fetchSession(activeSessionId!),
    enabled: Boolean(activeSessionId && view === 'session'),
  });

  const currentPlanDay =
    performedPlan(activeSessionData) ??
    originalDays.find((d) => d.key === (activeSessionData?.planDayKey ?? selectedKey));
  const { records, onConfirmed, historyReady } = useWorkoutRecords(
    isAuthenticated &&
      view === 'session' &&
      activeSessionData &&
      (activeSessionData.status === 'in_progress' ||
        (!activeSessionData.status && activeSessionData.startedAt)) &&
      !activeSessionData.finishedAt &&
      !activeSessionData.deletedAt
      ? activeSessionData
      : null,
    currentPlanDay,
  );

  // Fetch daily log for selected date — falls back to IndexedDB if offline
  const {
    data: dailyLogs = [],
    isLoading: dailyLoading,
    isError: dailyError,
    refetch: retryDaily,
  } = useQuery({
    queryKey: ['daily', selectedDailyDate],
    staleTime: 0,
    queryFn: async () => {
      if (!navigator.onLine) {
        const cached = await db.cachedDailyLogs.get(selectedDailyDate);
        return cached ? [cached] : [];
      }
      return fetchDailyLog(selectedDailyDate);
    },
    enabled:
      isAuthenticated &&
      (mainTab === 'daily' || (mainTab === 'training' && selectedDailyDate === todayDate)),
  });

  const currentDailyLog = dailyLogs.find((l) => l.date === selectedDailyDate) ?? null;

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
    enabled: isAuthenticated && mainTab === 'progress' && progressSection === 'Strength',
  });

  // Fetch lift progress & PRs
  const { data: liftProgress = null, isLoading: isLiftLoading } = useQuery({
    queryKey: ['insights', 'lifts', selectedProgressLift],
    queryFn: () => api.getLiftInsights(selectedProgressLift),
    enabled: isAuthenticated && mainTab === 'progress' && progressSection === 'Strength',
  });

  // Fetch per-exercise detail analytics (Batch B)
  const { data: exerciseDetail = null, isLoading: isDetailLoading } = useQuery({
    queryKey: ['insights', 'exercise-detail', selectedProgressLift],
    queryFn: () => api.getExerciseDetail(selectedProgressLift),
    enabled: isAuthenticated && mainTab === 'progress' && progressSection === 'Strength',
  });

  // Fetch training readiness (Batch D)
  const { data: readinessData = null } = useQuery({
    queryKey: ['insights', 'readiness'],
    queryFn: () => api.getReadiness(),
    enabled: isAuthenticated && mainTab === 'training' && view === 'today',
  });

  // Fetch PR timeline feed across exercises (Batch D)
  const { data: prTimelineData = null } = useQuery({
    queryKey: ['insights', 'pr-timeline'],
    queryFn: () => api.getPRTimeline(),
    enabled:
      isAuthenticated &&
      (mainTab === 'history' ||
        (mainTab === 'progress' && (progressSection === 'PRs' || progressSection === 'Strength'))),
  });

  // Fetch paginated workout history
  const {
    data: historyData,
    isLoading: isHistoryLoading,
    isLoadingError: historyError,
    error: historyFailure,
    isFetchNextPageError: historyPageError,
    isFetching: fetchingHistory,
    refetch: refetchHistory,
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
        limit: 50,
      }),
    initialPageParam: undefined as string | undefined,
    refetchOnReconnect: true,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled:
      isAuthenticated &&
      mainTab === 'history' &&
      !(
        historyDateRange.from &&
        historyDateRange.to &&
        historyDateRange.from > historyDateRange.to
      ),
  });

  const historySessions = useMemo(() => {
    const records = new Set(
      prTimelineData?.events
        ?.filter((e) => !e.baseline && e.type !== 'first_recorded')
        .map((e) => e.sessionId),
    );
    return (
      historyData?.pages.flatMap((page) =>
        page.sessions.map((s) => ({ ...s, hasPR: !!s._id && records.has(s._id) })),
      ) ?? []
    );
  }, [historyData, prTimelineData]);

  // Fetch individual session detail when inspected in history view
  const { data: historySessionDetail = null, isLoading: isHistoryDetailLoading } = useQuery({
    queryKey: ['session', selectedHistorySessionId],
    queryFn: () => fetchSession(selectedHistorySessionId!),
    enabled: isAuthenticated && mainTab === 'history' && Boolean(selectedHistorySessionId),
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
    map.set('pull-up-bw', 'Pull-Up (BW)');
    map.set('bulgarian-split-squat', 'Bulgarian Split Squat');
    map.set('lateral-raise', 'Lateral Raise');
    map.set('seated-db-shoulder-press', 'Seated DB Shoulder Press');

    for (const day of [
      ...planDays,
      ...originalDays,
      ...['Home', 'Park'].flatMap((saturday) =>
        hybridDays(
          { ...schedule, bars: true, pike: true },
          new Date(Date.parse(schedule.start) + 35 * 86400000).toISOString().slice(0, 10),
          { saturday: saturday as 'Home' | 'Park' },
        ),
      ),
    ]) {
      for (const item of day.items ?? []) {
        if (!map.has(item.exercise)) {
          map.set(item.exercise, exerciseName(item.exercise));
        }
      }
    }

    for (const e of CATALOG_EXERCISES) if (!map.has(e.slug)) map.set(e.slug, e.name);
    for (const e of prTimelineData?.events ?? [])
      if (!map.has(e.exerciseSlug)) map.set(e.exerciseSlug, e.exerciseName);
    return Array.from(map.entries()).map(([slug, label]) => ({ slug, label }));
  }, [originalDays, schedule, planDays, prTimelineData]);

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
      void qc.invalidateQueries({ queryKey: blockKey });
    },
    onError: (err: Error) => {
      setAuthError(err.message || 'Incorrect passcode');
    },
  });

  // Start session mutation
  const startSessionMutation = useMutation({
    mutationFn: async (key: PlanDayKey) => {
      const planned = scheduledSession(datedSessions.filter((s) => s.planDayKey === key));
      if (planned && active(planned)) return planned;
      if (planned?._id)
        return api.updateSession(planned._id, { status: 'in_progress', finishedAt: null });
      const prescription = planDays.find((d) => d.key === key && d.program);
      if (prescription?.kind === 'rest') throw Error('Recovery day');
      return api.createSession({ date: todayDate, planDayKey: key, prescription });
    },
    onSuccess: (session: ISession) => {
      setLastFinishRecap(null);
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
      rir,
      loadUnit = totalLoad(exerciseSlug) ? 'total' : 'perHand',
      isWarmup = false,
    }: {
      exerciseSlug: string;
      load?: number;
      reps?: number;
      setIndex: number;
      rir?: number;
      loadUnit?: ISetLog['loadUnit'];
      isWarmup?: boolean;
    }) => {
      if (!activeSessionId) throw new Error('No active session');
      const op = newSet(activeSessionId, {
        exercise: exerciseSlug,
        setIndex,
        load: timed(exerciseSlug) ? undefined : load,
        loadUnit,
        reps: timed(exerciseSlug) ? undefined : reps,
        seconds: timed(exerciseSlug) ? reps : undefined,
        rir,
        isWarmup,
      });
      return write(qc, op, [], () => onConfirmed(op.clientId));
    },
  });

  // Active and historical sets can be the same record. Pending creates use
  // their original client key until the canonical MongoDB ID is available.
  const updateSetMutation = useMutation({
    mutationFn: ({
      sessionId,
      setId,
      data,
      liveClientId,
    }: {
      sessionId: string;
      setId: string;
      data: Partial<ISetLog>;
      liveClientId?: string;
    }) =>
      write(qc, operation('set', setId, { ...data, sessionId }), [], () => {
        if (liveClientId) onConfirmed(liveClientId);
        else clearSavedRecords();
      }),
  });

  const deleteSetMutation = useMutation({
    mutationFn: ({ sessionId, setId }: { sessionId: string; setId: string; undo?: boolean }) =>
      write(qc, operation('set', setId, { sessionId }, 'delete'), [], clearSavedRecords),
    onSuccess: (result, vars) => {
      // Set restore is REST-only. Never issue it ahead of a queued delete.
      if (vars.undo && result === 'applied') setUndoSetId(vars.setId);
    },
  });

  // ─── Skip Mutations ────────────────────────────────────────────────────────

  const skipDayMutation = useMutation({
    mutationFn: async (data: SkipConfirmData) => {
      if (todaySessionForSelectedKey?.status === 'planned' && todaySessionForSelectedKey._id) {
        return api.skipSession(todaySessionForSelectedKey._id, data);
      }
      return api.skipDay({
        date: todayDate,
        planDayKey: selectedKey,
        prescription: selectedPlan?.program ? selectedPlan : undefined,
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
        message:
          session.shiftRestOfWeek || session.multiDayEnd
            ? 'Skipped. Undo applies to today only.'
            : 'Day marked as skipped',
        onUndo: async () => {
          if (session._id) {
            await api.undoSkip(session._id);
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
      return api.undoSkip(sessionId);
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
            await api.undoSkip(skippedId);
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
        mapping: mappingKey(qc.getQueryData<ISession>(['session', sessionId])),
        skipReason: data.skipReason,
        skipNote: data.skipNote,
        bodyArea: data.bodyArea,
        severity: data.severity,
      });
    },
    onSuccess: (_session, vars) => {
      clearSavedRecords();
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
      return api.unskipExercise(
        sessionId,
        exerciseSlug,
        mappingKey(qc.getQueryData<ISession>(['session', sessionId])),
      );
    },
    onSuccess: (_session, vars) => {
      clearSavedRecords();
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
      clearSavedRecords();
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
      clearSavedRecords();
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
      return api.undoSkip(sessionId);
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
      const clientId = recordId('sess');
      const effective = planFor(data.date).find((d) => d.key === data.planDayKey);
      if (!validLogDate(data.date) || (effective?.program && effective.kind === 'rest'))
        throw Error('Choose a training date');
      const parent = operation('session', clientId, {
        date: data.date,
        planDayKey: data.planDayKey,
        prescription: effective?.program ? effective : undefined,
        notes: data.notes,
        clientId,
        status: 'in_progress',
      });
      parent.isNew = true;
      parent.payload.startedAt = parent.updatedAt;
      const plan = data.prefillFromPlan ? effective : undefined;
      const children = (plan?.items ?? []).flatMap((item) =>
        Array.from({ length: item.sets ?? 3 }, (_, i) =>
          newSet(clientId, {
            exercise: item.exercise,
            setIndex: i + 1,
            ...(!plan?.program ? { load: 0, reps: item.repMin ?? 10 } : {}),
            loadUnit: totalLoad(item.exercise) ? 'total' : 'perHand',
          }),
        ),
      );
      const result = await write(qc, parent, children);
      if (result !== 'applied') return;
      // /sync returns no document IDs. Read back only the exact creation.
      // A lost read never turns into a second POST or a second prefill.
      const sessions = await api.getSessions(data.date, data.date).catch(() => []);
      const matches = sessions.filter((s) => s.clientId === clientId);
      if (matches.length === 1) return matches[0]?._id;
    },
    onSuccess: (id) => {
      setShowAddPastSession(false);
      if (id) {
        qc.invalidateQueries({ queryKey: ['session', id] });
        setSelectedHistorySessionId(id);
      }
    },
  });

  const updateHistorySessionMutation = useMutation({
    mutationFn: ({ sessionId, data }: { sessionId: string; data: Partial<ISession> }) =>
      write(qc, operation('session', sessionId, { ...data }), [], clearSavedRecords),
  });

  const historyAddSetMutation = useMutation({
    mutationFn: ({ sessionId, exerciseSlug }: { sessionId: string; exerciseSlug: string }) =>
      write(
        qc,
        newSet(sessionId, {
          exercise: exerciseSlug,
          setIndex:
            1 + (historySessionDetail?.sets.filter((s) => s.exercise === exerciseSlug).length ?? 0),
          loadUnit: totalLoad(exerciseSlug) ? 'total' : 'perHand',
        }),
      ),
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

  // Capture only exercise slots. Values stay in the prior-set projection.
  const templateKey = React.useRef<{ source: string; id: string } | null>(null);
  const duplicateSessionMutation = useMutation({
    mutationFn: async (id: string) => {
      const source = historySessionDetail;
      if (!source || source._id !== id) throw Error('Template unavailable');
      const items = [
        ...new Set(
          source.sets.filter((s) => !s.deletedAt && s.status !== 'skipped').map((s) => s.exercise),
        ),
      ].map((exercise) => ({
        exercise,
        sets: source.sets.filter(
          (s) => s.exercise === exercise && !s.deletedAt && s.status !== 'skipped',
        ).length,
        repMin: 1,
        repMax: 20,
        restSec: 90,
      }));
      if (templateKey.current?.source !== id)
        templateKey.current = { source: id, id: recordId('template') };
      const prescription: IPlanDay = {
        key: source.planDayKey as PlanDayKey,
        name: 'Template · ' + source.date,
        kind: 'training',
        program: 'template',
        sourceId: id,
        items,
      };
      return api.createSession({
        date: todayDate,
        planDayKey: source.planDayKey,
        clientId: templateKey.current.id,
        prescription,
      });
    },
    onSuccess: (session) => {
      templateKey.current = null;
      if (session._id) {
        setSelectedHistorySessionId(null);
        setActiveSessionId(session._id);
        setView('session');
        setMainTab('training');
      }
      void qc.invalidateQueries({ queryKey: ['history'] });
      void qc.invalidateQueries({ queryKey: ['sessions'] });
    },
  });

  // Soft-delete a whole history session (with confirm & 30-day recycle bin)
  const deleteSessionMutation = useMutation({
    mutationFn: (sessionId: string) => write(qc, operation('session', sessionId, {}, 'delete')),
    onSuccess: (result, sessionId) => {
      setSessionToDeleteId(null);
      if (result === 'applied' || result === 'queued') {
        setLastFinishRecap((recap) => (recap?.sessionId === sessionId ? null : recap));
        clearSavedRecords();
        setSelectedHistorySessionId(null);
        setUndoSession({ id: sessionId, pending: result === 'queued' });
      }
    },
  });

  const restoreSessionMutation = useMutation({
    mutationFn: (sessionId: string) => {
      setRestoringSessionId(sessionId);
      return write(qc, operation('session', sessionId, { deletedAt: null }));
    },
    onSettled: () => {
      clearSavedRecords();
      setRestoringSessionId(null);
    },
  });

  const finishSessionMutation = useMutation({
    mutationFn: ({ fatigue, notes }: { fatigue?: number; notes?: string; records?: string[] }) => {
      if (!activeSessionId) throw new Error('No active session');
      return write(
        qc,
        operation('session', activeSessionId, {
          status: 'completed',
          finishedAt: new Date().toISOString(),
          fatigue,
          notes,
        }),
      );
    },
    onSuccess: (result, vars) => {
      if (result === 'conflict') throw new Error('Finish conflict');
      const finished = activeSessionData;
      if (finished && activeSessionId && currentPlanDay) {
        const started = finished.startedAt ? new Date(finished.startedAt).getTime() : NaN;
        const durationMin = Number.isFinite(started)
          ? Math.max(1, Math.round((Date.now() - started) / 60000))
          : undefined;
        setLastFinishRecap({
          sessionId: activeSessionId,
          planDayKey: finished.planDayKey,
          name: currentPlanDay.name,
          summary: summaryLabel(workoutSummary(currentPlanDay.items, finished.sets)),
          durationMin,
          records: vars.records,
        });
      }
      try {
        localStorage.removeItem('rest_timer_ends_at');
      } catch {
        /* Timer storage can be disabled. */
      }
      setRest(null);
      setActiveSessionId(null);
      setView('today');
      qc.invalidateQueries({ queryKey: ['sessions', todayDate] });
      qc.invalidateQueries({ queryKey: ['insights'] });
    },
  });

  const saveDailyMutation = useMutation({
    mutationFn: (data: Partial<IDailyLog>) => {
      const date = data.date ?? selectedDailyDate;
      if (!validLogDate(date)) throw new Error('Invalid date');
      const patch = { ...data, date };
      // A save of other metrics must not replay an unchanged calorie value.
      if (
        patch.calories === undefined ||
        (currentDailyLog?.date === date && patch.calories === currentDailyLog.calories)
      )
        delete patch.calories;
      else patch.calorieRevision = crypto.randomUUID();
      for (const key of ['weightKg', 'steps', 'sleepHours', 'proteinG', 'note'] as const) {
        if (patch[key] === undefined || patch[key] === currentDailyLog?.[key]) delete patch[key];
      }
      const id = 'daily-' + date;
      if ('caloriesComplete' in patch && 'calories' in data) {
        const { caloriesComplete, confirmedCalories, ...metrics } = patch;
        return write(qc, operation('daily', id, metrics), [
          operation('daily', id, {
            date,
            caloriesComplete,
            confirmedCalories,
            calorieRevision: patch.calorieRevision ?? currentDailyLog?.calorieRevision,
          }),
        ]);
      }
      return write(qc, operation('daily', id, patch));
    },
  });

  // Body measurements
  const {
    data: measurements = [],
    isLoading: measurementsLoading,
    isError: measurementsError,
  } = useQuery({
    queryKey: ['measurements'],
    queryFn: () => api.getMeasurements(),
    enabled: isAuthenticated && mainTab === 'daily',
  });

  const saveMeasurementMutation = useMutation({
    mutationFn: ({ date, ...data }: IMeasurement) => api.saveMeasurement(date, data),
    onError: (_, draft) => {
      try {
        sessionStorage.setItem('measurement-draft:' + draft.date, JSON.stringify(draft));
      } catch {
        // The form also retains the draft in memory.
      }
    },
    onSuccess: (saved) => {
      try {
        sessionStorage.removeItem('measurement-draft:' + saved.date);
      } catch {
        // Tab storage may be unavailable.
      }
      qc.setQueryData<IMeasurement[]>(['measurements'], (rows = []) => [
        ...rows.filter((m) => m.date !== saved.date),
        saved,
      ]);
      void qc.invalidateQueries({ queryKey: ['measurements'] });
    },
  });

  const { variables: submittedMeasurement, status: measurementStatus } = saveMeasurementMutation;
  const failedMeasurement = useMemo(() => {
    if (submittedMeasurement?.date === selectedDailyDate && measurementStatus === 'error')
      return submittedMeasurement;
    return measurementDraft(selectedDailyDate);
  }, [selectedDailyDate, submittedMeasurement, measurementStatus]);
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
            <h1>FitTrack</h1>
            <p className="text-xs text-muted">Enter your passcode to unlock your log.</p>
          </div>

          <form onSubmit={handleLoginSubmit} className="flex flex-col gap-3">
            <input
              type="password"
              inputMode="numeric"
              pattern="[0-9]*"
              autoFocus
              aria-label="Passcode"
              autoComplete="current-password"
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

  return (
    <main className="app-shell min-h-screen bg-background text-primary">
      {/* Top App Header & Branding */}
      <div className="brand max-w-xl mx-auto flex items-center justify-between">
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
          <span className="font-bold text-base tracking-tight">FitTrack</span>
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

      {(mainTab === 'volume' || mainTab === 'progress') && (
        <header className="max-w-xl mx-auto mb-4">
          <h1>Progress</h1>
          <div className="switcher mt-4 progress-sections">
            {['Strength', 'Skills', 'Volume', 'PRs', 'Activity'].map((section) => (
              <button
                key={section}
                aria-pressed={
                  mainTab === 'volume' ? section === 'Volume' : section === progressSection
                }
                onClick={() => {
                  if (section === 'Volume') setMainTab('volume');
                  else {
                    setProgressSection(section);
                    setMainTab('progress');
                  }
                }}
              >
                {section}
              </button>
            ))}
          </div>
        </header>
      )}
      {mainTab === 'report' ? (
        <section className="max-w-xl mx-auto grid gap-3">
          <button className="min-h-11 text-left text-sm" onClick={() => setMainTab(reportOrigin)}>
            ‹ Back to {reportOrigin === 'more' ? 'training plan' : 'Today'}
          </button>
          <React.Suspense fallback={<p role="status">Loading block report…</p>}>
            <BlockReportView start={schedule.start} today={todayDate} saved={!!savedSchedule} />
          </React.Suspense>
        </section>
      ) : mainTab === 'more' ? (
        <section className="settings max-w-xl mx-auto grid gap-4">
          <h1>More</h1>

          <div className="grid gap-2">
            <p className="text-xs font-mono uppercase tracking-wide text-muted">Coach</p>
            <button className="menu-row" onClick={() => handleAskCoach()}>
              <span>AI Coach</span>
              <span aria-hidden="true" className="text-muted">
                ›
              </span>
            </button>
          </div>

          <div className="grid gap-2">
            <p className="text-xs font-mono uppercase tracking-wide text-muted">Training plan</p>
            <EquipmentPanel {...equipment} />
            {(blockQuery.isSuccess || !navigator.onLine) && (
              <BlockPanel
                schedule={schedule}
                preview
                onReview={reviewBlock}
                readOnly={!blockQuery.isSuccess}
                key={block?.start ?? 'preview'}
                block={block}
                today={todayDate}
                day={selectedKey}
                options={{ ...options, easy: localStorage.getItem(easyKey) === 'yes' }}
                setOptions={(next) => {
                  localStorage.setItem(easyKey, next.easy ? 'yes' : 'no');
                  setOptions(next);
                }}
              />
            )}
            {!blockQuery.isSuccess && (
              <p className="text-sm text-muted">Reconnect to view the saved plan.</p>
            )}
          </div>

          <div className="grid gap-2">
            <p className="text-xs font-mono uppercase tracking-wide text-muted">Data</p>
            <details className="rounded-md border border-border bg-surface p-3">
              <summary className="cursor-pointer font-medium">Data &amp; backups</summary>
              <div className="mt-3">
                <ExportSection />
              </div>
            </details>
            <button
              className="menu-row"
              onClick={() => {
                setIsViewingRecycleBin(true);
                setMainTab('history');
              }}
            >
              <span>Recycle Bin</span>
              <span aria-hidden="true" className="text-muted">
                ›
              </span>
            </button>
          </div>

          <div className="grid gap-2">
            <p className="text-xs font-mono uppercase tracking-wide text-muted">System</p>
            <details className="rounded-md border border-border bg-surface p-3">
              <summary className="cursor-pointer font-medium">Sync status</summary>
              <div className="mt-3">
                <SyncStatusBadge />
              </div>
            </details>
          </div>
        </section>
      ) : isPlanLoading ? (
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
            plan={plannedTrainingWeek(
              schedule,
              selectedVolumeWeek,
              originalDays,
              selectedVolumeWeek === todayDate
                ? { ...options, easy: localStorage.getItem(easyKey) === 'yes' }
                : {},
            )}
            today={todayDate}
            selectedWeek={selectedVolumeWeek}
            onPrevWeek={handlePrevVolumeWeek}
            onNextWeek={handleNextVolumeWeek}
            onCurrentWeek={handleCurrentVolumeWeek}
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
          {progressSection === 'Activity' ? (
            <ActivityCalendar
              today={todayDate}
              scheduledRest={(date) =>
                trainingWeek(schedule.start, date) <= 12 &&
                planFor(date).find((day) => day.key === getDayKeyFromDate(date))?.kind === 'rest'
              }
              open={(date) => {
                setHistoryPlanDay('');
                setHistoryExercise('');
                setHistoryDateRange({ from: date, to: date });
                setSelectedHistorySessionId(null);
                setIsViewingRecycleBin(false);
                setMainTab('history');
              }}
            />
          ) : (
            <ProgressView
              today={todayDate}
              section={progressSection}
              onShowStrength={() => setProgressSection('Strength')}
              deload={deloadRecommendation}
              liftProgress={liftProgress}
              selectedExercise={selectedProgressLift}
              onSelectExercise={setSelectedProgressLift}
              isLoading={isLiftLoading}
              exerciseDetail={exerciseDetail}
              isDetailLoading={isDetailLoading}
              prTimelineEvents={prTimelineData?.events?.filter((e) => !e.baseline) ?? []}
              availableExercises={availableExercises}
              onAskCoach={handleAskCoach}
            />
          )}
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
              planDays={originalDays}
              isLoading={isRecycleBinLoading}
              isRestoring={restoreSessionMutation.isPending}
              restoringId={restoringSessionId}
              onRestore={(id) => restoreSessionMutation.mutate(id)}
              onBack={() => setIsViewingRecycleBin(false)}
            />
          ) : selectedHistorySessionId && heldWorkouts.includes(selectedHistorySessionId) ? (
            <div role="alert">
              Exercise choice needs review. Open failed sync operations to review held work.
              <button
                className="min-h-11 px-3 underline"
                onClick={() => setSelectedHistorySessionId(null)}
              >
                Back to History
              </button>
            </div>
          ) : selectedHistorySessionId ? (
            <SessionDetailView
              key={selectedHistorySessionId}
              session={historySessionDetail}
              planDays={
                historySessionDetail?.prescription
                  ? [historySessionDetail.prescription]
                  : originalDays
              }
              exercises={availableExercises.map((ex) => ({
                slug: ex.slug,
                name: ex.label,
              }))}
              isLoading={isHistoryDetailLoading}
              onBack={() => setSelectedHistorySessionId(null)}
              onDuplicate={
                duplicateSessionMutation.isPending
                  ? undefined
                  : (id) => duplicateSessionMutation.mutate(id)
              }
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
                  updateSetMutation.mutate({
                    setId,
                    sessionId: selectedHistorySessionId,
                    data,
                  });
                }
              }}
              onDeleteSet={(setId) => {
                if (selectedHistorySessionId) {
                  deleteSetMutation.mutate({
                    setId,
                    sessionId: selectedHistorySessionId,
                    undo: !!historySessionDetail?.sets.some((s) => s._id === setId),
                  });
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
          ) : historyError &&
            historyFailure instanceof TypeError &&
            !navigator.onLine &&
            historyDateRange.from &&
            historyDateRange.from === historyDateRange.to &&
            !historyExercise &&
            !historyPlanDay ? (
            <CachedDay
              date={historyDateRange.from}
              select={setSelectedHistorySessionId}
              retry={() => void refetchHistory()}
            />
          ) : historyError ? (
            <div role="alert" className="text-center">
              Couldn’t load workout history.{' '}
              <button className="min-h-[44px] underline" onClick={() => void refetchHistory()}>
                Retry
              </button>
            </div>
          ) : (
            <HistoryView
              sessions={historySessions}
              planDays={originalDays}
              exercises={availableExercises.map((ex) => ({
                slug: ex.slug,
                name: ex.label,
              }))}
              isLoading={isHistoryLoading}
              hasNextPage={hasNextHistoryPage}
              isFetchingNextPage={isFetchingNextHistoryPage || fetchingHistory}
              pageError={historyPageError}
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
              plansForDate={planFor}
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
          {undoSession && (
            <UndoSnackbar
              message={
                undoSession.pending ? 'Workout deletion queued' : 'Workout moved to Recycle Bin'
              }
              onUndo={async () => {
                const { id } = undoSession;
                setUndoSession(null);
                await restoreSessionMutation.mutateAsync(id);
              }}
              onDismiss={() => setUndoSession(null)}
            />
          )}

          {/* Undo Snackbar for set deletes */}
          {undoSetId && (
            <UndoSnackbar
              message="Set deleted"
              onUndo={async () => {
                await api.restoreSet(undoSetId);
                clearSavedRecords();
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
            block={block}
            checkingBlock={blockQuery.isPending || blockQuery.isError}
            today={todayDate}
            selectedDate={selectedDailyDate}
            onSelectDate={setSelectedDailyDate}
            loading={dailyLoading}
            error={dailyError}
            retry={() => void retryDaily()}
            dailyLog={currentDailyLog}
            dailySyncState={
              saveDailyMutation.isError && saveDailyMutation.variables?.date === selectedDailyDate
                ? 'failed'
                : dailySyncState
            }
            onSaveDailyLog={(data) => saveDailyMutation.mutate(data)}
            isSaving={saveDailyMutation.isPending}
            weightPoints={weightInsights.points}
            latestWeightInfo={weightInsights.latest}
            measurementsLoading={measurementsLoading}
            measurementsError={measurementsError}
            currentMeasurement={failedMeasurement ?? currentMeasurement}
            measurementSaveFailed={!!failedMeasurement}
            measurementHistory={measurements}
            onSaveMeasurement={(data) =>
              saveMeasurementMutation.mutate({ ...data, date: selectedDailyDate })
            }
            isSavingMeasurement={saveMeasurementMutation.isPending}
            trendBand={weeklyStats?.trendBand}
            projection4={weeklyStats?.projection4}
            weeklyRows={weeklyStats?.rows}
            maintenance={weeklyStats?.maintenance}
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
            today={todayDate}
            plan={performedPlan(scheduled) ?? planDays.find((day) => day.key === scheduledKey)}
            dayStatus={
              scheduled?.status ??
              datedSessions.find((s) => s.planDayKey === scheduledKey && s.status === 'completed')
                ?.status
            }
            location={inventory?.active ?? undefined}
            program={
              week > 12 ? 'Post-block' : planDays[0]?.program === 'hybrid' ? 'Hybrid' : 'PPL'
            }
            nutritionPhase={phase(block, todayDate)}
            initialPrompt={coachPrefill}
            onClearInitialPrompt={() => setCoachPrefill(undefined)}
          />
        </React.Suspense>
      ) : view === 'today' ? (
        <div className="animate-fade-in w-full">
          {lastFinishRecap && (
            <div
              role="status"
              className="max-w-xl mx-auto mb-3 rounded-lg border p-4 flex items-start justify-between gap-3"
              style={{
                background: 'var(--color-surface)',
                borderColor: 'var(--color-border)',
              }}
            >
              <div className="min-w-0">
                <p className="text-xs font-mono uppercase tracking-wide text-muted">
                  Workout saved
                </p>
                <p className="font-semibold text-primary mt-1">
                  {lastFinishRecap.planDayKey} · {lastFinishRecap.name}
                </p>
                <p className="text-sm text-muted mt-1">
                  {lastFinishRecap.summary}
                  {lastFinishRecap.durationMin ? ` · ${lastFinishRecap.durationMin} min` : ''}
                </p>
                <RecordList records={lastFinishRecap.records} />
              </div>
              <button
                type="button"
                aria-label="Dismiss workout summary"
                className="text-muted hover:text-primary min-h-11 min-w-11 flex items-center justify-center rounded-md"
                onClick={() => setLastFinishRecap(null)}
              >
                ×
              </button>
            </div>
          )}
          {todaySessions
            .filter(
              (s) =>
                active(s) &&
                (s.date !== todayDate ||
                  s.planDayKey !== selectedKey ||
                  selectedPlan?.kind === 'rest' ||
                  (!!s.prescription && s.prescription.name !== selectedPlan?.name)),
            )
            .map((s) => (
              <button
                key={s._id}
                className="w-full min-h-12 font-bold bg-surface rounded-lg mb-3"
                onClick={() => {
                  setActiveSessionId(s._id!);
                  setView('session');
                }}
              >
                Resume {s.planDayKey} ·{' '}
                {s.prescription?.name ?? originalDays.find((p) => p.key === s.planDayKey)?.name} ·{' '}
                {s.date}
              </button>
            ))}

          <TodayView
            loading={loadingToday || isPlanLoading || (navigator.onLine && blockQuery.isPending)}
            unavailable={
              (navigator.onLine &&
                blockQuery.isError &&
                !(todaySessionForSelectedKey && active(todaySessionForSelectedKey))) ||
              (!!planError && !planDays.length) ||
              todayError
            }
            onRetry={() => {
              if (blockQuery.isError) void blockQuery.refetch();
              if (planError) void refetchPlan();
              if (todayError) void refetchToday();
            }}
            starting={startSessionMutation.isPending}
            startFailed={startSessionMutation.isError}
            dateStr={todayDate}
            planDays={todayPlans}
            training={{
              schedule,
              originalDays,
              options: { ...options, easy: localStorage.getItem(easyKey) === 'yes' },
            }}
            scheduledKey={scheduledKey}
            selectedKey={selectedKey}
            onSelectKey={setSelectedKey}
            onStartSession={(key) => startSessionMutation.mutate(key)}
            activeSessionId={
              todaySessions.find(
                (s) => active(s) && s.date === todayDate && s.planDayKey === selectedKey,
              )?._id
            }
            onNavigateToDaily={() => {
              setSelectedDailyDate(todayDate);
              setMainTab('daily');
            }}
            readiness={readinessData?.readiness ?? null}
            isSkipped={isTodaySkipped}
            skipReason={todaySkipReason}
            skipNote={todaySkipNote}
            onSkipDay={
              selectedPlan?.program && (selectedPlan.kind === 'rest' || selectedKey === 'D6')
                ? undefined
                : (data) => skipDayMutation.mutate(data)
            }
            onUndoSkipDay={() =>
              todaySessionForSelectedKey?._id &&
              undoSkipDayMutation.mutate(todaySessionForSelectedKey._id)
            }
            painWarnings={painWarnings}
            blockTitle={
              week > 12
                ? 'Hybrid complete'
                : week > 0
                  ? 'Hybrid · Week ' + week + '/12'
                  : planDays[0]?.program === 'hybrid'
                    ? 'Hybrid · ' + formatDisplayDate(schedule.start)
                    : savedSchedule
                      ? 'PPL · Hybrid starts ' + formatDisplayDate(schedule.start)
                      : 'PPL'
            }
            dailyStatus={
              selectedDailyDate !== todayDate || dailyError || dailyLoading
                ? 'View'
                : !currentDailyLog
                  ? 'Not logged'
                  : currentDailyLog.weightKg != null &&
                      currentDailyLog.caloriesComplete &&
                      currentDailyLog.proteinG != null
                    ? 'Logged'
                    : 'Partial'
            }
            onPlan={() => setMainTab('more')}
            onReview={reviewBlock}
            onCoach={() => handleAskCoach()}
          />
          {!savedPlan && (blockQuery.isSuccess || !navigator.onLine) && (
            <BlockPanel
              schedule={schedule}
              key={block?.start ?? 'preview'}
              block={block}
              today={todayDate}
              day={selectedKey}
              options={{ ...options, easy: localStorage.getItem(easyKey) === 'yes' }}
              setOptions={(next) => {
                localStorage.setItem(easyKey, next.easy ? 'yes' : 'no');
                setOptions(next);
              }}
            />
          )}
        </div>
      ) : activeSessionId && heldWorkouts.includes(activeSessionId) ? (
        <div role="alert">
          Exercise choice needs review. Open failed sync operations to review held work.
          <button className="min-h-11 px-3 underline" onClick={() => setView('today')}>
            Back to Today
          </button>
        </div>
      ) : loadingSession ? (
        <div role="status" className="text-center">
          Loading workout…
        </div>
      ) : !currentPlanDay || !activeSessionData ? (
        <div role="alert" className="text-center">
          {activeSessionData ? 'Workout plan unavailable.' : 'Couldn’t load this workout.'}
          <button
            className="min-h-[44px] px-3 underline"
            onClick={() => {
              if (!currentPlanDay) void refetchPlan();
              if (!activeSessionData) void refetchSession();
            }}
          >
            Retry
          </button>
          <button className="min-h-[44px] px-3 underline" onClick={() => setView('today')}>
            Back to Today
          </button>
        </div>
      ) : (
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
              onReplace={async (index, original, target) => {
                if (!activeSessionId || activeSessionData._id !== activeSessionId)
                  throw Error('Session changed');
                const op = operation('replacement', activeSessionId, {
                  index,
                  original,
                  target,
                  mapping: mappingKey(activeSessionData),
                });
                op.opId = recordId('replace');
                await write(qc, op, [], () => {
                  clearSavedRecords();
                  void qc.invalidateQueries({ queryKey: ['sessions'] });
                });
              }}
              profile={profile}
              historyReady={historyReady}
              onLogWarmup={async (step) => {
                if (!activeSessionId || activeSessionData._id !== activeSessionId)
                  throw new Error('No active session');
                const rows = activeSessionData.sets.filter((s) => s.exercise === step.exercise);
                const op = newSet(activeSessionId, {
                  ...step,
                  isWarmup: true,
                  setIndex: nextSetIndex(rows),
                });
                await write(qc, op);
              }}
              records={records}
              session={activeSessionData}
              planDay={currentPlanDay}
              sets={activeSessionData.sets}
              lastSetsByExercise={activeSessionData.lastSetsByExercise ?? {}}
              onLogCopy={async (copy, onQueued) => {
                if (!activeSessionId || activeSessionData._id !== activeSessionId)
                  throw new Error('No active session');
                const rows = activeSessionData.sets.filter((s) => s.exercise === copy.exercise);
                const op = newSet(activeSessionId, { ...copy, setIndex: nextSetIndex(rows) });
                await write(qc, op, [], () => {
                  onConfirmed(op.clientId);
                  onQueued(op.clientId);
                });
              }}
              onAddSet={(exerciseSlug, advice) => {
                const exerciseSets = activeSessionData.sets.filter(
                  (s) => s.exercise === exerciseSlug,
                );
                const lastSet = exerciseSets.filter((s) => !s.isWarmup && !s.deletedAt).at(-1);
                const progression = profile
                  ? undefined
                  : qc.getQueryData<ProgressionSuggestion>(['progression', exerciseSlug]);
                const priorWorkingSet = activeSessionData.lastSetsByExercise?.[
                  exerciseSlug
                ]?.sets?.find((s: ISetLog) => !s.isWarmup);
                const unit =
                  lastSet?.loadUnit ??
                  (currentPlanDay.program || profile ? undefined : priorWorkingSet?.loadUnit) ??
                  (totalLoad(exerciseSlug) ? 'total' : 'perHand');
                const priorLoad =
                  priorWorkingSet?.loadUnit === unit ? priorWorkingSet.load : undefined;
                const proposed =
                  lastSet?.load ??
                  (currentPlanDay.program
                    ? priorLoad
                    : (progression?.suggestedLoad ?? priorLoad ?? 10));
                const defaultLoad =
                  proposed != null && unit === 'perHand' ? Math.min(proposed, 15) : proposed;
                const defaultReps =
                  lastSet?.reps ?? progression?.suggestedRepsMin ?? priorWorkingSet?.reps ?? 12;
                addSetMutation.mutate({
                  exerciseSlug,
                  load: bodyweight(exerciseSlug)
                    ? (lastSet?.load ?? 0)
                    : profile
                      ? advice?.load
                      : defaultLoad,
                  loadUnit: unit,
                  reps: currentPlanDay.program || profile ? undefined : defaultReps,
                  setIndex: nextSetIndex(exerciseSets),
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
                    rir: ps.rir,
                    loadUnit: ps.loadUnit,
                    isWarmup: ps.isWarmup ?? false,
                    setIndex: nextSetIndex(exerciseSets) + idx,
                  });
                });
              }}
              onUpdateSet={(clientId, updated) => {
                const target = activeSessionData.sets.find((s) => s.clientId === clientId);
                if (target && activeSessionId) {
                  updateSetMutation.mutate({
                    sessionId: activeSessionId,
                    setId: target._id ?? clientId,
                    data: updated,
                    liveClientId: clientId,
                  });
                }
              }}
              onDeleteSet={(clientId) => {
                const target = activeSessionData.sets.find((s) => s.clientId === clientId);
                if (target && activeSessionId) {
                  deleteSetMutation.mutate({
                    sessionId: activeSessionId,
                    setId: target._id ?? clientId,
                  });
                }
              }}
              onFinishSession={(fatigue, notes) =>
                finishSessionMutation.mutateAsync({ fatigue, notes, records: records?.recap })
              }
              onBackToToday={() => setView('today')}
              restPreview={
                restSlot && rest?.context ? { ...rest.context, container: restSlot } : undefined
              }
              onTriggerTimer={(sec, exercise) => {
                const timer = startRestTimer(sec);
                setRest((previous) => ({
                  ...timer,
                  run: (previous?.run ?? 0) + 1,
                  context: activeSessionId ? { sessionId: activeSessionId, exercise } : undefined,
                }));
              }}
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
      )}

      {/* Docked Floating Rest Timer */}
      {rest !== null && (
        <RestTimer
          key={rest.run}
          seconds={rest.seconds}
          previewRef={setRestSlot}
          onDismiss={() => setRest(null)}
        />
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
            : mainTab === 'coach' || mainTab === 'report'
              ? 'more'
              : mainTab === 'history'
                ? 'history'
                : mainTab === 'more'
                  ? 'more'
                  : mainTab === 'progress' || mainTab === 'volume'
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
            const workoutId = activeSessionId ?? ongoingTodaySession?._id;
            if (workoutId) {
              setActiveSessionId(workoutId);
              if (!activeSessionId && ongoingTodaySession?.planDayKey)
                setSelectedKey(ongoingTodaySession.planDayKey as PlanDayKey);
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
            setMainTab('more');
          }
        }}
        hasActiveSession={Boolean(
          ongoingTodaySession || (activeSessionId && !activeSessionData?.finishedAt),
        )}
      />
    </main>
  );
}
