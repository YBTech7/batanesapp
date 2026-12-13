import type {
  AIAnalysisRecord,
  AICapabilityDefinition,
  AICapabilityId,
  AILanguage,
  AIUsageMetrics,
  AirlineAdapterStatus,
  AirportComparisonResponse,
  AlertSubscription,
  AlternativeDateOption,
  AuditLogRecord,
  AuthUser,
  FlightAirportCode,
  ForecastRevisionRecord,
  IntegrationHealthSnapshot,
  MapLayerCatalogResponse,
  MetarObservation,
  MonitoringRule,
  MonitoringRunRecord,
  NotificationLogRecord,
  PublicMarineWeatherResponse,
  PublicReportPayload,
  PublicReportType,
  PublicRuntimeConfig,
  PublicTravelBriefingResponse,
  PublicWeatherAlertsResponse,
  SavedTrip,
  SessionTripInput,
  StationId,
  StationSummarySnapshot,
  StationWeatherBundle,
  UserPreferences,
} from '../shared/types.ts';

// Bearer session token is kept strictly in JS memory (never localStorage/sessionStorage)
let inMemoryAuthToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
}

async function apiRequest<T>(url: string, options: RequestInit = {}): Promise<T> {
  if (import.meta.env.MODE === "pages") {
    const { publicRequest } = await import("../pages/publicRequest.ts");
    return await publicRequest(url, options) as T;
  }
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryAuthToken) {
    headers.set('Authorization', `Bearer ${inMemoryAuthToken}`);
  }

  const res = await fetch(url, {
    ...options,
    headers,
  });

  const text = await res.text();
  let data: unknown = null;
  let parsedJson = false;
  if (text) {
    try {
      data = JSON.parse(text);
      parsedJson = true;
    } catch {
      data = { error: text };
    }
  }

  if (!res.ok) {
    const errMsg =
      typeof data === 'object' && data !== null && 'error' in data
        ? String((data as { error: unknown }).error)
        : `Request failed with HTTP ${res.status}`;
    throw new Error(errMsg);
  }
  if (!parsedJson || data === null) {
    throw new Error('API server returned an unexpected non-JSON response. Please click Refresh Live Feed.');
  }
  return data as T;
}

