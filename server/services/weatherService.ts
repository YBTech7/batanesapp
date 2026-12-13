import type {
  BatanesStation,
  DailyForecastPoint,
  FlightAirportCode,
  HourlyForecastPoint,
  MapLayerCatalogResponse,
  MarineHourlyPoint,
  MetarObservation,
  PublicMarineStationReport,
  PublicMarineWeatherResponse,
  RadarFrame,
  StationId,
  StationSummarySnapshot,
  StationWeatherBundle,
} from '../../src/shared/types.ts';
import {
  BATANES_STATIONS,
  computeAdvisoryBand,
  computeDewPointC,
  computeHeatIndexC,
  computeMaritimeCondition,
  computeRevisionDelta,
  computeRunwayWindComponents,
  computeThunderstormRisk,
  degreesToCardinal,
  finiteOrNull,
  FLIGHT_CORRIDORS,
  formatManilaDate,
  formatManilaDateTime,
  formatManilaTime,
  getFlightAirportByCode,
  getManilaDateKey,
  getManilaHour,
  getStationById,
  kmhToKnots,
  parseManilaAwareDate,
  wmoCodeToCondition,
} from '../../src/shared/weatherMath.ts';
import { dbService } from './databaseService.ts';

interface CacheEntry<T> {
  value: T;
  fetchedAtMs: number;
  expiresAt: number;
}

const WEATHER_TTL_MS = 5 * 60 * 1000;
const METAR_TTL_MS = 5 * 60 * 1000;
const MAP_CATALOG_TTL_MS = 10 * 60 * 1000;

