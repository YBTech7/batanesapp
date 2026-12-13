import type {
  AirlineAdapterStatus,
  OfficialFlightStatusRecord,
} from '../../src/shared/types.ts';
import { formatManilaDateTime } from '../../src/shared/weatherMath.ts';
import { getOfficialAviationMetars } from './weatherService.ts';

interface AirlineAdapterSpec {
  id: Exclude<AirlineAdapterStatus['id'], 'aviation_metar'>;
  providerName: string;
  carrierCode: string;
  routesCovered: string;
  baseUrlEnv: string;
  apiKeyEnv: string;
  extraEnvVars?: string[];
  officialVerificationUrl: string;
  allowedHosts: string[];
}

const ADAPTER_SPECS: AirlineAdapterSpec[] = [
  {
    id: 'pal',
    providerName: 'Philippine Airlines (PAL Express)',
    carrierCode: 'PR',
    routesCovered: 'MNL ↔ BSO · CRK ↔ BSO',
    baseUrlEnv: 'PAL_API_BASE_URL',
    apiKeyEnv: 'PAL_API_KEY',
    extraEnvVars: ['PAL_PARTNER_ID'],
    officialVerificationUrl: 'https://www.philippineairlines.com/en/flight-status',
    allowedHosts: ['api.philippineairlines.com', 'partner.philippineairlines.com'],
  },
  {
    id: 'skyjet',
    providerName: 'SkyJet Airlines',
    carrierCode: 'M8',
    routesCovered: 'MNL ↔ BSO (Basco)',
    baseUrlEnv: 'SKYJET_API_BASE_URL',
    apiKeyEnv: 'SKYJET_API_KEY',
    officialVerificationUrl: 'https://www.flyskyjetair.com/',
    allowedHosts: ['api.flyskyjetair.com'],
  },
  {
    id: 'sunlight_air',
    providerName: 'Sunlight Air',
    carrierCode: '2R',
    routesCovered: 'CRK ↔ BSO (Clark–Basco)',
    baseUrlEnv: 'SUNLIGHT_AIR_API_BASE_URL',
    apiKeyEnv: 'SUNLIGHT_AIR_API_KEY',
    officialVerificationUrl: 'https://www.sunlightair.ph/',
    allowedHosts: ['api.sunlightair.ph'],
  },
  {
    id: 'caap_notam',
    providerName: 'CAAP Basco & Itbayat NOTAM Feed',
    carrierCode: 'CAAP / RPUO',
    routesCovered: 'RPUO (Basco) · RPUY (Itbayat)',
    baseUrlEnv: 'CAAP_NOTAM_API_URL',
    apiKeyEnv: 'CAAP_API_KEY',
    officialVerificationUrl: 'https://caap.gov.ph/',
    allowedHosts: ['api.caap.gov.ph', 'notam.caap.gov.ph'],
  },
  {
    id: 'pagasa',
    providerName: 'DOST-PAGASA Official Bulletin Feed',
    carrierCode: 'PAGASA',
    routesCovered: 'Batanes Province / Luzon Strait',
    baseUrlEnv: 'PAGASA_API_URL',
    apiKeyEnv: 'PAGASA_API_KEY',
    officialVerificationUrl: 'https://www.pagasa.dost.gov.ph/',
    allowedHosts: ['api.pagasa.dost.gov.ph', 'bagong.pagasa.dost.gov.ph'],
  },
];

export function validateAdapterEndpointUrl(rawUrl: string, allowedHosts: string[]): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Configured adapter endpoint is not a valid URL.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Adapter endpoint must use HTTPS.');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    host.startsWith('169.254.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  ) {
    throw new Error('Adapter endpoint cannot target private or loopback network addresses.');
  }
  if (allowedHosts.length > 0 && !allowedHosts.includes(host)) {
    throw new Error(`Host "${host}" is not in the authorized partner allowlist.`);
  }
  return parsed;
}

