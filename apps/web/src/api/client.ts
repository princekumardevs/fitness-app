import type {
  EquipmentSnapshot,
  TrainingChoice,
  TrainingSelection,
  PriorWork,
  Block,
  IPlanDay,
  ISession,
  ISetLog,
  IDailyLog,
  NutritionGoal,
  WeeklyContext,
  NutritionChoice,
  NutritionReview,
  NutritionDecision,
  WeightTrendPoint,
  ProgressionSuggestion,
  VolumeSummary,
  DeloadRecommendation,
  ExercisePRs,
  ParseLogResponse,
  IMeasurement,
  WeeklyRow,
  TrendBandPoint,
  WeeklyRatePoint,
  ProjectionPoint,
  MaintenanceEstimate,
  ExerciseDetailResult,
  EffortAndBalanceSummary,
  ReadinessScoreResult,
  DeloadReasonItem,
  PRTimelineEvent,
  WeeklyReviewMetrics,
  SkipReason,
} from '@fitness-app/shared';

const BASE_URL = '/api/v1';

export interface HistorySessionItem extends ISession {
  durationMin: number | null;
  totalHardSets: number;
  hasPR: boolean;
}

export interface HistoryResponse {
  sessions: HistorySessionItem[];
  nextCursor: string | null;
}

export type ActivitySession = Omit<ISession, 'prescription'> & {
  prescription?: {
    program?: IPlanDay['program'];
    kind: string;
    items?: { exercise: string; perSide?: boolean }[];
  };
  sets: ISetLog[];
};

export interface ActivityRange {
  scope: 'skills' | 'range';
  from?: string;
  to: string;
}

export interface ActivityPage {
  sessions: ActivitySession[];
  nextCursor: string | null;
  muscles?: Record<string, string>;
  targets?: Record<string, { min: number; max: number }>;
}

export type SessionDetailResponse = ISession & {
  sets: ISetLog[];
  lastSetsByExercise?: Record<string, PriorWork>;
  previousSession?: (ISession & { sets: ISetLog[] }) | null;
};

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const url = `${BASE_URL}${endpoint}`;
  const headers = new Headers(options.headers || {});

  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, {
    ...options,
    headers,
    credentials: 'include', // sends httpOnly auth cookie
  });

  if (!res.ok) {
    let errorMsg = `Request failed: ${res.status}`;
    try {
      const data = await res.json();
      if (data.error) errorMsg = data.error;
    } catch {
      // ignore json parse error
    }
    throw new ApiError(errorMsg, res.status);
  }

  return res.json() as Promise<T>;
}

