import type {
  AIAnalysisRecord,
  AICapabilityId,
  AILanguage,
  NotificationLogRecord,
  SavedTrip,
  StationSummarySnapshot,
  StationWeatherBundle,
} from './types.ts';
import {
  AI_CAPABILITIES,
  AVIATION_COMPLIANCE_NOTICE,
  formatManilaDateTime,
} from './weatherMath.ts';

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
