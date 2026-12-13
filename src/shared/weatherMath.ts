import type {
  AICapabilityDefinition,
  AdvisoryBand,
  BatanesStation,
  ForecastRevisionRecord,
  MaritimeCondition,
  RunwayWindAnalysis,
  WeatherRevisionDelta,
  WeatherRiskBreakdown,
} from './types.ts';

export const PHILIPPINE_TIMEZONE = 'Asia/Manila';

export const AVIATION_COMPLIANCE_NOTICE =
  'Meteorological Advisory Only: Batanes SkyGuard AI provides weather intelligence and never independently declares any flight safe, cleared, delayed, or cancelled. Always confirm official flight status directly with your airline and CAAP.';

export const BATANES_STATIONS: BatanesStation[] = [
  {
    id: 'basco_airport',
    name: 'Basco Airport (BSO / RPUO)',
    municipality: 'Basco',
    code: 'RPUO',
    icao: 'RPUO',
    kind: 'airport',
    lat: 20.4513,
    lon: 121.9799,
    elevationM: 89,
    runwayHeadingDeg: 60,
    runwayLabel: '06/24',
    description: 'Primary commercial airstrip on Batan Island below Mt. Iraya.',
  },
  {
    id: 'itbayat_airport',
    name: 'Itbayat Airport (RPUY)',
    municipality: 'Itbayat',
    code: 'RPUY',
    icao: 'RPUY',
    kind: 'airport',
    lat: 20.7228,
    lon: 121.8099,
    elevationM: 121,
    runwayHeadingDeg: 20,
    runwayLabel: '02/20',
    description: 'Northernmost island airstrip exposed to Bashi Channel winds.',
  },
  {
    id: 'sabtang_port',
    name: 'Sabtang Port (Sinakan)',
    municipality: 'Sabtang',
    code: 'SBTG',
    kind: 'port',
    lat: 20.3358,
    lon: 121.8722,
    elevationM: 14,
    description: 'Southern island ferry landing for Batan–Sabtang faluwa crossings.',
  },
  {
    id: 'ivana_port',
    name: 'Ivana Port (Radiwan)',
    municipality: 'Ivana',
    code: 'IVNA',
    kind: 'port',
    lat: 20.3711,
    lon: 121.9131,
    elevationM: 10,
    description: 'Primary departure port on Batan Island for Sabtang sea crossings.',
  },
  {
    id: 'mahatao_coast',
    name: 'Mahatao Coastal Watch (Diura)',
    municipality: 'Mahatao',
    code: 'MHTO',
    kind: 'coastal',
    lat: 20.4178,
    lon: 121.9489,
    elevationM: 36,
    description: 'Eastern Pacific-facing corridor monitoring Amihan swells.',
  },
  {
    id: 'uyugan_coast',
    name: 'Uyugan Coastal Watch (Itbud)',
    municipality: 'Uyugan',
    code: 'UYGN',
    kind: 'coastal',
    lat: 20.3653,
    lon: 121.9564,
    elevationM: 42,
    description: 'Southeastern ridge monitoring coastal gusts and rainfall.',
  },
];

export const FLIGHT_AIRPORTS: import('./types.ts').FlightAirportSpec[] = [
  {
    code: 'MNL',
    icao: 'RPLL',
    name: 'Ninoy Aquino International Airport (Manila)',
    city: 'Metro Manila',
    lat: 14.5086,
    lon: 121.0194,
    elevationM: 23,
    runwayHeadingDeg: 60,
    runwayLabel: '06/24',
  },
  {
    code: 'CRK',
    icao: 'RPLC',
    name: 'Clark International Airport (Pampanga)',
    city: 'Clark, Pampanga',
    lat: 15.186,
    lon: 120.5603,
    elevationM: 148,
    runwayHeadingDeg: 20,
    runwayLabel: '02/20',
  },
  {
    code: 'BSO',
    icao: 'RPUO',
    name: 'Basco Airport (Batanes)',
    city: 'Basco, Batanes',
    lat: 20.4513,
    lon: 121.9799,
    elevationM: 89,
    runwayHeadingDeg: 60,
    runwayLabel: '06/24',
    stationId: 'basco_airport',
  },
  {
    code: 'RPUY',
    icao: 'RPUY',
    name: 'Itbayat Airport (Batanes)',
    city: 'Itbayat, Batanes',
    lat: 20.7228,
    lon: 121.8099,
    elevationM: 121,
    runwayHeadingDeg: 20,
    runwayLabel: '02/20',
    stationId: 'itbayat_airport',
  },
];

