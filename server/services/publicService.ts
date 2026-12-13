import crypto from 'node:crypto';
import type {
  AirportComparisonResponse,
  AirportSlotSnapshot,
  AlternativeDateOption,
  DailyForecastPoint,
  FlightAirportCode,
  HourlyForecastPoint,
  PublicAlertCategory,
  PublicReportPayload,
  PublicReportType,
  PublicRuntimeConfig,
  PublicTravelBriefingResponse,
  PublicWeatherAlert,
  PublicWeatherAlertsResponse,
  SessionTripInput,
  StationId,
  StationWeatherBundle,
} from '../../src/shared/types.ts';
import {
  AVIATION_COMPLIANCE_NOTICE,
  BATANES_STATIONS,
  computeAdvisoryBand,
  finiteOrNull,
  FLIGHT_AIRPORTS,
  formatManilaDateTime,
  getFlightAirportByCode,
  getManilaDateKey,
  getStationById,
} from '../../src/shared/weatherMath.ts';
import { dbService } from './databaseService.ts';
import { runSkyGuardAIAnalysis } from './geminiService.ts';
import {
  getAirportWeatherBundle,
  getAllStationSummaries,
  getOfficialAviationMetars,
  getPublicMarineWeather,
  getStationWeather,
} from './weatherService.ts';

function parseBoolEnv(name: string, fallback: boolean): boolean {
  const raw = process.env[name]?.trim().toLowerCase();
  if (raw === 'true' || raw === '1') return true;
  if (raw === 'false' || raw === '0') return false;
  return fallback;
}

/**
 * Evaluates public access and optional private/admin isolation flags from environment variables.
 * Public access is ALWAYS enabled with zero login requirement.
 */
export function getPublicRuntimeConfig(): PublicRuntimeConfig {
  const publicMode = parseBoolEnv('PUBLIC_MODE', true);
  const publicLoginRequired = parseBoolEnv('PUBLIC_LOGIN_REQUIRED', false);
  const isProd = process.env.NODE_ENV === 'production';
  const hasSupabase = Boolean(
    process.env.SUPABASE_URL?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  );

  // In production public-only deployments without Supabase, private/admin portals default to false.
  // In dev/test (where existing private/admin RBAC tests run), they default to true unless explicitly disabled.
  const defaultPrivateEnabled = isProd && !hasSupabase ? false : true;
  const privateAccountPortalEnabled = parseBoolEnv(
    'PRIVATE_ACCOUNT_PORTAL_ENABLED',
    defaultPrivateEnabled
  );
  const adminEnabled = parseBoolEnv('ADMIN_ENABLED', defaultPrivateEnabled);

  return {
    appName: process.env.NEXT_PUBLIC_APP_NAME?.trim() || 'Batanes SkyGuard AI',
    owner: 'Y & B Technology',
    timezone: process.env.NEXT_PUBLIC_DEFAULT_TIMEZONE?.trim() || 'Asia/Manila',
    publicMode,
    publicLoginRequired: publicLoginRequired && !publicMode,
    publicWeatherEnabled: true,
    publicAiEnabled: parseBoolEnv('PUBLIC_AI_ENABLED', true),
    publicAiMaxRequestsPerHour:
      Number.parseInt(process.env.PUBLIC_AI_MAX_REQUESTS_PER_HOUR ?? '60', 10) || 60,
    publicAiDailyLimit: Number.parseInt(process.env.PUBLIC_AI_DAILY_LIMIT ?? '500', 10) || 500,
    publicTripPlannerEnabled: true,
    publicMapEnabled: true,
    publicReportsEnabled: parseBoolEnv('PUBLIC_REPORTS_ENABLED', true),
    publicAlertsEnabled: true,
    publicMarineEnabled: true,
    privateAccountPortalEnabled,
    adminEnabled,
    externalNotificationsEnabled: parseBoolEnv('EXTERNAL_NOTIFICATIONS_ENABLED', false),
  };
}

function matchHourlyForDateAndTime(
  hourly: HourlyForecastPoint[],
  dateKey: string,
  timeHHMM?: string | null
): HourlyForecastPoint | null {
  const dayHours = hourly.filter((h) => h.manilaDateKey === dateKey);
  if (dayHours.length === 0) return null;
  if (!timeHHMM || !/^\d{2}:\d{2}$/.test(timeHHMM)) {
    return dayHours.find((h) => h.hourManila === 9) ?? dayHours[0];
  }
  const targetHour = Number.parseInt(timeHHMM.slice(0, 2), 10);
  let best = dayHours[0];
  let bestDiff = Math.abs(best.hourManila - targetHour);
  for (const pt of dayHours) {
    const diff = Math.abs(pt.hourManila - targetHour);
    if (diff < bestDiff) {
      best = pt;
      bestDiff = diff;
    }
  }
  return best;
}

function buildAirportSlotSnapshot(
  code: FlightAirportCode,
  bundle: StationWeatherBundle,
  targetDate: string,
  targetTime: string | null
): AirportSlotSnapshot {
  const airport = getFlightAirportByCode(code);
  const matchedDaily: DailyForecastPoint | null =
    bundle.daily7d.find((d) => d.dateKey === targetDate) ?? null;
  const matchedHourly = matchHourlyForDateAndTime(bundle.hourly48h, targetDate, targetTime);

  const horizonNote = matchedHourly
    ? `Hourly model forecast matched for ${targetDate} around ${matchedHourly.manilaLabel} (Asia/Manila).`
    : matchedDaily
      ? `Daily 7-day forecast matched for ${targetDate}. Detailed hourly slots are available within the next 48 hours.`
      : `Selected date (${targetDate}) is outside the 7-day Open-Meteo numerical forecast horizon; current airport conditions are shown for reference only.`;

  return {
    airport,
    fetchedAtManila: bundle.fetchedAtManila,
    current: bundle.current,
    targetDate,
    targetTimeManila: targetTime,
    matchedHourly,
    matchedDaily,
    runwayWind: bundle.runwayWind,
    officialMetar: bundle.officialMetar,
    risk: bundle.risk,
    dataAvailabilityNote: `${horizonNote} ${bundle.dataDistinctionNote}`,
  };
}

