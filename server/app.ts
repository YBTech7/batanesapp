import crypto from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import type {
  AICapabilityId,
  AuthUser,
  IntegrationHealthSnapshot,
  StationId,
} from '../src/shared/types.ts';
import {
  AI_CAPABILITIES,
  BATANES_STATIONS,
  formatManilaDateTime,
} from '../src/shared/weatherMath.ts';
import { getAllAirlineAdapterStatuses, testSingleAirlineAdapter } from './services/airlineAdapters.ts';
import {
  dbService,
  getSupabaseConfigStatus,
  signSessionToken,
  verifySessionToken,
} from './services/databaseService.ts';
import {
  getAIUsageMetrics,
  getConfiguredGeminiModel,
  isGeminiConfigured,
  runSkyGuardAIAnalysis,
} from './services/geminiService.ts';
import {
  executeMonitoringSweep,
  getMonitoringIntervalMs,
  getNotificationProviderStatus,
  isMonitoringSchedulerActive,
  startAutomatedMonitoringScheduler,
  stopAutomatedMonitoringScheduler,
} from './services/monitoringService.ts';
import {
  buildAirportComparison,
  buildPublicTravelBriefing,
  compareTravelDates,
  generatePublicReport,
  getPublicRuntimeConfig,
  getPublicWeatherAlerts,
} from './services/publicService.ts';
import {
  getAllStationSummaries,
  getMapLayerCatalog,
  getOfficialAviationMetars,
  getPointWeatherProbe,
  getPublicMarineWeather,
  getStationWeather,
} from './services/weatherService.ts';

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthUser;
      authToken?: string;
    }
  }
}

const STATION_IDS = BATANES_STATIONS.map((s) => s.id) as [StationId, ...StationId[]];
const CAPABILITY_IDS = AI_CAPABILITIES.map((c) => c.id) as [AICapabilityId, ...AICapabilityId[]];

// Sliding-window in-memory rate limiter (no external Redis dependency required)
function createRateLimiter(maxRequests: number, windowMs: number) {
  const buckets = new Map<string, number[]>();
  return (req: Request, res: Response, next: NextFunction) => {
    if (process.env.VITEST === 'true' && req.headers['x-enforce-ratelimit'] !== 'true') {
      next();
      return;
    }
    const key = `${req.ip || 'unknown'}:${req.baseUrl}${req.path}`;
    const now = Date.now();
    const recent = (buckets.get(key) ?? []).filter((ts) => now - ts < windowMs);
    if (recent.length >= maxRequests) {
      res.setHeader('Retry-After', String(Math.ceil(windowMs / 1000)));
      res.status(429).json({ error: 'Too many requests. Please wait before trying again.' });
      return;
    }
    recent.push(now);
    buckets.set(key, recent);
    next();
  };
}

const authRateLimit = createRateLimiter(25, 15 * 60 * 1000);
const aiRateLimit = createRateLimiter(25, 10 * 60 * 1000);

const registerSchema = z.object({
  email: z.string().trim().email().max(160),
  fullName: z.string().trim().min(2).max(100),
  password: z.string().min(8).max(128),
});

const loginSchema = z.object({
  email: z.string().trim().email().max(160),
  password: z.string().min(1).max(128),
});

const adminBootstrapSchema = z.object({
  email: z.string().trim().email().max(160),
  fullName: z.string().trim().min(2).max(100),
  password: z.string().min(10).max(128),
  passcode: z.string().max(128).optional(),
});

const recoveryRequestSchema = z.object({
  email: z.string().trim().email().max(160),
});

const recoveryConfirmSchema = z.object({
  token: z.string().trim().min(12).max(128),
  newPassword: z.string().min(8).max(128),
});

const profileUpdateSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
});

const preferencesSchema = z.object({
  defaultStationId: z.enum(STATION_IDS).optional(),
  preferredLanguage: z.enum(['en', 'fil', 'bilingual']).optional(),
  windUnit: z.enum(['kt', 'kmh']).optional(),
  quietHoursEnabled: z.boolean().optional(),
  quietStartHourManila: z.number().int().min(0).max(23).optional(),
  quietEndHourManila: z.number().int().min(0).max(23).optional(),
  browserPushEnabled: z.boolean().optional(),
});

const tripCreateSchema = z.object({
  title: z.string().trim().min(2).max(90),
  route: z.string().trim().min(2).max(80),
  stationId: z.enum(STATION_IDS),
  travelDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  flightNumberOptional: z.string().trim().max(24).default(''),
  remind7d: z.boolean().default(true),
  remind3d: z.boolean().default(true),
  remindSameDay: z.boolean().default(true),
  notifyWeatherChange: z.boolean().default(true),
  notes: z.string().trim().max(400).default(''),
});

