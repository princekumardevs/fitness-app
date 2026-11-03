import type {
  IPlanDay,
  ISession,
  ISetLog,
  IDailyLog,
  WeightTrendPoint,
  ProgressionSuggestion,
  VolumeSummary,
  DeloadRecommendation,
  ExercisePRs,
  ParseLogResponse,
  IMeasurement,
} from '@fitness-app/shared';

const BASE_URL = '/api/v1';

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
  getSessions: (from?: string, to?: string) => {
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    const query = params.toString() ? `?${params.toString()}` : '';
    return request<ISession[]>(`/sessions${query}`);
  },

  createSession: (data: { date: string; planDayKey: string }) =>
    request<ISession>('/sessions', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  getSession: (id: string) =>
    request<ISession & { sets: ISetLog[] }>(`/sessions/${id}`),

  updateSession: (id: string, data: Partial<ISession>) =>
    request<ISession>(`/sessions/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  deleteSession: (id: string) =>
    request<{ ok: boolean }>(`/sessions/${id}`, {
      method: 'DELETE',
    }),

  // Sets
  createSet: (
    sessionId: string,
    data: Omit<ISetLog, '_id' | 'sessionId'>,
  ) =>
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

  getLastSets: (exerciseSlug: string, beforeDate?: string) => {
    const query = beforeDate ? `?beforeDate=${encodeURIComponent(beforeDate)}` : '';
    return request<{ sessionId: string | null; sessionDate: string | null; sets: ISetLog[] }>(
      `/exercises/${exerciseSlug}/last-sets${query}`,
    );
  },

  // Daily logs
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
    request<ProgressionSuggestion>(`/insights/progression?exercise=${encodeURIComponent(exerciseSlug)}`),

  getVolumeInsights: (weekDate?: string) => {
    const query = weekDate ? `?week=${encodeURIComponent(weekDate)}` : '';
    return request<VolumeSummary>(`/insights/volume${query}`);
  },

  getDeloadInsights: () => request<DeloadRecommendation>('/insights/deload'),

  getLiftInsights: (exerciseSlug: string) =>
    request<ExercisePRs>(`/insights/lifts?exercise=${encodeURIComponent(exerciseSlug)}`),

  // Quick Log Parser (Gemini)
  parseQuickLog: (text: string) =>
    request<ParseLogResponse>('/log/parse', {
      method: 'POST',
      body: JSON.stringify({ text }),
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
      entity: 'session' | 'set' | 'daily';
      action: 'upsert' | 'delete';
      clientId: string;
      updatedAt: string;
      payload: Record<string, unknown>;
    }>,
  ) =>
    request<{
      results: Array<{
        id: string;
        status: 'applied' | 'skipped' | 'conflict';
        error?: string;
      }>;
    }>('/sync', {
      method: 'POST',
      body: JSON.stringify({ operations }),
    }),
};

export const apiClient = api;