const stationCache = new Map<string, CacheEntry<StationWeatherBundle>>();
let metarCache: CacheEntry<MetarObservation[]> | null = null;
let mapCatalogCache: CacheEntry<MapLayerCatalogResponse> | null = null;

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 12000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json', 'User-Agent': 'BatanesSkyGuardAI/1.0' },
    });
    if (!res.ok) {
      throw new Error(`Upstream HTTP ${res.status} from ${new URL(url).hostname}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

interface AwcMetarRaw {
  icaoId?: string;
  name?: string;
  rawOb?: string;
  obsTime?: number;
  temp?: number | null;
  dewp?: number | null;
  wdir?: number | string | null;
  wspd?: number | null;
  wgst?: number | null;
  altim?: number | null;
  visib?: string | number | null;
  fltCat?: string | null;
}

const METAR_STATION_LABELS: Record<string, string> = {
  RPUO: 'Basco Airport (BSO / RPUO)',
  RPUY: 'Itbayat Airport (RPUY)',
  RPLL: 'Ninoy Aquino Intl, Manila (MNL / RPLL)',
  RPLC: 'Clark Intl, Pampanga (CRK / RPLC)',
  RPLI: 'Laoag Intl, Ilocos Norte (LAO / RPLI)',
};

export async function getOfficialAviationMetars(
  forceRefresh = false
): Promise<{ available: boolean; observations: MetarObservation[]; error: string | null }> {
  if (!forceRefresh && metarCache && metarCache.expiresAt > Date.now()) {
    return { available: true, observations: metarCache.value, error: null };
  }
  try {
    const url = 'https://aviationweather.gov/api/data/metar?ids=RPUO,RPUY,RPLL,RPLC,RPLI&format=json';
    const raw = await fetchJsonWithTimeout<AwcMetarRaw[]>(url, 8000);
    const observations: MetarObservation[] = Array.isArray(raw)
      ? raw
          .filter((item) => Boolean(item.icaoId && item.rawOb))
          .map((item) => {
            const icao = String(item.icaoId);
            const obsDate =
              typeof item.obsTime === 'number' ? new Date(item.obsTime * 1000) : new Date();
            return {
              icaoId: icao,
              stationLabel: METAR_STATION_LABELS[icao] ?? item.name ?? icao,
              rawOb: String(item.rawOb),
              observedAtIso: obsDate.toISOString(),
              observedAtManila: formatManilaDateTime(obsDate),
              tempC: finiteOrNull(item.temp, 1),
              dewpointC: finiteOrNull(item.dewp, 1),
              windDirDeg: finiteOrNull(item.wdir, 0),
              windSpeedKt: finiteOrNull(item.wspd, 1),
              windGustKt: finiteOrNull(item.wgst, 1),
              altimeterHpa: finiteOrNull(item.altim, 1),
              visibilityStatuteMi:
                item.visib !== null && item.visib !== undefined ? String(item.visib) : null,
              flightCategory: item.fltCat ? String(item.fltCat) : null,
              source: 'NOAA Aviation Weather Center',
            };
          })
      : [];
    metarCache = {
      value: observations,
      fetchedAtMs: Date.now(),
      expiresAt: Date.now() + METAR_TTL_MS,
    };
    return { available: true, observations, error: null };
  } catch (err) {
    return {
      available: false,
      observations: [],
      error: err instanceof Error ? err.message : 'NOAA Aviation Weather Center unavailable',
    };
  }
}

interface OpenMeteoForecastPayload {
  current?: {
    time: string;
    temperature_2m?: number | null;
    relative_humidity_2m?: number | null;
    apparent_temperature?: number | null;
    is_day?: number | null;
    precipitation?: number | null;
    rain?: number | null;
    weather_code?: number | null;
    cloud_cover?: number | null;
    surface_pressure?: number | null;
    wind_speed_10m?: number | null;
    wind_direction_10m?: number | null;
    wind_gusts_10m?: number | null;
  };
  hourly?: {
    time: string[];
    temperature_2m: (number | null)[];
    relative_humidity_2m: (number | null)[];
    dew_point_2m: (number | null)[];
    apparent_temperature: (number | null)[];
    precipitation_probability: (number | null)[];
    precipitation: (number | null)[];
    weather_code: (number | null)[];
    surface_pressure: (number | null)[];
    cloud_cover: (number | null)[];
    visibility: (number | null)[];
    wind_speed_10m: (number | null)[];
    wind_direction_10m: (number | null)[];
    wind_gusts_10m: (number | null)[];
    uv_index: (number | null)[];
    cape: (number | null)[];
  };
  daily?: {
    time: string[];
    weather_code: (number | null)[];
    temperature_2m_max: (number | null)[];
    temperature_2m_min: (number | null)[];
    apparent_temperature_max: (number | null)[];
    sunrise: (string | null)[];
    sunset: (string | null)[];
    uv_index_max: (number | null)[];
    precipitation_sum: (number | null)[];
    precipitation_probability_max: (number | null)[];
    wind_speed_10m_max: (number | null)[];
    wind_gusts_10m_max: (number | null)[];
    wind_direction_10m_dominant: (number | null)[];
  };
}

interface OpenMeteoMarinePayload {
  current?: {
    wave_height?: number | null;
    wave_direction?: number | null;
    wave_period?: number | null;
    swell_wave_height?: number | null;
  };
  hourly?: {
    time: string[];
    wave_height: (number | null)[];
  };
  daily?: {
    time: string[];
    wave_height_max: (number | null)[];
  };
}

async function fetchWeatherForCoordinates(
  station: BatanesStation,
  recordRevision = true
): Promise<StationWeatherBundle> {
  const forecastParams = new URLSearchParams({
    latitude: station.lat.toFixed(4),
    longitude: station.lon.toFixed(4),
    timezone: 'Asia/Manila',
    forecast_days: '7',
    current: [
      'temperature_2m',
      'relative_humidity_2m',
      'apparent_temperature',
      'is_day',
      'precipitation',
      'rain',
      'weather_code',
      'cloud_cover',
      'surface_pressure',
      'wind_speed_10m',
      'wind_direction_10m',
      'wind_gusts_10m',
    ].join(','),
    hourly: [
      'temperature_2m',
      'relative_humidity_2m',
      'dew_point_2m',
      'apparent_temperature',
      'precipitation_probability',
      'precipitation',
      'weather_code',
      'surface_pressure',
      'cloud_cover',
      'visibility',
      'wind_speed_10m',
      'wind_direction_10m',
      'wind_gusts_10m',
      'uv_index',
      'cape',
    ].join(','),
    daily: [
      'weather_code',
      'temperature_2m_max',
      'temperature_2m_min',
      'apparent_temperature_max',
      'sunrise',
      'sunset',
      'uv_index_max',
      'precipitation_sum',
      'precipitation_probability_max',
      'wind_speed_10m_max',
      'wind_gusts_10m_max',
      'wind_direction_10m_dominant',
    ].join(','),
  });

  const marineParams = new URLSearchParams({
    latitude: station.lat.toFixed(4),
    longitude: station.lon.toFixed(4),
    timezone: 'Asia/Manila',
    forecast_days: '7',
    current: 'wave_height,wave_direction,wave_period,swell_wave_height',
    hourly: 'wave_height',
    daily: 'wave_height_max',
  });

  const forecastUrl = `https://api.open-meteo.com/v1/forecast?${forecastParams.toString()}`;
  const marineUrl = `https://marine-api.open-meteo.com/v1/marine?${marineParams.toString()}`;

  const [forecast, marineResult, metarResult] = await Promise.all([
    fetchJsonWithTimeout<OpenMeteoForecastPayload>(forecastUrl),
    fetchJsonWithTimeout<OpenMeteoMarinePayload>(marineUrl).catch(() => null),
    station.icao
      ? getOfficialAviationMetars(false)
      : Promise.resolve({ available: true, observations: [], error: null }),
  ]);

  if (!forecast.current || !forecast.hourly || !forecast.daily) {
    throw new Error('Incomplete forecast payload received from Open-Meteo.');
  }

  const now = new Date();
  const c = forecast.current;
  const h = forecast.hourly;
  const d = forecast.daily;

  const marineHourlyMap = new Map<string, number | null>();
  if (marineResult?.hourly) {
    marineResult.hourly.time.forEach((t, idx) => {
      marineHourlyMap.set(t, finiteOrNull(marineResult.hourly?.wave_height?.[idx], 2));
    });
  }
  const marineDailyMap = new Map<string, number | null>();
  if (marineResult?.daily) {
    marineResult.daily.time.forEach((t, idx) => {
      marineDailyMap.set(t, finiteOrNull(marineResult.daily?.wave_height_max?.[idx], 2));
    });
  }

  const currentHourPrefix = c.time.slice(0, 13);
  const currentHourIndex = Math.max(
    0,
    h.time.findIndex((t) => t.startsWith(currentHourPrefix))
  );

  // Strict null-safety: missing values stay null, NEVER coerced to 0
  const tempC = finiteOrNull(c.temperature_2m, 1);
  const apparentC = finiteOrNull(c.apparent_temperature, 1);
  const rhPct = finiteOrNull(c.relative_humidity_2m, 0);
  const windKmh = finiteOrNull(c.wind_speed_10m, 1);
  const windKt = kmhToKnots(windKmh);
  const gustKmh = finiteOrNull(c.wind_gusts_10m, 1);
  const gustKt = kmhToKnots(gustKmh);
  const windDir = finiteOrNull(c.wind_direction_10m, 0);
  const precipMm = finiteOrNull(c.precipitation, 1);
  const rainMm = finiteOrNull(c.rain, 1);
  const cloudPct = finiteOrNull(c.cloud_cover, 0);
  const pressureHpa = finiteOrNull(c.surface_pressure, 1);
  const weatherCode = finiteOrNull(c.weather_code, 0);
  const visibilityM = finiteOrNull(h.visibility?.[currentHourIndex], 0);
  const uvIndex = finiteOrNull(h.uv_index?.[currentHourIndex], 1);
  const capeJkg = finiteOrNull(h.cape?.[currentHourIndex], 0);
  const precipProbPct = finiteOrNull(h.precipitation_probability?.[currentHourIndex], 0);

  const cond = wmoCodeToCondition(weatherCode);
  const dewPointC = computeDewPointC(tempC, rhPct);
  const heatIndexC = computeHeatIndexC(tempC, rhPct);
  const thunderstormRisk = computeThunderstormRisk(weatherCode, capeJkg);

  const runwayWind =
    station.runwayHeadingDeg !== undefined && station.runwayLabel
      ? computeRunwayWindComponents(
          windKt,
          gustKt,
          windDir,
          station.runwayHeadingDeg,
          station.runwayLabel
        )
      : null;

  const currentWaveHeight =
    finiteOrNull(marineResult?.current?.wave_height, 2) ??
    marineHourlyMap.get(h.time[currentHourIndex]) ??
    null;

  const maritime = computeMaritimeCondition(
    currentWaveHeight,
    finiteOrNull(marineResult?.current?.wave_period, 1),
    finiteOrNull(marineResult?.current?.wave_direction, 0),
    finiteOrNull(marineResult?.current?.swell_wave_height, 2),
    windKt,
    gustKt
  );

  const risk = computeAdvisoryBand({
    windKt,
    gustKt,
    crosswindKt: runwayWind?.crosswindKt ?? null,
    precipitationMm: precipMm,
    visibilityM,
    waveHeightM: maritime.waveHeightM,
    weatherCode,
  });

  const hourly48h: HourlyForecastPoint[] = [];
  const startIdx = currentHourIndex;
  const endIdx = Math.min(h.time.length, startIdx + 48);

  for (let i = startIdx; i < endIdx; i++) {
    const tIso = h.time[i];
    const hWindKmh = finiteOrNull(h.wind_speed_10m?.[i], 1);
    const hGustKmh = finiteOrNull(h.wind_gusts_10m?.[i], 1);
    const wKt = kmhToKnots(hWindKmh);
    const gKt = kmhToKnots(hGustKmh);
    const dir = finiteOrNull(h.wind_direction_10m?.[i], 0);
    const vis = finiteOrNull(h.visibility?.[i], 0);
    const prec = finiteOrNull(h.precipitation?.[i], 1);
    const wCode = finiteOrNull(h.weather_code?.[i], 0);
    const cape = finiteOrNull(h.cape?.[i], 0);
    const wave = marineHourlyMap.get(tIso) ?? null;

    const rw =
      station.runwayHeadingDeg !== undefined && station.runwayLabel
        ? computeRunwayWindComponents(wKt, gKt, dir, station.runwayHeadingDeg, station.runwayLabel)
        : null;

    const hrRisk = computeAdvisoryBand({
      windKt: wKt,
      gustKt: gKt,
      crosswindKt: rw?.crosswindKt ?? null,
      precipitationMm: prec,
      visibilityM: vis,
      waveHeightM: wave,
      weatherCode: wCode,
    });

    hourly48h.push({
      timeIso: parseManilaAwareDate(tIso).toISOString(),
      manilaLabel: formatManilaTime(tIso),
      manilaDateKey: getManilaDateKey(tIso),
      hourManila: getManilaHour(tIso),
      temperatureC: finiteOrNull(h.temperature_2m?.[i], 1),
      apparentTemperatureC: finiteOrNull(h.apparent_temperature?.[i], 1),
      relativeHumidityPct: finiteOrNull(h.relative_humidity_2m?.[i], 0),
      dewPointC: finiteOrNull(h.dew_point_2m?.[i], 1),
      precipitationProbabilityPct: finiteOrNull(h.precipitation_probability?.[i], 0),
      precipitationMm: prec,
      weatherCode: wCode,
      conditionLabel: wmoCodeToCondition(wCode).label,
      windSpeedKmh: hWindKmh,
      windSpeedKt: wKt,
      windGustsKmh: hGustKmh,
      windGustsKt: gKt,
      windDirectionDeg: dir,
      windCardinal: degreesToCardinal(dir),
      cloudCoverPct: finiteOrNull(h.cloud_cover?.[i], 0),
      visibilityM: vis,
      surfacePressureHpa: finiteOrNull(h.surface_pressure?.[i], 1),
      capeJkg: cape,
      thunderstormRisk: computeThunderstormRisk(wCode, cape),
      waveHeightM: wave,
      crosswindKt: rw?.crosswindKt ?? null,
      advisoryBand: hrRisk.overallBand,
    });
  }

  const daily7d: DailyForecastPoint[] = d.time.map((dateStr, idx) => {
    const wMaxKmh = finiteOrNull(d.wind_speed_10m_max?.[idx], 1);
    const gMaxKmh = finiteOrNull(d.wind_gusts_10m_max?.[idx], 1);
    const wMaxKt = kmhToKnots(wMaxKmh);
    const gMaxKt = kmhToKnots(gMaxKmh);
    const dir = finiteOrNull(d.wind_direction_10m_dominant?.[idx], 0);
    const precSum = finiteOrNull(d.precipitation_sum?.[idx], 1);
    const wCode = finiteOrNull(d.weather_code?.[idx], 0);
    const waveMax = marineDailyMap.get(dateStr) ?? null;

    const rw =
      station.runwayHeadingDeg !== undefined && station.runwayLabel
        ? computeRunwayWindComponents(
            wMaxKt,
            gMaxKt,
            dir,
            station.runwayHeadingDeg,
            station.runwayLabel
          )
        : null;

    const dayRisk = computeAdvisoryBand({
      windKt: wMaxKt,
      gustKt: gMaxKt,
      crosswindKt: rw?.crosswindKt ?? null,
      precipitationMm: precSum !== null ? precSum / 6 : null,
      visibilityM: precSum !== null && precSum > 25 ? 3500 : null,
      waveHeightM: waveMax,
      weatherCode: wCode,
    });

    const formatted = formatManilaDate(dateStr);
    const sunriseRaw = d.sunrise?.[idx];
    const sunsetRaw = d.sunset?.[idx];

    return {
      dateKey: dateStr,
      manilaDateLabel: formatted.label,
      weekdayShort: formatted.weekdayShort,
      weatherCode: wCode,
      conditionLabel: wmoCodeToCondition(wCode).label,
      tempMaxC: finiteOrNull(d.temperature_2m_max?.[idx], 1),
      tempMinC: finiteOrNull(d.temperature_2m_min?.[idx], 1),
      apparentTempMaxC: finiteOrNull(d.apparent_temperature_max?.[idx], 1),
      precipitationSumMm: precSum,
      precipitationProbabilityMaxPct: finiteOrNull(d.precipitation_probability_max?.[idx], 0),
      windSpeedMaxKmh: wMaxKmh,
      windSpeedMaxKt: wMaxKt,
      windGustsMaxKmh: gMaxKmh,
      windGustsMaxKt: gMaxKt,
      windDirectionDominantDeg: dir,
      windCardinal: degreesToCardinal(dir),
      uvIndexMax: finiteOrNull(d.uv_index_max?.[idx], 1),
      sunriseManila: sunriseRaw ? formatManilaTime(sunriseRaw) : null,
      sunsetManila: sunsetRaw ? formatManilaTime(sunsetRaw) : null,
      waveHeightMaxM: waveMax,
      advisoryBand: dayRisk.overallBand,
    };
  });

  // Match official METAR observation strictly if ICAO exists
  const stationMetar = station.icao
    ? metarResult.observations.find((o) => o.icaoId === station.icao) ?? null
    : null;

  // Forecast Revision History & Weather Change Detection
  let revisionDelta = null;
  if (recordRevision && station.code !== 'PROBE') {
    const previous = await dbService.getLatestWeatherRevision(station.id);
    revisionDelta = computeRevisionDelta(previous, {
      temperatureC: tempC,
      windSpeedKt: windKt,
      windGustsKt: gustKt,
      surfacePressureHpa: pressureHpa,
      precipitationMm: precipMm,
      advisoryBand: risk.overallBand,
    });
    const lastMs = previous ? new Date(previous.recordedAtIso).getTime() : 0;
    if (!previous || now.getTime() - lastMs >= 10 * 60 * 1000 || revisionDelta?.significantChange) {
      await dbService.saveWeatherRevision({
        stationId: station.id,
        recordedAtIso: now.toISOString(),
        recordedAtManila: formatManilaDateTime(now),
        temperatureC: tempC,
        windSpeedKt: windKt,
        windGustsKt: gustKt,
        surfacePressureHpa: pressureHpa,
        precipitationMm: precipMm,
        advisoryBand: risk.overallBand,
      });
    }
  }

  return {
    station,
    fetchedAtIso: now.toISOString(),
    fetchedAtManila: formatManilaDateTime(now),
    source: 'open-meteo',
    dataDistinctionNote: stationMetar
      ? `Official airport METAR observation available for ${station.icao} alongside Open-Meteo NWP model forecast.`
      : `Current figures are Open-Meteo numerical weather model estimates (no live ${station.icao ?? station.code} METAR observation published on NOAA AWC).`,
    marineAvailable: marineResult !== null && currentWaveHeight !== null,
    providerFreshness: {
      openMeteoStatus: 'live',
      openMeteoFetchedAtManila: formatManilaDateTime(now),
      openMeteoAgeSeconds: 0,
      marineStatus: marineResult !== null && currentWaveHeight !== null ? 'live' : 'unavailable',
      metarStatus: !metarResult.available
        ? 'unavailable'
        : stationMetar
          ? 'live'
          : 'not_reporting',
      metarNote: !metarResult.available
        ? `NOAA AWC unreachable: ${metarResult.error}`
        : stationMetar
          ? `Official METAR ${stationMetar.icaoId} observed ${stationMetar.observedAtManila}`
          : station.icao
            ? `No recent ${station.icao} METAR filed on NOAA AWC (see Flights & Alerts for RPLL/RPLC/RPLI hub METARs).`
            : 'Non-airport coastal/port station (no ICAO METAR).',
    },
    officialMetar: stationMetar,
    revisionDelta,
    current: {
      dataKind: 'nwp_model_estimate',
      observedAtIso: parseManilaAwareDate(c.time).toISOString(),
      observedAtManila: formatManilaDateTime(c.time),
      temperatureC: tempC,
      apparentTemperatureC: apparentC,
      heatIndexC,
      dewPointC,
      relativeHumidityPct: rhPct,
      windSpeedKmh: windKmh,
      windSpeedKt: windKt,
      windGustsKmh: gustKmh,
      windGustsKt: gustKt,
      windDirectionDeg: windDir,
      windCardinal: degreesToCardinal(windDir),
      precipitationMm: precipMm,
      rainMm,
      precipitationProbabilityPct: precipProbPct,
      cloudCoverPct: cloudPct,
      surfacePressureHpa: pressureHpa,
      visibilityM,
      uvIndex,
      capeJkg,
      thunderstormRisk,
      isDay: c.is_day === null || c.is_day === undefined ? null : c.is_day === 1,
      weatherCode,
      conditionLabel: cond.label,
      conditionCategory: cond.category,
      sunriseManila: daily7d[0]?.sunriseManila ?? null,
      sunsetManila: daily7d[0]?.sunsetManila ?? null,
    },
    runwayWind,
    maritime,
    risk,
    hourly48h,
    daily7d,
  };
}

// The station panel, summaries and trip comparison can request the same feed concurrently.
const pendingWeather = new Map<string, Promise<StationWeatherBundle>>();
function sharedWeather(station: BatanesStation, recordRevision: boolean) {
  const key = [station.code, station.lat, station.lon, recordRevision].join(':');
  const existing = pendingWeather.get(key);
  if (existing) return existing;
  const request = fetchWeatherForCoordinates(station, recordRevision)
    .finally(() => pendingWeather.delete(key));
  pendingWeather.set(key, request);
  return request;
}

export async function getStationWeather(
  stationId: StationId,
  forceRefresh = false
): Promise<StationWeatherBundle> {
  const station = getStationById(stationId);
  const cached = stationCache.get(station.id);
  if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
    const ageSec = Math.round((Date.now() - cached.fetchedAtMs) / 1000);
    return {
      ...cached.value,
      providerFreshness: {
        ...cached.value.providerFreshness,
        openMeteoStatus: 'cached',
        openMeteoAgeSeconds: ageSec,
      },
    };
  }
  const bundle = await sharedWeather(station, true);
  stationCache.set(station.id, {
    value: bundle,
    fetchedAtMs: Date.now(),
    expiresAt: Date.now() + WEATHER_TTL_MS,
  });
  return bundle;
}

