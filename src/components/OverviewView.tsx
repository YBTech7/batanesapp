import { useState } from 'react';
import {
  ArrowRight,
  Compass,
  Moon,
  RefreshCw,
  Sun,
  Waves,
  Wind,
} from 'lucide-react';
import type {
  RunwayWindAnalysis,
  StationId,
  StationSummarySnapshot,
  StationWeatherBundle,
} from '../shared/types.ts';
import { BATANES_STATIONS, knotsToKmh } from '../shared/weatherMath.ts';
import { AdvisoryLabel } from './AdvisoryBadge.tsx';

interface OverviewViewProps {
  bundle: StationWeatherBundle | null;
  summaries: StationSummarySnapshot[];
  selectedStation: StationId;
  onSelectStation: (id: StationId) => void;
  onRefresh: () => void;
  refreshing: boolean;
  error: string | null;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  windUnit: 'kt' | 'kmh';
  onNavigateTab: (tab: 'forecasts' | 'map' | 'ai' | 'flights' | 'trips') => void;
}

const HERO_IMAGE = '/src/assets/images/batanes_basco_hero_1797136016073.jpg';
const LIGHTHOUSE_IMAGE = '/src/assets/images/batanes_lighthouse_weather_1797136017771.jpg';

function fmtNum(val: number | null | undefined, decimals = 1, suffix = ''): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return 'Unavailable';
  return `${val.toFixed(decimals)}${suffix}`;
}

function fmtWind(
  kt: number | null | undefined,
  kmh: number | null | undefined,
  unit: 'kt' | 'kmh'
): string {
  const value = unit === 'kt' ? kt : kmh ?? knotsToKmh(kt ?? null);
  if (value === null || value === undefined || !Number.isFinite(value)) return 'Unavailable';
  return `${value.toFixed(1)} ${unit === 'kt' ? 'kt' : 'km/h'}`;
}

function RunwayCompassSvg({
  runway,
  windDirDeg,
  windKt,
}: {
  runway: RunwayWindAnalysis;
  windDirDeg: number;
  windKt: number;
}) {
  return (
    <svg
      viewBox="0 0 180 180"
      className="w-40 h-40 shrink-0 text-slate-700 dark:text-slate-300"
      role="img"
      aria-label={`Runway ${runway.runwayLabel} wind vector from ${windDirDeg} degrees at ${windKt} knots`}
    >
      <circle
        cx="90"
        cy="90"
        r="74"
        fill="none"
        stroke="currentColor"
        strokeOpacity="0.22"
        strokeWidth="1.25"
      />
      <circle
        cx="90"
        cy="90"
        r="48"
        fill="none"
        stroke="currentColor"
        strokeOpacity="0.14"
        strokeDasharray="3 3"
        strokeWidth="1"
      />
      <text x="90" y="13" textAnchor="middle" className="fill-current text-[10px] font-mono">
        N
      </text>
      <text x="169" y="93" textAnchor="middle" className="fill-current text-[10px] font-mono">
        E
      </text>
      <text x="90" y="176" textAnchor="middle" className="fill-current text-[10px] font-mono">
        S
      </text>
      <text x="11" y="93" textAnchor="middle" className="fill-current text-[10px] font-mono">
        W
      </text>

      {/* Runway Strip rotated to primary heading */}
      <g transform={`rotate(${runway.primaryHeadingDeg} 90 90)`}>
        <rect
          x="84"
          y="34"
          width="12"
          height="112"
          rx="1.5"
          className="fill-slate-800 dark:fill-slate-200"
          fillOpacity="0.85"
        />
        <line
          x1="90"
          y1="40"
          x2="90"
          y2="140"
          stroke="#ffffff"
          strokeOpacity="0.7"
          strokeWidth="1.2"
          strokeDasharray="5 5"
        />
      </g>

      {/* Wind Vector coming FROM windDirDeg toward center */}
      <g transform={`rotate(${windDirDeg} 90 90)`}>
        <line
          x1="90"
          y1="20"
          x2="90"
          y2="78"
          stroke="#0F4C81"
          className="dark:stroke-sky-400"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <polygon points="90,82 84,68 96,68" className="fill-[#0F4C81] dark:fill-sky-400" />
      </g>
      <circle cx="90" cy="90" r="3.5" className="fill-slate-900 dark:fill-white" />
    </svg>
  );
}