export function getFlightAirportByCode(code: string): import('./types.ts').FlightAirportSpec {
  return FLIGHT_AIRPORTS.find((a) => a.code === code) ?? FLIGHT_AIRPORTS[2];
}

export const FLIGHT_CORRIDORS = [
  {
    id: 'mnl-bso',
    label: 'Manila (MNL) ↔ Basco (BSO)',
    from: { code: 'RPLL / MNL', name: 'Ninoy Aquino Intl, Manila', lat: 14.5086, lon: 121.0194 },
    to: { code: 'RPUO / BSO', name: 'Basco Airport, Batanes', lat: 20.4513, lon: 121.9799 },
    carriers: 'PAL Express · SkyJet (verify official schedules)',
  },
  {
    id: 'crk-bso',
    label: 'Clark (CRK) ↔ Basco (BSO)',
    from: { code: 'RPLC / CRK', name: 'Clark International, Pampanga', lat: 15.186, lon: 120.5603 },
    to: { code: 'RPUO / BSO', name: 'Basco Airport, Batanes', lat: 20.4513, lon: 121.9799 },
    carriers: 'PAL Express · Sunlight Air (verify official schedules)',
  },
  {
    id: 'bso-rpuy',
    label: 'Basco (RPUO) ↔ Itbayat (RPUY)',
    from: { code: 'RPUO / BSO', name: 'Basco Airport', lat: 20.4513, lon: 121.9799 },
    to: { code: 'RPUY', name: 'Itbayat Airport', lat: 20.7228, lon: 121.8099 },
    carriers: 'Inter-island charter & faluwa corridor',
  },
];

export const AI_CAPABILITIES: AICapabilityDefinition[] = [
  {
    id: 'weather_interpretation',
    code: 'AI-01',
    title: 'Weather Interpretation',
    shortTitle: 'AI-01 Weather',
    category: 'Weather',
    description:
      'Interprets current Batanes surface winds, runway crosswind components, visibility, pressure, rainfall, and marine swell.',
  },
  {
    id: 'hourly_analysis',
    code: 'AI-02',
    title: 'Hourly Weather Analysis',
    shortTitle: 'AI-02 Hourly',
    category: 'Forecast',
    description:
      'Inspects the next 24–48 hours (Asia/Manila) to highlight wind-gust peaks, dry daylight slots, and rain transitions.',
  },
  {
    id: 'three_day_analysis',
    code: 'AI-03',
    title: 'Three-Day Analysis',
    shortTitle: 'AI-03 3-Day',
    category: 'Forecast',
    description:
      'Evaluates 72-hour meteorological disruption factors across Basco, Itbayat, and coastal crossing windows.',
  },
  {
    id: 'seven_day_analysis',
    code: 'AI-04',
    title: 'Seven-Day Analysis',
    shortTitle: 'AI-04 7-Day',
    category: 'Forecast',
    description:
      'Summarizes multi-day synoptic regimes, cumulative rainfall, and calmer planning days over the 7-day horizon.',
  },
  {
    id: 'tropical_cyclone_interpretation',
    code: 'AI-05',
    title: 'Tropical Cyclone & Monsoon Interpretation',
    shortTitle: 'AI-05 Cyclone',
    category: 'Weather',
    description:
      'Analyzes pressure tendencies, CAPE thunderstorm potential, and Amihan/Habagat winds while citing official PAGASA bulletins.',
  },
  {
    id: 'airport_comparison',
    code: 'AI-06',
    title: 'Airport Comparison (Basco vs. Itbayat & Hubs)',
    shortTitle: 'AI-06 Airports',
    category: 'Aviation',
    description:
      'Compares Basco (RPUO) and Itbayat (RPUY) runway wind components alongside available hub METARs (RPLL/RPLC/RPLI).',
  },
  {
    id: 'forecast_change_analysis',
    code: 'AI-07',
    title: 'Forecast Change & Revision Analysis',
    shortTitle: 'AI-07 Changes',
    category: 'Operations',
    description:
      'Explains observed deltas in wind, gusts, pressure, and rainfall relative to the previous stored forecast revision.',
  },
  {
    id: 'passenger_assistant',
    code: 'AI-08',
    title: 'Passenger Conversational Assistant',
    shortTitle: 'AI-08 Assistant',
    category: 'Traveler',
    description:
      'Answers passenger weather questions grounded strictly in live Batanes telemetry without issuing flight clearances.',
    requiresQuestion: true,
  },
  {
    id: 'personalized_travel_briefing',
    code: 'AI-09',
    title: 'Personalized Travel Briefing',
    shortTitle: 'AI-09 Travel Brief',
    category: 'Traveler',
    description:
      'Combines live 7-day Batanes weather with your selected travel details to build weather-aware itinerary and buffer guidance.',
  },
  {
    id: 'notification_summarization',
    code: 'AI-10',
    title: 'Notification & Alert Summarization',
    shortTitle: 'AI-10 Alert Digest',
    category: 'Operations',
    description:
      'Condenses active threshold alerts, weather changes, and monitoring sweeps into a concise operational digest.',
  },
];