const AIRPORT_CODES = ['MNL', 'CRK', 'BSO', 'RPUY'] as const;
const REPORT_TYPES = [
  'current_weather',
  'hourly_weather',
  'three_day_forecast',
  'seven_day_forecast',
  'airport_comparison',
  'travel_briefing',
  'marine_weather',
  'public_advisories',
  'ai_travel_report',
] as const;

const sessionTripSchema = z.object({
  id: z.string().trim().min(1).max(80),
  title: z.string().trim().min(1).max(100),
  departureCode: z.enum(AIRPORT_CODES),
  destinationCode: z.enum(AIRPORT_CODES),
  departureDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  returnDate: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/).default(''),
  departureTime: z.string().max(10).default(''),
  arrivalTime: z.string().max(10).default(''),
  flightNumberOptional: z.string().trim().max(24).default(''),
  preferences: z
    .object({
      includeMarine: z.boolean().default(true),
      lightPacking: z.boolean().default(false),
      outdoorPhotography: z.boolean().default(false),
      familyTravel: z.boolean().default(false),
    })
    .default({
      includeMarine: true,
      lightPacking: false,
      outdoorPhotography: false,
      familyTravel: false,
    }),
});

const publicAirportComparisonSchema = z.object({
  departureCode: z.enum(AIRPORT_CODES),
  arrivalCode: z.enum(AIRPORT_CODES),
  travelDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  departureTime: z.string().max(10).optional().nullable(),
  arrivalTime: z.string().max(10).optional().nullable(),
  flightNumberOptional: z.string().trim().max(24).optional(),
  includeAi: z.boolean().default(false),
  language: z.enum(['en', 'fil', 'bilingual']).default('en'),
});

const publicTravelBriefingSchema = z.object({
  trip: sessionTripSchema,
  includeAi: z.boolean().default(false),
  language: z.enum(['en', 'fil', 'bilingual']).default('en'),
});

const publicCompareDatesSchema = z.object({
  departureCode: z.enum(AIRPORT_CODES),
  destinationCode: z.enum(AIRPORT_CODES),
});

const publicReportSchema = z.object({
  reportType: z.enum(REPORT_TYPES),
  stationId: z.enum(STATION_IDS).optional(),
  departureCode: z.enum(AIRPORT_CODES).optional(),
  arrivalCode: z.enum(AIRPORT_CODES).optional(),
  travelDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  trip: sessionTripSchema.optional(),
  aiRecord: z
    .object({
      capabilityTitle: z.string().max(200),
      summary: z.string().max(3000),
      sections: z.array(z.object({ heading: z.string().max(200), body: z.string().max(4000) })).max(8),
      generatedAtManila: z.string().max(120),
      sources: z.array(z.string().max(200)).max(10),
    })
    .optional(),
});

const aiAnalyzeSchema = z.object({
  capabilityId: z.enum(CAPABILITY_IDS),
  stationId: z.enum(STATION_IDS).default('basco_airport'),
  language: z.enum(['en', 'fil', 'bilingual']).default('en'),
  question: z.string().trim().max(600).optional(),
  tripContext: sessionTripSchema.optional(),
});

const subscriptionCreateSchema = z.object({
  stationId: z.enum(STATION_IDS),
  label: z.string().trim().min(2).max(80),
  channel: z.enum(['in_app', 'email', 'sms', 'browser_push']),
  destination: z.string().trim().max(160).default(''),
  minWindKt: z.number().min(5).max(100),
  minGustKt: z.number().min(8).max(130),
  minRainMm: z.number().min(0.5).max(100),
  minWaveM: z.number().min(0.3).max(12),
  enabled: z.boolean().default(true),
});

const subscriptionPatchSchema = subscriptionCreateSchema.partial();

const monitoringRuleSchema = z.object({
  id: z.string().trim().min(2).max(64).regex(/^[a-zA-Z0-9_-]+$/),
  stationId: z.enum(STATION_IDS),
  name: z.string().trim().min(3).max(120),
  windThresholdKt: z.number().min(5).max(100),
  gustThresholdKt: z.number().min(8).max(130),
  rainThresholdMm: z.number().min(0.5).max(100),
  waveThresholdM: z.number().min(0.3).max(12),
  enabled: z.boolean(),
});

async function resolveBearerUser(req: Request): Promise<{ user: AuthUser; token: string } | null> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  if (!token || dbService.isTokenRevoked(token)) return null;

  const localPayload = verifySessionToken(token);
  if (localPayload) {
    const user = await dbService.getUserById(localPayload.sub);
    if (user) return { user, token };
  }

  if (dbService.isSupabaseActive()) {
    const supaUser = await dbService.verifyExternalSupabaseJwt(token);
    if (supaUser) return { user: supaUser, token };
  }
  return null;
}