export async function buildAirportComparison(params: {
  departureCode: FlightAirportCode;
  arrivalCode: FlightAirportCode;
  travelDate: string;
  departureTime?: string | null;
  arrivalTime?: string | null;
  flightNumberOptional?: string;
  includeAi?: boolean;
  language?: 'en' | 'fil' | 'bilingual';
}): Promise<AirportComparisonResponse> {
  const [depBundle, arrBundle, metarRes] = await Promise.all([
    getAirportWeatherBundle(params.departureCode, false),
    getAirportWeatherBundle(params.arrivalCode, false),
    getOfficialAviationMetars(false),
  ]);

  const depTime = params.departureTime?.trim() || null;
  const arrTime = params.arrivalTime?.trim() || null;
  const depSlot = buildAirportSlotSnapshot(params.departureCode, depBundle, params.travelDate, depTime);
  const arrSlot = buildAirportSlotSnapshot(params.arrivalCode, arrBundle, params.travelDate, arrTime);

  const depTemp = depSlot.matchedHourly?.temperatureC ?? depSlot.matchedDaily?.tempMaxC ?? depSlot.current.temperatureC;
  const arrTemp = arrSlot.matchedHourly?.temperatureC ?? arrSlot.matchedDaily?.tempMaxC ?? arrSlot.current.temperatureC;
  const depWind = depSlot.matchedHourly?.windSpeedKt ?? depSlot.matchedDaily?.windSpeedMaxKt ?? depSlot.current.windSpeedKt;
  const arrWind = arrSlot.matchedHourly?.windSpeedKt ?? arrSlot.matchedDaily?.windSpeedMaxKt ?? arrSlot.current.windSpeedKt;
  const depGust = depSlot.matchedHourly?.windGustsKt ?? depSlot.matchedDaily?.windGustsMaxKt ?? depSlot.current.windGustsKt;
  const arrGust = arrSlot.matchedHourly?.windGustsKt ?? arrSlot.matchedDaily?.windGustsMaxKt ?? arrSlot.current.windGustsKt;
  const depRain = depSlot.matchedHourly?.precipitationMm ?? depSlot.matchedDaily?.precipitationSumMm ?? depSlot.current.precipitationMm;
  const arrRain = arrSlot.matchedHourly?.precipitationMm ?? arrSlot.matchedDaily?.precipitationSumMm ?? arrSlot.current.precipitationMm;
  const depVis = depSlot.matchedHourly?.visibilityM ?? depSlot.current.visibilityM;
  const arrVis = arrSlot.matchedHourly?.visibilityM ?? arrSlot.current.visibilityM;

  let aiBriefing = null;
  if (params.includeAi) {
    const primaryBatanesBundle =
      params.arrivalCode === 'BSO' || params.arrivalCode === 'RPUY' ? arrBundle : depBundle;
    aiBriefing = await runSkyGuardAIAnalysis({
      capabilityId: 'airport_comparison',
      bundle: primaryBatanesBundle,
      userId: null,
      language: params.language ?? 'en',
      metars: metarRes.observations,
      extraContext: {
        requestedRoute: `${depSlot.airport.code} (${depSlot.airport.icao}) -> ${arrSlot.airport.code} (${arrSlot.airport.icao})`,
        travelDate: params.travelDate,
        departureTimeManila: depTime,
        arrivalTimeManila: arrTime,
        flightNumberOptional: params.flightNumberOptional ?? '',
        departureAirportWeather: {
          airport: depSlot.airport.name,
          current: depSlot.current,
          matchedHourly: depSlot.matchedHourly,
          matchedDaily: depSlot.matchedDaily,
          runwayWind: depSlot.runwayWind,
          officialMetar: depSlot.officialMetar,
        },
        arrivalAirportWeather: {
          airport: arrSlot.airport.name,
          current: arrSlot.current,
          matchedHourly: arrSlot.matchedHourly,
          matchedDaily: arrSlot.matchedDaily,
          runwayWind: arrSlot.runwayWind,
          officialMetar: arrSlot.officialMetar,
        },
      },
    });
  }

  const now = new Date();
  return {
    generatedAtIso: now.toISOString(),
    generatedAtManila: formatManilaDateTime(now),
    travelDate: params.travelDate,
    departureTime: depTime,
    arrivalTime: arrTime,
    flightNumberOptional: params.flightNumberOptional?.trim() ?? '',
    departure: depSlot,
    arrival: arrSlot,
    comparison: {
      tempDiffC: depTemp !== null && arrTemp !== null ? finiteOrNull(arrTemp - depTemp, 1) : null,
      windDiffKt: depWind !== null && arrWind !== null ? finiteOrNull(arrWind - depWind, 1) : null,
      gustDiffKt: depGust !== null && arrGust !== null ? finiteOrNull(arrGust - depGust, 1) : null,
      rainDiffMm: depRain !== null && arrRain !== null ? finiteOrNull(arrRain - depRain, 1) : null,
      visibilityDiffKm:
        depVis !== null && arrVis !== null ? finiteOrNull((arrVis - depVis) / 1000, 1) : null,
    },
    officialFlightStatusNote:
      'Official airline schedule and dispatch status are NOT supplied by weather models. Always verify real-time boarding, delay, or cancellation status directly with Philippine Airlines (PAL Express), SkyJet, or CAAP airport operations.',
    aiBriefing,
    complianceDisclaimer: AVIATION_COMPLIANCE_NOTICE,
  };
}

export async function compareTravelDates(
  departureCode: FlightAirportCode,
  destinationCode: FlightAirportCode
): Promise<AlternativeDateOption[]> {
  const [depBundle, destBundle] = await Promise.all([
    getAirportWeatherBundle(departureCode, false),
    getAirportWeatherBundle(destinationCode, false),
  ]);

  return destBundle.daily7d.map((destDay) => {
    const depDay = depBundle.daily7d.find((d) => d.dateKey === destDay.dateKey);
    return {
      dateKey: destDay.dateKey,
      manilaDateLabel: destDay.manilaDateLabel,
      weekdayShort: destDay.weekdayShort,
      departureCondition: depDay?.conditionLabel ?? 'Unavailable',
      destinationCondition: destDay.conditionLabel,
      destTempMaxC: destDay.tempMaxC,
      destTempMinC: destDay.tempMinC,
      destMaxWindKt: destDay.windSpeedMaxKt,
      destMaxGustKt: destDay.windGustsMaxKt,
      destRainMm: destDay.precipitationSumMm,
      destWaveMaxM: destDay.waveHeightMaxM,
      advisoryBand: destDay.advisoryBand,
    };
  });
}

