import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Download, Printer, Sparkles } from 'lucide-react';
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
  AIAnalysisRecord,
  ForecastRevisionRecord,
  HourlyForecastPoint,
  StationId,
  StationWeatherBundle,
} from '../shared/types.ts';
import { BATANES_STATIONS, knotsToKmh } from '../shared/weatherMath.ts';
import { skyguardApi } from '../lib/api.ts';
import { downloadReportCsv, downloadReportPdf, printCurrentView } from '../lib/reportExport.ts';
import { AdvisoryLabel } from './AdvisoryBadge.tsx';

interface ForecastsViewProps {
  bundle: StationWeatherBundle | null;
  selectedStation: StationId;
  onSelectStation: (id: StationId) => void;
  windUnit: 'kt' | 'kmh';
  language: 'en' | 'fil';
}

type HorizonTab = 'today' | 'three_day' | 'seven_day' | 'revisions';

function fmt(val: number | null | undefined, dec = 1, suffix = ''): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return `${val.toFixed(dec)}${suffix}`;
}

function summarizeDayPart(hours: HourlyForecastPoint[], startHour: number, endHour: number) {
  const slice = hours.filter((h) => h.hourManila >= startHour && h.hourManila <= endHour);
  if (slice.length === 0) return null;
  const temps = slice.map((s) => s.temperatureC).filter((v): v is number => v !== null);
  const winds = slice.map((s) => s.windSpeedKt).filter((v): v is number => v !== null);
  const gusts = slice.map((s) => s.windGustsKt).filter((v): v is number => v !== null);
  const rainSum = slice.reduce((acc, s) => acc + (s.precipitationMm ?? 0), 0);
  const maxRainProb = Math.max(...slice.map((s) => s.precipitationProbabilityPct ?? 0));
  return {
    condition: slice[Math.floor(slice.length / 2)].conditionLabel,
    avgTemp: temps.length ? temps.reduce((a, b) => a + b, 0) / temps.length : null,
    maxWindKt: winds.length ? Math.max(...winds) : null,
    maxGustKt: gusts.length ? Math.max(...gusts) : null,
    rainSum,
    maxRainProb,
  };
}

