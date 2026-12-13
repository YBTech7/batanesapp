import * as weather from '../../server/services/weatherService.ts';
import * as travel from '../../server/services/publicService.ts';
import { AI_CAPABILITIES, formatManilaDateTime } from '../shared/weatherMath.ts';
import type { StationId } from '../shared/types.ts';
import { dbService, runSkyGuardAIAnalysis } from './services.ts';

// Only routes used by the public UI are available without Express.
export async function publicRequest(path: string, options: RequestInit) {
  const { pathname, searchParams } = new URL(path, location.origin);
  const refresh = searchParams.get('refresh') === 'true';
  const body = options.body ? JSON.parse(String(options.body)) : {};
  const stationId = pathname.split('/').pop() as StationId;
  if (pathname.startsWith('/api/weather/station/')) return weather.getStationWeather(stationId, refresh);
  if (pathname.startsWith('/api/weather/revisions/')) {
    return { stationId, revisions: await dbService.listWeatherRevisions(stationId, 20) };
  }
  switch (pathname) {
    case '/api/public/config': return travel.getPublicRuntimeConfig();
    case '/api/weather/summary':
      return { summaries: await weather.getAllStationSummaries(refresh), fetchedAtManila: formatManilaDateTime(new Date()) };
    case '/api/weather/metars': return weather.getOfficialAviationMetars(refresh);
    case '/api/weather/point': return weather.getPointWeatherProbe(Number(searchParams.get('lat')), Number(searchParams.get('lon')));
    case '/api/weather/map-layers': return weather.getMapLayerCatalog(refresh);
    case '/api/public/airport-comparison': return travel.buildAirportComparison(body);
    case '/api/public/travel-briefing': return travel.buildPublicTravelBriefing(body);
    case '/api/public/compare-dates': {
      const { departureCode, destinationCode } = body;
      const dates = await travel.compareTravelDates(departureCode, destinationCode);
      return { departureCode, destinationCode, dates, generatedAtManila: formatManilaDateTime(new Date()) };
    }
    case '/api/public/weather-alerts': return travel.getPublicWeatherAlerts(refresh);
    case '/api/public/marine-weather': return weather.getPublicMarineWeather(refresh);
    case '/api/public/reports': return travel.generatePublicReport(body);
    case '/api/ai/capabilities':
      return { configured: false, model: 'Weather digest', capabilities: AI_CAPABILITIES };
    case '/api/ai/analyze':
      return runSkyGuardAIAnalysis({ ...body, bundle: await weather.getStationWeather(body.stationId) });
    default: throw new Error('This feature requires the SkyGuard server.');
  }
}