function normalizePartnerFlight(
  raw: Record<string, unknown>,
  fallbackAirline: string
): OfficialFlightStatusRecord | null {
  const flightNumber = typeof raw.flightNumber === 'string' ? raw.flightNumber.trim() : '';
  const departureAirport =
    typeof raw.departureAirport === 'string' ? raw.departureAirport.trim() : '';
  const arrivalAirport = typeof raw.arrivalAirport === 'string' ? raw.arrivalAirport.trim() : '';
  const officialStatus = typeof raw.officialStatus === 'string' ? raw.officialStatus.trim() : '';

  if (!flightNumber || !departureAirport || !arrivalAirport || !officialStatus) {
    return null;
  }

  return {
    airline: typeof raw.airline === 'string' && raw.airline.trim() ? raw.airline.trim() : fallbackAirline,
    flightNumber,
    departureAirport,
    arrivalAirport,
    scheduledDepartureManila:
      typeof raw.scheduledDeparture === 'string'
        ? formatManilaDateTime(raw.scheduledDeparture)
        : 'Unavailable',
    scheduledArrivalManila:
      typeof raw.scheduledArrival === 'string' ? formatManilaDateTime(raw.scheduledArrival) : null,
    estimatedDepartureManila:
      typeof raw.estimatedDeparture === 'string'
        ? formatManilaDateTime(raw.estimatedDeparture)
        : null,
    estimatedArrivalManila:
      typeof raw.estimatedArrival === 'string' ? formatManilaDateTime(raw.estimatedArrival) : null,
    officialStatus,
    lastProviderUpdateManila: formatManilaDateTime(new Date()),
    sourceVerified: true,
  };
}

export async function inspectAviationMetarAdapter(
  forceRefresh = false
): Promise<AirlineAdapterStatus> {
  const nowManila = formatManilaDateTime(new Date());
  const metarRes = await getOfficialAviationMetars(forceRefresh);

  if (!metarRes.available) {
    return {
      id: 'aviation_metar',
      providerName: 'NOAA Aviation Weather Center (Official METARs)',
      carrierCode: 'METAR',
      routesCovered: 'RPUO · RPUY · RPLL (Manila) · RPLC (Clark) · RPLI (Laoag)',
      status: 'UPSTREAM_ERROR',
      configured: true,
      missingEnvVars: [],
      officialVerificationUrl: 'https://aviationweather.gov/data/metar/',
      lastCheckedManila: nowManila,
      message: `Official METAR feed temporarily unreachable: ${metarRes.error ?? 'Network error'}`,
      flights: [],
      metars: [],
    };
  }

  const reportedIcaos = metarRes.observations.map((m) => m.icaoId).join(', ');
  return {
    id: 'aviation_metar',
    providerName: 'NOAA Aviation Weather Center (Official METARs)',
    carrierCode: 'METAR',
    routesCovered: 'RPUO · RPUY · RPLL (Manila) · RPLC (Clark) · RPLI (Laoag)',
    status: 'CONFIGURED_READY',
    configured: true,
    missingEnvVars: [],
    officialVerificationUrl: 'https://aviationweather.gov/data/metar/',
    lastCheckedManila: nowManila,
    message:
      metarRes.observations.length > 0
        ? `Live official METAR feed active (${metarRes.observations.length} reporting station${metarRes.observations.length === 1 ? '' : 's'}: ${reportedIcaos}). Basco RPUO/Itbayat RPUY are shown only when officially filed.`
        : 'Live NOAA AWC feed reachable, but no Philippine METAR observations are currently filed for queried stations.',
    flights: [],
    metars: metarRes.observations,
  };
}

