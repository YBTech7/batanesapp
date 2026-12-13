import crypto from 'node:crypto';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { z } from 'zod';
import type {
  AIAnalysisRecord,
  AICapabilityId,
  AILanguage,
  AIUsageMetrics,
  ForecastRevisionRecord,
  MetarObservation,
  NotificationLogRecord,
  SavedTrip,
  StationSummarySnapshot,
  StationWeatherBundle,
} from '../../src/shared/types.ts';
import {
  AI_CAPABILITIES,
  AVIATION_COMPLIANCE_NOTICE,
  formatManilaDateTime,
} from '../../src/shared/weatherMath.ts';

const ALLOWED_GEMINI_MODELS = new Set([
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
  'gemini-4-neon',
  'gemini-4-carbon',
  'gemini-4-argon',
]);

const AI_TIMEOUT_MS = 25_000;
const DEDUPE_TTL_MS = 45_000;

const aiOutputSchema = z.object({
  summary: z.string().min(10).max(1600),
  sections: z
    .array(
      z.object({
        heading: z.string().min(2).max(160),
        body: z.string().min(5).max(2400),
      })
    )
    .min(1)
    .max(6),
});

interface UsageCounters {
  totalRequests: number;
  geminiSuccessCount: number;
  fallbackCount: number;
  deduplicatedCacheHits: number;
  lastError: string | null;
}

const usageCounters: UsageCounters = {
  totalRequests: 0,
  geminiSuccessCount: 0,
  fallbackCount: 0,
  deduplicatedCacheHits: 0,
  lastError: null,
};

const dedupeCache = new Map<string, { record: AIAnalysisRecord; expiresAt: number }>();
const publicAiHourlyTimestamps: number[] = [];
const publicAiDailyTimestamps: number[] = [];

export function getPublicAIQuotaLimits(): { maxPerHour: number; maxPerDay: number } {
  const maxPerHour = Number.parseInt(process.env.PUBLIC_AI_MAX_REQUESTS_PER_HOUR ?? '60', 10);
  const maxPerDay = Number.parseInt(process.env.PUBLIC_AI_DAILY_LIMIT ?? '500', 10);
  return {
    maxPerHour: Number.isFinite(maxPerHour) && maxPerHour > 0 ? maxPerHour : 60,
    maxPerDay: Number.isFinite(maxPerDay) && maxPerDay > 0 ? maxPerDay : 500,
  };
}

function checkAndRecordPublicAiQuota(): { allowed: boolean; reason?: string } {
  if (process.env.VITEST === 'true') {
    return { allowed: true };
  }
  const now = Date.now();
  const hourAgo = now - 60 * 60 * 1000;
  const dayAgo = now - 24 * 60 * 60 * 1000;
  while (publicAiHourlyTimestamps.length > 0 && publicAiHourlyTimestamps[0] < hourAgo) {
    publicAiHourlyTimestamps.shift();
  }
  while (publicAiDailyTimestamps.length > 0 && publicAiDailyTimestamps[0] < dayAgo) {
    publicAiDailyTimestamps.shift();
  }
  const { maxPerHour, maxPerDay } = getPublicAIQuotaLimits();
  if (publicAiHourlyTimestamps.length >= maxPerHour) {
    return {
      allowed: false,
      reason: `Public AI hourly quota (${maxPerHour}/hour) reached. Returning deterministic live telemetry digest.`,
    };
  }
  if (publicAiDailyTimestamps.length >= maxPerDay) {
    return {
      allowed: false,
      reason: `Public AI daily quota (${maxPerDay}/day) reached. Returning deterministic live telemetry digest.`,
    };
  }
  publicAiHourlyTimestamps.push(now);
  publicAiDailyTimestamps.push(now);
  return { allowed: true };
}

export function getConfiguredGeminiModel(): string {
  const envModel = process.env.GEMINI_MODEL?.trim();
  if (envModel && ALLOWED_GEMINI_MODELS.has(envModel)) {
    return envModel;
  }
  return 'gemini-4-hydrogen';
}

export function isGeminiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY');
}

