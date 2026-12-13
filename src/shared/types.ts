export type StationId =
  | 'basco_airport'
  | 'itbayat_airport'
  | 'sabtang_port'
  | 'ivana_port'
  | 'mahatao_coast'
  | 'uyugan_coast';

export interface BatanesStation {
  id: StationId;
  name: string;
  municipality: string;
  code: string;
  icao?: string;
  kind: 'airport' | 'port' | 'coastal';
  lat: number;
  lon: number;
  elevationM: number;
  runwayHeadingDeg?: number;
  runwayLabel?: string;
  description: string;
}

export type AdvisoryBand = 'NOMINAL' | 'WATCH' | 'ELEVATED' | 'SEVERE';

export interface RunwayWindAnalysis {
  runwayLabel: string;
  primaryHeadingDeg: number;
  reciprocalHeadingDeg: number;
  bestRunwayEnd: string;
  headwindKt: number;
  tailwindKt: number;
  crosswindKt: number;
  crosswindGustKt: number | null;
  crosswindSide: 'Left' | 'Right' | 'Aligned';
}

export interface MaritimeCondition {
  waveHeightM: number | null;
  wavePeriodS: number | null;
  waveDirectionDeg: number | null;
  swellHeightM: number | null;
  beaufortForce: number | null;
  beaufortLabel: string;
  douglasScale: number | null;
  douglasLabel: string;
  crossingAdvisory: AdvisoryBand;
  crossingSummary: string;
}

export interface MetarObservation {
  icaoId: string;
  stationLabel: string;
  rawOb: string;
  observedAtIso: string;
  observedAtManila: string;
  tempC: number | null;
  dewpointC: number | null;
  windDirDeg: number | null;
  windSpeedKt: number | null;
  windGustKt: number | null;
  altimeterHpa: number | null;
  visibilityStatuteMi: string | null;
  flightCategory: string | null;
  source: 'NOAA Aviation Weather Center';
}

export interface ProviderFreshness {
  openMeteoStatus: 'live' | 'cached' | 'unavailable';
  openMeteoFetchedAtManila: string;
  openMeteoAgeSeconds: number;
  marineStatus: 'live' | 'unavailable';
  metarStatus: 'live' | 'not_reporting' | 'unavailable';
  metarNote: string;
}

export interface WeatherRevisionDelta {
  comparedToManila: string;
  tempDeltaC: number | null;
  windDeltaKt: number | null;
  gustDeltaKt: number | null;
  pressureDeltaHpa: number | null;
  rainDeltaMm: number | null;
  previousBand: AdvisoryBand;
  currentBand: AdvisoryBand;
  significantChange: boolean;
  summary: string;
}

export interface ForecastRevisionRecord {
  id: string;
  stationId: StationId;
  recordedAtIso: string;
  recordedAtManila: string;
  temperatureC: number | null;
  windSpeedKt: number | null;
  windGustsKt: number | null;
  surfacePressureHpa: number | null;
  precipitationMm: number | null;
  advisoryBand: AdvisoryBand;
}

export interface CurrentWeatherTelemetry {
  dataKind: 'nwp_model_estimate';
  observedAtIso: string;
  observedAtManila: string;
  temperatureC: number | null;
  apparentTemperatureC: number | null;
  heatIndexC: number | null;
  dewPointC: number | null;
  relativeHumidityPct: number | null;
  windSpeedKmh: number | null;
  windSpeedKt: number | null;
  windGustsKmh: number | null;
  windGustsKt: number | null;
  windDirectionDeg: number | null;
  windCardinal: string;
  precipitationMm: number | null;
  rainMm: number | null;
  precipitationProbabilityPct: number | null;
  cloudCoverPct: number | null;
  surfacePressureHpa: number | null;
  visibilityM: number | null;
  uvIndex: number | null;
  capeJkg: number | null;
  thunderstormRisk: 'NONE' | 'POSSIBLE' | 'ACTIVE';
  isDay: boolean | null;
  weatherCode: number | null;
  conditionLabel: string;
  conditionCategory: 'clear' | 'cloudy' | 'fog' | 'rain' | 'storm' | 'unknown';
  sunriseManila: string | null;
  sunsetManila: string | null;
}