/**
 * Converts unknown numeric input to a finite number or null — NEVER silently coerces missing data to 0.
 */
export function finiteOrNull(value: unknown, decimals = 1): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  if (!Number.isFinite(num)) return null;
  const factor = 10 ** decimals;
  return Math.round(num * factor) / factor;
}

export function getStationById(id: string): BatanesStation {
  return BATANES_STATIONS.find((s) => s.id === id) ?? BATANES_STATIONS[0];
}

export function kmhToKnots(kmh: number | null): number | null {
  if (kmh === null || !Number.isFinite(kmh)) return null;
  return Math.round(kmh * 0.539957 * 10) / 10;
}

export function knotsToKmh(kt: number | null): number | null {
  if (kt === null || !Number.isFinite(kt)) return null;
  return Math.round(kt * 1.852 * 10) / 10;
}

export function degreesToCardinal(deg: number | null): string {
  if (deg === null || !Number.isFinite(deg)) return 'N/A';
  const dirs = [
    'N',
    'NNE',
    'NE',
    'ENE',
    'E',
    'ESE',
    'SE',
    'SSE',
    'S',
    'SSW',
    'SW',
    'WSW',
    'W',
    'WNW',
    'NW',
    'NNW',
  ];
  const normalized = ((deg % 360) + 360) % 360;
  return dirs[Math.round(normalized / 22.5) % 16];
}

export function computeRunwayWindComponents(
  windSpeedKt: number | null,
  windGustKt: number | null,
  windDirectionDeg: number | null,
  runwayHeadingDeg: number,
  runwayLabel: string
): RunwayWindAnalysis | null {
  if (windSpeedKt === null || windDirectionDeg === null) return null;

  const primary = ((runwayHeadingDeg % 360) + 360) % 360;
  const reciprocal = (primary + 180) % 360;

  const angleDiff = (heading: number): number => {
    let diff = ((windDirectionDeg - heading + 540) % 360) - 180;
    if (diff === -180) diff = 180;
    return diff;
  };

  const diffPrimary = angleDiff(primary);
  const diffReciprocal = angleDiff(reciprocal);

  const usePrimary = Math.abs(diffPrimary) <= Math.abs(diffReciprocal);
  const activeDiffDeg = usePrimary ? diffPrimary : diffReciprocal;
  const activeRad = (activeDiffDeg * Math.PI) / 180;

  const headwindRaw = windSpeedKt * Math.cos(activeRad);
  const crosswindRaw = windSpeedKt * Math.sin(activeRad);
  const crosswindGust =
    windGustKt !== null ? Math.round(Math.abs(windGustKt * Math.sin(activeRad)) * 10) / 10 : null;

  const [endA, endB] = runwayLabel.split('/');
  const bestRunwayEnd = usePrimary ? `RWY ${endA ?? '06'}` : `RWY ${endB ?? '24'}`;

  let crosswindSide: 'Left' | 'Right' | 'Aligned' = 'Aligned';
  if (Math.abs(crosswindRaw) >= 1) {
    crosswindSide = crosswindRaw > 0 ? 'Right' : 'Left';
  }

  return {
    runwayLabel,
    primaryHeadingDeg: primary,
    reciprocalHeadingDeg: reciprocal,
    bestRunwayEnd,
    headwindKt: Math.round(Math.max(0, headwindRaw) * 10) / 10,
    tailwindKt: Math.round(Math.max(0, -headwindRaw) * 10) / 10,
    crosswindKt: Math.round(Math.abs(crosswindRaw) * 10) / 10,
    crosswindGustKt: crosswindGust,
    crosswindSide,
  };
}