async function optionalAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const resolved = await resolveBearerUser(req);
  if (resolved) {
    req.authUser = resolved.user;
    req.authToken = resolved.token;
  }
  next();
}

function requirePrivatePortalEnabled(_req: Request, res: Response, next: NextFunction): void {
  const cfg = getPublicRuntimeConfig();
  if (!cfg.privateAccountPortalEnabled) {
    res.status(404).json({
      error: 'Private account portal is disabled in Public-Only Deployment Mode.',
    });
    return;
  }
  next();
}

function requireAdminPortalEnabled(_req: Request, res: Response, next: NextFunction): void {
  const cfg = getPublicRuntimeConfig();
  if (!cfg.adminEnabled) {
    res.status(404).json({
      error: 'Administrative portal is disabled in Public-Only Deployment Mode.',
    });
    return;
  }
  next();
}

async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const cfg = getPublicRuntimeConfig();
  if (!cfg.privateAccountPortalEnabled && !cfg.adminEnabled) {
    res.status(404).json({ error: 'Private account endpoints are disabled in public-only mode.' });
    return;
  }
  const resolved = await resolveBearerUser(req);
  if (!resolved) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  req.authUser = resolved.user;
  req.authToken = resolved.token;
  next();
}

async function requireAdmin(req: Request, res: Response, next: NextFunction): Promise<void> {
  const cfg = getPublicRuntimeConfig();
  if (!cfg.adminEnabled) {
    res.status(404).json({ error: 'Administrative endpoints are disabled in public-only mode.' });
    return;
  }
  const resolved = await resolveBearerUser(req);
  if (!resolved) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (resolved.user.role !== 'admin') {
    res.status(403).json({ error: 'Administrator privileges are required for this action.' });
    return;
  }
  req.authUser = resolved.user;
  req.authToken = resolved.token;
  next();
}