export async function getPublicWeatherAlerts(
  forceRefresh = false
): Promise<PublicWeatherAlertsResponse> {
  const [summaries, metarRes, bascoRevisions, itbayatRevisions] = await Promise.all([
    getAllStationSummaries(forceRefresh),
    getOfficialAviationMetars(forceRefresh),
    dbService.listWeatherRevisions('basco_airport', 4),
    dbService.listWeatherRevisions('itbayat_airport', 4),
  ]);

  const now = new Date();
  const issuedNow = formatManilaDateTime(now);
  const alerts: PublicWeatherAlert[] = [];

  // 1. Official PAGASA Tropical Cyclone Bulletin Status (Honest non-fabricated link)
  alerts.push({
    id: 'official-pagasa-tc',
    title: 'DOST-PAGASA Tropical Cyclone & Severe Weather Bulletins',
    category: 'tropical_cyclones',
    kind: 'official_source',
    severity: 'NOMINAL',
    affectedLocation: 'Batanes Province & Extreme Northern Luzon',
    issuedAtManila: issuedNow,
    expiresAtManila: null,
    source: 'DOST-PAGASA Official Portal',
    officialSourceUrl: 'https://www.pagasa.dost.gov.ph/tropical-cyclone/severe-weather-bulletin',
    status: 'Unavailable — Official Portal Required',
    explanation:
      'Authorized PAGASA Tropical Cyclone API credentials are not configured on this server. Verify active Tropical Cyclone Wind Signals (TCWS) and gale warnings directly on the official DOST-PAGASA portal.',
  });

  // 2. Official NOAA Aviation Weather Center METAR status
  if (metarRes.observations.length > 0) {
    const metarCodes = metarRes.observations.map((m) => m.icaoId).join(', ');
    alerts.push({
      id: 'official-noaa-metar',
      title: `Official Aviation METAR Reports Active (${metarCodes})`,
      category: 'aviation',
      kind: 'official_source',
      severity: 'NOMINAL',
      affectedLocation: 'Luzon – Batanes Flight Corridor Hubs',
      issuedAtManila: metarRes.observations[0].observedAtManila,
      expiresAtManila: null,
      source: 'NOAA Aviation Weather Center',
      officialSourceUrl: 'https://aviationweather.gov/data/metar/',
      status: 'Active',
      explanation: `Live official METAR observations retrieved for ${metarCodes}. Note: Basco (RPUO) and Itbayat (RPUY) publish intermittently to international METAR feeds; when absent, Open-Meteo numerical model telemetry is clearly distinguished.`,
    });
  }

  // 3. Station Meteorological Indicators (evaluated strictly from live telemetry)
  for (const s of summaries) {
    if ((s.windSpeedKt ?? 0) >= 18 || (s.windGustsKt ?? 0) >= 24) {
      alerts.push({
        id: `ind-wind-${s.station.id}`,
        title: `Elevated Wind / Gust Indicator — ${s.station.name}`,
        category: 'wind',
        kind: 'meteorological_indicator',
        severity: (s.windGustsKt ?? 0) >= 32 ? 'SEVERE' : 'ELEVATED',
        affectedLocation: `${s.station.name} (${s.station.municipality})`,
        issuedAtManila: s.observedAtManila,
        expiresAtManila: null,
        source: 'Open-Meteo Live Model Telemetry (Non-Official Indicator)',
        officialSourceUrl: 'https://www.pagasa.dost.gov.ph/weather',
        status: 'Active',
        explanation: `Surface winds modeled at ${s.windSpeedKt ?? 'N/A'} kt ${s.windCardinal} with gusts to ${s.windGustsKt ?? 'N/A'} kt.${
          s.crosswindKt !== null ? ` Estimated runway crosswind: ${s.crosswindKt} kt.` : ''
        } Informational indicator only — check CAAP / airline ops for flight impact.`,
      });
    }

    if ((s.crosswindKt ?? 0) >= 12) {
      alerts.push({
        id: `ind-av-${s.station.id}`,
        title: `Runway Crosswind Advisory Indicator — ${s.station.code}`,
        category: 'aviation',
        kind: 'meteorological_indicator',
        severity: (s.crosswindKt ?? 0) >= 18 ? 'SEVERE' : 'ELEVATED',
        affectedLocation: s.station.name,
        issuedAtManila: s.observedAtManila,
        expiresAtManila: null,
        source: 'SkyGuard Runway Wind Geometry (Open-Meteo Model)',
        officialSourceUrl: 'https://caap.gov.ph/',
        status: 'Active',
        explanation: `Calculated crosswind component of ${s.crosswindKt} kt across ${s.station.runwayLabel ?? 'runway'}. Pilot-in-command and CAAP ATC control all landing/takeoff decisions.`,
      });
    }

    if ((s.waveHeightM ?? 0) >= 1.5) {
      alerts.push({
        id: `ind-marine-${s.station.id}`,
        title: `Rough Sea / Wave Height Indicator — ${s.station.municipality}`,
        category: 'marine',
        kind: 'meteorological_indicator',
        severity: (s.waveHeightM ?? 0) >= 2.5 ? 'SEVERE' : 'ELEVATED',
        affectedLocation: `${s.station.name} Coastal Sector`,
        issuedAtManila: s.observedAtManila,
        expiresAtManila: null,
        source: 'Open-Meteo Marine Wave Model (Non-Official Indicator)',
        officialSourceUrl: 'https://www.pagasa.dost.gov.ph/marine',
        status: 'Active',
        explanation: `Significant wave height modeled at ${s.waveHeightM?.toFixed(2)} m. Always check Philippine Coast Guard (PCG) Basco Station and PAGASA Gale Warnings before any Sabtang or Itbayat sea crossing.`,
      });
    }

    if ((s.precipitationMm ?? 0) >= 2.0) {
      alerts.push({
        id: `ind-rain-${s.station.id}`,
        title: `Active Rainfall Indicator — ${s.station.name}`,
        category: 'rainfall',
        kind: 'meteorological_indicator',
        severity: (s.precipitationMm ?? 0) >= 7.5 ? 'SEVERE' : 'WATCH',
        affectedLocation: `${s.station.name} (${s.station.municipality})`,
        issuedAtManila: s.observedAtManila,
        expiresAtManila: null,
        source: 'Open-Meteo Precipitation Model (Non-Official Indicator)',
        officialSourceUrl: 'https://www.pagasa.dost.gov.ph/weather#rainfall-warning',
        status: 'Active',
        explanation: `Current modeled precipitation rate is ${s.precipitationMm?.toFixed(1)} mm/h (${s.conditionLabel}). Expect wet coastal roads and reduced visibility across rolling hills.`,
      });
    }

    if (s.thunderstormRisk === 'POSSIBLE' || s.thunderstormRisk === 'ACTIVE') {
      alerts.push({
        id: `ind-ts-${s.station.id}`,
        title: `Convective Thunderstorm Indicator — ${s.station.name}`,
        category: 'thunderstorms',
        kind: 'meteorological_indicator',
        severity: s.thunderstormRisk === 'ACTIVE' ? 'SEVERE' : 'WATCH',
        affectedLocation: `${s.station.name} (${s.station.municipality})`,
        issuedAtManila: s.observedAtManila,
        expiresAtManila: null,
        source: 'Open-Meteo CAPE & WMO Weather Code Indicator',
        officialSourceUrl: 'https://www.pagasa.dost.gov.ph/weather#thunderstorm-advisory',
        status: 'Active',
        explanation: `Atmospheric instability / convective weather code indicates ${s.thunderstormRisk} thunderstorm potential (${s.conditionLabel}). Seek sturdy shelter during lightning.`,
      });
    }
  }

  // 4. Baseline monitoring entry if all stations are currently calm
  const hasIndicator = alerts.some((a) => a.kind === 'meteorological_indicator');
  if (!hasIndicator) {
    const basco = summaries.find((s) => s.station.id === 'basco_airport') ?? summaries[0];
    alerts.push({
      id: 'ind-routine-monitoring',
      title: 'Routine Batanes Weather Monitoring — No Elevated Threshold Exceedances',
      category: 'wind',
      kind: 'meteorological_indicator',
      severity: 'NOMINAL',
      affectedLocation: 'All 6 Batanes Monitoring Stations',
      issuedAtManila: basco?.observedAtManila ?? issuedNow,
      expiresAtManila: null,
      source: 'Open-Meteo Live Model Telemetry',
      officialSourceUrl: 'https://www.pagasa.dost.gov.ph/weather',
      status: 'Monitoring',
      explanation: `Current Basco model telemetry indicates ${basco?.conditionLabel ?? 'normal conditions'} with winds ${basco?.windSpeedKt ?? 'N/A'} kt and wave height ${basco?.waveHeightM ?? 'N/A'} m. Continue monitoring PAGASA for sudden Luzon Strait changes.`,
    });
  }

  // 5. Recent Forecast Revision Shifts
  for (const [label, revs] of [
    ['Basco Airport (BSO)', bascoRevisions],
    ['Itbayat Airport (RPUY)', itbayatRevisions],
  ] as const) {
    if (revs.length >= 2) {
      const latest = revs[0];
      const prev = revs[1];
      if (latest.advisoryBand !== prev.advisoryBand) {
        alerts.push({
          id: `rev-${latest.id}`,
          title: `Forecast Revision Band Shift — ${label}`,
          category: 'aviation',
          kind: 'forecast_revision',
          severity: latest.advisoryBand,
          affectedLocation: label,
          issuedAtManila: latest.recordedAtManila,
          expiresAtManila: null,
          source: 'SkyGuard Forecast Revision Tracker',
          officialSourceUrl: 'https://www.pagasa.dost.gov.ph/weather',
          status: 'Active',
          explanation: `Advisory band shifted from ${prev.advisoryBand} to ${latest.advisoryBand} between ${prev.recordedAtManila} and ${latest.recordedAtManila}.`,
        });
      }
    }
  }

  return {
    generatedAtIso: now.toISOString(),
    generatedAtManila: issuedNow,
    officialNotice:
      'SkyGuard AI strictly separates official authority portals (DOST-PAGASA, CAAP, NOAA METAR, PCG) from application-generated meteorological threshold indicators derived from Open-Meteo model telemetry.',
    alerts,
    metars: metarRes.observations,
  };
}