export async function getAllStationSummaries(
  forceRefresh = false
): Promise<StationSummarySnapshot[]> {
  const bundles = await Promise.all(
    BATANES_STATIONS.map((st) => getStationWeather(st.id, forceRefresh))
  );
  return bundles.map((b) => ({
    station: b.station,
    observedAtManila: b.current.observedAtManila,
    temperatureC: b.current.temperatureC,
    windSpeedKt: b.current.windSpeedKt,
    windGustsKt: b.current.windGustsKt,
    windDirectionDeg: b.current.windDirectionDeg,
    windCardinal: b.current.windCardinal,
    precipitationMm: b.current.precipitationMm,
    cloudCoverPct: b.current.cloudCoverPct,
    visibilityM: b.current.visibilityM,
    surfacePressureHpa: b.current.surfacePressureHpa,
    waveHeightM: b.maritime.waveHeightM,
    thunderstormRisk: b.current.thunderstormRisk,
    conditionLabel: b.current.conditionLabel,
    advisoryBand: b.risk.overallBand,
    crosswindKt: b.runwayWind?.crosswindKt ?? null,
  }));
}

export async function getPointWeatherProbe(
  lat: number,
  lon: number
): Promise<StationWeatherBundle> {
  const virtualStation: BatanesStation = {
    id: 'basco_airport',
    name: `Map Probe (${lat.toFixed(3)}°N, ${lon.toFixed(3)}°E)`,
    municipality: 'Batanes Sector',
    code: 'PROBE',
    kind: 'coastal',
    lat,
    lon,
    elevationM: 0,
    description: 'On-demand geographic weather model probe via Open-Meteo.',
  };
  return fetchWeatherForCoordinates(virtualStation, false);
}

