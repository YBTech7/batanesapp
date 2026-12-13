import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Download,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import type { PublicAlertCategory, PublicWeatherAlertsResponse } from '../shared/types.ts';
import { skyguardApi } from '../lib/api.ts';
import { downloadReportCsv, downloadReportPdf, downloadReportText } from '../lib/reportExport.ts';
import { AdvisoryLabel } from './AdvisoryBadge.tsx';

const CATEGORIES: { id: 'all' | PublicAlertCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'aviation', label: 'Aviation' },
  { id: 'marine', label: 'Marine' },
  { id: 'rainfall', label: 'Rainfall' },
  { id: 'wind', label: 'Wind' },
  { id: 'thunderstorms', label: 'Thunderstorms' },
  { id: 'tropical_cyclones', label: 'Tropical Cyclones' },
];

export function WeatherAlertsView() {
  const [data, setData] = useState<PublicWeatherAlertsResponse | null>(null);
  const [filter, setFilter] = useState<'all' | PublicAlertCategory>('all');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notifStatus, setNotifStatus] = useState<string>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return window.Notification.permission;
  });

  const loadAlerts = async (forceRefresh = false) => {
    setLoading(true);
    setError(null);
    try {
      const res = await skyguardApi.getPublicWeatherAlerts(forceRefresh);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load public weather alerts.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAlerts(false);
  }, []);

  const handleEnableBrowserAlerts = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotifStatus('unsupported');
      return;
    }
    try {
      const perm = await window.Notification.requestPermission();
      setNotifStatus(perm);
      if (perm === 'granted') {
        new window.Notification('Batanes SkyGuard AI', {
          body: 'Browser weather advisory alerts enabled for this device.',
        });
      }
    } catch {
      setNotifStatus('denied');
    }
  };

  const handleDownload = async (format: 'pdf' | 'csv' | 'txt') => {
    const report = await skyguardApi.generatePublicReport({
      reportType: 'public_advisories',
    });
    if (format === 'pdf') downloadReportPdf(report);
    else if (format === 'csv') downloadReportCsv(report);
    else downloadReportText(report);
  };

  const filteredAlerts =
    data?.alerts.filter((a) => filter === 'all' || a.category === filter) ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-bold text-[#08243B] dark:text-white">
            Public Weather Alert &amp; Official Advisory Center
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Strictly separates official government / aviation bulletins (DOST-PAGASA, CAAP, NOAA METAR) from SkyGuard meteorological model indicators
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <button
            type="button"
            onClick={() => void handleEnableBrowserAlerts()}
            disabled={notifStatus === 'unsupported'}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-[#006E70] hover:bg-[#008688] text-white cursor-pointer disabled:opacity-50"
          >
            <Bell className="w-3.5 h-3.5" />
            <span>
              {notifStatus === 'granted'
                ? 'Browser Alerts Active'
                : notifStatus === 'denied'
                  ? 'Browser Alerts Blocked'
                  : notifStatus === 'unsupported'
                    ? 'Browser Alerts Unsupported'
                    : 'Enable Browser Weather Alerts'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => void loadAlerts(true)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => void handleDownload('pdf')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-[#0F4C81] dark:text-[#70E9CE] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>PDF</span>
          </button>
          <button
            type="button"
            onClick={() => void handleDownload('csv')}
            className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 cursor-pointer"
          >
            CSV
          </button>
          <button
            type="button"
            onClick={() => void handleDownload('txt')}
            className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 cursor-pointer"
          >
            TXT
          </button>
        </div>
      </div>

      {/* Authority Distinction Banner */}
      <div className="rounded-xl border border-[#0F4C81]/25 bg-white dark:bg-slate-900 p-4 flex items-start gap-3 text-xs">
        <ShieldCheck className="w-5 h-5 text-[#0F4C81] dark:text-[#70E9CE] shrink-0 mt-0.5" />
        <div className="space-y-1">
          <div className="font-bold text-[#08243B] dark:text-white">
            Source Integrity &amp; Non-Fabrication Standard
          </div>
          <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
            {data?.officialNotice ??
              'SkyGuard AI clearly distinguishes official DOST-PAGASA, CAAP, and NOAA METAR authorities from live Open-Meteo model threshold indicators.'}
          </p>
        </div>
      </div>

      {/* Category Filters */}
      <div className="flex flex-wrap items-center gap-1.5">
        {CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => setFilter(cat.id)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
              filter === cat.id
                ? 'border-[#0F4C81] bg-[#0F4C81] text-white'
                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {cat.label}
          </button>
        ))}
      </div>

      {error && (
        <div role="alert" className="p-4 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Alerts List */}
      <div className="space-y-4">
        {loading && !data ? (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-xs text-slate-500">
            Loading live public weather alerts and official source status...
          </div>
        ) : filteredAlerts.length === 0 ? (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-xs text-slate-500">
            No active alerts or indicators in this category.
          </div>
        ) : (
          filteredAlerts.map((alert) => (
            <article
              key={alert.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <span
                      className={`font-semibold uppercase tracking-wide ${
                        alert.kind === 'official_source'
                          ? 'text-[#0F4C81] dark:text-[#70E9CE]'
                          : alert.kind === 'forecast_revision'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-[#006E70] dark:text-[#70E9CE]'
                      }`}
                    >
                      {alert.kind === 'official_source'
                        ? 'Official Authority Portal'
                        : alert.kind === 'forecast_revision'
                          ? 'Forecast Revision Shift'
                          : 'Model Weather Indicator'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="uppercase text-slate-500">{alert.category.replace('_', ' ')}</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-slate-500">{alert.status}</span>
                  </div>
                  <h2 className="text-base font-bold text-[#08243B] dark:text-white flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>{alert.title}</span>
                  </h2>
                </div>
                <AdvisoryLabel band={alert.severity} className="text-xs" />
              </div>

              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                {alert.explanation}
              </p>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  <span>
                    <strong>Location:</strong> {alert.affectedLocation}
                  </span>
                  <span>
                    <strong>Source:</strong> {alert.source}
                  </span>
                  <span className="font-mono-tabular">
                    <strong>Time (PHT):</strong> {alert.issuedAtManila}
                  </span>
                </div>
                <a
                  href={alert.officialSourceUrl}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex items-center gap-1 font-semibold text-[#0F4C81] dark:text-[#70E9CE] hover:underline"
                >
                  <span>Verify Official Source</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </article>
          ))
        )}
      </div>

      {/* Live Official NOAA METAR Strip */}
      {data && data.metars.length > 0 && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#08243B] dark:text-white">
            Live Official NOAA Aviation Weather Center METAR Observations
          </h2>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {data.metars.map((m) => (
              <div key={m.icaoId} className="py-2.5 space-y-1 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[#08243B] dark:text-white">
                    {m.stationLabel}
                  </span>
                  <span className="font-mono-tabular text-[11px] text-slate-500">
                    Observed {m.observedAtManila}
                  </span>
                </div>
                <div className="font-mono-tabular text-[11px] text-emerald-800 dark:text-emerald-300 break-all">
                  {m.rawOb}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
