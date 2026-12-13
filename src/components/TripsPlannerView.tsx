import { useEffect, useState } from 'react';
import {
  Calendar,
  Check,
  Copy,
  Download,
  Plus,
  Printer,
  RefreshCw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  AlternativeDateOption,
  FlightAirportCode,
  PublicTravelBriefingResponse,
  SessionTripInput,
} from '../shared/types.ts';
import { FLIGHT_AIRPORTS, getManilaDateKey } from '../shared/weatherMath.ts';
import { skyguardApi } from '../lib/api.ts';
import {
  copyReportText,
  downloadReportPdf,
  printCurrentView,
} from '../lib/reportExport.ts';
import { AdvisoryLabel } from './AdvisoryBadge.tsx';

export const SESSION_TRIPS_STORAGE_KEY = 'skyguard_public_session_trips_v1';

interface TripsPlannerViewProps {
  language: 'en' | 'fil';
  windUnit: 'kt' | 'kmh';
}

function createDefaultTrip(index = 1): SessionTripInput {
  const today = new Date();
  const dep = new Date(today.getTime() + 86400_000);
  const ret = new Date(today.getTime() + 4 * 86400_000);
  return {
    id: `trip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: index === 1 ? 'Basco & Sabtang Batanes Getaway' : `Batanes Trip #${index}`,
    departureCode: 'MNL',
    destinationCode: 'BSO',
    departureDate: getManilaDateKey(dep),
    returnDate: getManilaDateKey(ret),
    departureTime: '06:00',
    arrivalTime: '08:00',
    flightNumberOptional: '',
    preferences: {
      includeMarine: true,
      lightPacking: true,
      outdoorPhotography: false,
      familyTravel: false,
    },
  };
}

function loadSessionTrips(): SessionTripInput[] {
  try {
    const raw = window.sessionStorage.getItem(SESSION_TRIPS_STORAGE_KEY);
    if (!raw) return [createDefaultTrip(1)];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed as SessionTripInput[];
    }
  } catch {
    // Ignore storage access errors
  }
  return [createDefaultTrip(1)];
}