export async function buildPublicTravelBriefing(params: {
  trip: SessionTripInput;
  includeAi?: boolean;
  language?: 'en' | 'fil' | 'bilingual';
}): Promise<PublicTravelBriefingResponse> {
  const { trip } = params;
  const [depBundle, destBundle, altDates, alertsRes] = await Promise.all([
    getAirportWeatherBundle(trip.departureCode, false),
    getAirportWeatherBundle(trip.destinationCode, false),
    compareTravelDates(trip.departureCode, trip.destinationCode),
    getPublicWeatherAlerts(false),
  ]);

  const depSlot = buildAirportSlotSnapshot(
    trip.departureCode,
    depBundle,
    trip.departureDate,
    trip.departureTime || null
  );
  const destSlot = buildAirportSlotSnapshot(
    trip.destinationCode,
    destBundle,
    trip.departureDate,
    trip.arrivalTime || null
  );
  const returnDayWeather =
    trip.returnDate ? destBundle.daily7d.find((d) => d.dateKey === trip.returnDate) ?? null : null;

  const targetTempMax = destSlot.matchedDaily?.tempMaxC ?? destSlot.current.temperatureC;
  const targetTempMin = destSlot.matchedDaily?.tempMinC ?? destSlot.current.temperatureC;
  const targetWind = destSlot.matchedDaily?.windSpeedMaxKt ?? destSlot.current.windSpeedKt;
  const targetRain = destSlot.matchedDaily?.precipitationSumMm ?? destSlot.current.precipitationMm;
  const targetWave = destSlot.matchedDaily?.waveHeightMaxM ?? destBundle.maritime.waveHeightM;

  const recommendedClothing: string[] = [
    'Breathable lightweight moisture-wicking base layers suitable for humid coastal terrain.',
  ];
  if ((targetTempMin ?? 25) <= 22 || (targetWind ?? 0) >= 14) {
    recommendedClothing.push(
      'Windproof outer jacket or shell (Batanes hilltop & cliffside gusts often feel significantly cooler).'
    );
  }
  if ((targetRain ?? 0) >= 1.5) {
    recommendedClothing.push(
      'Waterproof rain poncho or hooded shell (compact umbrellas invert easily in Batanes crosswinds).'
    );
  }
  recommendedClothing.push(
    'Closed-toe slip-resistant walking shoes for damp limestone steps, coastal hills, and rolling pastures.'
  );
  if (trip.preferences.familyTravel) {
    recommendedClothing.push(
      'Extra dry spare layers and wind-shielded headwear for children or older travelers.'
    );
  }

  const packingChecklist: string[] = [
    'Government-issued photo ID and printed + offline digital copies of airline booking confirmation.',
    'Waterproof dry bag / zippered pouches for phones, power banks, and travel documents.',
    'High-capacity power bank (coastal weather disruptions can occasionally affect power/charging schedules).',
    'Sun protection (reef-safe SPF sunscreen, UV sunglasses, chin-strap hat that resists gusts).',
    'Personal motion-sickness remedies if planning a Sabtang or Itbayat sea crossing.',
  ];
  if (trip.preferences.includeMarine) {
    packingChecklist.push(
      'Quick-dry sandals and waterproof phone case for Ivana–Sabtang pier boarding.'
    );
  }
  if (trip.preferences.outdoorPhotography) {
    packingChecklist.push(
      'Weather-sealed camera cover, microfiber lens cloths (salt spray), and sturdy weighted tripod strap.'
    );
  }
  if (trip.preferences.lightPacking) {
    packingChecklist.push(
      'Keep carry-on compact to stay within turboprop cabin/baggage weight limits on Batanes routes.'
    );
  }

  const preparationReminders: string[] = [
    'Verify flight status directly with your airline 24 hours and 3 hours before departure (weather forecasts do not replace airline dispatch notices).',
    'Build a 1–2 day flexibility buffer around Batanes island itineraries during monsoon or frontal wind surges.',
    'Confirm Philippine Coast Guard (PCG) port advisories on the morning of any planned Sabtang or Itbayat boat crossing.',
    'Download offline maps and save emergency contacts (local tourism office, accommodation host) before departing Luzon.',
  ];

  const relevantAdvisories = alertsRes.alerts.filter(
    (a) => a.severity !== 'NOMINAL' || a.kind === 'official_source'
  );

  let aiBriefing = null;
  if (params.includeAi) {
    const primaryBatanesBundle =
      trip.destinationCode === 'BSO' || trip.destinationCode === 'RPUY' ? destBundle : depBundle;
    aiBriefing = await runSkyGuardAIAnalysis({
      capabilityId: 'personalized_travel_briefing',
      bundle: primaryBatanesBundle,
      userId: null,
      language: params.language ?? 'en',
      extraContext: {
        sessionTrip: trip,
        departureSlot: {
          airport: depSlot.airport.name,
          matchedDaily: depSlot.matchedDaily,
          matchedHourly: depSlot.matchedHourly,
          officialMetar: depSlot.officialMetar,
        },
        destinationSlot: {
          airport: destSlot.airport.name,
          matchedDaily: destSlot.matchedDaily,
          matchedHourly: destSlot.matchedHourly,
          officialMetar: destSlot.officialMetar,
        },
        returnDayWeather,
        marineSummary: destBundle.maritime,
        targetWaveMaxM: targetWave,
        alternativeDates: altDates,
      },
    });
  }

  const now = new Date();
  return {
    generatedAtIso: now.toISOString(),
    generatedAtManila: formatManilaDateTime(now),
    trip,
    departureWeather: depSlot,
    destinationWeather: destSlot,
    returnDayWeather,
    marineSummary: trip.preferences.includeMarine ? destBundle.maritime : null,
    recommendedClothing,
    packingChecklist,
    preparationReminders,
    relevantAdvisories,
    alternativeDates: altDates,
    aiBriefing,
    complianceDisclaimer: AVIATION_COMPLIANCE_NOTICE,
  };
}

