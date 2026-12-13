import { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  Download,
  ExternalLink,
  Plane,
  Printer,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import type {
  AirportComparisonResponse,
  AirportSlotSnapshot,
  FlightAirportCode,
} from '../shared/types.ts';
import { FLIGHT_AIRPORTS, getManilaDateKey, knotsToKmh } from '../shared/weatherMath.ts';
import { skyguardApi } from '../lib/api.ts';
import {
  downloadReportCsv,
  downloadReportHtml,
  downloadReportPdf,
  downloadReportText,
  printCurrentView,
} from '../lib/reportExport.ts';
import { AdvisoryLabel } from './AdvisoryBadge.tsx';

interface FlightWeatherViewProps {
  windUnit: 'kt' | 'kmh';
  language: 'en' | 'fil';
}

const ROUTE_PRESETS: { label: string; from: FlightAirportCode; to: FlightAirportCode }[] = [
  { label: 'MNL → BSO (Manila to Basco)', from: 'MNL', to: 'BSO' },
  { label: 'BSO → MNL (Basco to Manila)', from: 'BSO', to: 'MNL' },
  { label: 'CRK → BSO (Clark to Basco)', from: 'CRK', to: 'BSO' },
  { label: 'BSO → CRK (Basco to Clark)', from: 'BSO', to: 'CRK' },
  { label: 'BSO → RPUY (Basco to Itbayat)', from: 'BSO', to: 'RPUY' },
];

function fmtVal(val: number | null | undefined, dec = 1, suffix = ''): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return 'Unavailable';
  return `${val.toFixed(dec)}${suffix}`;
}

function fmtWind(kt: number | null | undefined, unit: 'kt' | 'kmh'): string {
  if (kt === null || kt === undefined || !Number.isFinite(kt)) return 'Unavailable';
  const v = unit === 'kt' ? kt : knotsToKmh(kt);
  return v !== null ? `${v.toFixed(1)} ${unit === 'kt' ? 'kt' : 'km/h'}` : 'Unavailable';
}

function AirportCard({
  roleLabel,
  slot,
  windUnit,
}: {
  roleLabel: string;
  slot: AirportSlotSnapshot;
  windUnit: 'kt' | 'kmh';
}) {
  const activeTemp =
    slot.matchedHourly?.temperatureC ?? slot.matchedDaily?.tempMaxC ?? slot.current.temperatureC;
  const activeWindKt =
    slot.matchedHourly?.windSpeedKt ?? slot.matchedDaily?.windSpeedMaxKt ?? slot.current.windSpeedKt;
  const activeGustKt =
    slot.matchedHourly?.windGustsKt ?? slot.matchedDaily?.windGustsMaxKt ?? slot.current.windGustsKt;
  const activeCond =
    slot.matchedHourly?.conditionLabel ??
    slot.matchedDaily?.conditionLabel ??
    slot.current.conditionLabel;

  return (
    <article className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#006E70] dark:text-[#70E9CE]">
            {roleLabel} · {slot.airport.code} ({slot.airport.icao})
          </div>
          <h2 className="text-lg font-bold text-[#08243B] dark:text-white mt-0.5">
            {slot.airport.name}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {slot.airport.city} · Elev {slot.airport.elevationM} m · RWY {slot.airport.runwayLabel}
          </p>
        </div>
        <AdvisoryLabel band={slot.risk.overallBand} className="text-xs" />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
        <div className="p-2.5 rounded-lg bg-[#F0F5F6] dark:bg-slate-950/60">
          <div className="text-slate-500 dark:text-slate-400">Condition</div>
          <div className="font-semibold text-[#08243B] dark:text-white mt-0.5">{activeCond}</div>
        </div>
        <div className="p-2.5 rounded-lg bg-[#F0F5F6] dark:bg-slate-950/60">
          <div className="text-slate-500 dark:text-slate-400">Temperature</div>
          <div className="font-mono-tabular font-bold text-[#08243B] dark:text-white mt-0.5">
            {fmtVal(activeTemp, 1, '°C')}
          </div>
        </div>
        <div className="p-2.5 rounded-lg bg-[#F0F5F6] dark:bg-slate-950/60">
          <div className="text-slate-500 dark:text-slate-400">Wind / Gusts</div>
          <div className="font-mono-tabular font-semibold text-[#08243B] dark:text-white mt-0.5">
            {fmtWind(activeWindKt, windUnit)} / {fmtWind(activeGustKt, windUnit)}
          </div>
        </div>
        <div className="p-2.5 rounded-lg bg-[#F0F5F6] dark:bg-slate-950/60">
          <div className="text-slate-500 dark:text-slate-400">Runway Crosswind</div>
          <div className="font-mono-tabular font-semibold text-[#08243B] dark:text-white mt-0.5">
            {slot.runwayWind
              ? `${fmtWind(slot.runwayWind.crosswindKt, windUnit)} (${slot.runwayWind.crosswindSide})`
              : 'Unavailable'}
          </div>
        </div>
        <div className="p-2.5 rounded-lg bg-[#F0F5F6] dark:bg-slate-950/60">
          <div className="text-slate-500 dark:text-slate-400">Visibility</div>
          <div className="font-mono-tabular font-semibold text-[#08243B] dark:text-white mt-0.5">
            {slot.current.visibilityM !== null
              ? `${(slot.current.visibilityM / 1000).toFixed(1)} km`
              : 'Unavailable'}
          </div>
        </div>
        <div className="p-2.5 rounded-lg bg-[#F0F5F6] dark:bg-slate-950/60">
          <div className="text-slate-500 dark:text-slate-400">Pressure / Rain</div>
          <div className="font-mono-tabular font-semibold text-[#08243B] dark:text-white mt-0.5">
            {fmtVal(slot.current.surfacePressureHpa, 1, ' hPa')} ·{' '}
            {fmtVal(slot.current.precipitationMm, 1, ' mm')}
          </div>
        </div>
      </div>

      {/* Official METAR vs Model Estimate Distinction */}
      <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-xs space-y-1">
        <div className="font-semibold text-[#08243B] dark:text-slate-200">
          {slot.officialMetar
            ? `Official NOAA METAR (${slot.officialMetar.icaoId}) — ${slot.officialMetar.observedAtManila}`
            : `Airport Model Estimate (${slot.airport.icao} METAR Not Currently Published)`}
        </div>
        {slot.officialMetar ? (
          <div className="font-mono-tabular text-[11px] text-emerald-800 dark:text-emerald-300 break-all">
            {slot.officialMetar.rawOb}
          </div>
        ) : (
          <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
            {slot.dataAvailabilityNote}
          </p>
        )}
      </div>
    </article>
  );
}