export const api = {
  // Auth
  login: (passcode: string) =>
    request<{ ok: boolean }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    }),

  logout: () =>
    request<{ ok: boolean }>('/auth/logout', {
      method: 'POST',
    }),

  // Plan
  getTraining: () => request<TrainingSelection>('/settings/training'),
  selectTraining: (data: { program: TrainingChoice; revision: number }) =>
    request<TrainingSelection>('/settings/training', {
      method: 'PUT',
      body: JSON.stringify({ ...data, confirm: true }),
    }),
  getEquipment: () => request<EquipmentSnapshot>('/settings/equipment'),
  saveEquipment: (value: EquipmentSnapshot) =>
    request<EquipmentSnapshot>('/settings/equipment', {
      method: 'PUT',
      body: JSON.stringify(value),
    }),
  getBlock: () => request<Block | null>('/settings/block'),
  setBlock: (
    data:
      | { action: 'activate'; block: Block }
      | { action: 'maintenance'; kcal: number }
      | { action: 'equipment'; bars: boolean; pike: boolean },
  ) =>
    request<Block>('/settings/block', {
      method: 'PUT',
      body: JSON.stringify({ ...data, confirm: true }),
    }),
  getPlan: () => request<IPlanDay[]>('/plan'),

  // Consolidated Today endpoint
  getToday: (date?: string) =>
    request<{
      date: string;
      planKey: string;
      planDays: IPlanDay[];
      todaySessions: ISession[];
      lastFinishedSession: ISession | null;
      activeSession: (ISession & { sets: ISetLog[] }) | null;
      suggestions: Record<string, ProgressionSuggestion>;
    }>(`/today${date ? `?date=${encodeURIComponent(date)}` : ''}`),

  // Sessions
  getSessions: (from?: string, to?: string, includeActive = false) => {
    const params = new URLSearchParams();
    if (includeActive) params.set('includeActive', 'true');
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    const query = params.toString() ? `?${params.toString()}` : '';
    return request<ISession[]>(`/sessions${query}`);
  },

  getHistory: (
    params: {
      planDay?: string;
      exercise?: string;
      from?: string;
      to?: string;
      cursor?: string;
      limit?: number;
    } = {},
  ) => {
    const q = new URLSearchParams();
    if (params.planDay) q.set('planDay', params.planDay);
    if (params.exercise) q.set('exercise', params.exercise);
    if (params.from) q.set('from', params.from);
    if (params.to) q.set('to', params.to);
    if (params.cursor) q.set('cursor', params.cursor);
    if (params.limit) q.set('limit', String(params.limit));
    const query = q.toString() ? `?${q.toString()}` : '';
    return request<HistoryResponse>(`/sessions/history${query}`);
  },

  duplicateSession: (id: string) =>
    request<ISession & { sets: ISetLog[] }>(`/sessions/${id}/duplicate`, {
      method: 'POST',
    }),

  getRecycleBin: () => request<Array<ISession & { setCount: number }>>('/sessions/recycle-bin'),

  restoreSession: (id: string) =>
    request<ISession>(`/sessions/${id}/restore`, {
      method: 'POST',
    }),

  createSession: (data: Partial<ISession> & { date: string; planDayKey: string }) =>
    request<
      ISession & {
        sets?: ISetLog[];
        lastSetsByExercise?: Record<string, PriorWork>;
      }
    >('/sessions', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  skipSession: (
    id: string,
    data: {
      skipReason: SkipReason;
      skipNote?: string;
      bodyArea?: string;
      severity?: number;
      multiDayEnd?: string;
      shiftRestOfWeek?: boolean;
    },
  ) =>
    request<ISession>(`/sessions/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ ...data, status: 'skipped' }),
    }),

  skipDay: (data: {
    prescription?: IPlanDay;
    date: string;
    planDayKey: string;
    skipReason: SkipReason;
    skipNote?: string;
    bodyArea?: string;
    severity?: number;
    multiDayEnd?: string;
    shiftRestOfWeek?: boolean;
  }) =>
    request<ISession>('/sessions', {
      method: 'POST',
      body: JSON.stringify({ ...data, status: 'skipped' }),
    }),

  skipExercise: (
    sessionId: string,
    exerciseSlug: string,
    data: {
      mapping?: string;
      skipReason: SkipReason;
      skipNote?: string;
      bodyArea?: string;
      severity?: number;
    },
  ) =>
    request<ISession>(`/sessions/${sessionId}/exercises/${exerciseSlug}`, {
      method: 'PATCH',
      body: JSON.stringify({ ...data, status: 'skipped' }),
    }),

  unskipExercise: (sessionId: string, exerciseSlug: string, mapping?: string) =>
    request<ISession>(`/sessions/${sessionId}/exercises/${exerciseSlug}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'done', mapping }),
    }),

  skipSet: (
    id: string,
    data: {
      skipReason: SkipReason;
      skipNote?: string;
      bodyArea?: string;
      severity?: number;
    },
  ) =>
    request<ISetLog>(`/sets/${id}/skip`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  unskipSet: (id: string) =>
    request<ISetLog>(`/sets/${id}/unskip`, {
      method: 'PATCH',
    }),

  getSession: (id: string) => request<SessionDetailResponse>(`/sessions/${id}`),

  undoSkip: (id: string) =>
    request<ISession>('/sessions/' + id, {
      method: 'PATCH',
      body: JSON.stringify({ undoSkip: true }),
    }),
  updateSession: (
    id: string,
    data: Omit<Partial<ISession>, 'finishedAt'> & { finishedAt?: string | null },
  ) =>
    request<ISession>(`/sessions/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  deleteSession: (id: string) =>
    request<{ ok: boolean }>(`/sessions/${id}`, {
      method: 'DELETE',
    }),

  // Sets
  createSet: (sessionId: string, data: Omit<ISetLog, '_id' | 'sessionId'>) =>
    request<ISetLog>(`/sessions/${sessionId}/sets`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateSet: (id: string, data: Partial<ISetLog>) =>
    request<ISetLog>(`/sets/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  deleteSet: (id: string) =>
    request<{ ok: boolean }>(`/sets/${id}`, {
      method: 'DELETE',
    }),

  restoreSet: (id: string) =>
    request<ISetLog>(`/sets/${id}/restore`, {
      method: 'POST',
    }),

  reorderSets: (sessionId: string, exercise: string, order: string[]) =>
    request<{ ok: boolean }>(`/sessions/${sessionId}/reorder`, {
      method: 'PATCH',
      body: JSON.stringify({ exercise, order }),
    }),

  getLastSets: (exerciseSlug: string, beforeDate?: string) => {
    const query = beforeDate ? `?beforeDate=${encodeURIComponent(beforeDate)}` : '';
    return request<{ sessionId: string | null; sessionDate: string | null; sets: ISetLog[] }>(
      `/exercises/${exerciseSlug}/last-sets${query}`,
    );
  },

  // Daily logs
  getNutritionContext: () => request<WeeklyContext[]>('/nutrition/context', { cache: 'no-store' }),
  getNutritionReview: () =>
    request<NutritionReview>('/nutrition/recommendation', { cache: 'no-store' }),
  getNutritionDecisions: () =>
    request<NutritionDecision[]>('/nutrition/decisions', { cache: 'no-store' }),
  decideNutrition: (choice: NutritionChoice) =>
    request<NutritionDecision>('/nutrition/decisions', {
      method: 'POST',
      body: JSON.stringify(choice),
      signal: AbortSignal.timeout(30000),
    }),
  getNutritionGoal: () => request<NutritionGoal>('/settings/nutrition', { cache: 'no-store' }),
  saveNutritionGoal: (
    change: Pick<NutritionGoal, 'version' | 'revision' | 'enabled' | 'config'> & {
      confirmTarget: true;
    },
  ) =>
    request<NutritionGoal>('/settings/nutrition', { method: 'PUT', body: JSON.stringify(change) }),

  getDailyLogs: (from?: string, to?: string) => {
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    const query = params.toString() ? `?${params.toString()}` : '';
    return request<IDailyLog[]>(`/daily${query}`);
  },

  saveDailyLog: (date: string, data: Partial<IDailyLog>) =>
    request<IDailyLog>(`/daily/${date}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  getWeightInsights: (from?: string, to?: string) => {
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    const query = params.toString() ? `?${params.toString()}` : '';
    return request<{ points: WeightTrendPoint[]; latest: WeightTrendPoint | null }>(
      `/insights/weight${query}`,
    );
  },

  getProgression: (exerciseSlug: string) =>
    request<ProgressionSuggestion>(
      `/insights/progression?exercise=${encodeURIComponent(exerciseSlug)}`,
    ),

  getActivity: (range: ActivityRange, cursor?: string, signal?: AbortSignal) => {
    const query = new URLSearchParams({ scope: range.scope, to: range.to });
    if (range.from) query.set('from', range.from);
    if (cursor) query.set('cursor', cursor);
    return request<ActivityPage>(`/insights/activity?${query}`, { signal });
  },

  getVolumeInsights: (weekDate?: string) => {
    const query = weekDate ? `?week=${encodeURIComponent(weekDate)}` : '';
    return request<VolumeSummary>(`/insights/volume${query}`);
  },

  getDeloadInsights: () =>
    request<
      DeloadRecommendation & {
        structuredReasons?: DeloadReasonItem[];
        actions?: string[];
        overallSeverity?: 'none' | 'recommended' | 'critical';
        formula?: string;
      }
    >('/insights/deload'),

  getReadiness: () => request<{ readiness: ReadinessScoreResult | null }>('/insights/readiness'),

  getPRTimeline: () => request<{ events: PRTimelineEvent[] }>('/insights/pr-timeline'),

  getWeeklyReview: (weekDate?: string) => {
    const query = weekDate ? `?week=${encodeURIComponent(weekDate)}` : '';
    return request<{ metrics: WeeklyReviewMetrics; summary: string }>(
      `/insights/weekly-review${query}`,
    );
  },

  getLiftInsights: (exerciseSlug: string) =>
    request<ExercisePRs>(`/insights/lifts?exercise=${encodeURIComponent(exerciseSlug)}`),

  getExerciseDetail: (exerciseSlug: string) =>
    request<ExerciseDetailResult>(
      `/insights/exercise-detail?exercise=${encodeURIComponent(exerciseSlug)}`,
    ),

  getEffortAndBalance: (weekDate?: string) => {
    const query = weekDate ? `?week=${encodeURIComponent(weekDate)}` : '';
    return request<EffortAndBalanceSummary>(`/insights/effort-balance${query}`);
  },

  getWeeklyStats: () =>
    request<{
      rows: WeeklyRow[];
      trendBand: TrendBandPoint[];
      rateHistory: WeeklyRatePoint[];
      projection4: ProjectionPoint[] | null;
      projection8: ProjectionPoint[] | null;
      maintenance: MaintenanceEstimate | null;
    }>('/insights/weekly-stats'),

  // Quick Log Parser (Gemini)
  parseQuickLog: (text: string, gymSlugs?: string[]) =>
    request<ParseLogResponse>('/log/parse', {
      method: 'POST',
      body: JSON.stringify({ text, gymSlugs }),
    }),

  // Measurements
  getMeasurements: (from?: string, to?: string) => {
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    const query = params.toString() ? `?${params.toString()}` : '';
    return request<IMeasurement[]>(`/measurements${query}`);
  },

  saveMeasurement: (date: string, data: Partial<IMeasurement>) =>
    request<IMeasurement>(`/measurements/${date}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  getExportUrl: (format: 'json' | 'csv') => `${BASE_URL}/export?format=${format}`,

  // Batch Sync (Offline PWA)
  sync: (
    operations: Array<{
      id: string;
      entity: 'session' | 'set' | 'daily' | 'replacement';
      action: 'upsert' | 'delete';
      clientId: string;
      updatedAt: string;
      payload: Record<string, unknown>;
    }>,
  ) => {
    // Bound the whole fetch, including response decoding. A timeout is an
    // uncertain delivery, so the queue must retain the original identity.
    const controller = new AbortController();
    const deadline = setTimeout(() => controller.abort(), 30_000);
    return request<{
      results: Array<{
        id: string;
        status: 'applied' | 'skipped' | 'conflict';
        error?: string;
      }>;
    }>('/sync', {
      method: 'POST',
      body: JSON.stringify({ operations }),
      signal: controller.signal,
    }).finally(() => clearTimeout(deadline));
  },

  // AI Coach Chat
  getCoachConversation: () =>
    request<{
      conversation: { id: string; title: string };
      messages: Array<{
        id: string;
        role: 'user' | 'assistant';
        content: string;
        toolCalls?: Array<{
          name: string;
          args?: Record<string, unknown>;
          result?: Record<string, unknown>;
          error?: string;
        }>;
        createdAt?: string;
      }>;
    }>('/coach/conversation'),

  clearCoachHistory: () => request<{ ok: boolean }>('/coach/history', { method: 'DELETE' }),

  streamCoachChat: async (
    message: string,
    callbacks: {
      conversationId?: string;
      signal?: AbortSignal;
      onToolCall?: (data: { name: string; args: Record<string, unknown> }) => void;
      onToolResult?: (data: {
        name: string;
        result?: Record<string, unknown>;
        error?: string;
      }) => void;
      onDelta?: (text: string) => void;
      onDone?: (data: {
        messageId: string;
        conversationId: string;
        toolCalls: unknown[];
        usageWarning?: string;
      }) => void;
      onError?: (err: string) => void;
    },
  ) => {
    const connectionError = () => {
      if (!callbacks.signal?.aborted)
        callbacks.onError?.('Coach connection interrupted. Check your connection and retry.');
    };
    const res = await fetch(`${BASE_URL}/coach/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ message, conversationId: callbacks.conversationId }),
      signal: callbacks.signal,
    }).catch(() => null);
    if (!res) return connectionError();

    if (!res.ok) {
      let errText = `Request failed (${res.status})`;
      try {
        const j = await res.json();
        if (j.error) errText = j.error;
      } catch {
        // ignore
      }
      callbacks.onError?.(errText);
      return;
    }

    if (!res.body) {
      callbacks.onError?.('ReadableStream not supported');
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    try {
      while (!callbacks.signal?.aborted) {
        const { value, done } = await reader.read();
        if (done) return connectionError();
        if (callbacks.signal?.aborted) return;
        buffer += decoder.decode(value, { stream: true });

        const blocks = buffer.split(/\r?\n\r?\n/);
        buffer = blocks.pop() ?? '';

        for (const block of blocks) {
          if (!block.trim()) continue;
          let event = 'message';
          let dataStr = '';

          for (const line of block.split('\n')) {
            if (line.startsWith('event: ')) {
              event = line.slice(7).trim();
            } else if (line.startsWith('data: ')) {
              dataStr = line.slice(6).trim();
            }
          }

          if (dataStr) {
            try {
              const parsed = JSON.parse(dataStr);
              if (event === 'tool_call') {
                callbacks.onToolCall?.(parsed);
              } else if (event === 'tool_result') {
                callbacks.onToolResult?.(parsed);
              } else if (event === 'delta') {
                callbacks.onDelta?.(parsed.text);
              } else if (event === 'done') {
                callbacks.onDone?.(parsed);
                return;
              } else if (event === 'error') {
                callbacks.onError?.(parsed.error);
                return;
              }
            } catch {
              return connectionError();
            }
          }
        }
      }
    } catch {
      connectionError();
    } finally {
      reader.releaseLock();
    }
  },
};

export const apiClient = api;