interface RainViewerResponse {
  host: string;
  radar?: {
    past?: { time: number; path: string }[];
  };
}

/**
 * Verifies NASA GIBS Himawari-8/9 AHI Band 13 Clean Infrared WMTS tile availability
 * (covering Western Pacific / Philippines / Batanes) instead of discontinued RainViewer IR.
 */
async function probeNasaGibsHimawari(): Promise<{
  available: boolean;
  dateUtc: string;
  tileUrlTemplate: string | null;
  note: string;
}> {
  const now = new Date();
  const candidates = [0, 1, 2].map((daysAgo) => {
    const d = new Date(now.getTime() - daysAgo * 86400_000);
    return d.toISOString().slice(0, 10);
  });

  for (const dateUtc of candidates) {
    const sampleUrl = `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/Himawari_AHI_Band13_Clean_Infrared/default/${dateUtc}/GoogleMapsCompatible_Level6/4/7/13.png`;
    try {
      const res = await fetch(sampleUrl, {
        method: 'HEAD',
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) {
        return {
          available: true,
          dateUtc,
          tileUrlTemplate: `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/Himawari_AHI_Band13_Clean_Infrared/default/${dateUtc}/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png`,
          note: `Verified NASA EOSDIS GIBS / JMA Himawari AHI Band 13 Clean Infrared imagery (${dateUtc} UTC). Replaces discontinued RainViewer satellite IR.`,
        };
      }
    } catch {
      // Try previous UTC date
    }
  }
  return {
    available: false,
    dateUtc: candidates[0],
    tileUrlTemplate: null,
    note: 'NASA GIBS Himawari satellite endpoint is temporarily unreachable. No fabricated satellite tiles are shown.',
  };
}

export async function getMapLayerCatalog(forceRefresh = false): Promise<MapLayerCatalogResponse> {
  if (!forceRefresh && mapCatalogCache && mapCatalogCache.expiresAt > Date.now()) {
    return mapCatalogCache.value;
  }

  const [rainViewerResult, gibsResult] = await Promise.all([
    fetchJsonWithTimeout<RainViewerResponse>(
      'https://api.rainviewer.com/public/weather-maps.json',
      10000
    )
      .then((raw) => {
        const host = raw.host || 'https://tilecache.rainviewer.com';
        const frames: RadarFrame[] = (raw.radar?.past ?? []).map((item) => ({
          time: item.time,
          manilaLabel: formatManilaDateTime(new Date(item.time * 1000)),
          tileUrlTemplate: `${host}${item.path}/256/{z}/{x}/{y}/2/1_1.png`,
        }));
        return { available: frames.length > 0, frames, error: null as string | null };
      })
      .catch((err) => ({
        available: false,
        frames: [] as RadarFrame[],
        error: err instanceof Error ? err.message : 'RainViewer radar feed unavailable',
      })),
    probeNasaGibsHimawari(),
  ]);

  const now = new Date();
  const catalog: MapLayerCatalogResponse = {
    fetchedAtIso: now.toISOString(),
    fetchedAtManila: formatManilaDateTime(now),
    precipitationRadar: {
      available: rainViewerResult.available,
      provider: 'RainViewer Precipitation Radar (Past Frames Only)',
      attribution: 'Radar: RainViewer',
      legend: 'Light Blue (Drizzle) · Green/Yellow (Moderate Rain) · Orange/Red (Heavy Convective)',
      error: rainViewerResult.error,
      frames: rainViewerResult.frames,
    },
    satelliteImagery: {
      available: gibsResult.available,
      provider: 'NASA EOSDIS GIBS / JMA Himawari-8/9',
      product: 'Himawari AHI Band 13 Clean Infrared (10.4 µm)',
      attribution: 'Imagery: NASA GIBS / JMA Himawari',
      license: 'Open NASA Earthdata / Public Domain Attribution',
      dateUtc: gibsResult.dateUtc,
      manilaLabel: `${gibsResult.dateUtc} UTC (Daily Composite)`,
      tileUrlTemplate: gibsResult.tileUrlTemplate,
      maxNativeZoom: 6,
      note: gibsResult.note,
    },
    tropicalCyclone: {
      available: false,
      provider: 'DOST-PAGASA Tropical Cyclone Bulletin Feed',
      status: 'UNAVAILABLE_REQUIRES_PAGASA_FEED',
      officialUrl: 'https://www.pagasa.dost.gov.ph/tropical-cyclone/severe-weather-bulletin',
      note: 'Authorized PAGASA cyclone track API credentials are not configured. No synthetic storm tracks or cones are drawn.',
    },
    flightCorridors: FLIGHT_CORRIDORS,
  };

  mapCatalogCache = {
    value: catalog,
    fetchedAtMs: Date.now(),
    expiresAt: Date.now() + MAP_CATALOG_TTL_MS,
  };
  return catalog;
}

const airportCache = new Map<FlightAirportCode, CacheEntry<StationWeatherBundle>>();
let publicMarineCache: CacheEntry<PublicMarineWeatherResponse> | null = null;

/**
 * Fetches actual airport-specific weather and METAR telemetry for MNL, CRK, BSO, or RPUY.
 * Never substitutes Basco weather for Manila or Clark.
 */
export async function getAirportWeatherBundle(
  code: FlightAirportCode,
  forceRefresh = false
): Promise<StationWeatherBundle> {
  const spec = getFlightAirportByCode(code);
  if (spec.stationId) {
    return getStationWeather(spec.stationId, forceRefresh);
  }

  const cached = airportCache.get(code);
  if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
    const ageSec = Math.round((Date.now() - cached.fetchedAtMs) / 1000);
    return {
      ...cached.value,
      providerFreshness: {
        ...cached.value.providerFreshness,
        openMeteoStatus: 'cached',
        openMeteoAgeSeconds: ageSec,
      },
    };
  }

  const airportStation: BatanesStation = {
    id: 'basco_airport',
    name: spec.name,
    municipality: spec.city,
    code: spec.code,
    icao: spec.icao,
    kind: 'airport',
    lat: spec.lat,
    lon: spec.lon,
    elevationM: spec.elevationM,
    runwayHeadingDeg: spec.runwayHeadingDeg,
    runwayLabel: spec.runwayLabel,
    description: `${spec.name} (${spec.icao}) — dedicated airport-specific weather telemetry.`,
  };

  const bundle = await sharedWeather(airportStation, false);
  airportCache.set(code, {
    value: bundle,
    fetchedAtMs: Date.now(),
    expiresAt: Date.now() + WEATHER_TTL_MS,
  });
  return bundle;
}