export function ForecastsView({
  bundle,
  selectedStation,
  onSelectStation,
  windUnit,
  language,
}: ForecastsViewProps) {
  const [horizon, setHorizon] = useState<HorizonTab>('today');
  const [hourlyRange, setHourlyRange] = useState<24 | 48>(24);
  const [expandedDateKey, setExpandedDateKey] = useState<string | null>(null);
  const [revisions, setRevisions] = useState<ForecastRevisionRecord[]>([]);
  const [revLoading, setRevLoading] = useState(false);

  // Public AI Summaries for 3-Day (AI-03) and 7-Day (AI-04)
  const [aiThreeDay, setAiThreeDay] = useState<AIAnalysisRecord | null>(null);
  const [aiSevenDay, setAiSevenDay] = useState<AIAnalysisRecord | null>(null);
  const [aiLoading, setAiLoading] = useState<null | 'three_day' | 'seven_day'>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    setRevLoading(true);
    setAiThreeDay(null);
    setAiSevenDay(null);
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
      crosswindPlot: windUnit === 'kt' ? hr.crosswindKt : knotsToKmh(hr.crosswindKt),
    }));
  }, [bundle, hourlyRange, windUnit]);

  const todayDateKey = bundle?.daily7d[0]?.dateKey ?? '';
  const todayHours = useMemo(
    () => (bundle ? bundle.hourly48h.filter((h) => h.manilaDateKey === todayDateKey) : []),
    [bundle, todayDateKey]
  );

  const todayPeriods = useMemo(
    () => [
      { label: 'Morning (06:00–11:00)', data: summarizeDayPart(todayHours, 6, 11) },
      { label: 'Afternoon (12:00–17:00)', data: summarizeDayPart(todayHours, 12, 17) },
      { label: 'Evening (18:00–23:00)', data: summarizeDayPart(todayHours, 18, 23) },
    ],
    [todayHours]
  );

  const threeDaySlice = useMemo(() => (bundle ? bundle.daily7d.slice(0, 3) : []), [bundle]);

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

  const generateAiHorizon = async (target: 'three_day' | 'seven_day') => {
    setAiLoading(target);
    setAiError(null);
    try {
      const record = await skyguardApi.runAIAnalysis({
        capabilityId: target === 'three_day' ? 'three_day_analysis' : 'seven_day_analysis',
        stationId: selectedStation,
        language,
      });
      if (target === 'three_day') setAiThreeDay(record);
      else setAiSevenDay(record);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to generate AI forecast summary.');
    } finally {
      setAiLoading(null);
    }
  };

  const handleDownloadForecast = async (format: 'pdf' | 'csv') => {
    setExporting(true);
    try {
      const reportType =
        horizon === 'today'
          ? 'hourly_weather'
          : horizon === 'three_day'
            ? 'three_day_forecast'
            : 'seven_day_forecast';
      const report = await skyguardApi.generatePublicReport({
        reportType,
        stationId: selectedStation,
      });
      if (format === 'pdf') downloadReportPdf(report);
      else downloadReportCsv(report);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Horizon Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-bold text-[#08243B] dark:text-white">
            Public Weather Forecasts (Asia/Manila PHT)
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Today, 3-Day, and 7-Day Open-Meteo numerical &amp; marine wave forecasts for{' '}
            {bundle ? bundle.station.name : 'Batanes Province'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Select Batanes forecast station"
            value={selectedStation}
            onChange={(e) => onSelectStation(e.target.value as StationId)}
            className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-[#08243B] dark:text-white"
          >
            {BATANES_STATIONS.map((st) => (
              <option key={st.id} value={st.id}>
                {st.name}
              </option>
            ))}
          </select>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800">
            {(
              [
                { id: 'today', label: 'TODAY' },
                { id: 'three_day', label: '3 DAYS' },
                { id: 'seven_day', label: '7 DAYS' },
                { id: 'revisions', label: `Revisions (${revisions.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setHorizon(tab.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  horizon === tab.id
                    ? 'bg-[#0F4C81] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleDownloadForecast('pdf')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-[#0F4C81] dark:text-[#70E9CE] hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>PDF</span>
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleDownloadForecast('csv')}
            className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            CSV
          </button>
          <button
            type="button"
            onClick={printCurrentView}
            className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer no-print"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print</span>
          </button>
        </div>
      </div>

      {!bundle ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center text-sm text-slate-500">
          Fetching live hourly, 3-day, and 7-day forecast datasets...
        </div>
      ) : horizon === 'today' ? (
        <div className="space-y-6">
          {/* Morning / Afternoon / Evening Summaries */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {todayPeriods.map((period) => (
              <div
                key={period.label}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1.5"
              >
                <div className="text-xs font-semibold text-[#006E70] dark:text-[#70E9CE]">
                  {period.label}
                </div>
                {period.data ? (
                  <>
                    <div className="text-sm font-bold text-[#08243B] dark:text-white">
                      {period.data.condition}
                    </div>
                    <div className="text-xs font-mono-tabular text-slate-600 dark:text-slate-300">
                      Avg {fmt(period.data.avgTemp, 1, '°C')} · Wind max{' '}
                      {fmtW(period.data.maxWindKt, null)} {windUnitLabel} (Gust{' '}
                      {fmtW(period.data.maxGustKt, null)})
                    </div>
                    <div className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                      Rain sum {period.data.rainSum.toFixed(1)} mm · Max prob {period.data.maxRainProb}%
                    </div>
                  </>
                ) : (
                  <div className="text-xs text-slate-500">
                    Window already elapsed for today (Asia/Manila).
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Showing next {hourlyRange} hours in Philippine Standard Time · Watch reference line at{' '}
              {windUnit === 'kt' ? '20 kt' : '37 km/h'}
            </div>
            <div className="flex items-center gap-1 p-1 bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setHourlyRange(24)}
                className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                  hourlyRange === 24
                    ? 'bg-[#0F4C81] text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Next 24h
              </button>
              <button
                type="button"
                onClick={() => setHourlyRange(48)}
                className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                  hourlyRange === 48
                    ? 'bg-[#0F4C81] text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Next 48h
              </button>
            </div>
          </div>

          {/* Charts Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h2 className="text-sm font-semibold text-[#08243B] dark:text-white mb-1">
                Wind Speed, Gusts &amp; Crosswind ({windUnitLabel})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                Sustained wind (ocean blue), peak gusts (amber), and runway crosswind (teal)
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
                      stroke="#0F4C81"
                      strokeWidth={2}
                      dot={false}
                      connectNulls={false}
                    />
                    {bundle.runwayWind && (
                      <Line
                        type="monotone"
                        dataKey="crosswindPlot"
                        name={`Crosswind (${windUnitLabel})`}
                        stroke="#006E70"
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
              <h2 className="text-sm font-semibold text-[#08243B] dark:text-white mb-1">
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
                      fill="#006E70"
                      fillOpacity={0.5}
                    />
                    <Area
                      yAxisId="left"
                      type="monotone"
                      dataKey="temperatureC"
                      name="Temp (°C)"
                      stroke="#0F4C81"
                      fill="#0F4C81"
                      fillOpacity={0.1}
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
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold text-[#08243B] dark:text-white">
              Hourly Telemetry Log ({hourlySlice.length} hours · Asia/Manila)
            </div>
            <div className="overflow-x-auto max-h-[460px]">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-[#F0F5F6] dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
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
                      <td className="py-2.5 px-4 font-mono-tabular whitespace-nowrap text-[#08243B] dark:text-white">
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
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-600 dark:text-slate-400">
              3-Day comparison with Morning / Afternoon / Evening / Overnight period breakdown where hourly telemetry covers the day.
            </p>
            <button
              type="button"
              disabled={aiLoading !== null}
              onClick={() => void generateAiHorizon('three_day')}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#006E70] hover:bg-[#008688] text-white cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>
                {aiLoading === 'three_day'
                  ? 'Generating AI-03 Summary...'
                  : 'Generate AI 3-Day Summary (AI-03)'}
              </span>
            </button>
          </div>

          {aiError && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {aiError}
            </div>
          )}

          {aiThreeDay && (
            <div className="rounded-xl border border-[#006E70]/30 bg-white dark:bg-slate-900 p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-[#006E70] dark:text-[#70E9CE]">
                  {aiThreeDay.capabilityCode} · {aiThreeDay.capabilityTitle}
                </span>
                <span className="font-mono-tabular text-slate-500">
                  Generated {aiThreeDay.generatedAtManila} ({aiThreeDay.model})
                </span>
              </div>
              <p className="text-sm text-[#08243B] dark:text-slate-100 leading-relaxed">
                {aiThreeDay.summary}
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                {aiThreeDay.sections.map((s) => (
                  <div key={s.heading} className="text-xs space-y-1">
                    <div className="font-semibold text-[#0F4C81] dark:text-[#70E9CE]">{s.heading}</div>
                    <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{s.body}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {threeDaySlice.map((day, index) => {
              const dayHours = bundle.hourly48h.filter((h) => h.manilaDateKey === day.dateKey);
              const isExpanded = expandedDateKey === day.dateKey;
              const periods = [
                { label: 'Morning', d: summarizeDayPart(dayHours, 6, 11) },
                { label: 'Afternoon', d: summarizeDayPart(dayHours, 12, 17) },
                { label: 'Evening', d: summarizeDayPart(dayHours, 18, 21) },
                { label: 'Overnight', d: summarizeDayPart(dayHours, 22, 23) ?? summarizeDayPart(dayHours, 0, 5) },
              ];
              return (
                <article
                  key={day.dateKey}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {index === 0 ? 'Today' : index === 1 ? 'Tomorrow' : 'Day 3'} ·{' '}
                        {day.weekdayShort}
                      </div>
                      <h2 className="text-lg font-bold text-[#08243B] dark:text-white">
                        {day.manilaDateLabel}
                      </h2>
                    </div>
                    <AdvisoryLabel band={day.advisoryBand} className="text-xs" />
                  </div>

                  <div className="flex items-baseline justify-between pt-2 border-t border-slate-200 dark:border-slate-800">
                    <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
                      {day.conditionLabel}
                    </span>
                    <span className="font-mono-tabular text-base font-bold text-[#08243B] dark:text-white">
                      {fmt(day.tempMaxC, 0, '°')} / {fmt(day.tempMinC, 0, '°C')}
                    </span>
                  </div>

                  <dl className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                    <div className="py-2 flex justify-between">
                      <dt className="text-slate-500 dark:text-slate-400">Peak Wind / Gust</dt>
                      <dd className="font-mono-tabular font-medium text-[#08243B] dark:text-white">
                        {fmtW(day.windSpeedMaxKt, day.windSpeedMaxKmh)} /{' '}
                        {fmtW(day.windGustsMaxKt, day.windGustsMaxKmh)} {windUnitLabel}{' '}
                        {day.windCardinal}
                      </dd>
                    </div>
                    <div className="py-2 flex justify-between">
                      <dt className="text-slate-500 dark:text-slate-400">Total Rainfall</dt>
                      <dd className="font-mono-tabular font-medium text-[#08243B] dark:text-white">
                        {fmt(day.precipitationSumMm, 1, ' mm')} (
                        {fmt(day.precipitationProbabilityMaxPct, 0, '%')})
                      </dd>
                    </div>
                    <div className="py-2 flex justify-between">
                      <dt className="text-slate-500 dark:text-slate-400">Max Wave Height</dt>
                      <dd className="font-mono-tabular font-medium text-[#08243B] dark:text-white">
                        {day.waveHeightMaxM !== null ? `${day.waveHeightMaxM.toFixed(2)} m` : '—'}
                      </dd>
                    </div>
                    <div className="py-2 flex justify-between">
                      <dt className="text-slate-500 dark:text-slate-400">Sunrise / Sunset</dt>
                      <dd className="font-mono-tabular text-slate-700 dark:text-slate-300">
                        {day.sunriseManila?.replace(' PHT', '') ?? '—'} – {day.sunsetManila ?? '—'}
                      </dd>
                    </div>
                  </dl>

                  {/* Morning / Afternoon / Evening / Overnight */}
                  {dayHours.length > 0 && (
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                      <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                        {periods.map((p) => (
                          <div
                            key={p.label}
                            className="p-2 rounded-md bg-[#F0F5F6] dark:bg-slate-950/70"
                          >
                            <div className="font-semibold text-[#0F4C81] dark:text-[#70E9CE]">
                              {p.label}
                            </div>
                            <div className="text-slate-600 dark:text-slate-300 truncate">
                              {p.d ? `${fmt(p.d.avgTemp, 0, '°C')} · ${fmtW(p.d.maxWindKt, null)} ${windUnitLabel}` : 'Past / N/A'}
                            </div>
                          </div>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => setExpandedDateKey(isExpanded ? null : day.dateKey)}
                        className="w-full inline-flex items-center justify-center gap-1 py-1.5 text-xs font-semibold text-[#0F4C81] dark:text-[#70E9CE] hover:underline cursor-pointer"
                      >
                        <span>
                          {isExpanded
                            ? 'Hide Hourly Breakdown'
                            : `Expand Hourly View (${dayHours.length} hrs)`}
                        </span>
                        {isExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>
                      {isExpanded && (
                        <div className="max-h-48 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800 text-[11px] font-mono-tabular">
                          {dayHours.map((h) => (
                            <div key={h.timeIso} className="py-1 flex justify-between gap-2">
                              <span>{h.manilaLabel}</span>
                              <span>{fmt(h.temperatureC, 1, '°C')}</span>
                              <span>
                                {fmtW(h.windSpeedKt, h.windSpeedKmh)} {windUnitLabel}
                              </span>
                              <span>{fmt(h.precipitationMm, 1, 'mm')}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      ) : horizon === 'seven_day' ? (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-600 dark:text-slate-400">
              7-Day synoptic outlook across {bundle.station.name}. Expand any day with hourly telemetry available.
            </p>
            <button
              type="button"
              disabled={aiLoading !== null}
              onClick={() => void generateAiHorizon('seven_day')}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#006E70] hover:bg-[#008688] text-white cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>
                {aiLoading === 'seven_day'
                  ? 'Generating AI-04 Summary...'
                  : 'Generate AI 7-Day Summary (AI-04)'}
              </span>
            </button>
          </div>

          {aiSevenDay && (
            <div className="rounded-xl border border-[#006E70]/30 bg-white dark:bg-slate-900 p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-[#006E70] dark:text-[#70E9CE]">
                  {aiSevenDay.capabilityCode} · {aiSevenDay.capabilityTitle}
                </span>
                <span className="font-mono-tabular text-slate-500">
                  Generated {aiSevenDay.generatedAtManila} ({aiSevenDay.model})
                </span>
              </div>
              <p className="text-sm text-[#08243B] dark:text-slate-100 leading-relaxed">
                {aiSevenDay.summary}
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                {aiSevenDay.sections.map((s) => (
                  <div key={s.heading} className="text-xs space-y-1">
                    <div className="font-semibold text-[#0F4C81] dark:text-[#70E9CE]">{s.heading}</div>
                    <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{s.body}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 7-Day Trend Chart */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <h2 className="text-sm font-semibold text-[#08243B] dark:text-white mb-1">
              7-Day Wind Gust ({windUnitLabel}) &amp; Daily Rainfall (mm) Outlook
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              Tracks multi-day monsoon surges and rainfall totals across {bundle.station.municipality}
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
                    fill="#006E70"
                    fillOpacity={0.5}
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
                    stroke="#0F4C81"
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
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-[#F0F5F6] dark:bg-slate-950 text-xs text-slate-600 dark:text-slate-400">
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
                      <td className="py-3 px-5 font-medium text-[#08243B] dark:text-white whitespace-nowrap">
                        {day.weekdayShort}, {day.manilaDateLabel}
                      </td>
                      <td className="py-3 px-4 text-slate-700 dark:text-slate-300">
                        {day.conditionLabel}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular text-[#08243B] dark:text-white">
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
              <h2 className="text-sm font-semibold text-[#08243B] dark:text-white">
                Forecast Revision &amp; Change Detection History ({bundle.station.name})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Automatically recorded snapshots tracking shifts in wind, gusts, pressure, and rainfall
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
              No forecast revisions stored for this station yet. Refresh telemetry to record a baseline snapshot.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-[#F0F5F6] dark:bg-slate-950 text-slate-600">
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
                      <td className="py-2.5 px-5 font-mono-tabular text-[#08243B] dark:text-white">
                        {rev.recordedAtManila}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-tabular">
                        {fmt(rev.temperatureC, 1, '°C')}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-tabular">
                        {fmtW(rev.windSpeedKt, null)} / {fmtW(rev.windGustsKt, null)} {windUnitLabel}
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