export interface HourlyForecastPoint {
  timeIso: string;
  manilaLabel: string;
  manilaDateKey: string;
  hourManila: number;
  temperatureC: number | null;
  apparentTemperatureC: number | null;
  relativeHumidityPct: number | null;
  dewPointC: number | null;
  precipitationProbabilityPct: number | null;
  precipitationMm: number | null;
  weatherCode: number | null;
  conditionLabel: string;
  windSpeedKmh: number | null;
  windSpeedKt: number | null;
  windGustsKmh: number | null;
  windGustsKt: number | null;
  windDirectionDeg: number | null;
  windCardinal: string;
  cloudCoverPct: number | null;
  visibilityM: number | null;
  surfacePressureHpa: number | null;
  capeJkg: number | null;
  thunderstormRisk: 'NONE' | 'POSSIBLE' | 'ACTIVE';
  waveHeightM: number | null;
  crosswindKt: number | null;
  advisoryBand: AdvisoryBand;
}

export interface DailyForecastPoint {
  dateKey: string;
  manilaDateLabel: string;
  weekdayShort: string;
  weatherCode: number | null;
  conditionLabel: string;
  tempMaxC: number | null;
  tempMinC: number | null;
  apparentTempMaxC: number | null;
  precipitationSumMm: number | null;
  precipitationProbabilityMaxPct: number | null;
  windSpeedMaxKmh: number | null;
  windSpeedMaxKt: number | null;
  windGustsMaxKmh: number | null;
  windGustsMaxKt: number | null;
  windDirectionDominantDeg: number | null;
  windCardinal: string;
  uvIndexMax: number | null;
  sunriseManila: string | null;
  sunsetManila: string | null;
  waveHeightMaxM: number | null;
  advisoryBand: AdvisoryBand;
}

export interface WeatherRiskBreakdown {
  overallBand: AdvisoryBand;
  severityIndex: number;
  windFactor: number;
  crosswindFactor: number;
  precipitationFactor: number;
  visibilityFactor: number;
  marineFactor: number;
  primaryDrivers: string[];
  aviationComplianceNotice: string;
}

export interface StationWeatherBundle {
  station: BatanesStation;
  fetchedAtIso: string;
  fetchedAtManila: string;
  source: 'open-meteo';
  dataDistinctionNote: string;
  marineAvailable: boolean;
  providerFreshness: ProviderFreshness;
  officialMetar: MetarObservation | null;
  revisionDelta: WeatherRevisionDelta | null;
  current: CurrentWeatherTelemetry;
  runwayWind: RunwayWindAnalysis | null;
  maritime: MaritimeCondition;
  risk: WeatherRiskBreakdown;
  hourly48h: HourlyForecastPoint[];
  daily7d: DailyForecastPoint[];
}

export interface StationSummarySnapshot {
  station: BatanesStation;
  observedAtManila: string;
  temperatureC: number | null;
  windSpeedKt: number | null;
  windGustsKt: number | null;
  windDirectionDeg: number | null;
  windCardinal: string;
  precipitationMm: number | null;
  cloudCoverPct: number | null;
  visibilityM: number | null;
  surfacePressureHpa: number | null;
  waveHeightM: number | null;
  thunderstormRisk: 'NONE' | 'POSSIBLE' | 'ACTIVE';
  conditionLabel: string;
  advisoryBand: AdvisoryBand;
  crosswindKt: number | null;
}

export interface RadarFrame {
  time: number;
  manilaLabel: string;
  tileUrlTemplate: string;
}

export interface MapLayerCatalogResponse {
  fetchedAtIso: string;
  fetchedAtManila: string;
  precipitationRadar: {
    available: boolean;
    provider: string;
    attribution: string;
    legend: string;
    error: string | null;
    frames: RadarFrame[];
  };
  satelliteImagery: {
    available: boolean;
    provider: string;
    product: string;
    attribution: string;
    license: string;
    dateUtc: string;
    manilaLabel: string;
    tileUrlTemplate: string | null;
    maxNativeZoom: number;
    note: string;
  };
  tropicalCyclone: {
    available: boolean;
    provider: string;
    status: 'UNAVAILABLE_REQUIRES_PAGASA_FEED';
    officialUrl: string;
    note: string;
  };
  flightCorridors: {
    id: string;
    label: string;
    from: { code: string; name: string; lat: number; lon: number };
    to: { code: string; name: string; lat: number; lon: number };
    carriers: string;
  }[];
}