export async function inspectAirlineAdapter(
  spec: AirlineAdapterSpec,
  attemptLiveFetch = false
): Promise<AirlineAdapterStatus> {
  const nowManila = formatManilaDateTime(new Date());
  const requiredVars = [spec.baseUrlEnv, spec.apiKeyEnv, ...(spec.extraEnvVars ?? [])];
  const missingEnvVars = requiredVars.filter((v) => !process.env[v]?.trim());

  if (missingEnvVars.length > 0) {
    return {
      id: spec.id,
      providerName: spec.providerName,
      carrierCode: spec.carrierCode,
      routesCovered: spec.routesCovered,
      status: 'UNAVAILABLE_CREDENTIALS_REQUIRED',
      configured: false,
      missingEnvVars,
      officialVerificationUrl: spec.officialVerificationUrl,
      lastCheckedManila: nowManila,
      message:
        'Authorized partner API credentials are not configured. No flights or schedules are fabricated; verify live flight operations directly with the official carrier portal.',
      flights: [],
    };
  }

  const baseUrl = process.env[spec.baseUrlEnv]!.trim();
  const apiKey = process.env[spec.apiKeyEnv]!.trim();

  let validatedUrl: URL;
  try {
    validatedUrl = validateAdapterEndpointUrl(baseUrl, spec.allowedHosts);
  } catch (err) {
    return {
      id: spec.id,
      providerName: spec.providerName,
      carrierCode: spec.carrierCode,
      routesCovered: spec.routesCovered,
      status: 'UPSTREAM_ERROR',
      configured: true,
      missingEnvVars: [],
      officialVerificationUrl: spec.officialVerificationUrl,
      lastCheckedManila: nowManila,
      message: err instanceof Error ? err.message : 'Invalid adapter endpoint configuration.',
      flights: [],
    };
  }

  if (!attemptLiveFetch) {
    return {
      id: spec.id,
      providerName: spec.providerName,
      carrierCode: spec.carrierCode,
      routesCovered: spec.routesCovered,
      status: 'CONFIGURED_READY',
      configured: true,
      missingEnvVars: [],
      officialVerificationUrl: spec.officialVerificationUrl,
      lastCheckedManila: nowManila,
      message: 'Partner adapter credentials are configured and URL validated. Ready to query.',
      flights: [],
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      Authorization: `Bearer ${apiKey}`,
    };
    if (spec.id === 'pal' && process.env.PAL_PARTNER_ID) {
      headers['X-Partner-Id'] = process.env.PAL_PARTNER_ID.trim();
    }
    const res = await fetch(validatedUrl.toString(), {
      method: 'GET',
      headers,
      signal: controller.signal,
    });
    if (!res.ok) {
      return {
        id: spec.id,
        providerName: spec.providerName,
        carrierCode: spec.carrierCode,
        routesCovered: spec.routesCovered,
        status: 'UPSTREAM_ERROR',
        configured: true,
        missingEnvVars: [],
        officialVerificationUrl: spec.officialVerificationUrl,
        lastCheckedManila: nowManila,
        message: `Partner API returned HTTP ${res.status}. Verify authorization and endpoint path.`,
        flights: [],
      };
    }

    const body = (await res.json()) as { flights?: Record<string, unknown>[] };
    const flights = Array.isArray(body.flights)
      ? body.flights
          .map((item) => normalizePartnerFlight(item, spec.providerName))
          .filter((f): f is OfficialFlightStatusRecord => f !== null)
      : [];

    return {
      id: spec.id,
      providerName: spec.providerName,
      carrierCode: spec.carrierCode,
      routesCovered: spec.routesCovered,
      status: 'CONFIGURED_READY',
      configured: true,
      missingEnvVars: [],
      officialVerificationUrl: spec.officialVerificationUrl,
      lastCheckedManila: nowManila,
      message: `Live partner response received (${flights.length} official record${flights.length === 1 ? '' : 's'}).`,
      flights,
    };
  } catch (err) {
    return {
      id: spec.id,
      providerName: spec.providerName,
      carrierCode: spec.carrierCode,
      routesCovered: spec.routesCovered,
      status: 'UPSTREAM_ERROR',
      configured: true,
      missingEnvVars: [],
      officialVerificationUrl: spec.officialVerificationUrl,
      lastCheckedManila: nowManila,
      message: `Partner API request failed: ${err instanceof Error ? err.message : 'Network error'}`,
      flights: [],
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function getAllAirlineAdapterStatuses(
  attemptLiveFetch = false
): Promise<AirlineAdapterStatus[]> {
  const [partnerStatuses, metarStatus] = await Promise.all([
    Promise.all(ADAPTER_SPECS.map((spec) => inspectAirlineAdapter(spec, attemptLiveFetch))),
    inspectAviationMetarAdapter(attemptLiveFetch),
  ]);
  return [metarStatus, ...partnerStatuses];
}

export async function testSingleAirlineAdapter(
  adapterId: string
): Promise<AirlineAdapterStatus | null> {
  if (adapterId === 'aviation_metar') {
    return inspectAviationMetarAdapter(true);
  }
  const spec = ADAPTER_SPECS.find((s) => s.id === adapterId);
  if (!spec) return null;
  return inspectAirlineAdapter(spec, true);
}
