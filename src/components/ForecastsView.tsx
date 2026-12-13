import { useEffect, useMemo, useState } from 'react';
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  ForecastRevisionRecord,
  StationId,
  StationWeatherBundle,
} from '../shared/types.ts';
import { BATANES_STATIONS, knotsToKmh } from '../shared/weatherMath.ts';
import { skyguardApi } from '../lib/api.ts';
import { AdvisoryLabel } from './AdvisoryBadge.tsx';

interface ForecastsViewProps {
  bundle: StationWeatherBundle | null;
  selectedStation: StationId;
  onSelectStation: (id: StationId) => void;
  windUnit: 'kt' | 'kmh';
}

type HorizonTab = 'hourly' | 'three_day' | 'seven_day' | 'revisions';

function fmt(val: number | null | undefined, dec = 1, suffix = ''): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return `${val.toFixed(dec)}${suffix}`;
}

export function ForecastsView({
  bundle,
  selectedStation,
  onSelectStation,
  windUnit,
}: ForecastsViewProps) {
  const [horizon, setHorizon] = useState<HorizonTab>('hourly');
  const [hourlyRange, setHourlyRange] = useState<24 | 48>(24);
  const [revisions, setRevisions] = useState<ForecastRevisionRecord[]>([]);
  const [revLoading, setRevLoading] = useState(false);

  useEffect(() => {
    setRevLoading(true);
    void skyguardApi
      .getWeatherRevisions(selectedStation)
      .then((res) => setRevisions(res.revisions))
      .catch(() => setRevisions([]))
      .finally(() => setRevLoading(false));
  }, [selectedStation, bundle?.fetchedAtIso]);

  const windUnitLabel = windUnit === 'kt' ? 'kt' : 'km/h';

  const hourlySlice = useMemo(() => {
    if (!bundle) return [];
    return bundle.hourly48h.slice(0, hourlyRange).map((hr) => ({
      ...hr,
      windPlot: windUnit === 'kt' ? hr.windSpeedKt : hr.windSpeedKmh,
      gustPlot: windUnit === 'kt' ? hr.windGustsKt : hr.windGustsKmh,
      crosswindPlot:
        windUnit === 'kt' ? hr.crosswindKt : knotsToKmh(hr.crosswindKt),
    }));
  }, [bundle, hourlyRange, windUnit]);

  const threeDaySlice = useMemo(() => {
    if (!bundle) return [];
    return bundle.daily7d.slice(0, 3);
  }, [bundle]);

  const sevenDaySlice = useMemo(() => {
    if (!bundle) return [];
    return bundle.daily7d.map((d) => ({
      ...d,
      windMaxPlot: windUnit === 'kt' ? d.windSpeedMaxKt : d.windSpeedMaxKmh,
      gustMaxPlot: windUnit === 'kt' ? d.windGustsMaxKt : d.windGustsMaxKmh,
    }));
  }, [bundle, windUnit]);

  const fmtW = (kt: number | null, kmh: number | null): string => {
    const v = windUnit === 'kt' ? kt : kmh ?? knotsToKmh(kt);
    return fmt(v, 1);
  };

  return (
    <div className="space-y-6">
      {/* Header & Horizon Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Meteorological Forecasts (Asia/Manila PHT)
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Live Open-Meteo numerical model &amp; marine wave forecasts for{' '}
            {bundle ? bundle.station.name : 'Batanes Province'} · Missing values reported honestly
            as unavailable
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Select Batanes forecast station"
            value={selectedStation}
            onChange={(e) => onSelectStation(e.target.value as StationId)}
            className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
          >
            {BATANES_STATIONS.map((st) => (
              <option key={st.id} value={st.id}>
                {st.name}
              </option>
            ))}
          </select>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800">
            {(
              [
                { id: 'hourly', label: 'Today / Hourly' },
                { id: 'three_day', label: '3-Day Outlook' },
                { id: 'seven_day', label: '7-Day Forecast' },
                { id: 'revisions', label: `Revisions (${revisions.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setHorizon(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  horizon === tab.id
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {!bundle ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center text-sm text-slate-500">
          Fetching live hourly, 3-day, and 7-day forecast datasets...
        </div>
      ) : horizon === 'hourly' ? (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Showing next {hourlyRange} hours in Philippine Standard Time · Reference line at{' '}
              {windUnit === 'kt' ? '20 kt' : '37 km/h'} wind watch threshold
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setHourlyRange(24)}
                className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                  hourlyRange === 24
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Next 24h
              </button>
              <button
                type="button"
                onClick={() => setHourlyRange(48)}
                className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                  hourlyRange === 48
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Next 48h
              </button>
            </div>
          </div>

          {/* Charts Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-1">
                Wind Speed, Gusts &amp; Crosswind ({windUnitLabel})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                Sustained wind (cobalt), peak gusts (amber), and runway crosswind (slate)
              </p>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={hourlySlice}>
                    <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                    <XAxis
                      dataKey="manilaLabel"
                      tick={{ fontSize: 11 }}
                      interval={hourlyRange === 24 ? 2 : 5}
                    />
                    <YAxis tick={{ fontSize: 11 }} unit={` ${windUnitLabel}`} />
                    <Tooltip
                      contentStyle={{
                        fontSize: '12px',
                        borderRadius: '8px',
                        border: '1px solid #cbd5e1',
                      }}
                    />
                    <ReferenceLine
                      y={windUnit === 'kt' ? 20 : 37}
                      stroke="#b45309"
                      strokeDasharray="4 4"
                    />
                    <Line
                      type="monotone"
                      dataKey="gustPlot"
                      name={`Gusts (${windUnitLabel})`}
                      stroke="#d97706"
                      strokeWidth={2}
                      dot={false}
                      connectNulls={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="windPlot"
                      name={`Wind (${windUnitLabel})`}
                      stroke="#0f4c81"
                      strokeWidth={2}
                      dot={false}
                      connectNulls={false}
                    />
                    {bundle.runwayWind && (
                      <Line
                        type="monotone"
                        dataKey="crosswindPlot"
                        name={`Crosswind (${windUnitLabel})`}
                        stroke="#64748b"
                        strokeDasharray="3 3"
                        strokeWidth={1.5}
                        dot={false}
                        connectNulls={false}
                      />
                    )}
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-1">
                Precipitation Volume (mm) &amp; Temperature (°C)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                Hourly rainfall accumulation bars overlaid with temperature curve
              </p>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={hourlySlice}>
                    <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                    <XAxis
                      dataKey="manilaLabel"
                      tick={{ fontSize: 11 }}
                      interval={hourlyRange === 24 ? 2 : 5}
                    />
                    <YAxis yAxisId="left" tick={{ fontSize: 11 }} unit="°C" />
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      tick={{ fontSize: 11 }}
                      unit=" mm"
                    />
                    <Tooltip
                      contentStyle={{
                        fontSize: '12px',
                        borderRadius: '8px',
                        border: '1px solid #cbd5e1',
                      }}
                    />
                    <Bar
                      yAxisId="right"
                      dataKey="precipitationMm"
                      name="Rain (mm)"
                      fill="#0284c7"
                      fillOpacity={0.45}
                    />
                    <Area
                      yAxisId="left"
                      type="monotone"
                      dataKey="temperatureC"
                      name="Temp (°C)"
                      stroke="#0f4c81"
                      fill="#0f4c81"
                      fillOpacity={0.08}
                      strokeWidth={2}
                      connectNulls={false}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Hourly Tabular Schedule */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold text-slate-900 dark:text-white">
              Hourly Telemetry Log ({hourlySlice.length} hours · Asia/Manila)
            </div>
            <div className="overflow-x-auto max-h-[460px]">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">PHT Time</th>
                    <th className="py-2.5 px-3 font-medium">Condition</th>
                    <th className="py-2.5 px-3 font-medium text-right">Temp</th>
                    <th className="py-2.5 px-3 font-medium text-right">
                      Wind / Gust ({windUnitLabel})
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right">X-Wind</th>
                    <th className="py-2.5 px-3 font-medium text-right">Rain / Prob</th>
                    <th className="py-2.5 px-3 font-medium text-right">Vis / Cloud</th>
                    <th className="py-2.5 px-3 font-medium text-right">Wave</th>
                    <th className="py-2.5 px-4 font-medium text-right">Band</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {hourlySlice.map((hr) => (
                    <tr key={hr.timeIso} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-4 font-mono-tabular whitespace-nowrap text-slate-900 dark:text-white">
                        {hr.manilaDateKey.slice(5)} · {hr.manilaLabel}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">
                        {hr.conditionLabel}
                        {hr.thunderstormRisk !== 'NONE' && (
                          <span className="ml-1.5 text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                            ({hr.thunderstormRisk} T-STORM)
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular">
                        {fmt(hr.temperatureC, 1, '°C')}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular">
                        {fmtW(hr.windSpeedKt, hr.windSpeedKmh)} /{' '}
                        {fmtW(hr.windGustsKt, hr.windGustsKmh)} {hr.windCardinal}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular">
                        {hr.crosswindPlot !== null ? `${hr.crosswindPlot.toFixed(1)} ${windUnitLabel}` : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular">
                        {fmt(hr.precipitationMm, 1, ' mm')} ({fmt(hr.precipitationProbabilityPct, 0, '%')})
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular">
                        {hr.visibilityM !== null ? `${(hr.visibilityM / 1000).toFixed(1)} km` : '—'}{' '}
                        · {fmt(hr.cloudCoverPct, 0, '%')}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular">
                        {hr.waveHeightM !== null ? `${hr.waveHeightM.toFixed(2)} m` : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <AdvisoryLabel band={hr.advisoryBand} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : horizon === 'three_day' ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {threeDaySlice.map((day, index) => (
              <article
                key={day.dateKey}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {index === 0 ? 'Today' : index === 1 ? 'Tomorrow' : 'Day 3'} ·{' '}
                      {day.weekdayShort}
                    </div>
                    <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                      {day.manilaDateLabel}
                    </h2>
                  </div>
                  <AdvisoryLabel band={day.advisoryBand} className="text-xs" />
                </div>

                <div className="flex items-baseline justify-between pt-2 border-t border-slate-200 dark:border-slate-800">
                  <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
                    {day.conditionLabel}
                  </span>
                  <span className="font-mono-tabular text-base font-bold text-slate-900 dark:text-white">
                    {fmt(day.tempMaxC, 0, '°')} / {fmt(day.tempMinC, 0, '°C')}
                  </span>
                </div>

                <dl className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                  <div className="py-2 flex justify-between">
                    <dt className="text-slate-500 dark:text-slate-400">Peak Wind / Gust</dt>
                    <dd className="font-mono-tabular font-medium text-slate-900 dark:text-white">
                      {fmtW(day.windSpeedMaxKt, day.windSpeedMaxKmh)} /{' '}
                      {fmtW(day.windGustsMaxKt, day.windGustsMaxKmh)} {windUnitLabel}{' '}
                      {day.windCardinal}
                    </dd>
                  </div>
                  <div className="py-2 flex justify-between">
                    <dt className="text-slate-500 dark:text-slate-400">Total Rainfall</dt>
                    <dd className="font-mono-tabular font-medium text-slate-900 dark:text-white">
                      {fmt(day.precipitationSumMm, 1, ' mm')} (
                      {fmt(day.precipitationProbabilityMaxPct, 0, '%')})
                    </dd>
                  </div>
                  <div className="py-2 flex justify-between">
                    <dt className="text-slate-500 dark:text-slate-400">Max Wave Height</dt>
                    <dd className="font-mono-tabular font-medium text-slate-900 dark:text-white">
                      {day.waveHeightMaxM !== null ? `${day.waveHeightMaxM.toFixed(2)} m` : '—'}
                    </dd>
                  </div>
                  <div className="py-2 flex justify-between">
                    <dt className="text-slate-500 dark:text-slate-400">Sunrise / Sunset</dt>
                    <dd className="font-mono-tabular text-slate-700 dark:text-slate-300">
                      {day.sunriseManila?.replace(' PHT', '') ?? '—'} – {day.sunsetManila ?? '—'}
                    </dd>
                  </div>
                  <div className="py-2 flex justify-between">
                    <dt className="text-slate-500 dark:text-slate-400">Max UV Index</dt>
                    <dd className="font-mono-tabular text-slate-700 dark:text-slate-300">
                      {fmt(day.uvIndexMax, 1)}
                    </dd>
                  </div>
                </dl>
              </article>
            ))}
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400">
            {bundle.risk.aviationComplianceNotice}
          </p>
        </div>
      ) : horizon === 'seven_day' ? (
        <div className="space-y-6">
          {/* 7-Day Trend Chart */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-1">
              7-Day Wind Gust ({windUnitLabel}) &amp; Daily Rainfall (mm) Outlook
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              Tracks multi-day synoptic surges across {bundle.station.municipality}
            </p>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={sevenDaySlice}>
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                  <XAxis dataKey="manilaDateLabel" tick={{ fontSize: 11 }} />
                  <YAxis yAxisId="left" tick={{ fontSize: 11 }} unit={` ${windUnitLabel}`} />
                  <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11 }} unit=" mm" />
                  <Tooltip
                    contentStyle={{
                      fontSize: '12px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                    }}
                  />
                  <Bar
                    yAxisId="right"
                    dataKey="precipitationSumMm"
                    name="Rain Sum (mm)"
                    fill="#0284c7"
                    fillOpacity={0.45}
                  />
                  <Line
                    yAxisId="left"
                    type="monotone"
                    dataKey="gustMaxPlot"
                    name={`Max Gust (${windUnitLabel})`}
                    stroke="#d97706"
                    strokeWidth={2}
                    connectNulls={false}
                  />
                  <Line
                    yAxisId="left"
                    type="monotone"
                    dataKey="windMaxPlot"
                    name={`Max Sustained (${windUnitLabel})`}
                    stroke="#0f4c81"
                    strokeWidth={2}
                    connectNulls={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* 7-Day Forecast Table */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-5 font-medium">Date (PHT)</th>
                    <th className="py-3 px-4 font-medium">Condition</th>
                    <th className="py-3 px-4 font-medium text-right">High / Low</th>
                    <th className="py-3 px-4 font-medium text-right">
                      Max Wind / Gust ({windUnitLabel})
                    </th>
                    <th className="py-3 px-4 font-medium text-right">Rain Total</th>
                    <th className="py-3 px-4 font-medium text-right">Max Wave</th>
                    <th className="py-3 px-5 font-medium text-right">Advisory</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                  {sevenDaySlice.map((day) => (
                    <tr key={day.dateKey} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-5 font-medium text-slate-900 dark:text-white whitespace-nowrap">
                        {day.weekdayShort}, {day.manilaDateLabel}
                      </td>
                      <td className="py-3 px-4 text-slate-700 dark:text-slate-300">
                        {day.conditionLabel}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular text-slate-900 dark:text-white">
                        {fmt(day.tempMaxC, 1, '°')} / {fmt(day.tempMinC, 1, '°C')}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular">
                        {fmtW(day.windSpeedMaxKt, day.windSpeedMaxKmh)} /{' '}
                        {fmtW(day.windGustsMaxKt, day.windGustsMaxKmh)} {day.windCardinal}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular">
                        {fmt(day.precipitationSumMm, 1, ' mm')} (
                        {fmt(day.precipitationProbabilityMaxPct, 0, '%')})
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular">
                        {day.waveHeightMaxM !== null ? `${day.waveHeightMaxM.toFixed(2)} m` : '—'}
                      </td>
                      <td className="py-3 px-5 text-right">
                        <AdvisoryLabel band={day.advisoryBand} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        /* Forecast Revision History Tab */
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Forecast Revision &amp; Change Detection History ({bundle.station.name})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Automatically recorded snapshots used to detect shifts in wind, gusts, pressure, and
                rainfall
              </p>
            </div>
            {bundle.revisionDelta && (
              <span className="text-xs font-mono-tabular text-slate-600 dark:text-slate-300">
                Latest Delta: {bundle.revisionDelta.summary}
              </span>
            )}
          </div>

          {revLoading ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Loading stored forecast revisions...
            </div>
          ) : revisions.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No forecast revisions stored for this station yet. Refresh telemetry to record a
              baseline snapshot.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-500">
                    <th className="py-2.5 px-5 font-medium">Recorded (PHT)</th>
                    <th className="py-2.5 px-4 font-medium text-right">Temp</th>
                    <th className="py-2.5 px-4 font-medium text-right">Wind / Gust</th>
                    <th className="py-2.5 px-4 font-medium text-right">Pressure</th>
                    <th className="py-2.5 px-4 font-medium text-right">Rainfall</th>
                    <th className="py-2.5 px-5 font-medium text-right">Advisory Band</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {revisions.map((rev) => (
                    <tr key={rev.id}>
                      <td className="py-2.5 px-5 font-mono-tabular text-slate-900 dark:text-white">
                        {rev.recordedAtManila}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-tabular">
                        {fmt(rev.temperatureC, 1, '°C')}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-tabular">
                        {fmtW(rev.windSpeedKt, null)} / {fmtW(rev.windGustsKt, null)}{' '}
                        {windUnitLabel}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-tabular">
                        {fmt(rev.surfacePressureHpa, 1, ' hPa')}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-tabular">
                        {fmt(rev.precipitationMm, 1, ' mm/h')}
                      </td>
                      <td className="py-2.5 px-5 text-right">
                        <AdvisoryLabel band={rev.advisoryBand} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