export function TripsPlannerView({ language }: TripsPlannerViewProps) {
  const [trips, setTrips] = useState<SessionTripInput[]>(() => loadSessionTrips());
  const [activeTripId, setActiveTripId] = useState<string>(() => trips[0]?.id ?? '');
  const [briefing, setBriefing] = useState<PublicTravelBriefingResponse | null>(null);
  const [comparedDates, setComparedDates] = useState<AlternativeDateOption[]>([]);
  const [loadingBriefing, setLoadingBriefing] = useState(false);
  const [loadingCompare, setLoadingCompare] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const activeTrip = trips.find((t) => t.id === activeTripId) ?? trips[0];

  // Persist strictly to browser sessionStorage (cleared automatically on tab close; zero DB upload)
  useEffect(() => {
    try {
      window.sessionStorage.setItem(SESSION_TRIPS_STORAGE_KEY, JSON.stringify(trips));
    } catch {
      // Ignore storage quota errors
    }
  }, [trips]);

  const updateActiveTrip = (patch: Partial<SessionTripInput>) => {
    if (!activeTrip) return;
    setTrips((prev) => prev.map((t) => (t.id === activeTrip.id ? { ...t, ...patch } : t)));
  };

  const handleGenerateBriefing = async (includeAi = true) => {
    if (!activeTrip) return;
    if (activeTrip.departureCode === activeTrip.destinationCode) {
      setError('Departure and destination airports must be different.');
      return;
    }
    setLoadingBriefing(true);
    setError(null);
    setStatusNotice(null);
    try {
      const res = await skyguardApi.getPublicTravelBriefing({
        trip: activeTrip,
        includeAi,
        language,
      });
      setBriefing(res);
      setComparedDates(res.alternativeDates);
      setStatusNotice(`Travel briefing updated at ${res.generatedAtManila}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate travel briefing.');
    } finally {
      setLoadingBriefing(false);
    }
  };

  const handleCompareDates = async () => {
    if (!activeTrip) return;
    setLoadingCompare(true);
    setError(null);
    try {
      const res = await skyguardApi.compareTravelDates({
        departureCode: activeTrip.departureCode,
        destinationCode: activeTrip.destinationCode,
      });
      setComparedDates(res.dates);
      setStatusNotice(`Compared 7-day forecast dates for ${activeTrip.departureCode} → ${activeTrip.destinationCode}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to compare travel dates.');
    } finally {
      setLoadingCompare(false);
    }
  };

  const handleAddTrip = () => {
    const next = createDefaultTrip(trips.length + 1);
    setTrips((prev) => [...prev, next]);
    setActiveTripId(next.id);
    setStatusNotice('Added a new temporary session trip.');
  };

  const handleRemoveTrip = () => {
    if (!activeTrip) return;
    if (trips.length <= 1) {
      const fresh = createDefaultTrip(1);
      setTrips([fresh]);
      setActiveTripId(fresh.id);
      setBriefing(null);
      setStatusNotice('Reset to a blank session trip.');
      return;
    }
    const remaining = trips.filter((t) => t.id !== activeTrip.id);
    setTrips(remaining);
    setActiveTripId(remaining[0].id);
    setBriefing(null);
    setStatusNotice('Removed trip from current browser session.');
  };

  const handleClearTrips = () => {
    const fresh = createDefaultTrip(1);
    setTrips([fresh]);
    setActiveTripId(fresh.id);
    setBriefing(null);
    setComparedDates([]);
    try {
      window.sessionStorage.removeItem(SESSION_TRIPS_STORAGE_KEY);
    } catch {
      // ignore
    }
    setStatusNotice('Cleared all temporary session trips.');
  };

  const handleDownloadPdf = async () => {
    if (!activeTrip) return;
    const report = await skyguardApi.generatePublicReport({
      reportType: 'travel_briefing',
      trip: activeTrip,
    });
    downloadReportPdf(report);
  };

  const handleCopySummary = async () => {
    if (!activeTrip) return;
    const report = await skyguardApi.generatePublicReport({
      reportType: 'travel_briefing',
      trip: activeTrip,
    });
    const ok = await copyReportText(report);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-bold text-[#08243B] dark:text-white">
            Public Batanes Trip Planner &amp; Weather Briefing
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Zero account required · Trips stay strictly in your temporary browser session (never shared with other visitors)
          </p>
        </div>

        {/* Trip Session Management Controls */}
        <div className="flex flex-wrap items-center gap-2 no-print">
          <button
            type="button"
            onClick={handleAddTrip}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-[#0F4C81] dark:text-[#70E9CE] hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Another Trip</span>
          </button>
          <button
            type="button"
            onClick={handleRemoveTrip}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Remove Trip</span>
          </button>
          <button
            type="button"
            onClick={handleClearTrips}
            className="px-3 py-2 text-xs font-medium rounded-lg border border-red-200 dark:border-red-900/50 bg-white dark:bg-slate-900 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
          >
            Clear Trips
          </button>
        </div>
      </div>

      {/* Temporary Session Trip Tabs */}
      {trips.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 no-print">
          {trips.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTripId(t.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                t.id === activeTrip?.id
                  ? 'border-[#0F4C81] bg-[#0F4C81] text-white'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
              }`}
            >
              {t.title} ({t.departureCode}→{t.destinationCode})
            </button>
          ))}
        </div>
      )}

      {/* Trip Input Form */}
      {activeTrip && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Trip Title
              </label>
              <input
                type="text"
                value={activeTrip.title}
                onChange={(e) => updateActiveTrip({ title: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-[#08243B] dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Departure Airport
              </label>
              <select
                value={activeTrip.departureCode}
                onChange={(e) =>
                  updateActiveTrip({ departureCode: e.target.value as FlightAirportCode })
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-[#08243B] dark:text-white"
              >
                {FLIGHT_AIRPORTS.map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.code} — {a.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Destination Airport
              </label>
              <select
                value={activeTrip.destinationCode}
                onChange={(e) =>
                  updateActiveTrip({ destinationCode: e.target.value as FlightAirportCode })
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-[#08243B] dark:text-white"
              >
                {FLIGHT_AIRPORTS.map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.code} — {a.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Departure Date (PHT)
              </label>
              <input
                type="date"
                value={activeTrip.departureDate}
                onChange={(e) => updateActiveTrip({ departureDate: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-[#08243B] dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Return Date (Optional)
              </label>
              <input
                type="date"
                value={activeTrip.returnDate}
                onChange={(e) => updateActiveTrip({ returnDate: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-[#08243B] dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Departure / Arrival Time
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="time"
                  value={activeTrip.departureTime}
                  onChange={(e) => updateActiveTrip({ departureTime: e.target.value })}
                  className="w-full px-2 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-[#08243B] dark:text-white"
                />
                <input
                  type="time"
                  value={activeTrip.arrivalTime}
                  onChange={(e) => updateActiveTrip({ arrivalTime: e.target.value })}
                  className="w-full px-2 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-[#08243B] dark:text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Flight Number (Optional)
              </label>
              <input
                type="text"
                placeholder="e.g. PR 2932"
                value={activeTrip.flightNumberOptional}
                onChange={(e) => updateActiveTrip({ flightNumberOptional: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-[#08243B] dark:text-white"
              />
            </div>
          </div>

          {/* Travel Preferences */}
          <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={activeTrip.preferences.includeMarine}
                onChange={(e) =>
                  updateActiveTrip({
                    preferences: { ...activeTrip.preferences, includeMarine: e.target.checked },
                  })
                }
              />
              <span>Include Sabtang / Itbayat Marine Crossing Guidance</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={activeTrip.preferences.lightPacking}
                onChange={(e) =>
                  updateActiveTrip({
                    preferences: { ...activeTrip.preferences, lightPacking: e.target.checked },
                  })
                }
              />
              <span>Turboprop Light Packing Tips</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={activeTrip.preferences.outdoorPhotography}
                onChange={(e) =>
                  updateActiveTrip({
                    preferences: {
                      ...activeTrip.preferences,
                      outdoorPhotography: e.target.checked,
                    },
                  })
                }
              />
              <span>Outdoor / Coastal Photography</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={activeTrip.preferences.familyTravel}
                onChange={(e) =>
                  updateActiveTrip({
                    preferences: { ...activeTrip.preferences, familyTravel: e.target.checked },
                  })
                }
              />
              <span>Family / Senior Travel</span>
            </label>
          </div>

          {/* All Primary Action Buttons */}
          <div className="flex flex-wrap items-center gap-2.5 pt-2 no-print">
            <button
              type="button"
              disabled={loadingBriefing}
              onClick={() => void handleGenerateBriefing(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg bg-[#0F4C81] hover:bg-[#1460a3] text-white cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="w-4 h-4 text-[#70E9CE]" />
              <span>{loadingBriefing ? 'Generating Briefing...' : 'Generate Travel Briefing'}</span>
            </button>

            <button
              type="button"
              disabled={loadingCompare}
              onClick={() => void handleCompareDates()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold rounded-lg bg-[#006E70] hover:bg-[#008688] text-white cursor-pointer disabled:opacity-50"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>{loadingCompare ? 'Comparing...' : 'Compare Travel Dates'}</span>
            </button>

            <button
              type="button"
              disabled={loadingBriefing}
              onClick={() => void handleGenerateBriefing(false)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingBriefing ? 'animate-spin' : ''}`} />
              <span>Refresh Weather</span>
            </button>

            <button
              type="button"
              onClick={printCurrentView}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Briefing</span>
            </button>

            <button
              type="button"
              onClick={() => void handleDownloadPdf()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold rounded-lg border border-[#0F4C81]/30 bg-white dark:bg-slate-950 text-[#0F4C81] dark:text-[#70E9CE] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download PDF</span>
            </button>

            <button
              type="button"
              onClick={() => void handleCopySummary()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied!' : 'Copy Summary'}</span>
            </button>
          </div>
        </section>
      )}

      {error && (
        <div
          role="alert"
          className="p-4 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-xs text-red-800 dark:text-red-200"
        >
          {error}
        </div>
      )}

      {statusNotice && (
        <div className="p-3 rounded-lg border border-[#006E70]/30 bg-[#006E70]/8 text-xs text-[#08243B] dark:text-[#70E9CE]">
          {statusNotice}
        </div>
      )}

      {/* Briefing Output */}
      {briefing && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#08243B] dark:text-white">
                  Departure: {briefing.departureWeather.airport.name}
                </h2>
                <AdvisoryLabel band={briefing.departureWeather.risk.overallBand} />
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {briefing.departureWeather.dataAvailabilityNote}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#08243B] dark:text-white">
                  Destination: {briefing.destinationWeather.airport.name}
                </h2>
                <AdvisoryLabel band={briefing.destinationWeather.risk.overallBand} />
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {briefing.destinationWeather.dataAvailabilityNote}
              </p>
              {briefing.marineSummary && (
                <p className="text-xs font-mono-tabular text-[#006E70] dark:text-[#70E9CE]">
                  Marine State: Wave {briefing.marineSummary.waveHeightM?.toFixed(2) ?? 'N/A'} m (
                  {briefing.marineSummary.douglasLabel}) · {briefing.marineSummary.crossingSummary}
                </p>
              )}
            </div>
          </div>

          {briefing.aiBriefing && (
            <section className="rounded-xl border border-[#006E70]/35 bg-white dark:bg-slate-900 p-6 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-[#006E70] dark:text-[#70E9CE]">
                  AI Travel Weather Briefing ({briefing.aiBriefing.capabilityCode})
                </span>
                <span className="font-mono-tabular text-slate-500">
                  {briefing.aiBriefing.generatedAtManila} · {briefing.aiBriefing.model}
                </span>
              </div>
              <p className="text-sm text-[#08243B] dark:text-slate-100 leading-relaxed">
                {briefing.aiBriefing.summary}
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
                {briefing.aiBriefing.sections.map((s) => (
                  <div key={s.heading} className="space-y-1">
                    <h3 className="text-xs font-bold text-[#0F4C81] dark:text-[#70E9CE]">
                      {s.heading}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {s.body}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Clothing, Packing Checklist & Reminders */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2.5">
              <h2 className="text-sm font-bold text-[#08243B] dark:text-white">
                Recommended Clothing
              </h2>
              <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                {briefing.recommendedClothing.map((item) => (
                  <li key={item}>• {item}</li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2.5">
              <h2 className="text-sm font-bold text-[#08243B] dark:text-white">
                Packing Checklist
              </h2>
              <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                {briefing.packingChecklist.map((item) => (
                  <li key={item}>✓ {item}</li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2.5">
              <h2 className="text-sm font-bold text-[#08243B] dark:text-white">
                Preparation Reminders
              </h2>
              <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                {briefing.preparationReminders.map((item) => (
                  <li key={item}>• {item}</li>
                ))}
              </ul>
            </div>
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400">
            {briefing.complianceDisclaimer}
          </p>
        </div>
      )}

      {/* 7-Day Alternative Travel Date Comparison Table */}
      {comparedDates.length > 0 && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold text-[#08243B] dark:text-white">
            7-Day Alternative Travel Date Comparison ({activeTrip?.departureCode} →{' '}
            {activeTrip?.destinationCode})
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-[#F0F5F6] dark:bg-slate-950 text-slate-600 dark:text-slate-400">
                  <th className="py-2.5 px-5 font-medium">Date (PHT)</th>
                  <th className="py-2.5 px-4 font-medium">Departure Weather</th>
                  <th className="py-2.5 px-4 font-medium">Destination Weather</th>
                  <th className="py-2.5 px-4 font-medium text-right">Dest Temp</th>
                  <th className="py-2.5 px-4 font-medium text-right">Max Wind / Gust</th>
                  <th className="py-2.5 px-4 font-medium text-right">Rain / Wave</th>
                  <th className="py-2.5 px-5 font-medium text-right">Band</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {comparedDates.map((d) => (
                  <tr
                    key={d.dateKey}
                    className={
                      d.dateKey === activeTrip?.departureDate
                        ? 'bg-[#0F4C81]/8 dark:bg-slate-800/70 font-semibold'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }
                  >
                    <td className="py-2.5 px-5 whitespace-nowrap">
                      {d.weekdayShort}, {d.manilaDateLabel}
                    </td>
                    <td className="py-2.5 px-4">{d.departureCondition}</td>
                    <td className="py-2.5 px-4">{d.destinationCondition}</td>
                    <td className="py-2.5 px-4 text-right font-mono-tabular">
                      {d.destTempMinC ?? '—'}–{d.destTempMaxC ?? '—'}°C
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-tabular">
                      {d.destMaxWindKt ?? '—'} / {d.destMaxGustKt ?? '—'} kt
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-tabular">
                      {d.destRainMm !== null ? `${d.destRainMm.toFixed(1)} mm` : '—'} ·{' '}
                      {d.destWaveMaxM !== null ? `${d.destWaveMaxM.toFixed(2)} m` : '—'}
                    </td>
                    <td className="py-2.5 px-5 text-right">
                      <AdvisoryLabel band={d.advisoryBand} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
