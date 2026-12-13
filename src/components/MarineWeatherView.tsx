import { useEffect, useState } from 'react';
import { Anchor, Download, ExternalLink, RefreshCw, Waves } from 'lucide-react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { PublicMarineWeatherResponse, StationId } from '../shared/types.ts';
import { skyguardApi } from '../lib/api.ts';
import { downloadReportCsv, downloadReportPdf } from '../lib/reportExport.ts';
import { AdvisoryLabel } from './AdvisoryBadge.tsx';

interface MarineWeatherViewProps {
  selectedStation: StationId;
  onSelectStation: (id: StationId) => void;
}

function fmt(val: number | null | undefined, dec = 1, suffix = ''): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return 'Unavailable';
  return `${val.toFixed(dec)}${suffix}`;
}

export function MarineWeatherView({ selectedStation, onSelectStation }: MarineWeatherViewProps) {
  const [data, setData] = useState<PublicMarineWeatherResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadMarine = async (forceRefresh = false) => {
    setLoading(true);
    setError(null);
    try {
      const res = await skyguardApi.getPublicMarineWeather(forceRefresh);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load marine weather telemetry.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadMarine(false);
  }, []);

  const activeReport =
    data?.stations.find((s) => s.station.id === selectedStation) ?? data?.stations[0] ?? null;

  const handleDownload = async (format: 'pdf' | 'csv') => {
    const report = await skyguardApi.generatePublicReport({
      reportType: 'marine_weather',
    });
    if (format === 'pdf') downloadReportPdf(report);
    else downloadReportCsv(report);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-bold text-[#08243B] dark:text-white">
            Batanes Marine, Coastal &amp; Inter-Island Sea State
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Live Open-Meteo Marine wave height, swell, wave period, sea surface temperature &amp; 48h outlook across all 6 Batanes municipalities
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadMarine(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh Marine</span>
          </button>
          <button
            type="button"
            onClick={() => void handleDownload('pdf')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-[#0F4C81] dark:text-[#70E9CE] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Marine PDF</span>
          </button>
          <button
            type="button"
            onClick={() => void handleDownload('csv')}
            className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 cursor-pointer"
          >
            CSV
          </button>
        </div>
      </div>

      {/* Strict Maritime Non-Authorization Disclaimer */}
      <div className="rounded-xl border border-amber-300/70 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/25 p-4 flex items-start gap-3 text-xs">
        <Anchor className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <div className="font-bold text-amber-950 dark:text-amber-200">
            Informational Marine Telemetry Only — Does NOT Authorize Sea Travel
          </div>
          <p className="text-amber-900 dark:text-amber-300 leading-relaxed">
            {data?.maritimeComplianceNotice ??
              'Official Philippine Coast Guard (PCG) Basco Station and DOST-PAGASA Gale Warnings strictly govern all falowa, motorbanca, and inter-island crossings.'}
          </p>
          <div className="flex flex-wrap gap-4 pt-1">
            <a
              href="https://www.pagasa.dost.gov.ph/marine"
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex items-center gap-1 font-semibold text-[#0F4C81] dark:text-[#70E9CE] hover:underline"
            >
              <span>DOST-PAGASA Marine &amp; Gale Warnings</span>
              <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href="https://coastguard.gov.ph/"
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex items-center gap-1 font-semibold text-[#0F4C81] dark:text-[#70E9CE] hover:underline"
            >
              <span>Philippine Coast Guard Official Portal</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>
      </div>

      {error && (
        <div role="alert" className="p-4 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* 6-Station Coastal & Port Marine Grid */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {(data?.stations ?? []).map((st) => {
          const active = st.station.id === activeReport?.station.id;
          return (
            <button
              key={st.station.id}
              type="button"
              onClick={() => onSelectStation(st.station.id)}
              className={`text-left rounded-xl border p-5 space-y-3 transition-colors cursor-pointer ${
                active
                  ? 'border-[#006E70] bg-white dark:bg-slate-900 ring-2 ring-[#006E70]/25'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-[#0F4C81]/50'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {st.station.municipality} · {st.station.code}
                  </div>
                  <h2 className="text-sm font-bold text-[#08243B] dark:text-white">
                    {st.station.name}
                  </h2>
                </div>
                <AdvisoryLabel band={st.maritime.crossingAdvisory} />
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs font-mono-tabular pt-2 border-t border-slate-200 dark:border-slate-800">
                <div>
                  <span className="text-slate-500 font-sans">Wave:</span>{' '}
                  <strong>{fmt(st.maritime.waveHeightM, 2, ' m')}</strong>
                </div>
                <div>
                  <span className="text-slate-500 font-sans">Period:</span>{' '}
                  <strong>{fmt(st.maritime.wavePeriodS, 1, ' s')}</strong>
                </div>
                <div>
                  <span className="text-slate-500 font-sans">Swell:</span>{' '}
                  <strong>
                    {fmt(st.maritime.swellHeightM, 2, ' m')} ({st.swellDirectionCardinal})
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 font-sans">SST:</span>{' '}
                  <strong>{fmt(st.seaSurfaceTempC, 1, '°C')}</strong>
                </div>
                <div>
                  <span className="text-slate-500 font-sans">Wind:</span>{' '}
                  <strong>
                    {fmt(st.windSpeedKt, 1, ' kt')} {st.windCardinal}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 font-sans">Douglas:</span>{' '}
                  <strong>{st.maritime.douglasLabel}</strong>
                </div>
              </div>
            </button>
          );
        })}
      </section>

      {/* Focused Station 48-Hour Marine Chart & Timeline */}
      {activeReport && (
        <section className="space-y-6">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Waves className="w-4 h-4 text-[#006E70] dark:text-[#70E9CE]" />
                <h2 className="text-base font-bold text-[#08243B] dark:text-white">
                  48-Hour Marine Wave &amp; Swell Outlook — {activeReport.station.name}
                </h2>
              </div>
              <span className="text-xs font-mono-tabular text-slate-500">
                Beaufort F{activeReport.maritime.beaufortForce ?? '—'} (
                {activeReport.maritime.beaufortLabel}) · Douglas {activeReport.maritime.douglasScale ?? '—'}
              </span>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400">
              {activeReport.limitationsNote}
            </p>

            {activeReport.hourly48h.length > 0 ? (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={activeReport.hourly48h}>
                    <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                    <XAxis dataKey="manilaLabel" tick={{ fontSize: 11 }} interval={4} />
                    <YAxis tick={{ fontSize: 11 }} unit=" m" />
                    <Tooltip
                      contentStyle={{
                        fontSize: '12px',
                        borderRadius: '8px',
                        border: '1px solid #cbd5e1',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="waveHeightM"
                      name="Wave Height (m)"
                      stroke="#0F4C81"
                      fill="#0F4C81"
                      fillOpacity={0.18}
                      strokeWidth={2}
                      connectNulls={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="swellHeightM"
                      name="Swell Height (m)"
                      stroke="#006E70"
                      strokeWidth={2}
                      dot={false}
                      connectNulls={false}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="p-6 text-center text-xs text-slate-500 bg-[#F0F5F6] dark:bg-slate-950 rounded-lg">
                Hourly marine wave grid data is currently unavailable for this coordinate.
              </div>
            )}
          </div>

          {activeReport.hourly48h.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 text-xs font-bold text-[#08243B] dark:text-white">
                Hourly Marine Telemetry Log ({activeReport.hourly48h.length} hours · Asia/Manila)
              </div>
              <div className="overflow-x-auto max-h-[380px]">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-[#F0F5F6] dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                    <tr>
                      <th className="py-2.5 px-4 font-medium">PHT Time</th>
                      <th className="py-2.5 px-3 font-medium text-right">Wave (m)</th>
                      <th className="py-2.5 px-3 font-medium text-right">Period (s)</th>
                      <th className="py-2.5 px-3 font-medium text-right">Swell (m)</th>
                      <th className="py-2.5 px-3 font-medium text-right">SST (°C)</th>
                      <th className="py-2.5 px-4 font-medium text-right">Surface Wind / Gust</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono-tabular">
                    {activeReport.hourly48h.map((hr) => (
                      <tr key={hr.timeIso} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2 px-4 whitespace-nowrap">
                          {hr.manilaDateKey.slice(5)} · {hr.manilaLabel}
                        </td>
                        <td className="py-2 px-3 text-right">{fmt(hr.waveHeightM, 2, ' m')}</td>
                        <td className="py-2 px-3 text-right">{fmt(hr.wavePeriodS, 1, ' s')}</td>
                        <td className="py-2 px-3 text-right">{fmt(hr.swellHeightM, 2, ' m')}</td>
                        <td className="py-2 px-3 text-right">{fmt(hr.seaSurfaceTempC, 1, '°C')}</td>
                        <td className="py-2 px-4 text-right">
                          {fmt(hr.windSpeedKt, 1, ' kt')} / {fmt(hr.windGustsKt, 1, ' kt')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
