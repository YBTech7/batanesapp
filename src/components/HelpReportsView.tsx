import { useState } from 'react';
import { Download, FileText, HelpCircle, Printer, Shield } from 'lucide-react';
import type { PublicReportType, StationId } from '../shared/types.ts';
import { BATANES_STATIONS } from '../shared/weatherMath.ts';
import { skyguardApi } from '../lib/api.ts';
import {
  downloadReportCsv,
  downloadReportHtml,
  downloadReportPdf,
  downloadReportText,
  printCurrentView,
} from '../lib/reportExport.ts';

interface HelpReportsViewProps {
  selectedStation: StationId;
  onSelectStation: (id: StationId) => void;
}

const REPORT_CATALOG: { id: PublicReportType; title: string; description: string }[] = [
  {
    id: 'current_weather',
    title: '1. Current Weather Report',
    description: 'Live station telemetry and province-wide 6-station summary matrix.',
  },
  {
    id: 'hourly_weather',
    title: '2. Hourly Weather Report (24h)',
    description: 'Hour-by-hour Asia/Manila wind, gusts, rain, visibility, and wave outlook.',
  },
  {
    id: 'three_day_forecast',
    title: '3. Three-Day Weather Forecast Report',
    description: '72-hour Batanes temperature, wind, rainfall, and marine summary.',
  },
  {
    id: 'seven_day_forecast',
    title: '4. Seven-Day Weather Forecast Report',
    description: 'Full 7-day synoptic outlook for Batanes planning and travel buffers.',
  },
  {
    id: 'airport_comparison',
    title: '5. Airport Comparison Report (MNL ↔ BSO)',
    description: 'Side-by-side departure and arrival airport weather + official METARs.',
  },
  {
    id: 'travel_briefing',
    title: '6. Travel Briefing Report',
    description: 'Complete weather briefing with clothing, packing checklist & alternative dates.',
  },
  {
    id: 'marine_weather',
    title: '7. Marine Weather Report (6 Coastal Stations)',
    description: 'Wave height, period, swell, sea surface temperature & Douglas sea state.',
  },
  {
    id: 'public_advisories',
    title: '8. Public Weather Advisories Summary',
    description: 'Active official source links, NOAA METARs, and meteorological threshold indicators.',
  },
  {
    id: 'ai_travel_report',
    title: '9. AI Travel & Weather Intelligence Report',
    description: 'Gemini AI weather interpretation grounded strictly in live station telemetry.',
  },
];

export function HelpReportsView({ selectedStation, onSelectStation }: HelpReportsViewProps) {
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleDownload = async (
    reportType: PublicReportType,
    format: 'pdf' | 'html' | 'txt' | 'csv'
  ) => {
    const key = `${reportType}:${format}`;
    setBusyKey(key);
    setError(null);
    try {
      const payload = await skyguardApi.generatePublicReport({
        reportType,
        stationId: selectedStation,
      });
      if (format === 'pdf') downloadReportPdf(payload);
      else if (format === 'html') downloadReportHtml(payload);
      else if (format === 'txt') downloadReportText(payload);
      else downloadReportCsv(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate downloadable report.');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-bold text-[#08243B] dark:text-white">
            Help Center, Public Report Downloads &amp; Privacy Policy
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Download all 9 Batanes SkyGuard AI reports immediately in PDF, Printable HTML, Plain Text, or CSV — zero email or login required
          </p>
        </div>

        <div className="flex max-w-full flex-wrap items-center gap-2 no-print">
          <select
            aria-label="Station for report generation"
            value={selectedStation}
            onChange={(e) => onSelectStation(e.target.value as StationId)}
            className="max-w-full px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-[#08243B] dark:text-white"
          >
            {BATANES_STATIONS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={printCurrentView}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Page</span>
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="p-4 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* All 9 Public Report Generators */}
      <section className="space-y-4">
        <div className="flex items-center gap-2 text-base font-bold text-[#08243B] dark:text-white">
          <FileText className="w-4 h-4 text-[#0F4C81] dark:text-[#70E9CE]" />
          <span>Public Report Center (Instant Zero-Login Downloads)</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {REPORT_CATALOG.map((item) => (
            <article
              key={item.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-1">
                <h2 className="text-sm font-bold text-[#08243B] dark:text-white">{item.title}</h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {item.description}
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                {(
                  [
                    { fmt: 'pdf', label: 'PDF' },
                    { fmt: 'html', label: 'HTML' },
                    { fmt: 'txt', label: 'TXT' },
                    { fmt: 'csv', label: 'CSV' },
                  ] as const
                ).map((btn) => {
                  const key = `${item.id}:${btn.fmt}`;
                  const activeBusy = busyKey === key;
                  return (
                    <button
                      key={btn.fmt}
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => void handleDownload(item.id, btn.fmt)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md border transition-colors cursor-pointer disabled:opacity-50 ${
                        btn.fmt === 'pdf'
                          ? 'border-[#0F4C81] bg-[#0F4C81] text-white hover:bg-[#1460a3]'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {btn.fmt === 'pdf' && <Download className="w-3 h-3" />}
                      <span>{activeBusy ? '...' : btn.label}</span>
                    </button>
                  );
                })}
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Help Center & Data Methodology */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
          <h2 className="text-base font-bold text-[#08243B] dark:text-white flex items-center gap-2">
            <HelpCircle className="w-4 h-4 text-[#006E70]" />
            <span>How to Interpret SkyGuard Telemetry</span>
          </h2>
          <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            <li>
              <strong>Timezone:</strong> Every forecast hour, sunrise/sunset, radar frame, and AI timestamp is standardized to Philippine Standard Time (<code>Asia/Manila</code>, UTC+8).
            </li>
            <li>
              <strong>Observation vs Model:</strong> Official NOAA Aviation Weather Center METAR reports are labeled explicitly as observations. Open-Meteo Forecast &amp; Marine figures are clearly labeled as numerical weather model estimates.
            </li>
            <li>
              <strong>Missing Values:</strong> When an upstream provider omits a parameter, SkyGuard AI displays <em>Unavailable</em> or <em>—</em> and never substitutes 0.
            </li>
            <li>
              <strong>Advisory Bands:</strong> NOMINAL, WATCH, ELEVATED, and SEVERE summarize surface wind, gusts, crosswind, rain rate, visibility, and wave height for informational situational awareness only.
            </li>
          </ul>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
          <h2 className="text-base font-bold text-[#08243B] dark:text-white flex items-center gap-2">
            <Shield className="w-4 h-4 text-[#0F4C81] dark:text-[#70E9CE]" />
            <span>Public Privacy &amp; Zero-Account Policy</span>
          </h2>
          <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            <li>
              <strong>No Account Required:</strong> Batanes SkyGuard AI is publicly accessible without creating an account, signing in, or providing an email address or phone number.
            </li>
            <li>
              <strong>Temporary Session Trips:</strong> Trips entered in the Trip Planner are stored strictly in your browser&apos;s temporary <code>sessionStorage</code> and cleared when you close the browser tab or click Clear Trips.
            </li>
            <li>
              <strong>No Cross-Visitor Data Leakage:</strong> Public AI requests are processed on demand with server-side rate limiting and are never exposed to other visitors.
            </li>
            <li>
              <strong>Project Owner:</strong> Y &amp; B Technology — Batanes SkyGuard AI 1.0.
            </li>
          </ul>
        </div>
      </section>
    </div>
  );
}