export function createApiApp(): express.Express {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '256kb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'geolocation=(self)');
    next();
  });

  // -------------------- HEALTH & INTEGRATIONS --------------------

  app.get('/api/health', (_req, res) => {
    const supa = getSupabaseConfigStatus();
    const publicCfg = getPublicRuntimeConfig();
    res.json({
      status: 'ok',
      service: 'Batanes SkyGuard AI 1.0',
      owner: 'Y & B Technology',
      nodeEnv: process.env.NODE_ENV ?? 'development',
      timezone: 'Asia/Manila',
      checkedAtManila: formatManilaDateTime(new Date()),
      publicMode: publicCfg.publicMode,
      publicLoginRequired: publicCfg.publicLoginRequired,
      privateAccountPortalEnabled: publicCfg.privateAccountPortalEnabled,
      adminEnabled: publicCfg.adminEnabled,
      databaseMode: supa.configured ? 'supabase' : 'local_fallback',
      localFallbackAllowed: supa.localFallbackAllowed,
      geminiConfigured: isGeminiConfigured(),
      geminiModel: getConfiguredGeminiModel(),
      monitoringSchedulerActive: isMonitoringSchedulerActive(),
    });
  });

  // -------------------- PUBLIC ACCESS CONVERSION 5.0 ENDPOINTS (NO AUTH REQUIRED) --------------------

  const publicFeatureRateLimit = createRateLimiter(60, 10 * 60 * 1000);

  app.get('/api/public/config', (_req, res) => {
    res.json(getPublicRuntimeConfig());
  });

  app.post('/api/public/airport-comparison', publicFeatureRateLimit, async (req, res) => {
    const parsed = publicAirportComparisonSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Provide valid departure/arrival airport codes (MNL, CRK, BSO, RPUY) and travel date (YYYY-MM-DD).',
        details: parsed.error.flatten(),
      });
      return;
    }
    if (parsed.data.departureCode === parsed.data.arrivalCode) {
      res.status(400).json({ error: 'Departure and arrival airports must be different.' });
      return;
    }
    try {
      const result = await buildAirportComparison(parsed.data);
      res.json(result);
    } catch (err) {
      res.status(502).json({
        error: `Airport weather comparison unavailable: ${err instanceof Error ? err.message : 'Upstream error'}`,
      });
    }
  });

  app.post('/api/public/travel-briefing', publicFeatureRateLimit, async (req, res) => {
    const parsed = publicTravelBriefingSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Provide valid trip parameters (route, departure date, and preferences).',
        details: parsed.error.flatten(),
      });
      return;
    }
    try {
      const result = await buildPublicTravelBriefing(parsed.data);
      res.json(result);
    } catch (err) {
      res.status(502).json({
        error: `Travel briefing unavailable: ${err instanceof Error ? err.message : 'Upstream error'}`,
      });
    }
  });

  app.post('/api/public/compare-dates', publicFeatureRateLimit, async (req, res) => {
    const parsed = publicCompareDatesSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide valid departureCode and destinationCode.' });
      return;
    }
    try {
      const dates = await compareTravelDates(parsed.data.departureCode, parsed.data.destinationCode);
      res.json({
        generatedAtManila: formatManilaDateTime(new Date()),
        departureCode: parsed.data.departureCode,
        destinationCode: parsed.data.destinationCode,
        dates,
      });
    } catch (err) {
      res.status(502).json({
        error: `Date comparison unavailable: ${err instanceof Error ? err.message : 'Upstream error'}`,
      });
    }
  });

  app.get('/api/public/weather-alerts', async (req, res) => {
    try {
      const forceRefresh = req.query.refresh === 'true';
      const result = await getPublicWeatherAlerts(forceRefresh);
      res.json(result);
    } catch (err) {
      res.status(502).json({
        error: `Public weather alerts unavailable: ${err instanceof Error ? err.message : 'Upstream error'}`,
      });
    }
  });

  app.get('/api/public/marine-weather', async (req, res) => {
    try {
      const forceRefresh = req.query.refresh === 'true';
      const result = await getPublicMarineWeather(forceRefresh);
      res.json(result);
    } catch (err) {
      res.status(502).json({
        error: `Marine weather feed unavailable: ${err instanceof Error ? err.message : 'Upstream error'}`,
      });
    }
  });

  app.post('/api/public/reports', publicFeatureRateLimit, async (req, res) => {
    const cfg = getPublicRuntimeConfig();
    if (!cfg.publicReportsEnabled) {
      res.status(503).json({ error: 'Public report downloads are currently disabled.' });
      return;
    }
    const parsed = publicReportSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid public report request.',
        details: parsed.error.flatten(),
      });
      return;
    }
    try {
      const report = await generatePublicReport(parsed.data);
      res.json(report);
    } catch (err) {
      res.status(502).json({
        error: `Unable to build report: ${err instanceof Error ? err.message : 'Upstream error'}`,
      });
    }
  });

  app.get('/api/integrations/status', async (_req, res) => {
    try {
      const supa = getSupabaseConfigStatus();
      const airlines = await getAllAirlineAdapterStatuses(false);
      const runs = await dbService.listMonitoringRuns(1);
      const notif = getNotificationProviderStatus();

      const snapshot: IntegrationHealthSnapshot = {
        checkedAtManila: formatManilaDateTime(new Date()),
        nodeEnv: process.env.NODE_ENV ?? 'development',
        database: {
          provider: supa.configured ? 'supabase' : 'local_fallback',
          supabaseConfigured: supa.configured,
          localFallbackAllowed: supa.localFallbackAllowed,
          missingEnvVars: supa.missingEnvVars,
          statusLabel: supa.configured
            ? 'Connected to Supabase PostgreSQL'
            : supa.localFallbackAllowed
              ? 'Supabase Credentials Not Configured (Dev Local Fallback Only)'
              : 'Blocked — Supabase Credentials Required in Production',
        },
        gemini: {
          configured: isGeminiConfigured(),
          model: getConfiguredGeminiModel(),
          statusLabel: isGeminiConfigured()
            ? `Configured (${getConfiguredGeminiModel()})`
            : 'Unavailable — GEMINI_API_KEY Missing (Deterministic Non-AI Fallback Available)',
          usage: getAIUsageMetrics(),
        },
        weather: {
          provider: 'Open-Meteo Forecast API (Asia/Manila)',
          marineProvider: 'Open-Meteo Marine Wave API',
          radarProvider: 'RainViewer Precipitation Radar (Past Frames)',
          satelliteProvider: 'NASA EOSDIS GIBS / JMA Himawari AHI Band 13 IR',
          metarProvider: 'NOAA Aviation Weather Center (METAR)',
          configured: true,
          statusLabel: 'Live Weather, Radar, NASA GIBS Satellite & METAR Feeds Active',
        },
        notifications: notif,
        airlines,
        monitoring: {
          schedulerActive: isMonitoringSchedulerActive(),
          intervalMs: getMonitoringIntervalMs(),
          lastRunManila: runs[0]?.executedAtManila ?? null,
          totalRuns: (await dbService.listMonitoringRuns(100)).length,
        },
      };
      res.json(snapshot);
    } catch {
      res.status(500).json({ error: 'Unable to evaluate integration status.' });
    }
  });

  // -------------------- WEATHER, METARS, REVISIONS & MAP LAYERS --------------------

  app.get('/api/stations', (_req, res) => {
    res.json({ stations: BATANES_STATIONS });
  });

  app.get('/api/weather/summary', async (req, res) => {
    try {
      const forceRefresh = req.query.refresh === 'true';
      const summaries = await getAllStationSummaries(forceRefresh);
      res.json({
        fetchedAtManila: formatManilaDateTime(new Date()),
        summaries,
      });
    } catch (err) {
      res.status(502).json({
        error: `Live weather feed unavailable: ${err instanceof Error ? err.message : 'Upstream failure'}`,
      });
    }
  });

  app.get('/api/weather/station/:stationId', async (req, res) => {
    const parsedId = z.enum(STATION_IDS).safeParse(req.params.stationId);
    if (!parsedId.success) {
      res.status(400).json({ error: 'Unknown Batanes station identifier.' });
      return;
    }
    try {
      const forceRefresh = req.query.refresh === 'true';
      const bundle = await getStationWeather(parsedId.data, forceRefresh);
      res.json(bundle);
    } catch (err) {
      res.status(502).json({
        error: `Unable to fetch live weather for ${parsedId.data}: ${err instanceof Error ? err.message : 'Upstream error'}`,
      });
    }
  });

  app.get('/api/weather/revisions/:stationId', async (req, res) => {
    const parsedId = z.enum(STATION_IDS).safeParse(req.params.stationId);
    if (!parsedId.success) {
      res.status(400).json({ error: 'Unknown Batanes station identifier.' });
      return;
    }
    const revisions = await dbService.listWeatherRevisions(parsedId.data, 20);
    res.json({ stationId: parsedId.data, revisions });
  });

  app.get('/api/weather/metars', async (req, res) => {
    const forceRefresh = req.query.refresh === 'true';
    const result = await getOfficialAviationMetars(forceRefresh);
    res.json(result);
  });

  app.get('/api/weather/point', async (req, res) => {
    const lat = Number(req.query.lat);
    const lon = Number(req.query.lon);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      lat < 19.0 ||
      lat > 22.0 ||
      lon < 120.0 ||
      lon > 123.5
    ) {
      res.status(400).json({
        error:
          'Coordinates must fall within the Batanes / Luzon Strait monitoring sector (19–22°N, 120–123.5°E).',
      });
      return;
    }
    try {
      const bundle = await getPointWeatherProbe(lat, lon);
      res.json(bundle);
    } catch (err) {
      res.status(502).json({
        error: `Point weather probe failed: ${err instanceof Error ? err.message : 'Upstream error'}`,
      });
    }
  });

  app.get('/api/weather/map-layers', async (req, res) => {
    try {
      const forceRefresh = req.query.refresh === 'true';
      const catalog = await getMapLayerCatalog(forceRefresh);
      res.json(catalog);
    } catch (err) {
      res.status(502).json({
        error: `Map layer catalog unavailable: ${err instanceof Error ? err.message : 'Upstream error'}`,
      });
    }
  });

  // -------------------- AI INTELLIGENCE (AI-01 THROUGH AI-10) --------------------

  app.get('/api/ai/capabilities', (_req, res) => {
    res.json({
      model: getConfiguredGeminiModel(),
      configured: isGeminiConfigured(),
      usage: getAIUsageMetrics(),
      capabilities: AI_CAPABILITIES,
    });
  });

  app.post('/api/ai/analyze', aiRateLimit, optionalAuth, async (req, res) => {
    const cfg = getPublicRuntimeConfig();
    if (!cfg.publicAiEnabled && !req.authUser) {
      res.status(503).json({ error: 'Public AI analysis is currently disabled by server configuration.' });
      return;
    }
    const parsed = aiAnalyzeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid AI analysis request.',
        details: parsed.error.flatten(),
      });
      return;
    }
    try {
      const [bundle, summaries, revisions, metarRes, publicAlertsRes] = await Promise.all([
        getStationWeather(parsed.data.stationId, false),
        parsed.data.capabilityId === 'airport_comparison'
          ? getAllStationSummaries(false)
          : Promise.resolve(undefined),
        parsed.data.capabilityId === 'forecast_change_analysis'
          ? dbService.listWeatherRevisions(parsed.data.stationId, 8)
          : Promise.resolve(undefined),
        parsed.data.capabilityId === 'airport_comparison'
          ? getOfficialAviationMetars(false)
          : Promise.resolve({ observations: [] }),
        parsed.data.capabilityId === 'notification_summarization'
          ? getPublicWeatherAlerts(false)
          : Promise.resolve(undefined),
      ]);

      const trips =
        req.authUser && parsed.data.capabilityId === 'personalized_travel_briefing'
          ? await dbService.listTripsForUser(req.authUser.id)
          : undefined;

      const notifications =
        req.authUser && parsed.data.capabilityId === 'notification_summarization'
          ? await dbService.listNotificationsForUser(req.authUser.id)
          : undefined;

      const extraContext: Record<string, unknown> = {};
      if (parsed.data.tripContext) {
        extraContext.sessionTrip = parsed.data.tripContext;
      }
      if (publicAlertsRes) {
        extraContext.publicWeatherAlerts = publicAlertsRes.alerts.slice(0, 10);
      }

      const result = await runSkyGuardAIAnalysis({
        capabilityId: parsed.data.capabilityId,
        bundle,
        userId: req.authUser?.id ?? null,
        language: parsed.data.language,
        question: parsed.data.question,
        summaries,
        revisions,
        metars: metarRes.observations,
        trips,
        notifications,
        extraContext: Object.keys(extraContext).length > 0 ? extraContext : undefined,
      });

      if (req.authUser) {
        await dbService.saveAIAnalysis(result);
      }
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'AI analysis failed.',
      });
    }
  });

  app.get('/api/ai/history', requireAuth, async (req, res) => {
    try {
      const records = await dbService.listAIAnalysesForUser(req.authUser!.id);
      res.json({ history: records });
    } catch {
      res.status(500).json({ error: 'Unable to load AI analysis history.' });
    }
  });

  // -------------------- AUTHORIZED AIRLINE & AVIATION ADAPTERS --------------------

  app.get('/api/airlines/status', async (_req, res) => {
    const adapters = await getAllAirlineAdapterStatuses(false);
    res.json({ adapters });
  });

  app.post('/api/airlines/:adapterId/test', async (req, res) => {
    const result = await testSingleAirlineAdapter(req.params.adapterId);
    if (!result) {
      res.status(404).json({ error: 'Unknown airline or aviation feed adapter.' });
      return;
    }
    res.json(result);
  });

  // -------------------- AUTHENTICATION, RECOVERY, PROFILE & PREFERENCES (PRIVATE PORTAL ONLY) --------------------

  app.get('/api/auth/bootstrap-status', requireAdminPortalEnabled, async (_req, res) => {
    const hasAdmin = await dbService.hasAnyAdmin();
    const envPasscodeConfigured = Boolean(process.env.ADMIN_BOOTSTRAP_PASSCODE?.trim());
    const isProd = process.env.NODE_ENV === 'production';
    // Public admin claiming is permanently disabled once an initial administrator exists
    const canClaimFirstAdmin = !hasAdmin && (!isProd || envPasscodeConfigured);
    res.json({
      hasAdmin,
      requiresPasscode: envPasscodeConfigured || isProd,
      canClaimFirstAdmin,
      databaseProvider: dbService.isSupabaseActive() ? 'supabase' : 'local_fallback',
    });
  });

  app.post('/api/auth/register', requirePrivatePortalEnabled, authRateLimit, async (req, res) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a valid name, email, and 8+ character password.' });
      return;
    }
    try {
      const user = await dbService.registerUser({
        email: parsed.data.email,
        fullName: parsed.data.fullName,
        password: parsed.data.password,
        role: 'user',
      });
      const token = signSessionToken(user);
      await dbService.addAuditLog({
        actorUserId: user.id,
        actorEmail: user.email,
        action: 'USER_REGISTERED',
        target: 'profiles',
        detail: `Registered standard user account (${user.authProvider}).`,
      });
      res.status(201).json({ user, token });
    } catch (err) {
      res.status(409).json({
        error: err instanceof Error ? err.message : 'Unable to register account.',
      });
    }
  });

  app.post('/api/auth/admin-bootstrap', requireAdminPortalEnabled, authRateLimit, async (req, res) => {
    const parsed = adminBootstrapSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Admin setup requires valid name, email, and a password of at least 10 characters.',
      });
      return;
    }

    const hasAdmin = await dbService.hasAnyAdmin();
    if (hasAdmin) {
      res.status(403).json({
        error:
          'Public administrator claiming is disabled because an initial administrator has already been established.',
      });
      return;
    }

    const envPasscode = process.env.ADMIN_BOOTSTRAP_PASSCODE?.trim() || '';
    const isProd = process.env.NODE_ENV === 'production';

    if (isProd && !envPasscode) {
      res.status(403).json({
        error:
          'Administrator provisioning in production requires ADMIN_BOOTSTRAP_PASSCODE to be configured on the server.',
      });
      return;
    }

    if (envPasscode) {
      const supplied = parsed.data.passcode?.trim() ?? '';
      const a = Buffer.from(supplied);
      const b = Buffer.from(envPasscode);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        res.status(403).json({ error: 'Invalid server administrator bootstrap passcode.' });
        return;
      }
    }

    try {
      const user = await dbService.registerUser({
        email: parsed.data.email,
        fullName: parsed.data.fullName,
        password: parsed.data.password,
        role: 'admin',
      });
      const token = signSessionToken(user);
      await dbService.addAuditLog({
        actorUserId: user.id,
        actorEmail: user.email,
        action: 'ADMIN_INITIALIZED',
        target: 'profiles',
        detail: 'Initial administrator account provisioned and bootstrap locked.',
      });
      res.status(201).json({ user, token });
    } catch (err) {
      res.status(409).json({
        error: err instanceof Error ? err.message : 'Unable to create administrator account.',
      });
    }
  });

  app.post('/api/auth/login', requirePrivatePortalEnabled, authRateLimit, async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid email and password.' });
      return;
    }
    const user = await dbService.authenticateUser(parsed.data.email, parsed.data.password);
    if (!user) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    const token = signSessionToken(user);
    await dbService.addAuditLog({
      actorUserId: user.id,
      actorEmail: user.email,
      action: 'USER_LOGIN',
      target: 'auth',
      detail: `Signed in with role ${user.role}.`,
    });
    res.json({ user, token });
  });

  app.post('/api/auth/logout', requireAuth, (req, res) => {
    if (req.authToken) {
      dbService.revokeToken(req.authToken);
    }
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req, res) => {
    res.json({ user: req.authUser });
  });

  app.patch('/api/auth/profile', requireAuth, async (req, res) => {
    const parsed = profileUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a valid full name (2–100 characters).' });
      return;
    }
    const updated = await dbService.updateProfileName(req.authUser!.id, parsed.data.fullName);
    if (!updated) {
      res.status(404).json({ error: 'Profile not found.' });
      return;
    }
    res.json({ user: updated });
  });

  app.post('/api/auth/recover/request', authRateLimit, async (req, res) => {
    const parsed = recoveryRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid email address.' });
      return;
    }
    const issued = await dbService.createPasswordRecoveryToken(parsed.data.email);
    const externalEmailEnabled = process.env.EXTERNAL_NOTIFICATIONS_ENABLED === 'true';
    const isProd = process.env.NODE_ENV === 'production';

    if (issued.found) {
      await dbService.addAuditLog({
        actorUserId: null,
        actorEmail: parsed.data.email.toLowerCase(),
        action: 'PASSWORD_RECOVERY_REQUESTED',
        target: 'auth',
        detail: 'Password recovery token issued (hashed in persistence).',
      });
    }

    // Never enumerate whether an account exists in production; in dev/test capture mode, return local test token safely
    res.json({
      message:
        'If an account matches that email, a 30-minute recovery token has been issued. External email dispatch is disabled by default in development.',
      externalEmailDispatched: false,
      localCaptureToken: !isProd && !externalEmailEnabled ? issued.rawToken : undefined,
      expiresAtIso: !isProd && !externalEmailEnabled ? issued.expiresAtIso : undefined,
    });
  });

  app.post('/api/auth/recover/confirm', authRateLimit, async (req, res) => {
    const parsed = recoveryConfirmSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Provide the recovery token and a new password of at least 8 characters.',
      });
      return;
    }
    const ok = await dbService.resetPasswordWithToken(parsed.data.token, parsed.data.newPassword);
    if (!ok) {
      res.status(400).json({ error: 'Recovery token is invalid or expired.' });
      return;
    }
    res.json({ reset: true, message: 'Password updated. You may now sign in.' });
  });

  app.get('/api/preferences', requireAuth, async (req, res) => {
    const preferences = await dbService.getPreferencesForUser(req.authUser!.id);
    res.json({ preferences });
  });

  app.put('/api/preferences', requireAuth, async (req, res) => {
    const parsed = preferencesSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid preferences payload.' });
      return;
    }
    const preferences = await dbService.savePreferencesForUser(req.authUser!.id, parsed.data);
    res.json({ preferences });
  });

  // -------------------- SAVED TRIPS (USER ISOLATED) --------------------

  app.get('/api/trips', requireAuth, async (req, res) => {
    const trips = await dbService.listTripsForUser(req.authUser!.id);
    res.json({ trips });
  });

  app.post('/api/trips', requireAuth, async (req, res) => {
    const parsed = tripCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid saved trip parameters.', details: parsed.error.flatten() });
      return;
    }
    const trip = await dbService.createTripForUser(req.authUser!.id, parsed.data);
    res.status(201).json({ trip });
  });

  app.delete('/api/trips/:id', requireAuth, async (req, res) => {
    const deleted = await dbService.deleteTripForUser(req.authUser!.id, req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Saved trip not found for this account.' });
      return;
    }
    res.json({ deleted: true });
  });

  // -------------------- USER SUBSCRIPTIONS & NOTIFICATIONS (ISOLATED) --------------------

  app.get('/api/subscriptions', requireAuth, async (req, res) => {
    const subscriptions = await dbService.listSubscriptionsForUser(req.authUser!.id);
    res.json({ subscriptions });
  });

  app.post('/api/subscriptions', requireAuth, async (req, res) => {
    const parsed = subscriptionCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid alert subscription parameters.',
        details: parsed.error.flatten(),
      });
      return;
    }
    if (
      parsed.data.channel === 'email' &&
      !z.string().email().safeParse(parsed.data.destination).success
    ) {
      res.status(400).json({ error: 'Provide a valid email address for email alert subscriptions.' });
      return;
    }
    if (parsed.data.channel === 'sms' && !/^\+?[0-9]{10,15}$/.test(parsed.data.destination)) {
      res.status(400).json({
        error: 'Provide a valid Philippine/international phone number (10–15 digits) for SMS alerts.',
      });
      return;
    }
    const created = await dbService.createSubscription(req.authUser!.id, parsed.data);
    res.status(201).json({ subscription: created });
  });

  app.patch('/api/subscriptions/:id', requireAuth, async (req, res) => {
    const parsed = subscriptionPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid update payload.' });
      return;
    }
    const updated = await dbService.updateSubscriptionForUser(
      req.authUser!.id,
      req.params.id,
      parsed.data
    );
    if (!updated) {
      res.status(404).json({ error: 'Subscription not found for this account.' });
      return;
    }
    res.json({ subscription: updated });
  });

  app.post('/api/subscriptions/unsubscribe', async (req, res) => {
    const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    if (!token) {
      res.status(400).json({ error: 'Unsubscribe token is required.' });
      return;
    }
    const ok = await dbService.unsubscribeByToken(token);
    if (!ok) {
      res.status(404).json({ error: 'Unsubscribe token not recognized.' });
      return;
    }
    res.json({ unsubscribed: true });
  });

  app.delete('/api/subscriptions/:id', requireAuth, async (req, res) => {
    const deleted = await dbService.deleteSubscriptionForUser(req.authUser!.id, req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Subscription not found for this account.' });
      return;
    }
    res.json({ deleted: true });
  });

  app.get('/api/notifications', requireAuth, async (req, res) => {
    const notifications = await dbService.listNotificationsForUser(req.authUser!.id);
    res.json({
      providerStatus: getNotificationProviderStatus(),
      notifications,
    });
  });

  // -------------------- MONITORING & ADMIN ROUTES --------------------

  app.get('/api/monitoring/runs', async (_req, res) => {
    const runs = await dbService.listMonitoringRuns(15);
    res.json({
      schedulerActive: isMonitoringSchedulerActive(),
      intervalMs: getMonitoringIntervalMs(),
      runs,
    });
  });

  app.post('/api/monitoring/run', requireAuth, async (req, res) => {
    try {
      const triggeredBy = req.authUser!.role === 'admin' ? 'manual_admin' : 'manual_user';
      const run = await executeMonitoringSweep(triggeredBy);
      await dbService.addAuditLog({
        actorUserId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        action: 'MONITORING_SWEEP_TRIGGERED',
        target: 'monitoring_runs',
        detail: run.summary,
      });
      res.json({ run });
    } catch (err) {
      res.status(502).json({
        error: `Monitoring sweep failed: ${err instanceof Error ? err.message : 'Upstream weather error'}`,
      });
    }
  });

  app.get('/api/admin/overview', requireAdmin, async (_req, res) => {
    const [users, rules, runs, auditLogs] = await Promise.all([
      dbService.listUsers(),
      dbService.listMonitoringRules(),
      dbService.listMonitoringRuns(20),
      dbService.listAuditLogs(50),
    ]);
    res.json({
      users,
      rules,
      runs,
      auditLogs,
      schedulerActive: isMonitoringSchedulerActive(),
      intervalMs: getMonitoringIntervalMs(),
    });
  });

  app.put('/api/admin/monitoring-rules', requireAdmin, async (req, res) => {
    const parsed = monitoringRuleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid monitoring rule parameters.' });
      return;
    }
    const saved = await dbService.upsertMonitoringRule({
      ...parsed.data,
      updatedAtIso: new Date().toISOString(),
    });
    await dbService.addAuditLog({
      actorUserId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      action: 'MONITORING_RULE_UPDATED',
      target: saved.id,
      detail: `Updated rule "${saved.name}" (Wind ≥ ${saved.windThresholdKt} kt, Gust ≥ ${saved.gustThresholdKt} kt, Rain ≥ ${saved.rainThresholdMm} mm, Wave ≥ ${saved.waveThresholdM} m).`,
    });
    res.json({ rule: saved });
  });

  app.post('/api/admin/scheduler', requireAdmin, async (req, res) => {
    const enabled = Boolean(req.body?.enabled);
    if (enabled) {
      startAutomatedMonitoringScheduler();
    } else {
      stopAutomatedMonitoringScheduler();
    }
    await dbService.addAuditLog({
      actorUserId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      action: 'SCHEDULER_TOGGLED',
      target: 'monitoring_scheduler',
      detail: `Automated weather monitoring scheduler ${enabled ? 'enabled' : 'paused'}.`,
    });
    res.json({ schedulerActive: isMonitoringSchedulerActive() });
  });

  return app;
}