export type AICapabilityId =
  | 'weather_interpretation'
  | 'hourly_analysis'
  | 'three_day_analysis'
  | 'seven_day_analysis'
  | 'tropical_cyclone_interpretation'
  | 'airport_comparison'
  | 'forecast_change_analysis'
  | 'passenger_assistant'
  | 'personalized_travel_briefing'
  | 'notification_summarization';

export type AILanguage = 'en' | 'fil' | 'bilingual';

export interface AICapabilityDefinition {
  id: AICapabilityId;
  code: string;
  title: string;
  shortTitle: string;
  category: 'Weather' | 'Forecast' | 'Aviation' | 'Traveler' | 'Operations';
  description: string;
  requiresQuestion?: boolean;
}

export interface AIAnalysisRecord {
  id: string;
  userId: string | null;
  capabilityId: AICapabilityId;
  capabilityCode: string;
  capabilityTitle: string;
  stationId: StationId;
  stationName: string;
  language: AILanguage;
  question?: string;
  model: string;
  fallbackUsed: boolean;
  fallbackReason?: string;
  timestampValidated: boolean;
  sources: string[];
  generatedAtIso: string;
  generatedAtManila: string;
  summary: string;
  sections: {
    heading: string;
    body: string;
  }[];
  advisoryBand: AdvisoryBand;
  complianceDisclaimer: string;
}

export interface AIUsageMetrics {
  configuredModel: string;
  geminiConfigured: boolean;
  totalRequests: number;
  geminiSuccessCount: number;
  fallbackCount: number;
  deduplicatedCacheHits: number;
  lastError: string | null;
}

export type AdapterStatusCode =
  | 'CONFIGURED_READY'
  | 'UNAVAILABLE_CREDENTIALS_REQUIRED'
  | 'UPSTREAM_ERROR';

export interface OfficialFlightStatusRecord {
  airline: string;
  flightNumber: string;
  departureAirport: string;
  arrivalAirport: string;
  scheduledDepartureManila: string;
  scheduledArrivalManila: string | null;
  estimatedDepartureManila: string | null;
  estimatedArrivalManila: string | null;
  officialStatus: string;
  lastProviderUpdateManila: string;
  sourceVerified: boolean;
}

export interface AirlineAdapterStatus {
  id: 'pal' | 'skyjet' | 'sunlight_air' | 'caap_notam' | 'pagasa' | 'aviation_metar';
  providerName: string;
  carrierCode: string;
  routesCovered: string;
  status: AdapterStatusCode;
  configured: boolean;
  missingEnvVars: string[];
  officialVerificationUrl: string;
  lastCheckedManila: string;
  message: string;
  flights: OfficialFlightStatusRecord[];
  metars?: MetarObservation[];
}

export type UserRole = 'user' | 'admin';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  createdAtIso: string;
  authProvider: 'supabase' | 'local';
}

export interface UserPreferences {
  userId: string;
  defaultStationId: StationId;
  preferredLanguage: AILanguage;
  windUnit: 'kt' | 'kmh';
  quietHoursEnabled: boolean;
  quietStartHourManila: number;
  quietEndHourManila: number;
  browserPushEnabled: boolean;
  updatedAtIso: string;
}