export function computeDewPointC(
  tempC: number | null,
  relativeHumidityPct: number | null
): number | null {
  if (tempC === null || relativeHumidityPct === null) return null;
  const rh = Math.min(100, Math.max(1, relativeHumidityPct));
  const a = 17.625;
  const b = 243.04;
  const alpha = Math.log(rh / 100) + (a * tempC) / (b + tempC);
  const dewPoint = (b * alpha) / (a - alpha);
  return Math.round(dewPoint * 10) / 10;
}

export function computeHeatIndexC(
  tempC: number | null,
  relativeHumidityPct: number | null
): number | null {
  if (tempC === null || relativeHumidityPct === null) return null;
  if (tempC < 27 || relativeHumidityPct < 40) {
    return Math.round(tempC * 10) / 10;
  }
  const T = (tempC * 9) / 5 + 32;
  const R = Math.min(100, Math.max(0, relativeHumidityPct));
  const hiF =
    -42.379 +
    2.04901523 * T +
    10.14333127 * R -
    0.22475541 * T * R -
    0.00683783 * T * T -
    0.05481717 * R * R +
    0.00122874 * T * T * R +
    0.00085282 * T * R * R -
    0.00000199 * T * T * R * R;
  const hiC = ((hiF - 32) * 5) / 9;
  return Math.round(hiC * 10) / 10;
}

export function windKnotsToBeaufort(windKt: number | null): {
  force: number | null;
  label: string;
} {
  if (windKt === null || !Number.isFinite(windKt)) return { force: null, label: 'Unavailable' };
  const table: [number, number, string][] = [
    [1, 0, 'Calm'],
    [3, 1, 'Light Air'],
    [6, 2, 'Light Breeze'],
    [10, 3, 'Gentle Breeze'],
    [16, 4, 'Moderate Breeze'],
    [21, 5, 'Fresh Breeze'],
    [27, 6, 'Strong Breeze'],
    [33, 7, 'Near Gale'],
    [40, 8, 'Gale'],
    [47, 9, 'Strong Gale'],
    [55, 10, 'Storm'],
    [63, 11, 'Violent Storm'],
  ];
  for (const [maxKt, force, label] of table) {
    if (windKt <= maxKt) return { force, label };
  }
  return { force: 12, label: 'Hurricane Force' };
}

export function waveHeightToDouglas(waveM: number | null): {
  scale: number | null;
  label: string;
} {
  if (waveM === null || !Number.isFinite(waveM)) return { scale: null, label: 'Unavailable' };
  if (waveM < 0.1) return { scale: 1, label: 'Calm (Rippled)' };
  if (waveM < 0.5) return { scale: 2, label: 'Smooth' };
  if (waveM < 1.25) return { scale: 3, label: 'Slight' };
  if (waveM < 2.5) return { scale: 4, label: 'Moderate' };
  if (waveM < 4.0) return { scale: 5, label: 'Rough' };
  if (waveM < 6.0) return { scale: 6, label: 'Very Rough' };
  if (waveM < 9.0) return { scale: 7, label: 'High' };
  return { scale: 8, label: 'Very High' };
}

export function computeThunderstormRisk(
  weatherCode: number | null,
  capeJkg: number | null
): 'NONE' | 'POSSIBLE' | 'ACTIVE' {
  if (weatherCode !== null && weatherCode >= 95) return 'ACTIVE';
  if (capeJkg !== null && capeJkg >= 1000) return 'POSSIBLE';
  return 'NONE';
}

