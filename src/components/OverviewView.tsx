import { useState } from 'react';
import {
  ArrowRight,
  Compass,
  Download,
  Map,
  Plane,
  Sparkles,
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
import { skyguardApi } from '../lib/api.ts';
import { downloadReportCsv, downloadReportPdf } from '../lib/reportExport.ts';
import { AdvisoryLabel } from './AdvisoryBadge.tsx';

export type PublicNavTab =
  | 'overview'
  | 'forecasts'
  | 'map'
  | 'flights'
  | 'trips'
  | 'ai'
  | 'alerts'
  | 'marine'
  | 'guide'
  | 'help';

interface OverviewViewProps {
  bundle: StationWeatherBundle | null;
  summaries: StationSummarySnapshot[];
  selectedStation: StationId;
  onSelectStation: (id: StationId) => void;
  error: string | null;
  windUnit: 'kt' | 'kmh';
  onToggleWindUnit: () => void;
  language: 'en' | 'fil';
  onNavigateTab: (tab: PublicNavTab) => void;
}

const HERO_IMAGE = import.meta.env.BASE_URL + 'src/assets/images/batanes_basco_hero_1797136016073.jpg';
const LIGHTHOUSE_IMAGE = import.meta.env.BASE_URL + 'src/assets/images/batanes_lighthouse_weather_1797136017771.jpg';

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
      <g transform={`rotate(${runway.primaryHeadingDeg} 90 90)`}>
        <rect
          x="84"
          y="34"
          width="12"
          height="112"
          rx="1.5"
          className="fill-[#08243B] dark:fill-slate-200"
          fillOpacity="0.88"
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
      <g transform={`rotate(${windDirDeg} 90 90)`}>
        <line
          x1="90"
          y1="20"
          x2="90"
          y2="78"
          stroke="#006E70"
          className="dark:stroke-[#70E9CE]"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <polygon points="90,82 84,68 96,68" className="fill-[#006E70] dark:fill-[#70E9CE]" />
      </g>
      <circle cx="90" cy="90" r="3.5" className="fill-[#08243B] dark:fill-white" />
    </svg>
  );
}

