import { useCallback, useEffect, useState } from 'react';
import { Calendar, Plane, Plus, Trash2 } from 'lucide-react';
import type {
  AuthUser,
  SavedTrip,
  StationId,
  StationWeatherBundle,
} from '../shared/types.ts';
import {
  AVIATION_COMPLIANCE_NOTICE,
  BATANES_STATIONS,
  daysUntilManilaDate,
  getManilaDateKey,
} from '../shared/weatherMath.ts';
import { skyguardApi } from '../lib/api.ts';
import { AdvisoryLabel } from './AdvisoryBadge.tsx';

interface TripsPlannerViewProps {
  user: AuthUser | null;
  bundle: StationWeatherBundle | null;
  onOpenAuth: () => void;
  onNavigateAI: () => void;
}

export const ROUTE_PRESETS = [
  'Manila (MNL) → Basco (BSO)',
  'Basco (BSO) → Manila (MNL)',
  'Clark (CRK) → Basco (BSO)',
  'Basco (BSO) → Clark (CRK)',
  'Basco (RPUO) ↔ Itbayat (RPUY)',
  'Ivana Port ↔ Sabtang Faluwa Crossing',
];

export function TripsPlannerView({
  user,
  bundle,
  onOpenAuth,
  onNavigateAI,
}: TripsPlannerViewProps) {
  const [trips, setTrips] = useState<SavedTrip[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Default travel date = 3 days from now (Manila date)
  const defaultDate = (() => {
    const d = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
    return getManilaDateKey(d);
  })();

  const [title, setTitle] = useState('Basco Business Trip');
  const [route, setRoute] = useState(ROUTE_PRESETS[0]);
  const [stationId, setStationId] = useState<StationId>('basco_airport');
  const [travelDate, setTravelDate] = useState(defaultDate);
  const [flightNumberOptional, setFlightNumberOptional] = useState('');
  const [remind7d, setRemind7d] = useState(true);
  const [remind3d, setRemind3d] = useState(true);
  const [remindSameDay, setRemindSameDay] = useState(true);
  const [notifyWeatherChange, setNotifyWeatherChange] = useState(true);
  const [notes, setNotes] = useState('');

  const loadTrips = useCallback(async () => {
    if (!user) {
      setTrips([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await skyguardApi.getTrips();
      setTrips(res.trips);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load saved trips.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadTrips();
  }, [loadTrips]);

  const handleCreateTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSaving(true);
    try {
      const res = await skyguardApi.createTrip({
        title: title.trim(),
        route: route.trim(),
        stationId,
        travelDate,
        flightNumberOptional: flightNumberOptional.trim(),
        remind7d,
        remind3d,
        remindSameDay,
        notifyWeatherChange,
        notes: notes.trim(),
      });
      setTrips((prev) =>
        [...prev, res.trip].sort((a, b) => a.travelDate.localeCompare(b.travelDate))
      );
      setNotes('');
      setFlightNumberOptional('');
      setSuccess('Saved trip added. Automated reminders will evaluate during monitoring sweeps.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save trip.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteTrip = async (id: string) => {
    try {
      await skyguardApi.deleteTrip(id);
      setTrips((prev) => prev.filter((t) => t.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete trip.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Saved Trips &amp; Batanes Flight Weather Planner
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-3xl">
            Track upcoming Manila/Clark–Basco flights or island crossings with 7-day, 3-day,
            same-day, and weather-change reminders. {AVIATION_COMPLIANCE_NOTICE}
          </p>
        </div>

        <button
          type="button"
          onClick={onNavigateAI}
          className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#0F4C81] hover:bg-[#135d9e] text-white cursor-pointer whitespace-nowrap shrink-0"
        >
          Run AI-09 Personalized Travel Briefing →
        </button>
      </div>

      {!user ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center space-y-3">
          <Plane className="w-7 h-7 mx-auto text-slate-400" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Sign in to save Batanes trips and travel reminders
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Saved trips are strictly isolated to your authenticated account and power AI-09
            Personalized Travel Briefings plus automated 7-day, 3-day, and same-day reminders.
          </p>
          <button
            type="button"
            onClick={onOpenAuth}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#0F4C81] hover:bg-[#135d9e] text-white cursor-pointer"
          >
            Sign In or Create Account
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Create Saved Trip Form */}
          <form
            onSubmit={(e) => void handleCreateTrip(e)}
            className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <Plus className="w-4 h-4 text-slate-500" />
              <span>Add Upcoming Batanes Trip</span>
            </div>

            {error && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300"
              >
                {error}
              </div>
            )}
            {success && (
              <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-300">
                {success}
              </div>
            )}

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Trip Title
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={90}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Corridor / Route
              </label>
              <select
                value={route}
                onChange={(e) => setRoute(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
              >
                {ROUTE_PRESETS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Monitored Station
                </label>
                <select
                  value={stationId}
                  onChange={(e) => setStationId(e.target.value as StationId)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                >
                  {BATANES_STATIONS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.municipality} ({s.code})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Travel Date (PHT)
                </label>
                <input
                  type="date"
                  required
                  value={travelDate}
                  onChange={(e) => setTravelDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono-tabular rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Flight Reference (Optional — verify officially with carrier)
              </label>
              <input
                type="text"
                maxLength={24}
                value={flightNumberOptional}
                onChange={(e) => setFlightNumberOptional(e.target.value)}
                placeholder="e.g., PR 2932"
                className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
              />
            </div>

            <div className="space-y-2 pt-1 text-xs">
              <div className="font-medium text-slate-700 dark:text-slate-300">
                Automated Trip Reminders
              </div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={remind7d}
                  onChange={(e) => setRemind7d(e.target.checked)}
                />
                <span>7-Day Advance Weather Outlook</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={remind3d}
                  onChange={(e) => setRemind3d(e.target.checked)}
                />
                <span>3-Day Pre-Departure Check</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={remindSameDay}
                  onChange={(e) => setRemindSameDay(e.target.checked)}
                />
                <span>Same-Day Travel Window Alert</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={notifyWeatherChange}
                  onChange={(e) => setNotifyWeatherChange(e.target.checked)}
                />
                <span>Notify on Significant Weather Forecast Revisions</span>
              </label>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Travel Notes (Optional)
              </label>
              <textarea
                rows={2}
                maxLength={400}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Buffer day, Sabtang ferry transfer, hotel contact..."
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 text-xs font-semibold rounded-lg bg-[#0F4C81] hover:bg-[#135d9e] text-white disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving Trip...' : 'Save Trip to Account'}
            </button>
          </form>

          {/* Saved Trips List with Live 7-Day Weather Overlay */}
          <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <Calendar className="w-4 h-4 text-slate-500" />
                <span>Your Saved Trips ({trips.length})</span>
              </div>
              <span className="text-xs text-slate-500">Isolated to {user.email}</span>
            </div>

            {loading ? (
              <div className="p-8 text-center text-xs text-slate-500">Loading saved trips...</div>
            ) : trips.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No upcoming Batanes trips saved yet. Add a trip on the left to attach 7-day
                forecast tracking and automated reminders.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {trips.map((trip) => {
                  const daysAway = daysUntilManilaDate(trip.travelDate);
                  const matchedForecast =
                    bundle && bundle.station.id === trip.stationId
                      ? bundle.daily7d.find((d) => d.dateKey === trip.travelDate)
                      : undefined;
                  return (
                    <div key={trip.id} className="p-5 space-y-2.5">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="text-sm font-semibold text-slate-900 dark:text-white">
                            {trip.title}{' '}
                            {trip.flightNumberOptional && (
                              <span className="font-mono-tabular text-xs font-normal text-slate-500">
                                · {trip.flightNumberOptional}
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                            {trip.route} ·{' '}
                            <span className="font-mono-tabular">{trip.travelDate}</span> (
                            {daysAway === 0
                              ? 'Today'
                              : daysAway > 0
                                ? `in ${daysAway} day${daysAway === 1 ? '' : 's'}`
                                : `${Math.abs(daysAway)}d ago`}
                            )
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          {matchedForecast && <AdvisoryLabel band={matchedForecast.advisoryBand} />}
                          <button
                            type="button"
                            onClick={() => void handleDeleteTrip(trip.id)}
                            aria-label={`Delete trip ${trip.title}`}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {matchedForecast && (
                        <div className="text-xs font-mono-tabular text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-950/70 rounded-lg px-3 py-2 border border-slate-200 dark:border-slate-800">
                          Forecast Preview: {matchedForecast.conditionLabel} · Max Wind/Gust{' '}
                          {matchedForecast.windSpeedMaxKt ?? 'N/A'}/
                          {matchedForecast.windGustsMaxKt ?? 'N/A'} kt · Rain{' '}
                          {matchedForecast.precipitationSumMm ?? 'N/A'} mm · Max Wave{' '}
                          {matchedForecast.waveHeightMaxM ?? 'N/A'} m
                        </div>
                      )}

                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Reminders:{' '}
                        {[
                          trip.remind7d ? '7-day' : null,
                          trip.remind3d ? '3-day' : null,
                          trip.remindSameDay ? 'Same-day' : null,
                          trip.notifyWeatherChange ? 'Weather-change' : null,
                        ]
                          .filter(Boolean)
                          .join(' · ') || 'None'}
                      </div>
                      {trip.notes && (
                        <p className="text-xs text-slate-600 dark:text-slate-400">{trip.notes}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