export function computeMaritimeCondition(
  waveHeightM: number | null,
  wavePeriodS: number | null,
  waveDirectionDeg: number | null,
  swellHeightM: number | null,
  windKt: number | null,
  gustKt: number | null
): MaritimeCondition {
  const beaufort = windKnotsToBeaufort(windKt);
  const douglas = waveHeightToDouglas(waveHeightM);
  const wave = waveHeightM ?? -1;
  const w = windKt ?? -1;
  const g = gustKt ?? -1;

  let crossingAdvisory: AdvisoryBand = 'NOMINAL';
  let crossingSummary =
    waveHeightM === null && windKt === null
      ? 'Marine wave telemetry unavailable from upstream feed. Confirm Philippine Coast Guard (PCG) Basco voyage notices before departure.'
      : 'Favorable sea state estimated. Confirm PCG Basco clearance prior to faluwa departure.';

  if (wave >= 3.0 || g >= 32 || w >= 26) {
    crossingAdvisory = 'SEVERE';
    crossingSummary =
      'Rough to very rough Luzon Strait seas and gale-range gusts. Small-craft sea transit carries high meteorological hazard.';
  } else if (wave >= 2.0 || g >= 25 || w >= 20) {
    crossingAdvisory = 'ELEVATED';
    crossingSummary =
      'Moderate-to-rough channel chop with elevated gusts. Expect heavy spray and verify Philippine Coast Guard voyage notices.';
  } else if (wave >= 1.25 || g >= 18 || w >= 14) {
    crossingAdvisory = 'WATCH';
    crossingSummary =
      'Slight-to-moderate swells developing in the Batan–Sabtang channel. Monitor afternoon wind pickup.';
  }

  return {
    waveHeightM: finiteOrNull(waveHeightM, 2),
    wavePeriodS: finiteOrNull(wavePeriodS, 1),
    waveDirectionDeg: finiteOrNull(waveDirectionDeg, 0),
    swellHeightM: finiteOrNull(swellHeightM, 2),
    beaufortForce: beaufort.force,
    beaufortLabel: beaufort.label,
    douglasScale: douglas.scale,
    douglasLabel: douglas.label,
    crossingAdvisory,
    crossingSummary,
  };
}

export function wmoCodeToCondition(code: number | null): {
  label: string;
  category: 'clear' | 'cloudy' | 'fog' | 'rain' | 'storm' | 'unknown';
} {
  if (code === null || !Number.isFinite(code)) {
    return { label: 'Unavailable', category: 'unknown' };
  }
  if (code === 0) return { label: 'Clear Sky', category: 'clear' };
  if (code === 1) return { label: 'Mainly Clear', category: 'clear' };
  if (code === 2) return { label: 'Partly Cloudy', category: 'cloudy' };
  if (code === 3) return { label: 'Overcast', category: 'cloudy' };
  if (code === 45 || code === 48) return { label: 'Fog / Low Mist', category: 'fog' };
  if (code >= 51 && code <= 55) return { label: 'Light to Dense Drizzle', category: 'rain' };
  if (code >= 56 && code <= 57) return { label: 'Freezing Drizzle', category: 'rain' };
  if (code === 61) return { label: 'Light Rain', category: 'rain' };
  if (code === 63) return { label: 'Moderate Rain', category: 'rain' };
  if (code === 65) return { label: 'Heavy Rain', category: 'rain' };
  if (code >= 66 && code <= 67) return { label: 'Freezing Rain', category: 'rain' };
  if (code >= 80 && code <= 82) return { label: 'Rain Showers', category: 'rain' };
  if (code === 95) return { label: 'Thunderstorm', category: 'storm' };
  if (code === 96 || code === 99) return { label: 'Severe Thunderstorm', category: 'storm' };
  return { label: `Weather Code ${code}`, category: 'cloudy' };
}