export async function generatePublicReport(params: {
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
}): Promise<PublicReportPayload> {
  const now = new Date();
  const generatedAtManila = formatManilaDateTime(now);
  const stationId: StationId = params.stationId ?? 'basco_airport';
  const station = getStationById(stationId);
  const disclaimer = `${AVIATION_COMPLIANCE_NOTICE} Official marine clearances remain strictly under the Philippine Coast Guard (PCG) and DOST-PAGASA.`;

  switch (params.reportType) {
    case 'current_weather': {
      const [bundle, summaries] = await Promise.all([
        getStationWeather(stationId, false),
        getAllStationSummaries(false),
      ]);
      return {
        reportType: 'current_weather',
        title: `Batanes Current Weather Report — ${bundle.station.name}`,
        generatedAtManila,
        selectedLocations: [bundle.station.name, ...BATANES_STATIONS.map((s) => s.code)],
        forecastDates: bundle.current.observedAtManila,
        dataSources: [
          'Open-Meteo Forecast API (Asia/Manila)',
          'Open-Meteo Marine Wave API',
          bundle.officialMetar ? `NOAA AWC Official METAR (${bundle.officialMetar.icaoId})` : 'NOAA AWC METAR (No live local RPUO/RPUY report)',
        ],
        dataFreshness: `Fetched ${bundle.fetchedAtManila} (${bundle.providerFreshness.openMeteoStatus})`,
        summary: `${bundle.station.name}: ${bundle.current.conditionLabel}, ${bundle.current.temperatureC ?? 'N/A'}°C (Feels like ${bundle.current.apparentTemperatureC ?? 'N/A'}°C), Wind ${bundle.current.windSpeedKt ?? 'N/A'} kt ${bundle.current.windCardinal} (Gusts ${bundle.current.windGustsKt ?? 'N/A'} kt), Pressure ${bundle.current.surfacePressureHpa ?? 'N/A'} hPa, Advisory Band: ${bundle.risk.overallBand}.`,
        sections: [
          {
            heading: `Primary Station Telemetry — ${bundle.station.name}`,
            lines: [
              `Observed / Model Time: ${bundle.current.observedAtManila}`,
              `Condition: ${bundle.current.conditionLabel} | Cloud Cover: ${bundle.current.cloudCoverPct ?? 'N/A'}%`,
              `Temperature: ${bundle.current.temperatureC ?? 'N/A'}°C | Apparent: ${bundle.current.apparentTemperatureC ?? 'N/A'}°C | Dew Point: ${bundle.current.dewPointC ?? 'N/A'}°C`,
              `Humidity: ${bundle.current.relativeHumidityPct ?? 'N/A'}% | Pressure: ${bundle.current.surfacePressureHpa ?? 'N/A'} hPa`,
              `Wind: ${bundle.current.windSpeedKt ?? 'N/A'} kt (${bundle.current.windSpeedKmh ?? 'N/A'} km/h) ${bundle.current.windCardinal} | Gusts: ${bundle.current.windGustsKt ?? 'N/A'} kt`,
              `Rain: ${bundle.current.precipitationMm ?? 'N/A'} mm/h | Visibility: ${bundle.current.visibilityM !== null ? `${(bundle.current.visibilityM / 1000).toFixed(1)} km` : 'N/A'} | Thunderstorm Risk: ${bundle.current.thunderstormRisk}`,
              `Sunrise: ${bundle.current.sunriseManila ?? 'N/A'} | Sunset: ${bundle.current.sunsetManila ?? 'N/A'}`,
            ],
          },
        ],
        tableHeaders: ['Station', 'Temp (°C)', 'Wind (kt)', 'Gust (kt)', 'Rain (mm/h)', 'Wave (m)', 'Band'],
        tableRows: summaries.map((s) => [
          `${s.station.name} (${s.station.code})`,
          s.temperatureC !== null ? s.temperatureC.toFixed(1) : 'N/A',
          s.windSpeedKt !== null ? `${s.windSpeedKt.toFixed(1)} ${s.windCardinal}` : 'N/A',
          s.windGustsKt !== null ? s.windGustsKt.toFixed(1) : 'N/A',
          s.precipitationMm !== null ? s.precipitationMm.toFixed(1) : 'N/A',
          s.waveHeightM !== null ? s.waveHeightM.toFixed(2) : 'N/A',
          s.advisoryBand,
        ]),
        advisories: bundle.risk.primaryDrivers,
        disclaimer,
      };
    }

    case 'hourly_weather': {
      const bundle = await getStationWeather(stationId, false);
      const next24 = bundle.hourly48h.slice(0, 24);
      return {
        reportType: 'hourly_weather',
        title: `24-Hour Hourly Weather Report — ${station.name}`,
        generatedAtManila,
        selectedLocations: [station.name],
        forecastDates: `${next24[0]?.manilaDateKey ?? ''} to ${next24[next24.length - 1]?.manilaDateKey ?? ''} (Asia/Manila)`,
        dataSources: ['Open-Meteo Forecast API (Hourly)', 'Open-Meteo Marine API'],
        dataFreshness: `Fetched ${bundle.fetchedAtManila}`,
        summary: `Next 24-hour hourly forecast for ${station.name}. Peak gust: ${Math.max(...next24.map((h) => h.windGustsKt ?? 0)).toFixed(1)} kt; Peak rain probability: ${Math.max(...next24.map((h) => h.precipitationProbabilityPct ?? 0))}%.`,
        sections: [
          {
            heading: 'Data Scope & Horizon',
            lines: [bundle.dataDistinctionNote],
          },
        ],
        tableHeaders: ['Time (PHT)', 'Condition', 'Temp (°C)', 'Wind (kt)', 'Gust (kt)', 'Rain Prob', 'Rain (mm)', 'Wave (m)', 'Band'],
        tableRows: next24.map((h) => [
          `${h.manilaDateKey} ${h.manilaLabel}`,
          h.conditionLabel,
          h.temperatureC !== null ? h.temperatureC.toFixed(1) : 'N/A',
          h.windSpeedKt !== null ? `${h.windSpeedKt.toFixed(1)} ${h.windCardinal}` : 'N/A',
          h.windGustsKt !== null ? h.windGustsKt.toFixed(1) : 'N/A',
          h.precipitationProbabilityPct !== null ? `${h.precipitationProbabilityPct}%` : 'N/A',
          h.precipitationMm !== null ? h.precipitationMm.toFixed(1) : 'N/A',
          h.waveHeightM !== null ? h.waveHeightM.toFixed(2) : 'N/A',
          h.advisoryBand,
        ]),
        advisories: bundle.risk.primaryDrivers,
        disclaimer,
      };
    }

    case 'three_day_forecast':
    case 'seven_day_forecast': {
      const bundle = await getStationWeather(stationId, false);
      const count = params.reportType === 'three_day_forecast' ? 3 : 7;
      const days = bundle.daily7d.slice(0, count);
      return {
        reportType: params.reportType,
        title: `${count}-Day Weather Forecast Report — ${station.name}`,
        generatedAtManila,
        selectedLocations: [station.name],
        forecastDates: `${days[0]?.manilaDateLabel ?? ''} to ${days[days.length - 1]?.manilaDateLabel ?? ''}`,
        dataSources: ['Open-Meteo Forecast API (Daily)', 'Open-Meteo Marine API'],
        dataFreshness: `Fetched ${bundle.fetchedAtManila}`,
        summary: `${count}-day numerical weather outlook for ${station.name} (Asia/Manila). Total modeled rainfall: ${days.reduce((a, d) => a + (d.precipitationSumMm ?? 0), 0).toFixed(1)} mm.`,
        sections: [
          {
            heading: `${count}-Day Summary Highlights`,
            lines: days.map(
              (d) =>
                `${d.weekdayShort} (${d.manilaDateLabel}): ${d.conditionLabel}, ${d.tempMinC ?? 'N/A'}–${d.tempMaxC ?? 'N/A'}°C, Wind max ${d.windSpeedMaxKt ?? 'N/A'} kt (Gust ${d.windGustsMaxKt ?? 'N/A'} kt), Rain ${d.precipitationSumMm ?? 'N/A'} mm, Wave max ${d.waveHeightMaxM ?? 'N/A'} m [${d.advisoryBand}]`
            ),
          },
        ],
        tableHeaders: ['Date (PHT)', 'Condition', 'Min/Max (°C)', 'Max Wind', 'Max Gust', 'Rain (mm)', 'Rain Prob', 'Max Wave (m)', 'Band'],
        tableRows: days.map((d) => [
          `${d.weekdayShort} ${d.manilaDateLabel}`,
          d.conditionLabel,
          `${d.tempMinC ?? 'N/A'} / ${d.tempMaxC ?? 'N/A'}`,
          d.windSpeedMaxKt !== null ? `${d.windSpeedMaxKt.toFixed(1)} kt ${d.windCardinal}` : 'N/A',
          d.windGustsMaxKt !== null ? `${d.windGustsMaxKt.toFixed(1)} kt` : 'N/A',
          d.precipitationSumMm !== null ? d.precipitationSumMm.toFixed(1) : 'N/A',
          d.precipitationProbabilityMaxPct !== null ? `${d.precipitationProbabilityMaxPct}%` : 'N/A',
          d.waveHeightMaxM !== null ? d.waveHeightMaxM.toFixed(2) : 'N/A',
          d.advisoryBand,
        ]),
        advisories: bundle.risk.primaryDrivers,
        disclaimer,
      };
    }

    case 'airport_comparison': {
      const dep = params.departureCode ?? 'MNL';
      const arr = params.arrivalCode ?? 'BSO';
      const travelDate = params.travelDate ?? getManilaDateKey(now);
      const comp = await buildAirportComparison({
        departureCode: dep,
        arrivalCode: arr,
        travelDate,
        includeAi: false,
      });
      return {
        reportType: 'airport_comparison',
        title: `Flight Route Weather Comparison — ${dep} to ${arr}`,
        generatedAtManila,
        selectedLocations: [comp.departure.airport.name, comp.arrival.airport.name],
        forecastDates: travelDate,
        dataSources: ['Open-Meteo Airport-Specific Model', 'NOAA Aviation Weather Center METAR'],
        dataFreshness: `Departure ${comp.departure.fetchedAtManila} | Arrival ${comp.arrival.fetchedAtManila}`,
        summary: `Side-by-side airport weather comparison between ${comp.departure.airport.name} (${dep}) and ${comp.arrival.airport.name} (${arr}) for ${travelDate}.`,
        sections: [
          {
            heading: `Departure — ${comp.departure.airport.name} (${comp.departure.airport.icao})`,
            lines: [
              comp.departure.dataAvailabilityNote,
              comp.departure.officialMetar
                ? `Official METAR: ${comp.departure.officialMetar.rawOb}`
                : 'Official METAR: Not currently published on NOAA AWC.',
            ],
          },
          {
            heading: `Arrival — ${comp.arrival.airport.name} (${comp.arrival.airport.icao})`,
            lines: [
              comp.arrival.dataAvailabilityNote,
              comp.arrival.officialMetar
                ? `Official METAR: ${comp.arrival.officialMetar.rawOb}`
                : 'Official METAR: Not currently published on NOAA AWC.',
            ],
          },
        ],
        tableHeaders: ['Metric', `${dep} (${comp.departure.airport.icao})`, `${arr} (${comp.arrival.airport.icao})`],
        tableRows: [
          ['Condition', comp.departure.current.conditionLabel, comp.arrival.current.conditionLabel],
          ['Temperature (°C)', String(comp.departure.current.temperatureC ?? 'N/A'), String(comp.arrival.current.temperatureC ?? 'N/A')],
          ['Wind (kt)', `${comp.departure.current.windSpeedKt ?? 'N/A'} ${comp.departure.current.windCardinal}`, `${comp.arrival.current.windSpeedKt ?? 'N/A'} ${comp.arrival.current.windCardinal}`],
          ['Wind Gusts (kt)', String(comp.departure.current.windGustsKt ?? 'N/A'), String(comp.arrival.current.windGustsKt ?? 'N/A')],
          ['Runway Crosswind (kt)', String(comp.departure.runwayWind?.crosswindKt ?? 'N/A'), String(comp.arrival.runwayWind?.crosswindKt ?? 'N/A')],
          ['Visibility (km)', comp.departure.current.visibilityM !== null ? (comp.departure.current.visibilityM / 1000).toFixed(1) : 'N/A', comp.arrival.current.visibilityM !== null ? (comp.arrival.current.visibilityM / 1000).toFixed(1) : 'N/A'],
          ['Advisory Band', comp.departure.risk.overallBand, comp.arrival.risk.overallBand],
        ],
        advisories: [comp.officialFlightStatusNote],
        disclaimer,
      };
    }

    case 'travel_briefing': {
      const trip: SessionTripInput = params.trip ?? {
        id: crypto.randomUUID(),
        title: 'Batanes Trip',
        departureCode: params.departureCode ?? 'MNL',
        destinationCode: params.arrivalCode ?? 'BSO',
        departureDate: params.travelDate ?? getManilaDateKey(now),
        returnDate: '',
        departureTime: '06:00',
        arrivalTime: '08:00',
        flightNumberOptional: '',
        preferences: {
          includeMarine: true,
          lightPacking: true,
          outdoorPhotography: false,
          familyTravel: false,
        },
      };
      const briefing = await buildPublicTravelBriefing({ trip, includeAi: false });
      return {
        reportType: 'travel_briefing',
        title: `Batanes Travel Weather Briefing — ${trip.title}`,
        generatedAtManila,
        selectedLocations: [
          briefing.departureWeather.airport.name,
          briefing.destinationWeather.airport.name,
        ],
        forecastDates: trip.returnDate
          ? `${trip.departureDate} to ${trip.returnDate}`
          : trip.departureDate,
        dataSources: ['Open-Meteo Forecast API', 'Open-Meteo Marine API', 'NOAA AWC METAR'],
        dataFreshness: `Generated ${briefing.generatedAtManila}`,
        summary: `Public travel weather briefing for ${trip.departureCode} -> ${trip.destinationCode} departing ${trip.departureDate}. Destination band: ${briefing.destinationWeather.risk.overallBand}.`,
        sections: [
          { heading: 'Recommended Clothing', lines: briefing.recommendedClothing },
          { heading: 'Packing Checklist', lines: briefing.packingChecklist },
          { heading: 'Travel Preparation Reminders', lines: briefing.preparationReminders },
        ],
        tableHeaders: ['Alternative Date', 'Dest Condition', 'Temp (°C)', 'Max Wind', 'Rain (mm)', 'Max Wave', 'Band'],
        tableRows: briefing.alternativeDates.map((d) => [
          `${d.weekdayShort} ${d.manilaDateLabel}`,
          d.destinationCondition,
          `${d.destTempMinC ?? 'N/A'}–${d.destTempMaxC ?? 'N/A'}`,
          d.destMaxWindKt !== null ? `${d.destMaxWindKt} kt` : 'N/A',
          d.destRainMm !== null ? d.destRainMm.toFixed(1) : 'N/A',
          d.destWaveMaxM !== null ? `${d.destWaveMaxM.toFixed(2)} m` : 'N/A',
          d.advisoryBand,
        ]),
        advisories: briefing.relevantAdvisories.map((a) => `${a.title}: ${a.explanation}`),
        disclaimer,
      };
    }

    case 'marine_weather': {
      const marine = await getPublicMarineWeather(false);
      return {
        reportType: 'marine_weather',
        title: 'Batanes Marine & Coastal Weather Report (6 Stations)',
        generatedAtManila,
        selectedLocations: marine.stations.map((s) => `${s.station.name} (${s.station.municipality})`),
        forecastDates: `Current + 48h Marine Outlook (${marine.generatedAtManila})`,
        dataSources: [marine.provider],
        dataFreshness: `Generated ${marine.generatedAtManila}`,
        summary: `Marine wave, swell, sea surface temperature, and surface wind report across Basco, Itbayat, Sabtang, Ivana, Mahatao, and Uyugan.`,
        sections: [
          {
            heading: 'Marine Model Limitations & Authority Notice',
            lines: [marine.maritimeComplianceNotice],
          },
        ],
        tableHeaders: ['Station', 'Wave (m)', 'Period (s)', 'Swell (m)', 'SST (°C)', 'Wind (kt)', 'Douglas State'],
        tableRows: marine.stations.map((s) => [
          `${s.station.name} (${s.station.municipality})`,
          s.maritime.waveHeightM !== null ? s.maritime.waveHeightM.toFixed(2) : 'Unavailable',
          s.maritime.wavePeriodS !== null ? s.maritime.wavePeriodS.toFixed(1) : 'N/A',
          s.maritime.swellHeightM !== null ? `${s.maritime.swellHeightM.toFixed(2)} (${s.swellDirectionCardinal})` : 'N/A',
          s.seaSurfaceTempC !== null ? s.seaSurfaceTempC.toFixed(1) : 'N/A',
          s.windSpeedKt !== null ? `${s.windSpeedKt.toFixed(1)} ${s.windCardinal}` : 'N/A',
          s.maritime.douglasLabel,
        ]),
        advisories: [marine.maritimeComplianceNotice],
        disclaimer,
      };
    }

    case 'public_advisories': {
      const alertsRes = await getPublicWeatherAlerts(false);
      return {
        reportType: 'public_advisories',
        title: 'Batanes Public Weather Advisories & Official Sources Summary',
        generatedAtManila,
        selectedLocations: BATANES_STATIONS.map((s) => s.name),
        forecastDates: alertsRes.generatedAtManila,
        dataSources: ['DOST-PAGASA Official Portal', 'NOAA Aviation Weather Center', 'Open-Meteo Model Telemetry'],
        dataFreshness: alertsRes.generatedAtManila,
        summary: `${alertsRes.alerts.length} public advisory / monitoring entries and ${alertsRes.metars.length} official METAR observations compiled.`,
        sections: [
          {
            heading: 'Authority Distinction',
            lines: [alertsRes.officialNotice],
          },
        ],
        tableHeaders: ['Title', 'Category', 'Type', 'Severity', 'Location', 'Source', 'Status'],
        tableRows: alertsRes.alerts.map((a) => [
          a.title,
          a.category,
          a.kind,
          a.severity,
          a.affectedLocation,
          a.source,
          a.status,
        ]),
        advisories: alertsRes.alerts.map((a) => `[${a.severity}] ${a.title} — ${a.explanation}`),
        disclaimer,
      };
    }

    case 'ai_travel_report': {
      const aiData = params.aiRecord;
      if (aiData) {
        return {
          reportType: 'ai_travel_report',
          title: `Batanes SkyGuard AI Report — ${aiData.capabilityTitle}`,
          generatedAtManila,
          selectedLocations: [station.name],
          forecastDates: aiData.generatedAtManila,
          dataSources: aiData.sources,
          dataFreshness: `AI Generated ${aiData.generatedAtManila}`,
          summary: aiData.summary,
          sections: aiData.sections.map((s) => ({ heading: s.heading, lines: [s.body] })),
          advisories: [],
          disclaimer,
        };
      }
      const bundle = await getStationWeather(stationId, false);
      const ai = await runSkyGuardAIAnalysis({
        capabilityId: 'weather_interpretation',
        bundle,
        userId: null,
        language: 'en',
      });
      return {
        reportType: 'ai_travel_report',
        title: `Batanes SkyGuard AI Weather Report — ${bundle.station.name}`,
        generatedAtManila,
        selectedLocations: [bundle.station.name],
        forecastDates: ai.generatedAtManila,
        dataSources: ai.sources,
        dataFreshness: `Generated ${ai.generatedAtManila} (${ai.model})`,
        summary: ai.summary,
        sections: ai.sections.map((s) => ({ heading: s.heading, lines: [s.body] })),
        advisories: bundle.risk.primaryDrivers,
        disclaimer,
      };
    }
  }
}

export { FLIGHT_AIRPORTS, computeAdvisoryBand };
export type { PublicAlertCategory };
