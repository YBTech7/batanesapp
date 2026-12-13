import { useCallback, useEffect, useState } from 'react';
import { Bell, ExternalLink, Play, Plus, RefreshCw, Trash2 } from 'lucide-react';
import type {
  AirlineAdapterStatus,
  AlertSubscription,
  AuthUser,
  IntegrationHealthSnapshot,
  MetarObservation,
  NotificationLogRecord,
  StationId,
} from '../shared/types.ts';
import { AVIATION_COMPLIANCE_NOTICE, BATANES_STATIONS } from '../shared/weatherMath.ts';
import { skyguardApi } from '../lib/api.ts';
import { AdvisoryLabel } from './AdvisoryBadge.tsx';

interface FlightsAlertsViewProps {
  publicStations?: import('../shared/types.ts').StationSummarySnapshot[];
  user: AuthUser | null;
  onOpenAuth: () => void;
}

export function FlightsAlertsView({ publicStations, user, onOpenAuth }: FlightsAlertsViewProps) {
  const [adapters, setAdapters] = useState<AirlineAdapterStatus[]>([]);
  const [metars, setMetars] = useState<MetarObservation[]>([]);
  const [metarNote, setMetarNote] = useState<string>('');
  const [testingId, setTestingId] = useState<string | null>(null);
  const [adapterError, setAdapterError] = useState<string | null>(null);

  const [subscriptions, setSubscriptions] = useState<AlertSubscription[]>([]);
  const [notifications, setNotifications] = useState<NotificationLogRecord[]>([]);
  const [notifProvider, setNotifProvider] =
    useState<IntegrationHealthSnapshot['notifications'] | null>(null);
  const [subError, setSubError] = useState<string | null>(null);
  const [subSuccess, setSubSuccess] = useState<string | null>(null);
  const [sweeping, setSweeping] = useState(false);

  // New Subscription Form
  const [stationId, setStationId] = useState<StationId>('basco_airport');
  const [label, setLabel] = useState('Basco Wind & Rain Watch');
  const [channel, setChannel] = useState<'in_app' | 'email' | 'sms' | 'browser_push'>('in_app');
  const [destination, setDestination] = useState('');
  const [minWindKt, setMinWindKt] = useState(18);
  const [minGustKt, setMinGustKt] = useState(24);
  const [minRainMm, setMinRainMm] = useState(4);
  const [minWaveM, setMinWaveM] = useState(2.0);
  const [saving, setSaving] = useState(false);

  const loadAdapters = useCallback(async () => {
    try {
      setAdapterError(null);
      const [res, metarRes] = await Promise.all([
        skyguardApi.getAirlineStatuses(),
        skyguardApi.getOfficialMetars(false),
      ]);
      setAdapters(res.adapters);
      setMetars(metarRes.observations);
      setMetarNote(metarRes.note);
    } catch (err) {
      setAdapterError(err instanceof Error ? err.message : 'Unable to load airline adapters.');
    }
  }, []);

  const loadUserAlerts = useCallback(async () => {
    if (!user) {
      setSubscriptions([]);
      setNotifications([]);
      return;
    }
    try {
      const [subsRes, notifsRes] = await Promise.all([
        skyguardApi.getSubscriptions(),
        skyguardApi.getNotifications(),
      ]);
      setSubscriptions(subsRes.subscriptions);
      setNotifications(notifsRes.notifications);
      setNotifProvider(notifsRes.providerStatus);
    } catch (err) {
      setSubError(err instanceof Error ? err.message : 'Unable to load alert subscriptions.');
    }
  }, [user]);

  useEffect(() => {
    void loadAdapters();
  }, [loadAdapters]);

  useEffect(() => {
    void loadUserAlerts();
  }, [loadUserAlerts]);

  const handleTestAdapter = async (id: string) => {
    setTestingId(id);
    try {
      const updated = await skyguardApi.testAirlineAdapter(id);
      setAdapters((prev) => prev.map((a) => (a.id === id ? updated : a)));
      if (updated.metars) {
        setMetars(updated.metars);
      }
    } catch (err) {
      setAdapterError(err instanceof Error ? err.message : 'Adapter test failed.');
    } finally {
      setTestingId(null);
    }
  };

  const handleRequestBrowserPermission = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setSubError('Browser notifications are not supported in this runtime.');
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm === 'granted') {
      setSubSuccess('Browser push notification permission granted for this device.');
    } else {
      setSubError(`Browser notification permission status: ${perm}.`);
    }
  };

  const handleCreateSubscription = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubError(null);
    setSubSuccess(null);
    setSaving(true);
    try {
      const res = await skyguardApi.createSubscription({
        stationId,
        label: label.trim(),
        channel,
        destination: channel === 'in_app' || channel === 'browser_push' ? '' : destination.trim(),
        minWindKt: Number(minWindKt),
        minGustKt: Number(minGustKt),
        minRainMm: Number(minRainMm),
        minWaveM: Number(minWaveM),
        enabled: true,
      });
      setSubscriptions((prev) => [res.subscription, ...prev]);
      setSubSuccess('Alert subscription saved to your account.');
    } catch (err) {
      setSubError(err instanceof Error ? err.message : 'Unable to create subscription.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleSub = async (sub: AlertSubscription) => {
    try {
      const res = await skyguardApi.updateSubscription(sub.id, { enabled: !sub.enabled });
      setSubscriptions((prev) => prev.map((s) => (s.id === sub.id ? res.subscription : s)));
    } catch (err) {
      setSubError(err instanceof Error ? err.message : 'Unable to update subscription.');
    }
  };

  const handleUnsubscribeToken = async (sub: AlertSubscription) => {
    if (!sub.unsubscribeToken) return;
    try {
      await skyguardApi.unsubscribeByToken(sub.unsubscribeToken);
      setSubscriptions((prev) =>
        prev.map((s) => (s.id === sub.id ? { ...s, enabled: false } : s))
      );
      setSubSuccess(`Unsubscribed "${sub.label}" via unsubscribe token.`);
    } catch (err) {
      setSubError(err instanceof Error ? err.message : 'Unable to unsubscribe.');
    }
  };

  const handleDeleteSub = async (id: string) => {
    try {
      await skyguardApi.deleteSubscription(id);
      setSubscriptions((prev) => prev.filter((s) => s.id !== id));
    } catch (err) {
      setSubError(err instanceof Error ? err.message : 'Unable to delete subscription.');
    }
  };

  const handleRunEvaluation = async () => {
    setSweeping(true);
    setSubError(null);
    setSubSuccess(null);
    try {
      const res = await skyguardApi.triggerMonitoringSweep();
      setSubSuccess(res.run.summary);
      await loadUserAlerts();
    } catch (err) {
      setSubError(err instanceof Error ? err.message : 'Monitoring evaluation failed.');
    } finally {
      setSweeping(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Section 1: Live NOAA Official METARs + Authorized Airline Adapters */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
              Official Aviation Feeds, Airline Adapters &amp; Weather Alerts
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-3xl">
              {AVIATION_COMPLIANCE_NOTICE}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadAdapters()}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh Live Feeds</span>
          </button>
        </div>

        {adapterError && (
          <div
            role="alert"
            className="p-3.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-xs text-red-800 dark:text-red-200"
          >
            {adapterError}
          </div>
        )}

        {/* Official Aviation Weather Center METAR Observations */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Official Airport METAR Observations (NOAA Aviation Weather Center)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {metarNote ||
                  'Querying RPUO (Basco), RPUY (Itbayat), RPLL (Manila), RPLC (Clark), and RPLI (Laoag)'}
              </p>
            </div>
            <span className="text-xs font-mono-tabular text-emerald-700 dark:text-emerald-400">
              {metars.length} reporting
            </span>
          </div>

          {metars.length === 0 ? (
            <p className="px-6 py-4 text-xs text-slate-500 dark:text-slate-400">
              No active METAR bulletins returned for the monitored Philippine airport codes. Batanes
              stations continue using live Open-Meteo numerical model telemetry.
            </p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {metars.map((m) => (
                <div key={m.icaoId} className="px-6 py-3.5 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {m.icaoId} — {m.stationLabel}
                    </span>
                    <span className="font-mono-tabular text-slate-500 dark:text-slate-400">
                      {m.observedAtManila} · {m.flightCategory ?? 'METAR'}
                    </span>
                  </div>
                  <div className="font-mono-tabular text-xs text-slate-700 dark:text-slate-300 break-all">
                    {m.rawOb}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Carrier & Official Portal Adapters */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Carrier &amp; Official Aviation Feed Adapters
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Honest integration state — zero fabricated flight schedules or clearance claims
            </span>
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {adapters.map((adapter) => (
              <div
                key={adapter.id}
                className="px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-1 max-w-2xl">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {adapter.providerName}
                    </span>
                    <span className="text-xs font-mono-tabular text-slate-500">
                      {adapter.carrierCode} · {adapter.routesCovered}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {adapter.message}
                  </p>
                  {adapter.missingEnvVars.length > 0 && (
                    <div className="text-xs font-mono-tabular text-amber-700 dark:text-amber-400">
                      Required server credentials: {adapter.missingEnvVars.join(', ')}
                    </div>
                  )}
                  {adapter.flights.length > 0 && (
                    <div className="pt-2 space-y-1">
                      {adapter.flights.map((fl) => (
                        <div
                          key={`${fl.flightNumber}-${fl.scheduledDepartureManila}`}
                          className="text-xs font-mono-tabular text-slate-800 dark:text-slate-200"
                        >
                          {fl.flightNumber} ({fl.departureAirport} → {fl.arrivalAirport}) ·{' '}
                          {fl.officialStatus} · Updated {fl.lastProviderUpdateManila}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <span
                    className={`text-xs font-medium ${
                      adapter.status === 'CONFIGURED_READY'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : adapter.status === 'UPSTREAM_ERROR'
                          ? 'text-red-700 dark:text-red-400'
                          : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {adapter.status === 'CONFIGURED_READY'
                      ? '● Ready'
                      : adapter.status === 'UPSTREAM_ERROR'
                        ? '✖ Upstream Error'
                        : '▲ Credentials Required'}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleTestAdapter(adapter.id)}
                    disabled={testingId === adapter.id}
                    className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                  >
                    {testingId === adapter.id ? 'Checking...' : 'Check Adapter'}
                  </button>
                  <a
                    href={adapter.officialVerificationUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#0F4C81] dark:text-sky-400 hover:underline whitespace-nowrap"
                  >
                    <span>Official Portal</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {publicStations ? <section className="space-y-3">
        <h2 className="text-lg font-bold">Station weather alerts</h2>
        <p className="text-sm">Model estimates for this visit. Check <a className="underline" href="https://www.pagasa.dost.gov.ph/tropical-cyclone/severe-weather-bulletin">PAGASA bulletins</a> for official warnings.</p>
        {!publicStations.length && <p>No station updates available yet.</p>}
        {publicStations.map(s => <article key={s.station.id} className="rounded-lg border p-4 text-sm">
          <strong>{s.station.municipality} ({s.station.code}) · {s.advisoryBand}</strong>
          <p>{s.observedAtManila} · {s.conditionLabel} · Gusts {s.windGustsKt ?? 'N/A'} kt · Thunderstorm indicator {s.thunderstormRisk}</p>
        </article>)}
      </section> : (
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Personal Weather Alert Subscriptions
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {notifProvider
                ? notifProvider.statusLabel
                : 'Define custom wind, gust, rainfall, and wave thresholds for any Batanes station.'}
            </p>
          </div>
          {user && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleRequestBrowserPermission()}
                className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Enable Browser Alerts
              </button>
              <button
                type="button"
                onClick={() => void handleRunEvaluation()}
                disabled={sweeping}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#0F4C81] hover:bg-[#135d9e] text-white disabled:opacity-50 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{sweeping ? 'Evaluating Live Weather...' : 'Evaluate Thresholds Now'}</span>
              </button>
            </div>
          )}
        </div>

        {!user ? (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-3">
            <Bell className="w-6 h-6 mx-auto text-slate-400" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Sign in to manage isolated weather alert subscriptions
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Subscriptions, quiet hours, and alert logs are strictly isolated per authenticated
              user account.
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
            {/* Create Subscription Form */}
            <form
              onSubmit={(e) => void handleCreateSubscription(e)}
              className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <Plus className="w-4 h-4 text-slate-500" />
                <span>Create Alert Rule</span>
              </div>

              {subError && (
                <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                  {subError}
                </div>
              )}
              {subSuccess && (
                <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-300">
                  {subSuccess}
                </div>
              )}

              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Alert Name
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Station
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
                    Channel
                  </label>
                  <select
                    value={channel}
                    onChange={(e) =>
                      setChannel(e.target.value as 'in_app' | 'email' | 'sms' | 'browser_push')
                    }
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                  >
                    <option value="in_app">In-App Log (Active)</option>
                    <option value="browser_push">Browser Notification</option>
                    <option value="email">Email (Dry-Run Queue)</option>
                    <option value="sms">SMS (Dry-Run Queue)</option>
                  </select>
                </div>
              </div>

              {(channel === 'email' || channel === 'sms') && (
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    {channel === 'email' ? 'Email Destination' : 'PH Mobile Number'}
                  </label>
                  <input
                    type={channel === 'email' ? 'email' : 'tel'}
                    required
                    value={destination}
                    onChange={(e) => setDestination(e.target.value)}
                    placeholder={channel === 'email' ? 'ops@example.com' : '+639171234567'}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs text-slate-600 dark:text-slate-400">
                    Wind ≥ (kt)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={100}
                    step={1}
                    value={minWindKt}
                    onChange={(e) => setMinWindKt(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-slate-600 dark:text-slate-400">
                    Gusts ≥ (kt)
                  </label>
                  <input
                    type="number"
                    min={8}
                    max={130}
                    step={1}
                    value={minGustKt}
                    onChange={(e) => setMinGustKt(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-slate-600 dark:text-slate-400">
                    Rain ≥ (mm/h)
                  </label>
                  <input
                    type="number"
                    min={0.5}
                    max={100}
                    step={0.5}
                    value={minRainMm}
                    onChange={(e) => setMinRainMm(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-slate-600 dark:text-slate-400">
                    Wave ≥ (m)
                  </label>
                  <input
                    type="number"
                    min={0.3}
                    max={12}
                    step={0.1}
                    value={minWaveM}
                    onChange={(e) => setMinWaveM(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full py-2.5 text-xs font-semibold rounded-lg bg-[#0F4C81] hover:bg-[#135d9e] text-white disabled:opacity-50 cursor-pointer"
              >
                {saving ? 'Saving Subscription...' : 'Save Subscription'}
              </button>
            </form>

            {/* Right: Active Subscriptions + Notification Log */}
            <div className="lg:col-span-7 space-y-6">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex justify-between items-center">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Your Subscriptions ({subscriptions.length})
                  </h3>
                  <span className="text-xs text-slate-500">Scoped to {user.email}</span>
                </div>

                {subscriptions.length === 0 ? (
                  <p className="p-6 text-xs text-slate-500 dark:text-slate-400">
                    No alert subscriptions configured yet. Create your first station rule on the left.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800">
                    {subscriptions.map((sub) => (
                      <div
                        key={sub.id}
                        className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="space-y-0.5">
                          <div className="text-sm font-semibold text-slate-900 dark:text-white">
                            {sub.label}{' '}
                            {!sub.enabled && (
                              <span className="text-xs font-normal text-slate-500">(Paused)</span>
                            )}
                          </div>
                          <div className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                            {sub.stationId} · Wind ≥ {sub.minWindKt}kt · Gust ≥ {sub.minGustKt}kt ·
                            Rain ≥ {sub.minRainMm}mm · Wave ≥ {sub.minWaveM}m · {sub.channel}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void handleToggleSub(sub)}
                            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            {sub.enabled ? 'Disable' : 'Enable'}
                          </button>
                          {sub.enabled && sub.unsubscribeToken && (
                            <button
                              type="button"
                              onClick={() => void handleUnsubscribeToken(sub)}
                              className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              Unsubscribe
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleDeleteSub(sub.id)}
                            aria-label={`Delete ${sub.label}`}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex justify-between items-center">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Triggered Alert &amp; Trip Reminder Log ({notifications.length})
                  </h3>
                  <span className="text-xs text-slate-500">External sending disabled by policy</span>
                </div>
                {notifications.length === 0 ? (
                  <p className="p-6 text-xs text-slate-500 dark:text-slate-400">
                    No thresholds or trip reminders have triggered yet. Click &ldquo;Evaluate
                    Thresholds Now&rdquo; to check live Batanes telemetry against your rules and
                    saved trips.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-80 overflow-y-auto">
                    {notifications.map((n) => (
                      <div key={n.id} className="px-5 py-3.5 space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {n.title}
                          </span>
                          <AdvisoryLabel band={n.severity} />
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400">{n.message}</p>
                        <div className="text-[11px] font-mono-tabular text-slate-500">
                          {n.createdAtManila} · {n.category} · {n.channel} ({n.destinationMasked}) ·{' '}
                          {n.deliveryStatus}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </section>)}
    </div>
  );
}