export function computeAdvisoryBand(params: {
  windKt: number | null;
  gustKt: number | null;
  crosswindKt: number | null;
  precipitationMm: number | null;
  visibilityM: number | null;
  waveHeightM: number | null;
  weatherCode: number | null;
}): WeatherRiskBreakdown {
  const { windKt, gustKt, crosswindKt, precipitationMm, visibilityM, waveHeightM, weatherCode } =
    params;

  const effectiveWind = Math.max(windKt ?? 0, (gustKt ?? 0) * 0.8);
  const windFactor =
    windKt !== null || gustKt !== null ? Math.min(100, Math.round((effectiveWind / 35) * 100)) : 0;
  const crosswindFactor =
    crosswindKt !== null ? Math.min(100, Math.round((crosswindKt / 24) * 100)) : 0;
  const precipitationFactor =
    precipitationMm !== null ? Math.min(100, Math.round((precipitationMm / 15) * 100)) : 0;
  const visibilityFactor =
    visibilityM === null || visibilityM >= 10000
      ? 0
      : Math.min(100, Math.round(((10000 - Math.max(0, visibilityM)) / 9000) * 100));
  const marineFactor =
    waveHeightM !== null ? Math.min(100, Math.round((waveHeightM / 3.8) * 100)) : 0;

  const stormBonus = weatherCode !== null && weatherCode >= 95 ? 25 : 0;
  const severityIndex = Math.min(
    100,
    Math.round(
      Math.max(
        windFactor * 0.9,
        crosswindFactor * 0.95,
        precipitationFactor * 0.85,
        visibilityFactor * 0.9,
        marineFactor * 0.8
      ) +
        stormBonus * 0.6
    )
  );

  const primaryDrivers: string[] = [];
  if ((gustKt !== null && gustKt >= 25) || (windKt !== null && windKt >= 20)) {
    primaryDrivers.push(
      `Strong winds ${windKt ?? 'N/A'} kt (gusting ${gustKt ?? 'N/A'} kt)`
    );
  }
  if (crosswindKt !== null && crosswindKt >= 14) {
    primaryDrivers.push(`Runway crosswind component ${crosswindKt} kt`);
  }
  if (precipitationMm !== null && precipitationMm >= 2.5) {
    primaryDrivers.push(`Active rainfall ${precipitationMm.toFixed(1)} mm/h`);
  }
  if (visibilityM !== null && visibilityM < 5000) {
    primaryDrivers.push(`Reduced visibility ${(visibilityM / 1000).toFixed(1)} km`);
  }
  if (waveHeightM !== null && waveHeightM >= 2.0) {
    primaryDrivers.push(`Elevated Luzon Strait wave height ${waveHeightM.toFixed(1)} m`);
  }
  if (weatherCode !== null && weatherCode >= 95) {
    primaryDrivers.push('Convective thunderstorm indicator active');
  }
  if (primaryDrivers.length === 0) {
    primaryDrivers.push('No severe meteorological thresholds exceeded');
  }

  let overallBand: AdvisoryBand = 'NOMINAL';
  if (
    severityIndex >= 75 ||
    (gustKt !== null && gustKt >= 34) ||
    (crosswindKt !== null && crosswindKt >= 22) ||
    (visibilityM !== null && visibilityM < 1800) ||
    (weatherCode !== null && weatherCode >= 96)
  ) {
    overallBand = 'SEVERE';
  } else if (
    severityIndex >= 50 ||
    (gustKt !== null && gustKt >= 25) ||
    (crosswindKt !== null && crosswindKt >= 16) ||
    (precipitationMm !== null && precipitationMm >= 7.5) ||
    (visibilityM !== null && visibilityM < 4000) ||
    (weatherCode !== null && weatherCode >= 95)
  ) {
    overallBand = 'ELEVATED';
  } else if (
    severityIndex >= 28 ||
    (gustKt !== null && gustKt >= 18) ||
    (crosswindKt !== null && crosswindKt >= 11) ||
    (precipitationMm !== null && precipitationMm >= 2.0) ||
    (waveHeightM !== null && waveHeightM >= 1.5)
  ) {
    overallBand = 'WATCH';
  }

  return {
    overallBand,
    severityIndex,
    windFactor,
    crosswindFactor,
    precipitationFactor,
    visibilityFactor,
    marineFactor,
    primaryDrivers,
    aviationComplianceNotice: AVIATION_COMPLIANCE_NOTICE,
  };
}

export function computeRevisionDelta(
  previous: ForecastRevisionRecord | null,
  current: {
    temperatureC: number | null;
    windSpeedKt: number | null;
    windGustsKt: number | null;
    surfacePressureHpa: number | null;
    precipitationMm: number | null;
    advisoryBand: AdvisoryBand;
  }
): WeatherRevisionDelta | null {
  if (!previous) return null;
  const diff = (a: number | null, b: number | null): number | null =>
    a !== null && b !== null ? Math.round((a - b) * 10) / 10 : null;

  const tempDeltaC = diff(current.temperatureC, previous.temperatureC);
  const windDeltaKt = diff(current.windSpeedKt, previous.windSpeedKt);
  const gustDeltaKt = diff(current.windGustsKt, previous.windGustsKt);
  const pressureDeltaHpa = diff(current.surfacePressureHpa, previous.surfacePressureHpa);
  const rainDeltaMm = diff(current.precipitationMm, previous.precipitationMm);

  const significantChange =
    previous.advisoryBand !== current.advisoryBand ||
    (windDeltaKt !== null && Math.abs(windDeltaKt) >= 4) ||
    (gustDeltaKt !== null && Math.abs(gustDeltaKt) >= 6) ||
    (pressureDeltaHpa !== null && Math.abs(pressureDeltaHpa) >= 2.5) ||
    (rainDeltaMm !== null && Math.abs(rainDeltaMm) >= 2.5);

  const notes: string[] = [];
  if (previous.advisoryBand !== current.advisoryBand) {
    notes.push(`Advisory shifted ${previous.advisoryBand} → ${current.advisoryBand}`);
  }
  if (windDeltaKt !== null && Math.abs(windDeltaKt) >= 2) {
    notes.push(`Wind ${windDeltaKt > 0 ? '+' : ''}${windDeltaKt} kt`);
  }
  if (pressureDeltaHpa !== null && Math.abs(pressureDeltaHpa) >= 1) {
    notes.push(`Pressure ${pressureDeltaHpa > 0 ? '+' : ''}${pressureDeltaHpa} hPa`);
  }
  if (rainDeltaMm !== null && Math.abs(rainDeltaMm) >= 1) {
    notes.push(`Rain ${rainDeltaMm > 0 ? '+' : ''}${rainDeltaMm} mm/h`);
  }

  return {
    comparedToManila: previous.recordedAtManila,
    tempDeltaC,
    windDeltaKt,
    gustDeltaKt,
    pressureDeltaHpa,
    rainDeltaMm,
    previousBand: previous.advisoryBand,
    currentBand: current.advisoryBand,
    significantChange,
    summary:
      notes.length > 0
        ? notes.join(' · ')
        : `Conditions stable since ${previous.recordedAtManila}`,
  };
}