export function FlightWeatherView({ windUnit, language }: FlightWeatherViewProps) {
  const todayKey = getManilaDateKey(new Date());
  const [departureCode, setDepartureCode] = useState<FlightAirportCode>('MNL');
  const [arrivalCode, setArrivalCode] = useState<FlightAirportCode>('BSO');
  const [travelDate, setTravelDate] = useState<string>(todayKey);
  const [departureTime, setDepartureTime] = useState<string>('06:00');
  const [arrivalTime, setArrivalTime] = useState<string>('08:00');
  const [flightNumberOptional, setFlightNumberOptional] = useState<string>('');

  const [data, setData] = useState<AirportComparisonResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [aiLoading, setAiLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState<boolean>(false);

  const runComparison = async (includeAi = false) => {
    if (departureCode === arrivalCode) {
      setError('Departure and arrival airports must be different.');
      return;
    }
    setError(null);
    if (includeAi) setAiLoading(true);
    else setLoading(true);
    try {
      const res = await skyguardApi.getAirportComparison({
        departureCode,
        arrivalCode,
        travelDate,
        departureTime: departureTime || null,
        arrivalTime: arrivalTime || null,
        flightNumberOptional,
        includeAi,
        language,
      });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to compare airport weather.');
    } finally {
      setLoading(false);
      setAiLoading(false);
    }
  };

  useEffect(() => {
    void runComparison(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const swapAirports = () => {
    const nextDep = arrivalCode;
    const nextArr = departureCode;
    setDepartureCode(nextDep);
    setArrivalCode(nextArr);
  };

  const handleExport = async (format: 'pdf' | 'html' | 'txt' | 'csv') => {
    setExporting(true);
    try {
      const report = await skyguardApi.generatePublicReport({
        reportType: 'airport_comparison',
        departureCode,
        arrivalCode,
        travelDate,
      });
      if (format === 'pdf') downloadReportPdf(report);
      else if (format === 'html') downloadReportHtml(report);
      else if (format === 'txt') downloadReportText(report);
      else downloadReportCsv(report);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-bold text-[#08243B] dark:text-white">
            Public Flight Route &amp; Airport Weather Intelligence
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Fetches live airport-specific weather &amp; official NOAA METARs for BOTH departure and arrival airports (never substitutes Basco weather for Manila or Clark)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleExport('pdf')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-[#0F4C81] dark:text-[#70E9CE] hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>PDF</span>
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleExport('csv')}
            className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            CSV
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleExport('txt')}
            className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            TXT
          </button>
          <button
            type="button"
            onClick={printCurrentView}
            className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print</span>
          </button>
        </div>
      </div>

      {/* Route Presets + Interactive Form */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Popular Batanes Routes:
          </span>
          {ROUTE_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                setDepartureCode(preset.from);
                setArrivalCode(preset.to);
              }}
              className={`px-2.5 py-1 text-xs rounded-md border transition-colors cursor-pointer ${
                departureCode === preset.from && arrivalCode === preset.to
                  ? 'border-[#0F4C81] bg-[#0F4C81] text-white'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {preset.from} → {preset.to}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Departure Airport
            </label>
            <select
              aria-label="Departure Airport"
              value={departureCode}
              onChange={(e) => setDepartureCode(e.target.value as FlightAirportCode)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-[#08243B] dark:text-white"
            >
              {FLIGHT_AIRPORTS.map((ap) => (
                <option key={ap.code} value={ap.code}>
                  {ap.code} — {ap.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end gap-2">
            <button
              type="button"
              onClick={swapAirports}
              aria-label="Swap departure and arrival airports"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F0F5F6] dark:bg-slate-800 text-[#0F4C81] dark:text-[#70E9CE] cursor-pointer shrink-0"
              title="Swap airports"
            >
              <ArrowLeftRight className="w-4 h-4" />
            </button>
            <div className="flex-1">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Arrival Airport
              </label>
              <select
                aria-label="Arrival Airport"
                value={arrivalCode}
                onChange={(e) => setArrivalCode(e.target.value as FlightAirportCode)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-[#08243B] dark:text-white"
              >
                {FLIGHT_AIRPORTS.map((ap) => (
                  <option key={ap.code} value={ap.code}>
                    {ap.code} — {ap.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Travel Date (PHT)
            </label>
            <input
              type="date"
              value={travelDate}
              onChange={(e) => setTravelDate(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-[#08243B] dark:text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Dep / Arr Time (PHT)
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="time"
                aria-label="Departure time"
                value={departureTime}
                onChange={(e) => setDepartureTime(e.target.value)}
                className="w-full px-2 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-[#08243B] dark:text-white"
              />
              <input
                type="time"
                aria-label="Arrival time"
                value={arrivalTime}
                onChange={(e) => setArrivalTime(e.target.value)}
                className="w-full px-2 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-[#08243B] dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Flight No. (Optional)
            </label>
            <input
              type="text"
              placeholder="e.g. PR 2932"
              maxLength={20}
              value={flightNumberOptional}
              onChange={(e) => setFlightNumberOptional(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-[#08243B] dark:text-white"
            />
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={() => void runComparison(false)}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-[#0F4C81] hover:bg-[#1460a3] text-white cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>{loading ? 'Checking...' : 'Check Weather'}</span>
            </button>
            <button
              type="button"
              disabled={aiLoading}
              onClick={() => void runComparison(true)}
              className="inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold rounded-lg bg-[#006E70] hover:bg-[#008688] text-white cursor-pointer disabled:opacity-50"
              title="Generate AI Route Briefing"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{aiLoading ? 'AI...' : 'AI Brief'}</span>
            </button>
          </div>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="p-4 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-xs text-red-800 dark:text-red-200"
        >
          {error}
        </div>
      )}

      {data && (
        <>
          {/* Side-by-Side Airport Weather Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <AirportCard roleLabel="Departure Airport" slot={data.departure} windUnit={windUnit} />
            <AirportCard roleLabel="Arrival Airport" slot={data.arrival} windUnit={windUnit} />
          </div>

          {/* Direct Airport Comparison Matrix */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#08243B] dark:text-white">
                <Plane className="w-4 h-4 text-[#0F4C81] dark:text-[#70E9CE]" />
                <span>
                  Side-by-Side Airport Comparison ({data.departure.airport.code} →{' '}
                  {data.arrival.airport.code} · {data.travelDate})
                </span>
              </div>
              <span className="text-xs font-mono-tabular text-slate-500">
                Generated {data.generatedAtManila}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-[#F0F5F6] dark:bg-slate-950 text-slate-600 dark:text-slate-400">
                    <th className="py-2.5 px-5 font-medium">Meteorological Parameter</th>
                    <th className="py-2.5 px-4 font-medium">
                      {data.departure.airport.code} ({data.departure.airport.icao})
                    </th>
                    <th className="py-2.5 px-4 font-medium">
                      {data.arrival.airport.code} ({data.arrival.airport.icao})
                    </th>
                    <th className="py-2.5 px-5 font-medium text-right">Difference (Arr − Dep)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono-tabular">
                  <tr>
                    <td className="py-2.5 px-5 font-sans font-medium">Temperature</td>
                    <td className="py-2.5 px-4">{fmtVal(data.departure.current.temperatureC, 1, '°C')}</td>
                    <td className="py-2.5 px-4">{fmtVal(data.arrival.current.temperatureC, 1, '°C')}</td>
                    <td className="py-2.5 px-5 text-right">
                      {data.comparison.tempDiffC !== null
                        ? `${data.comparison.tempDiffC > 0 ? '+' : ''}${data.comparison.tempDiffC}°C`
                        : '—'}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-5 font-sans font-medium">Surface Wind</td>
                    <td className="py-2.5 px-4">
                      {fmtWind(data.departure.current.windSpeedKt, windUnit)} {data.departure.current.windCardinal}
                    </td>
                    <td className="py-2.5 px-4">
                      {fmtWind(data.arrival.current.windSpeedKt, windUnit)} {data.arrival.current.windCardinal}
                    </td>
                    <td className="py-2.5 px-5 text-right">
                      {data.comparison.windDiffKt !== null
                        ? `${data.comparison.windDiffKt > 0 ? '+' : ''}${data.comparison.windDiffKt} kt`
                        : '—'}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-5 font-sans font-medium">Peak Gusts</td>
                    <td className="py-2.5 px-4">{fmtWind(data.departure.current.windGustsKt, windUnit)}</td>
                    <td className="py-2.5 px-4">{fmtWind(data.arrival.current.windGustsKt, windUnit)}</td>
                    <td className="py-2.5 px-5 text-right">
                      {data.comparison.gustDiffKt !== null
                        ? `${data.comparison.gustDiffKt > 0 ? '+' : ''}${data.comparison.gustDiffKt} kt`
                        : '—'}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-5 font-sans font-medium">Runway Crosswind</td>
                    <td className="py-2.5 px-4">
                      {fmtWind(data.departure.runwayWind?.crosswindKt, windUnit)}
                    </td>
                    <td className="py-2.5 px-4">
                      {fmtWind(data.arrival.runwayWind?.crosswindKt, windUnit)}
                    </td>
                    <td className="py-2.5 px-5 text-right">—</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-5 font-sans font-medium">Visibility</td>
                    <td className="py-2.5 px-4">
                      {data.departure.current.visibilityM !== null
                        ? `${(data.departure.current.visibilityM / 1000).toFixed(1)} km`
                        : 'Unavailable'}
                    </td>
                    <td className="py-2.5 px-4">
                      {data.arrival.current.visibilityM !== null
                        ? `${(data.arrival.current.visibilityM / 1000).toFixed(1)} km`
                        : 'Unavailable'}
                    </td>
                    <td className="py-2.5 px-5 text-right">
                      {data.comparison.visibilityDiffKm !== null
                        ? `${data.comparison.visibilityDiffKm > 0 ? '+' : ''}${data.comparison.visibilityDiffKm} km`
                        : '—'}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          {/* AI Passenger Briefing (when requested) */}
          {data.aiBriefing && (
            <section className="rounded-xl border border-[#006E70]/35 bg-white dark:bg-slate-900 p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-[#006E70] dark:text-[#70E9CE]">
                  <Sparkles className="w-4 h-4" />
                  <span>AI Flight Weather Passenger Briefing ({data.aiBriefing.capabilityCode})</span>
                </div>
                <span className="text-xs font-mono-tabular text-slate-500">
                  {data.aiBriefing.generatedAtManila} · {data.aiBriefing.model}
                </span>
              </div>
              <p className="text-sm text-[#08243B] dark:text-slate-100 leading-relaxed">
                {data.aiBriefing.summary}
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
                {data.aiBriefing.sections.map((sec) => (
                  <div key={sec.heading} className="space-y-1">
                    <h3 className="text-xs font-bold text-[#0F4C81] dark:text-[#70E9CE]">
                      {sec.heading}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {sec.body}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Official Airline & CAAP Separation Notice */}
          <section className="rounded-xl border border-amber-300/70 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/25 p-5 space-y-2 text-xs">
            <div className="font-bold text-amber-950 dark:text-amber-200">
              Official Airline Flight Status Is Strictly Separate From Weather Telemetry
            </div>
            <p className="text-amber-900 dark:text-amber-300 leading-relaxed">
              {data.officialFlightStatusNote} {data.complianceDisclaimer}
            </p>
            <div className="flex flex-wrap items-center gap-4 pt-1">
              <a
                href="https://www.philippineairlines.com/en/flight-status"
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex items-center gap-1 font-semibold text-[#0F4C81] dark:text-[#70E9CE] hover:underline"
              >
                <span>Philippine Airlines Flight Status</span>
                <ExternalLink className="w-3 h-3" />
              </a>
              <a
                href="https://caap.gov.ph/"
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex items-center gap-1 font-semibold text-[#0F4C81] dark:text-[#70E9CE] hover:underline"
              >
                <span>CAAP Official Advisories</span>
                <ExternalLink className="w-3 h-3" />
              </a>
              <a
                href="https://www.pagasa.dost.gov.ph/"
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex items-center gap-1 font-semibold text-[#0F4C81] dark:text-[#70E9CE] hover:underline"
              >
                <span>DOST-PAGASA Weather</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