interface ExtendedOpenMeteoMarinePayload {
  current?: {
    time?: string;
    wave_height?: number | null;
    wave_direction?: number | null;
    wave_period?: number | null;
    swell_wave_height?: number | null;
    swell_wave_direction?: number | null;
    sea_surface_temperature?: number | null;
  };
  hourly?: {
    time: string[];
    wave_height?: (number | null)[];
    wave_direction?: (number | null)[];
    wave_period?: (number | null)[];
    swell_wave_height?: (number | null)[];
    swell_wave_direction?: (number | null)[];
    sea_surface_temperature?: (number | null)[];
  };
}

/**
 * Fetches rich marine weather telemetry (wave height/direction/period, swell height/direction,
 * sea surface temperature, surface winds, and 48-hour marine timeline) for all 6 Batanes stations.
 */
export async function getPublicMarineWeather(
  forceRefresh = false
): Promise<PublicMarineWeatherResponse> {
  if (!forceRefresh && publicMarineCache && publicMarineCache.expiresAt > Date.now()) {
    return publicMarineCache.value;
  }

  const reports: PublicMarineStationReport[] = await Promise.all(
    BATANES_STATIONS.map(async (station) => {
      const marineParams = new URLSearchParams({
        latitude: station.lat.toFixed(4),
        longitude: station.lon.toFixed(4),
        timezone: 'Asia/Manila',
        forecast_days: '3',
        current:
          'wave_height,wave_direction,wave_period,swell_wave_height,swell_wave_direction,sea_surface_temperature',
        hourly:
          'wave_height,wave_direction,wave_period,swell_wave_height,swell_wave_direction,sea_surface_temperature',
      });
      const marineUrl = `https://marine-api.open-meteo.com/v1/marine?${marineParams.toString()}`;

      const [stationBundle, marinePayload] = await Promise.all([
        getStationWeather(station.id, forceRefresh),
        fetchJsonWithTimeout<ExtendedOpenMeteoMarinePayload>(marineUrl, 10000).catch(() => null),
      ]);

      const currentWave = finiteOrNull(marinePayload?.current?.wave_height, 2);
      const currentPeriod = finiteOrNull(marinePayload?.current?.wave_period, 1);
      const currentDir = finiteOrNull(marinePayload?.current?.wave_direction, 0);
      const currentSwell = finiteOrNull(marinePayload?.current?.swell_wave_height, 2);
      const currentSwellDir = finiteOrNull(marinePayload?.current?.swell_wave_direction, 0);
      const currentSst = finiteOrNull(marinePayload?.current?.sea_surface_temperature, 1);

      const maritime = computeMaritimeCondition(
        currentWave ?? stationBundle.maritime.waveHeightM,
        currentPeriod ?? stationBundle.maritime.wavePeriodS,
        currentDir ?? stationBundle.maritime.waveDirectionDeg,
        currentSwell ?? stationBundle.maritime.swellHeightM,
        stationBundle.current.windSpeedKt,
        stationBundle.current.windGustsKt
      );

      const hourlyWindMap = new Map<string, { windKt: number | null; gustKt: number | null }>();
      for (const h of stationBundle.hourly48h) {
        hourlyWindMap.set(h.timeIso.slice(0, 13), {
          windKt: h.windSpeedKt,
          gustKt: h.windGustsKt,
        });
      }

      const hourly48h: MarineHourlyPoint[] = [];
      if (marinePayload?.hourly?.time?.length) {
        const curPrefix = (marinePayload.current?.time ?? stationBundle.current.observedAtIso).slice(
          0,
          13
        );
        const startIdx = Math.max(
          0,
          marinePayload.hourly.time.findIndex((t) => t.startsWith(curPrefix))
        );
        const endIdx = Math.min(marinePayload.hourly.time.length, startIdx + 48);
        for (let i = startIdx; i < endIdx; i++) {
          const tRaw = marinePayload.hourly.time[i];
          const parsedIso = parseManilaAwareDate(tRaw).toISOString();
          const windMatch = hourlyWindMap.get(parsedIso.slice(0, 13));
          hourly48h.push({
            timeIso: parsedIso,
            manilaLabel: formatManilaTime(tRaw),
            manilaDateKey: getManilaDateKey(tRaw),
            waveHeightM: finiteOrNull(marinePayload.hourly.wave_height?.[i], 2),
            waveDirectionDeg: finiteOrNull(marinePayload.hourly.wave_direction?.[i], 0),
            wavePeriodS: finiteOrNull(marinePayload.hourly.wave_period?.[i], 1),
            swellHeightM: finiteOrNull(marinePayload.hourly.swell_wave_height?.[i], 2),
            swellDirectionDeg: finiteOrNull(marinePayload.hourly.swell_wave_direction?.[i], 0),
            seaSurfaceTempC: finiteOrNull(marinePayload.hourly.sea_surface_temperature?.[i], 1),
            windSpeedKt: windMatch?.windKt ?? null,
            windGustsKt: windMatch?.gustKt ?? null,
          });
        }
      }

      const marineAvailable = marinePayload !== null && maritime.waveHeightM !== null;
      return {
        station,
        observedAtManila: stationBundle.current.observedAtManila,
        marineAvailable,
        maritime,
        swellDirectionDeg: currentSwellDir,
        swellDirectionCardinal: degreesToCardinal(currentSwellDir),
        seaSurfaceTempC: currentSst,
        windSpeedKt: stationBundle.current.windSpeedKt,
        windGustsKt: stationBundle.current.windGustsKt,
        windCardinal: stationBundle.current.windCardinal,
        hourly48h,
        limitationsNote: marineAvailable
          ? 'Open-Meteo Marine numerical model estimate (~5–8 km grid). Does not capture localized pier surf, narrow reef currents, or sudden squalls across Balintang Channel or Sabtang Strait.'
          : 'Open-Meteo Marine grid data is currently unavailable for this coordinate. Do not infer calm sea conditions from missing values.',
      };
    })
  );

  const now = new Date();
  const payload: PublicMarineWeatherResponse = {
    generatedAtIso: now.toISOString(),
    generatedAtManila: formatManilaDateTime(now),
    provider: 'Open-Meteo Marine Wave API + Open-Meteo Surface Wind Model (Asia/Manila)',
    maritimeComplianceNotice:
      'Informational marine weather telemetry only. Batanes SkyGuard AI does NOT authorize, clear, or cancel falowa, motorbanca, or inter-island sea travel. Official Philippine Coast Guard (PCG) and PAGASA Gale Warnings strictly govern all maritime operations.',
    stations: reports,
  };

  publicMarineCache = {
    value: payload,
    fetchedAtMs: Date.now(),
    expiresAt: Date.now() + WEATHER_TTL_MS,
  };
  return payload;
}