export const skyguardApi = {
  // Weather, Revisions, METARs & Map Layers
  getWeatherSummary: (refresh = false) =>
    apiRequest<{ fetchedAtManila: string; summaries: StationSummarySnapshot[] }>(
      `/api/weather/summary${refresh ? '?refresh=true' : ''}`
    ),

  getStationWeather: (stationId: StationId, refresh = false) =>
    apiRequest<StationWeatherBundle>(
      `/api/weather/station/${encodeURIComponent(stationId)}${refresh ? '?refresh=true' : ''}`
    ),

  getWeatherRevisions: (stationId: StationId) =>
    apiRequest<{ stationId: StationId; revisions: ForecastRevisionRecord[] }>(
      `/api/weather/revisions/${encodeURIComponent(stationId)}`
    ),

  getOfficialMetars: (refresh = false) =>
    apiRequest<{
      available: boolean;
      fetchedAtManila: string;
      observations: MetarObservation[];
      note: string;
    }>(`/api/weather/metars${refresh ? '?refresh=true' : ''}`),

  getPointWeather: (lat: number, lon: number) =>
    apiRequest<StationWeatherBundle>(
      `/api/weather/point?lat=${encodeURIComponent(lat.toFixed(4))}&lon=${encodeURIComponent(lon.toFixed(4))}`
    ),

  getMapLayers: (refresh = false) =>
    apiRequest<MapLayerCatalogResponse>(
      `/api/weather/map-layers${refresh ? '?refresh=true' : ''}`
    ),

  // Public Access Conversion 5.0 Endpoints (Zero Login Required)
  getPublicConfig: () => apiRequest<PublicRuntimeConfig>('/api/public/config'),

  getAirportComparison: (payload: {
    departureCode: FlightAirportCode;
    arrivalCode: FlightAirportCode;
    travelDate: string;
    departureTime?: string | null;
    arrivalTime?: string | null;
    flightNumberOptional?: string;
    includeAi?: boolean;
    language?: AILanguage;
  }) =>
    apiRequest<AirportComparisonResponse>('/api/public/airport-comparison', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getPublicTravelBriefing: (payload: {
    trip: SessionTripInput;
    includeAi?: boolean;
    language?: AILanguage;
  }) =>
    apiRequest<PublicTravelBriefingResponse>('/api/public/travel-briefing', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  compareTravelDates: (payload: {
    departureCode: FlightAirportCode;
    destinationCode: FlightAirportCode;
  }) =>
    apiRequest<{
      generatedAtManila: string;
      departureCode: FlightAirportCode;
      destinationCode: FlightAirportCode;
      dates: AlternativeDateOption[];
    }>('/api/public/compare-dates', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getPublicWeatherAlerts: (refresh = false) =>
    apiRequest<PublicWeatherAlertsResponse>(
      `/api/public/weather-alerts${refresh ? '?refresh=true' : ''}`
    ),

  getPublicMarineWeather: (refresh = false) =>
    apiRequest<PublicMarineWeatherResponse>(
      `/api/public/marine-weather${refresh ? '?refresh=true' : ''}`
    ),

  generatePublicReport: (payload: {
    reportType: PublicReportType;
    stationId?: StationId;
    departureCode?: FlightAirportCode;
    arrivalCode?: FlightAirportCode;
    travelDate?: string;
    trip?: SessionTripInput;
    aiRecord?: {
      capabilityTitle: string;
      summary: string;
      sections: { heading: string; body: string }[];
      generatedAtManila: string;
      sources: string[];
    };
  }) =>
    apiRequest<PublicReportPayload>('/api/public/reports', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // AI Capabilities (AI-01 through AI-10)
  getAICapabilities: () =>
    apiRequest<{
      model: string;
      configured: boolean;
      usage: AIUsageMetrics;
      capabilities: AICapabilityDefinition[];
    }>('/api/ai/capabilities'),

  runAIAnalysis: (payload: {
    capabilityId: AICapabilityId;
    stationId: StationId;
    language?: AILanguage;
    question?: string;
    tripContext?: SessionTripInput;
  }) =>
    apiRequest<AIAnalysisRecord>('/api/ai/analyze', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getAIHistory: () => apiRequest<{ history: AIAnalysisRecord[] }>('/api/ai/history'),

  // Airlines & Integrations
  getAirlineStatuses: () =>
    apiRequest<{ adapters: AirlineAdapterStatus[] }>('/api/airlines/status'),

  testAirlineAdapter: (adapterId: string) =>
    apiRequest<AirlineAdapterStatus>(`/api/airlines/${encodeURIComponent(adapterId)}/test`, {
      method: 'POST',
    }),

  getIntegrationsStatus: () => apiRequest<IntegrationHealthSnapshot>('/api/integrations/status'),

  // Auth, Recovery, Profile & Preferences
  getBootstrapStatus: () =>
    apiRequest<{
      hasAdmin: boolean;
      requiresPasscode: boolean;
      canClaimFirstAdmin: boolean;
      databaseProvider: 'supabase' | 'local_fallback';
    }>('/api/auth/bootstrap-status'),

  register: (payload: { email: string; fullName: string; password: string }) =>
    apiRequest<{ user: AuthUser; token: string }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  claimAdmin: (payload: {
    email: string;
    fullName: string;
    password: string;
    passcode?: string;
  }) =>
    apiRequest<{ user: AuthUser; token: string }>('/api/auth/admin-bootstrap', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string }) =>
    apiRequest<{ user: AuthUser; token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  logout: () =>
    apiRequest<{ ok: boolean }>('/api/auth/logout', {
      method: 'POST',
    }),

  updateProfile: (payload: { fullName: string }) =>
    apiRequest<{ user: AuthUser }>('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  requestPasswordRecovery: (payload: { email: string }) =>
    apiRequest<{
      message: string;
      externalEmailDispatched: boolean;
      localCaptureToken?: string;
      expiresAtIso?: string;
    }>('/api/auth/recover/request', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  confirmPasswordRecovery: (payload: { token: string; newPassword: string }) =>
    apiRequest<{ reset: boolean; message: string }>('/api/auth/recover/confirm', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getPreferences: () => apiRequest<{ preferences: UserPreferences }>('/api/preferences'),

  savePreferences: (
    patch: Partial<
      Pick<
        UserPreferences,
        | 'defaultStationId'
        | 'preferredLanguage'
        | 'windUnit'
        | 'quietHoursEnabled'
        | 'quietStartHourManila'
        | 'quietEndHourManila'
        | 'browserPushEnabled'
      >
    >
  ) =>
    apiRequest<{ preferences: UserPreferences }>('/api/preferences', {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),

  // Saved Trips
  getTrips: () => apiRequest<{ trips: SavedTrip[] }>('/api/trips'),

  createTrip: (
    payload: Omit<SavedTrip, 'id' | 'userId' | 'createdAtIso' | 'updatedAtIso'>
  ) =>
    apiRequest<{ trip: SavedTrip }>('/api/trips', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteTrip: (id: string) =>
    apiRequest<{ deleted: boolean }>(`/api/trips/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  // Subscriptions & Notifications
  getSubscriptions: () =>
    apiRequest<{ subscriptions: AlertSubscription[] }>('/api/subscriptions'),

  createSubscription: (
    payload: Omit<
      AlertSubscription,
      'id' | 'userId' | 'unsubscribeToken' | 'createdAtIso' | 'updatedAtIso'
    >
  ) =>
    apiRequest<{ subscription: AlertSubscription }>('/api/subscriptions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateSubscription: (
    id: string,
    patch: Partial<
      Pick<
        AlertSubscription,
        | 'label'
        | 'stationId'
        | 'channel'
        | 'destination'
        | 'minWindKt'
        | 'minGustKt'
        | 'minRainMm'
        | 'minWaveM'
        | 'enabled'
      >
    >
  ) =>
    apiRequest<{ subscription: AlertSubscription }>(
      `/api/subscriptions/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }
    ),

  unsubscribeByToken: (token: string) =>
    apiRequest<{ unsubscribed: boolean }>('/api/subscriptions/unsubscribe', {
      method: 'POST',
      body: JSON.stringify({ token }),
    }),

  deleteSubscription: (id: string) =>
    apiRequest<{ deleted: boolean }>(`/api/subscriptions/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  getNotifications: () =>
    apiRequest<{
      providerStatus: IntegrationHealthSnapshot['notifications'];
      notifications: NotificationLogRecord[];
    }>('/api/notifications'),

  // Monitoring & Admin
  getMonitoringRuns: () =>
    apiRequest<{
      schedulerActive: boolean;
      intervalMs: number;
      runs: MonitoringRunRecord[];
    }>('/api/monitoring/runs'),

  triggerMonitoringSweep: () =>
    apiRequest<{ run: MonitoringRunRecord }>('/api/monitoring/run', {
      method: 'POST',
    }),

  getAdminOverview: () =>
    apiRequest<{
      users: AuthUser[];
      rules: MonitoringRule[];
      runs: MonitoringRunRecord[];
      auditLogs: AuditLogRecord[];
      schedulerActive: boolean;
      intervalMs: number;
    }>('/api/admin/overview'),

  saveMonitoringRule: (rule: Omit<MonitoringRule, 'updatedAtIso'>) =>
    apiRequest<{ rule: MonitoringRule }>('/api/admin/monitoring-rules', {
      method: 'PUT',
      body: JSON.stringify(rule),
    }),

  toggleScheduler: (enabled: boolean) =>
    apiRequest<{ schedulerActive: boolean }>('/api/admin/scheduler', {
      method: 'POST',
      body: JSON.stringify({ enabled }),
    }),
};