export interface SavedTrip {
  id: string;
  userId: string;
  title: string;
  route: string;
  stationId: StationId;
  travelDate: string;
  flightNumberOptional: string;
  remind7d: boolean;
  remind3d: boolean;
  remindSameDay: boolean;
  notifyWeatherChange: boolean;
  notes: string;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface AlertSubscription {
  id: string;
  userId: string;
  stationId: StationId;
  label: string;
  channel: 'in_app' | 'email' | 'sms' | 'browser_push';
  destination: string;
  minWindKt: number;
  minGustKt: number;
  minRainMm: number;
  minWaveM: number;
  enabled: boolean;
  unsubscribeToken?: string;
  createdAtIso: string;
  updatedAtIso: string;
}

export type NotificationCategory =
  | 'threshold_alert'
  | 'trip_7d'
  | 'trip_3d'
  | 'trip_same_day'
  | 'weather_change'
  | 'official_bulletin'
  | 'airline_status';

export interface NotificationLogRecord {
  id: string;
  userId: string;
  subscriptionId: string | null;
  tripId?: string | null;
  stationId: StationId;
  category: NotificationCategory;
  dedupeKey: string;
  channel: 'in_app' | 'email' | 'sms' | 'browser_push';
  destinationMasked: string;
  severity: AdvisoryBand;
  title: string;
  message: string;
  deliveryStatus:
    | 'logged_in_app'
    | 'queued_dry_run'
    | 'suppressed_quiet_hours'
    | 'credentials_unavailable'
    | 'failed';
  retryCount: number;
  failedReason?: string | null;
  createdAtIso: string;
  createdAtManila: string;
}

export interface MonitoringRule {
  id: string;
  stationId: StationId;
  name: string;
  windThresholdKt: number;
  gustThresholdKt: number;
  rainThresholdMm: number;
  waveThresholdM: number;
  enabled: boolean;
  updatedAtIso: string;
}

export interface MonitoringRunRecord {
  id: string;
  triggeredBy: 'scheduler' | 'manual_admin' | 'manual_user';
  executedAtIso: string;
  executedAtManila: string;
  stationsChecked: number;
  alertsTriggered: number;
  tripRemindersTriggered: number;
  highestAdvisoryBand: AdvisoryBand;
  summary: string;
  findings: {
    stationId: StationId;
    stationName: string;
    windKt: number | null;
    gustKt: number | null;
    rainMm: number | null;
    waveM: number | null;
    advisoryBand: AdvisoryBand;
    triggeredRules: string[];
  }[];
}

export interface AuditLogRecord {
  id: string;
  actorUserId: string | null;
  actorEmail: string;
  action: string;
  target: string;
  detail: string;
  createdAtIso: string;
  createdAtManila: string;
}

export interface IntegrationHealthSnapshot {
  checkedAtManila: string;
  nodeEnv: string;
  database: {
    provider: 'supabase' | 'local_fallback';
    supabaseConfigured: boolean;
    localFallbackAllowed: boolean;
    missingEnvVars: string[];
    statusLabel: string;
  };
  gemini: {
    configured: boolean;
    model: string;
    statusLabel: string;
    usage: AIUsageMetrics;
  };
  weather: {
    provider: string;
    marineProvider: string;
    radarProvider: string;
    satelliteProvider: string;
    metarProvider: string;
    configured: boolean;
    statusLabel: string;
  };
  notifications: {
    externalEnabled: boolean;
    emailProviderConfigured: boolean;
    smsProviderConfigured: boolean;
    missingEnvVars: string[];
    statusLabel: string;
  };
  airlines: AirlineAdapterStatus[];
  monitoring: {
    schedulerActive: boolean;
    intervalMs: number;
    lastRunManila: string | null;
    totalRuns: number;
  };
}

// -------------------- PUBLIC ACCESS CONVERSION 5.0 CONTRACTS --------------------

export type FlightAirportCode = 'MNL' | 'CRK' | 'BSO' | 'RPUY';

export interface FlightAirportSpec {
  code: FlightAirportCode;
  icao: string;
  name: string;
  city: string;
  lat: number;
  lon: number;
  elevationM: number;
  runwayHeadingDeg?: number;
  runwayLabel?: string;
  stationId?: StationId;
}

export interface PublicRuntimeConfig {
  appName: string;
  owner: string;
  timezone: string;
  publicMode: boolean;
  publicLoginRequired: boolean;
  publicWeatherEnabled: boolean;
  publicAiEnabled: boolean;
  publicAiMaxRequestsPerHour: number;
  publicAiDailyLimit: number;
  publicTripPlannerEnabled: boolean;
  publicMapEnabled: boolean;
  publicReportsEnabled: boolean;
  publicAlertsEnabled: boolean;
  publicMarineEnabled: boolean;
  privateAccountPortalEnabled: boolean;
  adminEnabled: boolean;
  externalNotificationsEnabled: boolean;
}

export interface AirportSlotSnapshot {
  airport: FlightAirportSpec;
  fetchedAtManila: string;
  current: CurrentWeatherTelemetry;
  targetDate: string;
  targetTimeManila: string | null;
  matchedHourly: HourlyForecastPoint | null;
  matchedDaily: DailyForecastPoint | null;
  runwayWind: RunwayWindAnalysis | null;
  officialMetar: MetarObservation | null;
  risk: WeatherRiskBreakdown;
  dataAvailabilityNote: string;
}

export interface AirportComparisonResponse {
  generatedAtIso: string;
  generatedAtManila: string;
  travelDate: string;
  departureTime: string | null;
  arrivalTime: string | null;
  flightNumberOptional: string;
  departure: AirportSlotSnapshot;
  arrival: AirportSlotSnapshot;
  comparison: {
    tempDiffC: number | null;
    windDiffKt: number | null;
    gustDiffKt: number | null;
    rainDiffMm: number | null;
    visibilityDiffKm: number | null;
  };
  officialFlightStatusNote: string;
  aiBriefing: AIAnalysisRecord | null;
  complianceDisclaimer: string;
}

export interface SessionTripInput {
  id: string;
  title: string;
  departureCode: FlightAirportCode;
  destinationCode: FlightAirportCode;
  departureDate: string;
  returnDate: string;
  departureTime: string;
  arrivalTime: string;
  flightNumberOptional: string;
  preferences: {
    includeMarine: boolean;
    lightPacking: boolean;
    outdoorPhotography: boolean;
    familyTravel: boolean;
  };
}

export interface AlternativeDateOption {
  dateKey: string;
  manilaDateLabel: string;
  weekdayShort: string;
  departureCondition: string;
  destinationCondition: string;
  destTempMaxC: number | null;
  destTempMinC: number | null;
  destMaxWindKt: number | null;
  destMaxGustKt: number | null;
  destRainMm: number | null;
  destWaveMaxM: number | null;
  advisoryBand: AdvisoryBand;
}

export interface PublicTravelBriefingResponse {
  generatedAtIso: string;
  generatedAtManila: string;
  trip: SessionTripInput;
  departureWeather: AirportSlotSnapshot;
  destinationWeather: AirportSlotSnapshot;
  returnDayWeather: DailyForecastPoint | null;
  marineSummary: MaritimeCondition | null;
  recommendedClothing: string[];
  packingChecklist: string[];
  preparationReminders: string[];
  relevantAdvisories: PublicWeatherAlert[];
  alternativeDates: AlternativeDateOption[];
  aiBriefing: AIAnalysisRecord | null;
  complianceDisclaimer: string;
}

export type PublicAlertCategory =
  | 'aviation'
  | 'marine'
  | 'rainfall'
  | 'wind'
  | 'thunderstorms'
  | 'tropical_cyclones';

export interface PublicWeatherAlert {
  id: string;
  title: string;
  category: PublicAlertCategory;
  kind: 'official_source' | 'meteorological_indicator' | 'forecast_revision';
  severity: AdvisoryBand;
  affectedLocation: string;
  issuedAtManila: string;
  expiresAtManila: string | null;
  source: string;
  officialSourceUrl: string;
  status: 'Active' | 'Monitoring' | 'Unavailable — Official Portal Required';
  explanation: string;
}

export interface PublicWeatherAlertsResponse {
  generatedAtIso: string;
  generatedAtManila: string;
  officialNotice: string;
  alerts: PublicWeatherAlert[];
  metars: MetarObservation[];
}

export interface MarineHourlyPoint {
  timeIso: string;
  manilaLabel: string;
  manilaDateKey: string;
  waveHeightM: number | null;
  waveDirectionDeg: number | null;
  wavePeriodS: number | null;
  swellHeightM: number | null;
  swellDirectionDeg: number | null;
  seaSurfaceTempC: number | null;
  windSpeedKt: number | null;
  windGustsKt: number | null;
}

export interface PublicMarineStationReport {
  station: BatanesStation;
  observedAtManila: string;
  marineAvailable: boolean;
  maritime: MaritimeCondition;
  swellDirectionDeg: number | null;
  swellDirectionCardinal: string;
  seaSurfaceTempC: number | null;
  windSpeedKt: number | null;
  windGustsKt: number | null;
  windCardinal: string;
  hourly48h: MarineHourlyPoint[];
  limitationsNote: string;
}

export interface PublicMarineWeatherResponse {
  generatedAtIso: string;
  generatedAtManila: string;
  provider: string;
  maritimeComplianceNotice: string;
  stations: PublicMarineStationReport[];
}

export type PublicReportType =
  | 'current_weather'
  | 'hourly_weather'
  | 'three_day_forecast'
  | 'seven_day_forecast'
  | 'airport_comparison'
  | 'travel_briefing'
  | 'marine_weather'
  | 'public_advisories'
  | 'ai_travel_report';

export interface PublicReportPayload {
  reportType: PublicReportType;
  title: string;
  generatedAtManila: string;
  selectedLocations: string[];
  forecastDates: string;
  dataSources: string[];
  dataFreshness: string;
  summary: string;
  sections: { heading: string; lines: string[] }[];
  tableHeaders?: string[];
  tableRows?: string[][];
  advisories: string[];
  disclaimer: string;
}