export function isWithinQuietHoursManila(
  hourManila: number,
  startHour: number,
  endHour: number
): boolean {
  if (startHour === endHour) return false;
  if (startHour < endHour) {
    return hourManila >= startHour && hourManila < endHour;
  }
  // Overnight span (e.g., 22:00 to 06:00)
  return hourManila >= startHour || hourManila < endHour;
}

export function daysUntilManilaDate(travelDateKey: string, now = new Date()): number {
  const todayKey = getManilaDateKey(now);
  const start = new Date(`${todayKey}T00:00:00+08:00`).getTime();
  const target = new Date(`${travelDateKey}T00:00:00+08:00`).getTime();
  return Math.round((target - start) / (24 * 60 * 60 * 1000));
}

export function formatManilaDateTime(input: string | Date): string {
  const date = typeof input === 'string' ? parseManilaAwareDate(input) : input;
  return (
    new Intl.DateTimeFormat('en-PH', {
      timeZone: PHILIPPINE_TIMEZONE,
      month: 'short',
      day: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date) + ' PHT'
  );
}

export function formatManilaTime(input: string | Date): string {
  const date = typeof input === 'string' ? parseManilaAwareDate(input) : input;
  return (
    new Intl.DateTimeFormat('en-PH', {
      timeZone: PHILIPPINE_TIMEZONE,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date) + ' PHT'
  );
}

export function formatManilaDate(input: string | Date): { label: string; weekdayShort: string } {
  const date = typeof input === 'string' ? parseManilaAwareDate(input) : input;
  const label = new Intl.DateTimeFormat('en-PH', {
    timeZone: PHILIPPINE_TIMEZONE,
    month: 'short',
    day: '2-digit',
  }).format(date);
  const weekdayShort = new Intl.DateTimeFormat('en-PH', {
    timeZone: PHILIPPINE_TIMEZONE,
    weekday: 'short',
  }).format(date);
  return { label, weekdayShort };
}

export function getManilaDateKey(input: string | Date): string {
  const date = typeof input === 'string' ? parseManilaAwareDate(input) : input;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: PHILIPPINE_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

export function getManilaHour(input: string | Date): number {
  const date = typeof input === 'string' ? parseManilaAwareDate(input) : input;
  const hourStr = new Intl.DateTimeFormat('en-GB', {
    timeZone: PHILIPPINE_TIMEZONE,
    hour: '2-digit',
    hour12: false,
  }).format(date);
  const parsed = Number.parseInt(hourStr, 10);
  return parsed === 24 ? 0 : parsed;
}

export function parseManilaAwareDate(iso: string): Date {
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    return new Date(`${iso}T12:00:00+08:00`);
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(iso)) {
    return new Date(`${iso}+08:00`);
  }
  return new Date(iso);
}

export function compareAdvisorySeverity(a: AdvisoryBand, b: AdvisoryBand): number {
  const order: Record<AdvisoryBand, number> = {
    NOMINAL: 0,
    WATCH: 1,
    ELEVATED: 2,
    SEVERE: 3,
  };
  return order[a] - order[b];
}