export function getAIUsageMetrics(): AIUsageMetrics {
  return {
    configuredModel: getConfiguredGeminiModel(),
    geminiConfigured: isGeminiConfigured(),
    ...usageCounters,
  };
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

/**
 * Verifies generated text never contains unauthorized flight clearance declarations.
 */
export function containsProhibitedFlightDeclaration(text: string): boolean {
  const patterns = [
    /\bflight(?:s)?(?:\s+[A-Z0-9]{2}\s*\d{2,4})?\s+(?:is|are)\s+(?:officially\s+)?(?:safe|cleared|guaranteed|cancelled|canceled|delayed|confirmed\s+to\s+fly)\b/i,
    /\b(?:completely|definitely|officially)\s+safe\s+to\s+fly\b/i,
    /\bwe\s+(?:declare|confirm)\s+(?:your\s+)?flight\s+(?:cancelled|canceled|delayed|cleared)\b/i,
  ];
  return patterns.some((re) => re.test(text));
}

function buildCapabilityDirective(
  capabilityId: AICapabilityId,
  language: AILanguage,
  customQuestion?: string
): string {
  const langClause =
    language === 'fil'
      ? 'Respond entirely in natural, clear Filipino (Tagalog) suitable for Batanes residents and travelers.'
      : language === 'bilingual'
        ? 'Provide clear English first followed by a concise Filipino (Tagalog) translation in each section.'
        : 'Respond in clear, concise operational English.';

  const taskMap: Record<AICapabilityId, string> = {
    weather_interpretation:
      'AI-01 Weather Interpretation: Interpret the current surface temperature, wind speed/gusts, runway crosswind, pressure, cloud cover, rainfall, thunderstorm indicator, and marine sea state. Explicitly distinguish model estimates from official METAR observations.',
    hourly_analysis:
      'AI-02 Hourly Weather Analysis: Inspect the next 24–48 hours in Asia/Manila (PHT). Highlight peak wind/gust windows, precipitation transitions, visibility dips, and the calmest daylight operational windows.',
    three_day_analysis:
      'AI-03 Three-Day Analysis: Evaluate the 72-hour outlook across wind, gust surges, rainfall accumulation, and Luzon Strait wave heights to guide travel and municipal contingency planning.',
    seven_day_analysis:
      'AI-04 Seven-Day Analysis: Summarize the 7-day synoptic pattern, identifying calmer days versus higher-wind or heavier-rain periods without making airline operational decisions.',
    tropical_cyclone_interpretation:
      'AI-05 Tropical Cyclone & Monsoon Interpretation: Analyze barometric pressure trends, CAPE convective potential, thunderstorm risk, and dominant wind regimes (Amihan/Habagat). State clearly that official PAGASA Tropical Cyclone Bulletins govern any storm signal.',
    airport_comparison:
      'AI-06 Airport Comparison: Compare Basco (RPUO) and Itbayat (RPUY) runway wind components and weather conditions alongside any available official hub METARs (RPLL/RPLC/RPLI) supplied in context.',
    forecast_change_analysis:
      'AI-07 Forecast Change Analysis: Examine the forecast revision history and latest delta in temperature, wind, gusts, pressure, and rainfall. Explain whether meteorological risk is improving, steady, or deteriorating.',
    passenger_assistant: `AI-08 Passenger Conversational Assistant: Answer the passenger's specific weather question strictly grounded in the live telemetry JSON. Remind them to verify flight status directly with their carrier.\nPassenger Question: "${(customQuestion ?? '').trim()}"`,
    personalized_travel_briefing:
      'AI-09 Personalized Travel Briefing: Use the selected itinerary in the data if present. Report missing dates explicitly. Combine the 7-day Batanes forecast with any saved upcoming trips in context to provide weather-aware itinerary timing, clothing/packing, and schedule buffer guidance.',
    notification_summarization:
      'AI-10 Notification Summarization: If no personal alerts exist, summarize station weather indicators only, clearly labeled as estimates. Condense recent threshold alerts, weather changes, and active monitoring findings into a calm, prioritized operational summary.',
  };

  return `${taskMap[capabilityId]}\nLanguage Requirement: ${langClause}`;
}

export function buildDeterministicFallbackSummary(params: {
  capabilityId: AICapabilityId;
  bundle: StationWeatherBundle;
  language: AILanguage;
  userId: string | null;
  question?: string;
  fallbackReason: string;
  summaries?: StationSummarySnapshot[];
  trips?: SavedTrip[];
  notifications?: NotificationLogRecord[];
}): AIAnalysisRecord {
  const cap = AI_CAPABILITIES.find((c) => c.id === params.capabilityId) ?? AI_CAPABILITIES[0];
  const b = params.bundle;
  const now = new Date();
  const temp = b.current.temperatureC !== null ? `${b.current.temperatureC.toFixed(1)}°C` : 'Unavailable';
  const wind = b.current.windSpeedKt !== null ? `${b.current.windSpeedKt.toFixed(1)} kt` : 'Unavailable';
  const gust = b.current.windGustsKt !== null ? `${b.current.windGustsKt.toFixed(1)} kt` : 'Unavailable';
  const rain = b.current.precipitationMm !== null ? `${b.current.precipitationMm.toFixed(1)} mm/h` : 'Unavailable';
  const wave = b.maritime.waveHeightM !== null ? `${b.maritime.waveHeightM.toFixed(2)} m` : 'Unavailable';

  const summaryEn = `Deterministic Telemetry Digest (Non-AI Fallback): At ${b.station.name} (${b.current.observedAtManila}), model telemetry indicates ${b.current.conditionLabel}, ${temp}, winds ${wind} ${b.current.windCardinal} (gusts ${gust}), rain ${rain}, and wave height ${wave}. Meteorological band: ${b.risk.overallBand}.`;
  const summaryFil = `Deterministikong Buod ng Panahon (Non-AI Fallback): Sa ${b.station.name} (${b.current.observedAtManila}), ang taya ng panahon ay ${b.current.conditionLabel}, temperatura ${temp}, hangin ${wind} ${b.current.windCardinal} (bugso ${gust}), ulan ${rain}, at alon ${wave}. Antas ng abiso: ${b.risk.overallBand}.`;

  const summary =
    params.language === 'fil'
      ? summaryFil
      : params.language === 'bilingual'
        ? `${summaryEn}\n${summaryFil}`
        : summaryEn;

  const sections: { heading: string; body: string }[] = [
    {
      heading: 'Current Live Telemetry (Open-Meteo Model)',
      body: `Temperature: ${temp} · Wind: ${wind} (${b.current.windCardinal}), Gusts: ${gust} · Pressure: ${b.current.surfacePressureHpa ?? 'N/A'} hPa · Visibility: ${b.current.visibilityM !== null ? `${(b.current.visibilityM / 1000).toFixed(1)} km` : 'N/A'} · Sea State: ${wave} (${b.maritime.douglasLabel}).`,
    },
    {
      heading: 'Runway & Horizon Summary',
      body: b.runwayWind
        ? `Favored runway end: ${b.runwayWind.bestRunwayEnd} (${b.runwayWind.runwayLabel}), headwind ${b.runwayWind.headwindKt} kt, crosswind ${b.runwayWind.crosswindKt} kt (${b.runwayWind.crosswindSide}). Next 3 days peak gust: ${Math.max(...b.daily7d.slice(0, 3).map((d) => d.windGustsMaxKt ?? 0)).toFixed(1)} kt.`
        : `Next 3 days peak gust: ${Math.max(...b.daily7d.slice(0, 3).map((d) => d.windGustsMaxKt ?? 0)).toFixed(1)} kt. 7-day rain sum: ${b.daily7d.reduce((s, d) => s + (d.precipitationSumMm ?? 0), 0).toFixed(1)} mm.`,
    },
    {
      heading: 'Non-AI Fallback Notice',
      body: `Gemini AI was not used for this response (${params.fallbackReason}). All values above are computed deterministically from live Open-Meteo and Marine telemetry.`,
    },
  ];

  return {
    id: crypto.randomUUID(),
    userId: params.userId,
    capabilityId: cap.id,
    capabilityCode: cap.code,
    capabilityTitle: cap.title,
    stationId: b.station.id,
    stationName: b.station.name,
    language: params.language,
    question: params.question?.trim() || undefined,
    model: 'deterministic-telemetry-fallback',
    fallbackUsed: true,
    fallbackReason: params.fallbackReason,
    timestampValidated: true,
    sources: [
      `Open-Meteo Forecast API (${b.current.observedAtManila})`,
      b.marineAvailable ? 'Open-Meteo Marine API' : 'Marine Feed Unavailable',
    ],
    generatedAtIso: now.toISOString(),
    generatedAtManila: formatManilaDateTime(now),
    summary,
    sections,
    advisoryBand: b.risk.overallBand,
    complianceDisclaimer: AVIATION_COMPLIANCE_NOTICE,
  };
}

export async function runSkyGuardAIAnalysis(params: {
  capabilityId: AICapabilityId;
  bundle: StationWeatherBundle;
  userId: string | null;
  language?: AILanguage;
  question?: string;
  summaries?: StationSummarySnapshot[];
  revisions?: ForecastRevisionRecord[];
  metars?: MetarObservation[];
  trips?: SavedTrip[];
  notifications?: NotificationLogRecord[];
  extraContext?: Record<string, unknown>;
}): Promise<AIAnalysisRecord> {
  const capability = AI_CAPABILITIES.find((c) => c.id === params.capabilityId);
  if (!capability) {
    throw new Error(`Unsupported AI capability: ${params.capabilityId}`);
  }
  const language: AILanguage = params.language ?? 'en';
  if (capability.requiresQuestion && (!params.question || params.question.trim().length < 3)) {
    throw new Error('Please enter a weather question (at least 3 characters) for AI-08 Passenger Assistant.');
  }

  usageCounters.totalRequests += 1;

  // Duplicate request prevention (45-second window keyed on exact context)
  const extraHash = params.extraContext
    ? crypto
        .createHash('sha256')
        .update(JSON.stringify(params.extraContext))
        .digest('hex')
        .slice(0, 12)
    : 'none';
  const dedupeKey = [
    params.capabilityId,
    params.bundle.station.id,
    language,
    params.bundle.current.observedAtIso,
    (params.question ?? '').trim().toLowerCase(),
    params.userId ?? 'anon',
    extraHash,
  ].join('|');

  const cached = dedupeCache.get(dedupeKey);
  if (cached && cached.expiresAt > Date.now()) {
    usageCounters.deduplicatedCacheHits += 1;
    return cached.record;
  }

  // If GEMINI_API_KEY is missing, return honest clearly-marked deterministic telemetry fallback
  if (!isGeminiConfigured()) {
    usageCounters.fallbackCount += 1;
    return buildDeterministicFallbackSummary({
      capabilityId: params.capabilityId,
      bundle: params.bundle,
      language,
      userId: params.userId,
      question: params.question,
      fallbackReason: 'GEMINI_API_KEY is not configured on the server.',
      summaries: params.summaries,
      trips: params.trips,
      notifications: params.notifications,
    });
  }

  // Public AI spending & quota guard (hourly / daily configurable limits)
  if (!params.userId) {
    const quota = checkAndRecordPublicAiQuota();
    if (!quota.allowed) {
      usageCounters.fallbackCount += 1;
      return buildDeterministicFallbackSummary({
        capabilityId: params.capabilityId,
        bundle: params.bundle,
        language,
        userId: null,
        question: params.question,
        fallbackReason: quota.reason ?? 'Public AI quota reached.',
        summaries: params.summaries,
        trips: params.trips,
        notifications: params.notifications,
      });
    }
  }

  const model = getConfiguredGeminiModel();
  const ai = getGeminiClient();
  const directive = buildCapabilityDirective(params.capabilityId, language, params.question);

  const contextPayload = {
    station: params.bundle.station,
    dataDistinctionNote: params.bundle.dataDistinctionNote,
    observedAtManila: params.bundle.current.observedAtManila,
    current: params.bundle.current,
    runwayWind: params.bundle.runwayWind,
    maritime: params.bundle.maritime,
    risk: params.bundle.risk,
    revisionDelta: params.bundle.revisionDelta,
    recentRevisions: (params.revisions ?? []).slice(0, 6),
    officialMetars: (params.metars ?? []).slice(0, 5),
    airportSummaries: (params.summaries ?? []).filter((s) => s.station.kind === 'airport'),
    selectedItinerary: params.capabilityId === 'personalized_travel_briefing' ? params.question : undefined,
    savedTrips: (params.trips ?? []).slice(0, 5),
    recentNotifications: (params.notifications ?? []).slice(0, 8),
    extraContext: params.extraContext ?? undefined,
    hourlyNext18h: params.bundle.hourly48h.slice(0, 18),
    daily7d: params.bundle.daily7d,
  };

  const systemInstruction = [
    'You are Batanes SkyGuard AI 1.0 by Y & B Technology.',
    'MANDATORY RULES:',
    '1. Ground every metric strictly in the provided JSON context. If a field is null, state that it is unavailable — never invent 0 or guess values.',
    '2. Explicitly distinguish Open-Meteo numerical model estimates from official NOAA Aviation Weather Center METAR observations.',
    '3. NEVER declare any flight safe, cleared, on-time, delayed, or cancelled. Never invent flight numbers, schedules, aircraft movements, or PAGASA typhoon signal numbers.',
    '4. Cite exact Asia/Manila (PHT) timestamps from the provided payload.',
    '5. Return valid JSON matching the exact schema with 3 to 4 crisp operational sections.',
  ].join('\n');

  const prompt = [
    `CAPABILITY: ${capability.code} — ${capability.title}`,
    directive,
    '',
    'LIVE TELEMETRY & CONTEXT JSON (Asia/Manila PHT):',
    JSON.stringify(contextPayload),
  ].join('\n');

  try {
    const response = await Promise.race([
      ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING },
              sections: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    heading: { type: Type.STRING },
                    body: { type: Type.STRING },
                  },
                  required: ['heading', 'body'],
                },
              },
            },
            required: ['summary', 'sections'],
          },
        },
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error(`Gemini request timed out after ${AI_TIMEOUT_MS / 1000}s`)), AI_TIMEOUT_MS)
      ),
    ]);

    const rawText = response.text?.trim();
    if (!rawText) {
      throw new Error('Gemini returned an empty payload.');
    }

    const parsedJson = JSON.parse(rawText);
    const validated = aiOutputSchema.parse(parsedJson);

    const combinedText = [validated.summary, ...validated.sections.map((s) => s.body)].join(' ');
    if (containsProhibitedFlightDeclaration(combinedText)) {
      throw new Error('AI response rejected by aviation safety guardrail.');
    }

    const now = new Date();
    const sources = [
      `Open-Meteo Forecast API (${params.bundle.current.observedAtManila})`,
      params.bundle.marineAvailable
        ? 'Open-Meteo Marine Wave API'
        : 'Open-Meteo Marine API (Unavailable)',
    ];
    if (params.bundle.officialMetar) {
      sources.push(
        `NOAA AWC Official METAR ${params.bundle.officialMetar.icaoId} (${params.bundle.officialMetar.observedAtManila})`
      );
    }

    const record: AIAnalysisRecord = {
      id: crypto.randomUUID(),
      userId: params.userId,
      capabilityId: capability.id,
      capabilityCode: capability.code,
      capabilityTitle: capability.title,
      stationId: params.bundle.station.id,
      stationName: params.bundle.station.name,
      language,
      question: params.question?.trim() || undefined,
      model,
      fallbackUsed: false,
      timestampValidated: Boolean(params.bundle.current.observedAtManila),
      sources,
      generatedAtIso: now.toISOString(),
      generatedAtManila: formatManilaDateTime(now),
      summary: validated.summary,
      sections: validated.sections,
      advisoryBand: params.bundle.risk.overallBand,
      complianceDisclaimer: AVIATION_COMPLIANCE_NOTICE,
    };

    usageCounters.geminiSuccessCount += 1;
    dedupeCache.set(dedupeKey, { record, expiresAt: Date.now() + DEDUPE_TTL_MS });
    return record;
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Gemini upstream failure';
    usageCounters.lastError = errMsg;
    usageCounters.fallbackCount += 1;
    return buildDeterministicFallbackSummary({
      capabilityId: params.capabilityId,
      bundle: params.bundle,
      language,
      userId: params.userId,
      question: params.question,
      fallbackReason: `Gemini API unavailable (${errMsg})`,
      summaries: params.summaries,
      trips: params.trips,
      notifications: params.notifications,
    });
  }
}