export function OverviewView({
  bundle,
  summaries,
  selectedStation,
  onSelectStation,
  error,
  windUnit,
  onToggleWindUnit,
  language,
  onNavigateTab,
}: OverviewViewProps) {
  const [heroImgError, setHeroImgError] = useState(false);
  const [secondaryImgError, setSecondaryImgError] = useState(false);
  const [downloadingReport, setDownloadingReport] = useState(false);
  const safeSummaries = Array.isArray(summaries) ? summaries : [];
  const safeDrivers = Array.isArray(bundle?.risk?.primaryDrivers)
    ? bundle.risk.primaryDrivers
    : [];

  const handleQuickReport = async (format: 'pdf' | 'csv') => {
    setDownloadingReport(true);
    try {
      const report = await skyguardApi.generatePublicReport({
        reportType: 'current_weather',
        stationId: selectedStation,
      });
      if (format === 'pdf') downloadReportPdf(report);
      else downloadReportCsv(report);
    } finally {
      setDownloadingReport(false);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-8">
      {/* Public Hero Stage — Exact Public Access Conversion 5.0 Identity & 4 Primary Actions */}
      <section className="relative rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-[#08243B] min-h-[340px] flex flex-col justify-end">
        {!heroImgError ? (
          <img
            src={HERO_IMAGE}
            alt="Aerial view of Basco Airport and Mount Iraya in Batanes, Philippines"
            referrerPolicy="no-referrer"
            onError={() => setHeroImgError(true)}
            className="absolute inset-0 w-full h-32 sm:h-full object-cover object-center"
          />
        ) : (
          <div className="absolute inset-x-0 top-0 h-32 sm:h-full bg-linear-to-br from-[#08243B] via-[#0F4C81] to-[#006E70] flex items-center justify-center">
            <Compass className="w-16 h-16 text-[#70E9CE]/40" />
          </div>
        )}
        <div className="absolute inset-x-0 top-0 h-32 bg-linear-to-b from-transparent via-transparent to-[#08243B] sm:h-full sm:bg-linear-to-r sm:from-[#08243B]/95 sm:via-[#08243B]/80 sm:to-[#08243B]/45" />

        <div className="relative z-10 px-4 pb-4 pt-32 sm:p-8 lg:p-10 text-white grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-end">
          <div className="contents sm:block lg:col-span-8 sm:space-y-4">
            <div className="hidden sm:flex sm:flex-row sm:flex-wrap sm:items-center gap-1 sm:gap-2 text-xs text-[#70E9CE] font-medium">
              <span className="hidden sm:inline">Y &amp; B TECHNOLOGY</span>
              <span className="hidden sm:inline" aria-hidden="true">·</span>
              <span>
                {language === 'fil'
                  ? 'Bukas sa Publiko · Walang Login'
                  : 'Open Public Intelligence · Asia/Manila (PHT)'}
              </span>
              {bundle && (
                <>
                  <span className="hidden sm:inline" aria-hidden="true">·</span>
                  <span className="font-mono-tabular text-slate-200">
                    {bundle.station.name} ({bundle.station.lat.toFixed(3)}°N,{' '}
                    {bundle.station.lon.toFixed(3)}°E)
                  </span>
                </>
              )}
            </div>

            <div className="sr-only sm:not-sr-only sm:space-y-2">
              <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
                BATANES SKYGUARD AI
              </h1>
              <p className="text-sm sm:text-base text-slate-200 max-w-2xl leading-relaxed">
                {language === 'fil'
                  ? 'AI-Powered na Panahon, Paglipad, at Gabay sa Paglalakbay para sa Batanes, Pilipinas'
                  : 'AI-Powered Weather and Travel Intelligence for Batanes, Philippines'}
              </p>
            </div>

            {/* 4 Primary Public Action Buttons */}
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 sm:gap-2.5 max-sm:order-last max-sm:border-t max-sm:border-white/15 max-sm:pt-4 max-sm:[&>button]:bg-[#163952]! max-sm:[&>button]:text-white! max-sm:[&>button]:border-0 max-sm:[&_svg]:text-[#70E9CE] max-sm:[&>button]:text-xs max-sm:[&>button]:transition-none max-sm:[&>button]:active:bg-[#006E70] max-sm:[&>button]:px-2 max-sm:[&>button]:justify-center max-sm:[&>button]:gap-1 max-sm:[&>button]:min-h-12 max-sm:[&_svg]:shrink-0 pt-1">
              <button aria-label="Check Flight Weather"
                type="button"
                onClick={() => onNavigateTab('flights')}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold rounded-lg bg-[#0F4C81] hover:bg-[#1460a3] text-white border border-white/15 transition-colors cursor-pointer"
              >
                <Plane className="w-4 h-4" />
                <span className="sm:hidden">Flights</span><span className="hidden sm:inline">Check Flight Weather</span>
              </button>
              <button aria-label="Explore Weather Map"
                type="button"
                onClick={() => onNavigateTab('map')}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold rounded-lg bg-[#006E70] hover:bg-[#008688] text-white border border-white/15 transition-colors cursor-pointer"
              >
                <Map className="w-4 h-4" />
                <span className="sm:hidden">Weather map</span><span className="hidden sm:inline">Explore Weather Map</span>
              </button>
              <button aria-label="Plan My Trip"
                type="button"
                onClick={() => onNavigateTab('trips')}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold rounded-lg bg-[#FFD177] hover:bg-[#f7c35c] text-[#08243B] transition-colors cursor-pointer"
              >
                <span className="sm:hidden">Plan trip</span><span className="hidden sm:inline">Plan My Trip</span>
                <ArrowRight className="w-4 h-4 max-sm:order-first" />
              </button>
              <button aria-label="Generate AI Briefing"
                type="button"
                onClick={() => onNavigateTab('ai')}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold rounded-lg bg-white/12 hover:bg-white/22 text-white border border-white/25 transition-colors cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-[#70E9CE]" />
                <span className="sm:hidden">AI briefing</span><span className="hidden sm:inline">Generate AI Briefing</span>
              </button>
            </div>
          </div>

          {/* Live Featured Station Snapshot Card */}
          <div className="lg:col-span-4 min-w-0 sm:rounded-xl sm:bg-[#08243B]/80 sm:backdrop-blur-sm sm:border sm:border-white/15 sm:p-5 space-y-3">
            <div className="sm:hidden">
              <label className="block text-[11px] font-semibold uppercase tracking-widest text-[#70E9CE]" htmlFor="mobile-station">
                {language === 'fil' ? 'Istasyon' : 'Weather station'}
              </label>
              <select id="mobile-station" value={selectedStation}
                onChange={event => onSelectStation(event.target.value as StationId)}
                className="min-h-11 w-full min-w-0 rounded-md bg-[#08243B] text-base font-semibold text-white">
                {BATANES_STATIONS.map(st => <option key={st.id} value={st.id}>{st.name}</option>)}
              </select>
            </div>
            {bundle ? (
              <>
                <div className="hidden sm:flex flex-wrap gap-1 items-center justify-between text-xs text-slate-300">
                  <span className="font-semibold text-white">{bundle.station.name}</span>
                  <AdvisoryLabel band={bundle.risk.overallBand} className="text-xs" />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-4xl font-semibold tracking-tight tabular-nums text-white">
                    {bundle.current.temperatureC !== null
                      ? `${bundle.current.temperatureC.toFixed(1)}°C`
                      : 'N/A'}
                  </span>
                  <div className="flex-1 min-w-28 text-right text-xs max-sm:[&_.font-mono-tabular]:font-sans">
                    <div className="font-semibold text-[#70E9CE] max-sm:text-sm">
                      {bundle.current.conditionLabel}
                    </div>
                    <div className="text-slate-300 font-mono-tabular">
                      Feels {fmtNum(bundle.current.apparentTemperatureC, 1, '°C')} · RH{' '}
                      {fmtNum(bundle.current.relativeHumidityPct, 0, '%')}
                    </div>
                  </div>
                </div>
                <div className="pt-2 border-t border-white/15 flex flex-wrap gap-1 items-center justify-between text-[11px] font-mono-tabular text-slate-300">
                  <span>Wind {fmtWind(bundle.current.windSpeedKt, bundle.current.windSpeedKmh, windUnit)}</span>
                  <span className="sm:hidden"><AdvisoryLabel band={bundle.risk.overallBand} className="text-xs text-white!" /></span>
                  <span className="max-sm:w-full max-sm:font-sans max-sm:mt-1">Updated {bundle.current.observedAtManila}</span>
                </div>
              </>
            ) : (
              <div className="text-xs text-slate-300 py-4">
                {error ? 'Weather unavailable. Please refresh.' : 'Loading station weather…'}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Station Switcher & Quick Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 sm:pb-4 sm:border-b border-slate-200 dark:border-slate-800">
        <div
          className="hidden sm:flex flex-wrap items-center gap-1 p-1 bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800"
          role="tablist"
          aria-label="Select Batanes Weather Station"
        >
          {BATANES_STATIONS.map((st) => {
            const active = st.id === selectedStation;
            return (
              <button
                key={st.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSelectStation(st.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#0F4C81] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {st.municipality}
                <span className="ml-1.5 font-mono-tabular text-[11px] opacity-80">{st.code}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 max-sm:w-full max-sm:[&>button]:min-h-11 max-sm:[&>button]:px-2 max-sm:[&>button]:grow max-sm:[&>button]:justify-center">
          <button
            type="button"
            onClick={onToggleWindUnit}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            Wind<span className="hidden sm:inline"> Unit</span>: <span className="font-mono-tabular font-semibold">{windUnit === 'kt' ? 'Knots (kt)' : 'km/h'}</span>
          </button>
          <button
            type="button"
            disabled={downloadingReport}
            onClick={() => void handleQuickReport('pdf')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-[#0F4C81] dark:text-[#70E9CE] hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span><span className="hidden sm:inline">Weather </span>PDF</span>
          </button>
          <button
            type="button"
            disabled={downloadingReport}
            onClick={() => void handleQuickReport('csv')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
          >
            <span>CSV</span>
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

      {/* 4-Column Full-Width Telemetry Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 max-sm:[&>div]:p-3 max-sm:[&_.text-2xl]:text-lg max-sm:[&_.font-mono-tabular]:font-sans max-sm:[&>div]:break-words">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-1.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Wind Speed &amp; Gusts</div>
          <div className="text-2xl font-bold font-mono-tabular text-[#08243B] dark:text-white">
            {bundle
              ? fmtWind(bundle.current.windSpeedKt, bundle.current.windSpeedKmh, windUnit)
              : '—'}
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
            Rain, Visibility &amp; Clouds
          </div>
          <div className="text-2xl font-bold font-mono-tabular text-[#08243B] dark:text-white">
            {bundle && bundle.current.visibilityM !== null
              ? `${(bundle.current.visibilityM / 1000).toFixed(1)} km`
              : bundle
                ? 'Unavailable'
                : '—'}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
            {bundle
              ? `Clouds ${fmtNum(bundle.current.cloudCoverPct, 0, '%')} · Rain ${fmtNum(
                  bundle.current.precipitationMm,
                  1,
                  ' mm/h'
                )} (${fmtNum(bundle.current.precipitationProbabilityPct, 0, '%')})`
              : 'Loading...'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-1.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Pressure, Dew Point &amp; Daylight
          </div>
          <div className="text-2xl font-bold font-mono-tabular text-[#08243B] dark:text-white">
            {bundle ? fmtNum(bundle.current.surfacePressureHpa, 1, ' hPa') : '—'}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
            {bundle
              ? `DP ${fmtNum(bundle.current.dewPointC, 1, '°C')} · Sun ${
                  bundle.current.sunriseManila?.replace(' PHT', '') ?? '—'
                }–${bundle.current.sunsetManila ?? '—'}`
              : 'Loading...'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-1.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Luzon Strait Sea &amp; Storm Risk
          </div>
          <div className="text-2xl font-bold font-mono-tabular text-[#08243B] dark:text-white">
            {bundle && bundle.maritime.waveHeightM !== null
              ? `${bundle.maritime.waveHeightM.toFixed(2)} m`
              : bundle
                ? 'Unavailable'
                : '—'}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {bundle
              ? `Douglas ${bundle.maritime.douglasScale ?? '—'} (${bundle.maritime.douglasLabel}) · T-Storm: ${bundle.current.thunderstormRisk}`
              : 'Loading...'}
          </div>
        </div>
      </section>

      {/* Meteorological Severity, Data Distinction & Runway / Maritime Split */}
      {bundle && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Condition Drivers & Model vs Observation Distinction */}
          <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>Meteorological Condition Band</span>
                <span className="font-mono-tabular">Severity {bundle.risk.severityIndex}/100</span>
              </div>
              <div className="flex items-baseline justify-between gap-4">
                <AdvisoryLabel band={bundle.risk.overallBand} className="text-xl font-bold" />
                <button
                  type="button"
                  onClick={() => onNavigateTab('alerts')}
                  className="text-xs font-semibold text-[#0F4C81] dark:text-[#70E9CE] hover:underline cursor-pointer"
                >
                  Open Weather Alerts →
                </button>
              </div>
              <ul className="space-y-1.5 text-sm text-slate-700 dark:text-slate-300 pt-1">
                {safeDrivers.map((driver) => (
                  <li key={driver} className="leading-snug">
                    • {driver}
                  </li>
                ))}
              </ul>
            </div>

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
                      className="h-full bg-[#006E70] dark:bg-[#70E9CE] transition-all duration-300"
                      style={{ width: `${Math.max(3, factor.value)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
              <div>
                <span className="font-semibold text-[#08243B] dark:text-slate-200">
                  Observation vs Model Distinction:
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
          </div>

          {/* Runway Wind Analysis & Coastal Marine Preview */}
          <div className="lg:col-span-7 flex flex-col gap-6">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col justify-between gap-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-[#08243B] dark:text-white">
                    {bundle.runwayWind
                      ? `Runway ${bundle.runwayWind.runwayLabel} Wind Component Analysis`
                      : 'Coastal Surface Wind Vector'}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Trigonometric wind decomposition referenced to station orientation
                  </p>
                </div>
                <Wind className="w-4 h-4 text-[#006E70] dark:text-[#70E9CE] shrink-0" />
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
                      <span className="font-mono-tabular font-semibold text-[#08243B] dark:text-white">
                        {bundle.runwayWind.bestRunwayEnd}
                      </span>
                    </div>
                    <div className="py-2 flex justify-between">
                      <span className="text-slate-600 dark:text-slate-400">Headwind Component</span>
                      <span className="font-mono-tabular font-medium text-[#08243B] dark:text-white">
                        {fmtWind(bundle.runwayWind.headwindKt, null, windUnit)}
                      </span>
                    </div>
                    <div className="py-2 flex justify-between">
                      <span className="text-slate-600 dark:text-slate-400">Sustained Crosswind</span>
                      <span className="font-mono-tabular font-semibold text-[#08243B] dark:text-white">
                        {fmtWind(bundle.runwayWind.crosswindKt, null, windUnit)} (
                        {bundle.runwayWind.crosswindSide})
                      </span>
                    </div>
                    <div className="py-2 flex justify-between">
                      <span className="text-slate-600 dark:text-slate-400">Peak Gust Crosswind</span>
                      <span className="font-mono-tabular font-medium text-[#08243B] dark:text-white">
                        {fmtWind(bundle.runwayWind.crosswindGustKt, null, windUnit)}
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-4 py-2 text-sm">
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">Sustained Wind</div>
                    <div className="text-xl font-bold font-mono-tabular text-[#08243B] dark:text-white">
                      {fmtWind(bundle.current.windSpeedKt, bundle.current.windSpeedKmh, windUnit)} (
                      {bundle.current.windCardinal})
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">Peak Gusts</div>
                    <div className="text-xl font-bold font-mono-tabular text-[#08243B] dark:text-white">
                      {fmtWind(bundle.current.windGustsKt, bundle.current.windGustsKmh, windUnit)}
                    </div>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
                <span className="text-slate-500 dark:text-slate-400">
                  Elevation {bundle.station.elevationM} m AMSL
                </span>
                <button
                  type="button"
                  onClick={() => onNavigateTab('flights')}
                  className="font-semibold text-[#0F4C81] dark:text-[#70E9CE] hover:underline cursor-pointer"
                >
                  Compare Manila / Clark vs Basco Flight Weather →
                </button>
              </div>
            </div>

            {/* Maritime Crossing Preview Card */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden grid grid-cols-1 sm:grid-cols-12">
              <div className="sm:col-span-5 relative min-h-[160px] bg-[#08243B]">
                {!secondaryImgError ? (
                  <img
                    src={LIGHTHOUSE_IMAGE}
                    alt="Basco Lighthouse overlooking Bashi Channel in Batanes"
                    referrerPolicy="no-referrer"
                    onError={() => setSecondaryImgError(true)}
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                ) : (
                  <div className="absolute inset-0 flex items-center justify-center bg-[#08243B]">
                    <Waves className="w-8 h-8 text-[#70E9CE]" />
                  </div>
                )}
              </div>
              <div className="sm:col-span-7 p-5 flex flex-col justify-between gap-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span>Batan–Sabtang–Itbayat Sea Channel</span>
                    <AdvisoryLabel band={bundle.maritime.crossingAdvisory} />
                  </div>
                  <h2 className="text-base font-semibold text-[#08243B] dark:text-white">
                    Marine &amp; Inter-Island Sea State
                  </h2>
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {bundle.maritime.crossingSummary}
                  </p>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
                  <span className="font-mono-tabular text-slate-700 dark:text-slate-300">
                    Wave {fmtNum(bundle.maritime.waveHeightM, 2, ' m')} · Swell{' '}
                    {fmtNum(bundle.maritime.swellHeightM, 2, ' m')}
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigateTab('marine')}
                    className="font-semibold text-[#006E70] dark:text-[#70E9CE] hover:underline cursor-pointer"
                  >
                    Full Marine Weather →
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Province-Wide 6-Station Live Matrix */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[#08243B] dark:text-white">
              Batanes Province Live Station Network (6 Municipalities)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Select any station to update telemetry, runway calculations, forecasts, and AI briefings
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('forecasts')}
            className="text-xs font-semibold text-[#0F4C81] dark:text-[#70E9CE] hover:underline whitespace-nowrap cursor-pointer"
          >
            Open Today, 3-Day &amp; 7-Day Forecasts →
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 bg-[#F0F5F6] dark:bg-slate-950/60">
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
              {safeSummaries.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-xs text-slate-500">
                    Loading live telemetry across all 6 Batanes stations...
                  </td>
                </tr>
              ) : (
                safeSummaries.map((row) => {
                  const isSelected = row.station.id === selectedStation;
                  return (
                    <tr
                      key={row.station.id}
                      onClick={() => onSelectStation(row.station.id)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-[#0F4C81]/8 dark:bg-slate-800/80'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="py-3 px-6">
                        <div className="font-medium text-[#08243B] dark:text-white">
                          {row.station.name}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {row.station.municipality} · {row.station.code}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-700 dark:text-slate-300">
                        {row.conditionLabel}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular text-[#08243B] dark:text-white">
                        {fmtNum(row.temperatureC, 1, '°C')}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular text-[#08243B] dark:text-white">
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