export function OverviewView({
  bundle,
  summaries,
  selectedStation,
  onSelectStation,
  onRefresh,
  refreshing,
  error,
  darkMode,
  onToggleDarkMode,
  windUnit,
  onNavigateTab,
}: OverviewViewProps) {
  const [heroImgError, setHeroImgError] = useState(false);
  const [secondaryImgError, setSecondaryImgError] = useState(false);

  return (
    <div className="space-y-8">
      {/* Workspace Utility Bar: Station Selector + Refresh + Theme Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800">
          {BATANES_STATIONS.map((st) => {
            const active = st.id === selectedStation;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => onSelectStation(st.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {st.municipality}
                <span className="ml-1.5 font-mono-tabular text-[11px] opacity-70">{st.code}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Refreshing...' : 'Refresh Live Feed'}</span>
          </button>
          <button
            type="button"
            onClick={onToggleDarkMode}
            aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            <span>{darkMode ? 'Light' : 'Dark'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="p-4 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-sm text-red-800 dark:text-red-200"
        >
          {error}
        </div>
      )}

      {/* Hero Atmospheric Stage (2-Column Balanced Split) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 min-h-[320px] bg-slate-900 flex flex-col justify-end">
          {!heroImgError ? (
            <img
              src={HERO_IMAGE}
              alt="Aerial view of Basco Airport and Mount Iraya in Batanes, Philippines"
              referrerPolicy="no-referrer"
              onError={() => setHeroImgError(true)}
              className="absolute inset-0 w-full h-full object-cover"
            />
          ) : (
            <div className="absolute inset-0 bg-gradient-to-br from-slate-800 to-slate-950 flex items-center justify-center">
              <Compass className="w-12 h-12 text-slate-500" />
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/92 via-slate-950/48 to-slate-950/15" />

          <div className="relative z-10 p-6 sm:p-8 text-white space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-200">
              <span>Y &amp; B Technology</span>
              <span aria-hidden="true">·</span>
              <span>Batanes Province, Philippines</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">
                {bundle
                  ? `${bundle.station.lat.toFixed(4)}°N, ${bundle.station.lon.toFixed(4)}°E`
                  : '20.4513°N, 121.9799°E'}
              </span>
            </div>

            <div className="space-y-1">
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
                {bundle ? bundle.station.name : 'Loading Batanes Station Telemetry...'}
              </h1>
              <p className="text-sm text-slate-200 max-w-xl">
                {bundle
                  ? `${bundle.station.description} Model timestamp ${bundle.current.observedAtManila}.`
                  : 'Connecting to live Open-Meteo meteorological and marine wave feeds for Asia/Manila.'}
              </p>
            </div>

            {bundle && (
              <div className="flex flex-wrap items-end justify-between gap-4 pt-2 border-t border-white/15">
                <div className="flex items-baseline gap-4">
                  <span className="text-4xl sm:text-5xl font-bold font-mono-tabular tracking-tight">
                    {bundle.current.temperatureC !== null
                      ? `${bundle.current.temperatureC.toFixed(1)}°C`
                      : 'N/A'}
                  </span>
                  <div className="text-sm text-slate-200">
                    <div className="font-medium text-white">{bundle.current.conditionLabel}</div>
                    <div className="text-xs text-slate-300 font-mono-tabular">
                      Feels {fmtNum(bundle.current.apparentTemperatureC, 1, '°C')} · RH{' '}
                      {fmtNum(bundle.current.relativeHumidityPct, 0, '%')}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigateTab('ai')}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#0F4C81] hover:bg-[#135d9e] text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>Run AI Weather Briefing</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigateTab('trips')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-white/15 hover:bg-white/25 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>Plan Batanes Trip</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Panel: Meteorological Severity, Data Distinction & Provider Freshness */}
        <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col justify-between gap-4">
          {bundle ? (
            <>
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>Meteorological Condition Band</span>
                  <span className="font-mono-tabular">Severity {bundle.risk.severityIndex}/100</span>
                </div>
                <div className="flex items-baseline justify-between gap-4">
                  <AdvisoryLabel band={bundle.risk.overallBand} className="text-xl font-bold" />
                  <span className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                    {fmtNum(bundle.current.surfacePressureHpa, 1, ' hPa')}
                  </span>
                </div>
                <ul className="space-y-1.5 text-sm text-slate-700 dark:text-slate-300 pt-1">
                  {bundle.risk.primaryDrivers.map((driver) => (
                    <li key={driver} className="leading-snug">
                      {driver}
                    </li>
                  ))}
                </ul>
              </div>

              {/* Transparent Factor Breakdown */}
              <div className="space-y-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
                {[
                  { label: 'Surface Wind & Gusts', value: bundle.risk.windFactor },
                  { label: 'Runway Crosswind', value: bundle.risk.crosswindFactor },
                  { label: 'Precipitation Rate', value: bundle.risk.precipitationFactor },
                  { label: 'Marine Swell & Seas', value: bundle.risk.marineFactor },
                ].map((factor) => (
                  <div key={factor.label} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-600 dark:text-slate-400">{factor.label}</span>
                      <span className="font-mono-tabular text-slate-900 dark:text-slate-100">
                        {factor.value}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#0F4C81] dark:bg-sky-400 transition-all duration-300"
                        style={{ width: `${Math.max(3, factor.value)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* Observation vs Model Distinction & Freshness */}
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
                <div>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    Data Distinction:
                  </span>{' '}
                  {bundle.dataDistinctionNote}
                </div>
                <div className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                  Feed age: {bundle.providerFreshness.openMeteoAgeSeconds}s · Marine:{' '}
                  {bundle.providerFreshness.marineStatus} · METAR:{' '}
                  {bundle.providerFreshness.metarStatus}
                </div>
                <p className="leading-relaxed pt-1">{bundle.risk.aviationComplianceNotice}</p>
              </div>
            </>
          ) : (
            <div className="space-y-4 animate-pulse">
              <div className="h-4 w-40 bg-slate-200 dark:bg-slate-800 rounded" />
              <div className="h-8 w-32 bg-slate-200 dark:bg-slate-800 rounded" />
              <div className="h-24 w-full bg-slate-100 dark:bg-slate-800 rounded" />
            </div>
          )}
        </div>
      </section>

      {/* Forecast Revision Change Strip & Official METAR (if reporting) */}
      {bundle && (bundle.revisionDelta || bundle.officialMetar) && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          {bundle.revisionDelta && (
            <div className="space-y-0.5">
              <div className="font-semibold text-slate-900 dark:text-white">
                {bundle.revisionDelta.significantChange
                  ? 'Forecast Change Detected'
                  : 'Forecast Revision Comparison'}{' '}
                <span className="font-normal text-slate-500 dark:text-slate-400">
                  (vs. {bundle.revisionDelta.comparedToManila})
                </span>
              </div>
              <div className="text-slate-600 dark:text-slate-400 font-mono-tabular">
                {bundle.revisionDelta.summary}
              </div>
            </div>
          )}
          {bundle.officialMetar && (
            <div className="text-right">
              <div className="font-semibold text-emerald-700 dark:text-emerald-400">
                Official METAR ({bundle.officialMetar.icaoId}) ·{' '}
                {bundle.officialMetar.observedAtManila}
              </div>
              <div className="font-mono-tabular text-[11px] text-slate-600 dark:text-slate-400">
                {bundle.officialMetar.rawOb}
              </div>
            </div>
          )}
        </section>
      )}

      {/* 4-Column Full-Width Telemetry Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-1.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Wind &amp; Gusts</div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-2xl font-bold font-mono-tabular text-slate-900 dark:text-white">
              {bundle
                ? fmtWind(bundle.current.windSpeedKt, bundle.current.windSpeedKmh, windUnit)
                : '—'}
            </span>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
            {bundle
              ? `Gusts ${fmtWind(bundle.current.windGustsKt, bundle.current.windGustsKmh, windUnit)} · From ${
                  bundle.current.windDirectionDeg !== null
                    ? `${bundle.current.windDirectionDeg}° (${bundle.current.windCardinal})`
                    : 'Unavailable'
                }`
              : 'Loading...'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-1.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Visibility, Clouds &amp; Storm
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-2xl font-bold font-mono-tabular text-slate-900 dark:text-white">
              {bundle && bundle.current.visibilityM !== null
                ? `${(bundle.current.visibilityM / 1000).toFixed(1)} km`
                : bundle
                  ? 'Unavailable'
                  : '—'}
            </span>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
            {bundle
              ? `Clouds ${fmtNum(bundle.current.cloudCoverPct, 0, '%')} · Rain ${fmtNum(
                  bundle.current.precipitationMm,
                  1,
                  ' mm/h'
                )} · Storm: ${bundle.current.thunderstormRisk}`
              : 'Loading...'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-1.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Dew Point, Heat &amp; Daylight
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-2xl font-bold font-mono-tabular text-slate-900 dark:text-white">
              {bundle ? fmtNum(bundle.current.dewPointC, 1, '°C') : '—'}
            </span>
            <span className="text-xs text-slate-500">DP</span>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
            {bundle
              ? `Heat ${fmtNum(bundle.current.heatIndexC, 1, '°C')} · Sun ${
                  bundle.current.sunriseManila?.replace(' PHT', '') ?? '—'
                }–${bundle.current.sunsetManila ?? '—'}`
              : 'Loading...'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-1.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Luzon Strait Sea State</div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-2xl font-bold font-mono-tabular text-slate-900 dark:text-white">
              {bundle && bundle.maritime.waveHeightM !== null
                ? `${bundle.maritime.waveHeightM.toFixed(2)} m`
                : bundle
                  ? 'Unavailable'
                  : '—'}
            </span>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {bundle
              ? `Douglas ${bundle.maritime.douglasScale ?? '—'} (${bundle.maritime.douglasLabel}) · Force ${
                  bundle.maritime.beaufortForce ?? '—'
                }`
              : 'Loading...'}
          </div>
        </div>
      </section>

      {/* Runway Vector Analysis & Maritime Channel Panel */}
      {bundle && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Runway Crosswind Component */}
          <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col justify-between gap-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  {bundle.runwayWind
                    ? `Runway ${bundle.runwayWind.runwayLabel} Wind Component Analysis`
                    : 'Coastal Surface Wind Vector'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Trigonometric wind decomposition referenced to station orientation
                </p>
              </div>
              <Wind className="w-4 h-4 text-slate-400 shrink-0" />
            </div>

            {bundle.runwayWind &&
            bundle.current.windDirectionDeg !== null &&
            bundle.current.windSpeedKt !== null ? (
              <div className="flex flex-col sm:flex-row items-center gap-6">
                <RunwayCompassSvg
                  runway={bundle.runwayWind}
                  windDirDeg={bundle.current.windDirectionDeg}
                  windKt={bundle.current.windSpeedKt}
                />
                <div className="flex-1 w-full divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                  <div className="py-2 flex justify-between">
                    <span className="text-slate-600 dark:text-slate-400">Favored Runway End</span>
                    <span className="font-mono-tabular font-semibold text-slate-900 dark:text-white">
                      {bundle.runwayWind.bestRunwayEnd}
                    </span>
                  </div>
                  <div className="py-2 flex justify-between">
                    <span className="text-slate-600 dark:text-slate-400">Headwind Component</span>
                    <span className="font-mono-tabular font-medium text-slate-900 dark:text-white">
                      {fmtWind(bundle.runwayWind.headwindKt, null, windUnit)}
                    </span>
                  </div>
                  <div className="py-2 flex justify-between">
                    <span className="text-slate-600 dark:text-slate-400">Sustained Crosswind</span>
                    <span className="font-mono-tabular font-semibold text-slate-900 dark:text-white">
                      {fmtWind(bundle.runwayWind.crosswindKt, null, windUnit)} (
                      {bundle.runwayWind.crosswindSide})
                    </span>
                  </div>
                  <div className="py-2 flex justify-between">
                    <span className="text-slate-600 dark:text-slate-400">Peak Gust Crosswind</span>
                    <span className="font-mono-tabular font-medium text-slate-900 dark:text-white">
                      {fmtWind(bundle.runwayWind.crosswindGustKt, null, windUnit)}
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-4 py-4 text-sm">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Sustained Wind</div>
                  <div className="text-xl font-bold font-mono-tabular text-slate-900 dark:text-white">
                    {fmtWind(bundle.current.windSpeedKt, bundle.current.windSpeedKmh, windUnit)} (
                    {bundle.current.windCardinal})
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Peak Gusts</div>
                  <div className="text-xl font-bold font-mono-tabular text-slate-900 dark:text-white">
                    {fmtWind(bundle.current.windGustsKt, bundle.current.windGustsKmh, windUnit)}
                  </div>
                </div>
                <p className="col-span-2 text-xs text-slate-500 dark:text-slate-400">
                  Switch to Basco Airport (RPUO) or Itbayat Airport (RPUY) to inspect runway-aligned
                  headwind and crosswind decomposition.
                </p>
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
              <span className="text-slate-500 dark:text-slate-400">
                Elevation {bundle.station.elevationM} m AMSL
              </span>
              <button
                type="button"
                onClick={() => onNavigateTab('map')}
                className="font-medium text-[#0F4C81] dark:text-sky-400 hover:underline cursor-pointer"
              >
                Inspect on Interactive Radar &amp; Satellite Map →
              </button>
            </div>
          </div>

          {/* Maritime Crossing Advisory & Batanes Coastal Visual */}
          <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden grid grid-cols-1 sm:grid-cols-12">
            <div className="sm:col-span-5 relative min-h-[180px] bg-slate-900">
              {!secondaryImgError ? (
                <img
                  src={LIGHTHOUSE_IMAGE}
                  alt="Basco Lighthouse overlooking Bashi Channel in Batanes"
                  referrerPolicy="no-referrer"
                  onError={() => setSecondaryImgError(true)}
                  className="absolute inset-0 w-full h-full object-cover"
                />
              ) : (
                <div className="absolute inset-0 flex items-center justify-center bg-slate-800">
                  <Waves className="w-8 h-8 text-slate-400" />
                </div>
              )}
            </div>
            <div className="sm:col-span-7 p-6 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>Batan–Sabtang–Itbayat Sea Channel</span>
                  <AdvisoryLabel band={bundle.maritime.crossingAdvisory} />
                </div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Maritime Crossing Conditions
                </h2>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {bundle.maritime.crossingSummary}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs pt-2 border-t border-slate-200 dark:border-slate-800">
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Significant Wave</div>
                  <div className="font-mono-tabular font-semibold text-slate-900 dark:text-white mt-0.5">
                    {fmtNum(bundle.maritime.waveHeightM, 2, ' m')}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Wave Period</div>
                  <div className="font-mono-tabular font-semibold text-slate-900 dark:text-white mt-0.5">
                    {fmtNum(bundle.maritime.wavePeriodS, 1, ' s')}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Swell Height</div>
                  <div className="font-mono-tabular font-semibold text-slate-900 dark:text-white mt-0.5">
                    {fmtNum(bundle.maritime.swellHeightM, 2, ' m')}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Beaufort Force</div>
                  <div className="font-mono-tabular font-semibold text-slate-900 dark:text-white mt-0.5">
                    {bundle.maritime.beaufortForce !== null
                      ? `F${bundle.maritime.beaufortForce} · ${bundle.maritime.beaufortLabel}`
                      : 'Unavailable'}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Province-Wide Station Matrix (All 6 Batanes Municipalities) */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Batanes Province Live Station Network
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Select any station row to focus detailed forecasts, runway calculations, and AI analysis
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('forecasts')}
            className="text-xs font-medium text-[#0F4C81] dark:text-sky-400 hover:underline whitespace-nowrap cursor-pointer"
          >
            Open Hourly, 3-Day &amp; 7-Day Forecasts →
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-950/60">
                <th className="py-3 px-6 font-medium">Station</th>
                <th className="py-3 px-4 font-medium">Condition</th>
                <th className="py-3 px-4 font-medium text-right">Temp</th>
                <th className="py-3 px-4 font-medium text-right">Wind / Gust</th>
                <th className="py-3 px-4 font-medium text-right">Rain</th>
                <th className="py-3 px-4 font-medium text-right">Wave</th>
                <th className="py-3 px-6 font-medium text-right">Advisory Band</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {summaries.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-xs text-slate-500">
                    Loading live telemetry across all 6 Batanes stations...
                  </td>
                </tr>
              ) : (
                summaries.map((row) => {
                  const isSelected = row.station.id === selectedStation;
                  return (
                    <tr
                      key={row.station.id}
                      onClick={() => onSelectStation(row.station.id)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-slate-100/80 dark:bg-slate-800/70'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="py-3 px-6">
                        <div className="font-medium text-slate-900 dark:text-white">
                          {row.station.name}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {row.station.municipality} · {row.station.code}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-700 dark:text-slate-300">
                        {row.conditionLabel}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular text-slate-900 dark:text-white">
                        {fmtNum(row.temperatureC, 1, '°C')}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular text-slate-900 dark:text-white">
                        {fmtWind(row.windSpeedKt, null, windUnit)} /{' '}
                        {fmtWind(row.windGustsKt, null, windUnit)}{' '}
                        <span className="text-xs text-slate-500">{row.windCardinal}</span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular text-slate-700 dark:text-slate-300">
                        {fmtNum(row.precipitationMm, 1, ' mm')}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular text-slate-700 dark:text-slate-300">
                        {row.waveHeightM !== null ? `${row.waveHeightM.toFixed(2)} m` : '—'}
                      </td>
                      <td className="py-3 px-6 text-right">
                        <AdvisoryLabel band={row.advisoryBand} className="text-xs" />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
