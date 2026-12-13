import { useEffect, useState } from 'react';
import { HelpCircle, LogOut, Save, Shield, User } from 'lucide-react';
import type { AILanguage, AuthUser, StationId, UserPreferences } from '../shared/types.ts';
import { AVIATION_COMPLIANCE_NOTICE, BATANES_STATIONS } from '../shared/weatherMath.ts';
import { skyguardApi } from '../lib/api.ts';

interface AccountSettingsViewProps {
  publicMode?: boolean;
  user: AuthUser | null;
  preferences: UserPreferences | null;
  initialSubTab?: 'profile' | 'help' | 'privacy';
  onOpenAuth: () => void;
  onUserUpdated: (user: AuthUser) => void;
  onPreferencesUpdated: (prefs: UserPreferences) => void;
  onSignOut: () => void;
}

export function AccountSettingsView({
  publicMode,
  user,
  preferences,
  initialSubTab = 'profile',
  onOpenAuth,
  onUserUpdated,
  onPreferencesUpdated,
  onSignOut,
}: AccountSettingsViewProps) {
  const [subTab, setSubTab] = useState<'profile' | 'help' | 'privacy'>(initialSubTab);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [defaultStationId, setDefaultStationId] = useState<StationId>(
    preferences?.defaultStationId ?? 'basco_airport'
  );
  const [preferredLanguage, setPreferredLanguage] = useState<AILanguage>(
    preferences?.preferredLanguage ?? 'en'
  );
  const [windUnit, setWindUnit] = useState<'kt' | 'kmh'>(preferences?.windUnit ?? 'kt');
  const [quietHoursEnabled, setQuietHoursEnabled] = useState<boolean>(
    preferences?.quietHoursEnabled ?? false
  );
  const [quietStartHourManila, setQuietStartHourManila] = useState<number>(
    preferences?.quietStartHourManila ?? 22
  );
  const [quietEndHourManila, setQuietEndHourManila] = useState<number>(
    preferences?.quietEndHourManila ?? 6
  );
  const [browserPushEnabled, setBrowserPushEnabled] = useState<boolean>(
    preferences?.browserPushEnabled ?? false
  );

  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setFullName(user?.fullName ?? '');
  }, [user]);

  useEffect(() => {
    if (!preferences) return;
    setDefaultStationId(preferences.defaultStationId);
    setPreferredLanguage(preferences.preferredLanguage);
    setWindUnit(preferences.windUnit);
    setQuietHoursEnabled(preferences.quietHoursEnabled);
    setQuietStartHourManila(preferences.quietStartHourManila);
    setQuietEndHourManila(preferences.quietEndHourManila);
    setBrowserPushEnabled(preferences.browserPushEnabled);
  }, [preferences]);

  const handleSaveAll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const [profileRes, prefsRes] = await Promise.all([
        fullName.trim() !== user.fullName
          ? skyguardApi.updateProfile({ fullName: fullName.trim() })
          : Promise.resolve({ user }),
        skyguardApi.savePreferences({
          defaultStationId,
          preferredLanguage,
          windUnit,
          quietHoursEnabled,
          quietStartHourManila: Number(quietStartHourManila),
          quietEndHourManila: Number(quietEndHourManila),
          browserPushEnabled,
        }),
      ]);
      onUserUpdated(profileRes.user);
      onPreferencesUpdated(prefsRes.preferences);
      setMessage('Profile and weather notification preferences saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Help Center &amp; Privacy Policy
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Y &amp; B Technology · Batanes SkyGuard AI 1.0 Operator Preferences &amp; Documentation
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800">
          {(
            [
              { id: 'profile', label: 'Profile & Settings', icon: User },
              { id: 'help', label: 'Help Center', icon: HelpCircle },
              { id: 'privacy', label: 'Privacy Policy', icon: Shield },
            ] as const
          ).filter(t => !publicMode || t.id !== 'profile').map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  subTab === t.id
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {!publicMode && subTab === 'profile' && (
        <>
          {!user ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-3">
              <User className="w-6 h-6 mx-auto text-slate-400" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Sign in to customize your station, units, and quiet hours
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Your preferred Batanes station, wind units (kt or km/h), AI language, and Manila
                quiet-hours schedule are persisted to your account.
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
            <form
              onSubmit={(e) => void handleSaveAll(e)}
              className="max-w-2xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5"
            >
              <div className="flex items-center justify-between gap-4 pb-3 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    {user.fullName}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {user.email} · Role: {user.role} · Provider: {user.authProvider}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>

              {error && (
                <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                  {error}
                </div>
              )}
              {message && (
                <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-300">
                  {message}
                </div>
              )}

              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Display Name
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={100}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Default Station
                  </label>
                  <select
                    value={defaultStationId}
                    onChange={(e) => setDefaultStationId(e.target.value as StationId)}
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
                    Preferred AI Language
                  </label>
                  <select
                    value={preferredLanguage}
                    onChange={(e) => setPreferredLanguage(e.target.value as AILanguage)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                  >
                    <option value="en">English</option>
                    <option value="fil">Filipino / Tagalog</option>
                    <option value="bilingual">Bilingual (EN + FIL)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Wind Speed Unit
                  </label>
                  <select
                    value={windUnit}
                    onChange={(e) => setWindUnit(e.target.value as 'kt' | 'kmh')}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                  >
                    <option value="kt">Knots (kt)</option>
                    <option value="kmh">Kilometers / Hour (km/h)</option>
                  </select>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <label className="flex items-center justify-between text-xs cursor-pointer">
                  <span className="font-medium text-slate-800 dark:text-slate-200">
                    Enable Notification Quiet Hours (Asia/Manila PHT)
                  </span>
                  <input
                    type="checkbox"
                    checked={quietHoursEnabled}
                    onChange={(e) => setQuietHoursEnabled(e.target.checked)}
                  />
                </label>

                {quietHoursEnabled && (
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="text-xs text-slate-600 dark:text-slate-400">
                        Quiet Start Hour (0–23 PHT)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={23}
                        value={quietStartHourManila}
                        onChange={(e) => setQuietStartHourManila(Number(e.target.value))}
                        className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs text-slate-600 dark:text-slate-400">
                        Quiet End Hour (0–23 PHT)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={23}
                        value={quietEndHourManila}
                        onChange={(e) => setQuietEndHourManila(Number(e.target.value))}
                        className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                      />
                    </div>
                  </div>
                )}

                <label className="flex items-center justify-between text-xs cursor-pointer">
                  <span className="font-medium text-slate-800 dark:text-slate-200">
                    Allow Browser Push Alerts on This Device
                  </span>
                  <input
                    type="checkbox"
                    checked={browserPushEnabled}
                    onChange={(e) => setBrowserPushEnabled(e.target.checked)}
                  />
                </label>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg bg-[#0F4C81] hover:bg-[#135d9e] text-white disabled:opacity-50 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? 'Saving Preferences...' : 'Save Profile & Preferences'}</span>
              </button>
            </form>
          )}
        </>
      )}

      {subTab === 'help' && (
        <section className="max-w-3xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5 text-sm text-slate-700 dark:text-slate-300">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Batanes SkyGuard AI 1.0 — Operator &amp; Traveler Help Center
          </h2>

          <div className="space-y-2">
            <h3 className="font-semibold text-slate-900 dark:text-white">
              1. Understanding Model Forecasts vs. Official METAR Observations
            </h3>
            <p className="text-xs leading-relaxed">
              Surface temperature, wind, gusts, rainfall, visibility, and marine wave height for
              all 6 Batanes stations are sourced from live Open-Meteo numerical weather prediction
              (NWP) and marine wave models in Philippine Standard Time (Asia/Manila). Official
              airport METAR observations are queried separately from NOAA Aviation Weather Center
              (RPUO, RPUY, RPLL, RPLC, RPLI). Whenever a station is not actively filing a METAR,
              SkyGuard clearly labels the data as an NWP model estimate and never fabricates METAR
              bulletins.
            </p>
          </div>

          <div className="space-y-2">
            <h3 className="font-semibold text-slate-900 dark:text-white">
              2. Radar &amp; Satellite Map Layers
            </h3>
            <p className="text-xs leading-relaxed">
              Precipitation radar frames are streamed from RainViewer (past verified radar frames).
              Because RainViewer discontinued satellite infrared tiles, SkyGuard streams verified
              infrared satellite imagery from NASA EOSDIS GIBS / JMA Himawari AHI Band 13 Clean
              Infrared with explicit timestamps and attribution. Tropical cyclone advisories link
              directly to PAGASA until an authorized PAGASA structured feed is configured.
            </p>
          </div>

          <div className="space-y-2">
            <h3 className="font-semibold text-slate-900 dark:text-white">
              3. Aviation &amp; Maritime Safety Compliance
            </h3>
            <p className="text-xs leading-relaxed">{AVIATION_COMPLIANCE_NOTICE}</p>
          </div>

          <div className="space-y-2">
            <h3 className="font-semibold text-slate-900 dark:text-white">
              4. Official Philippine Verification Portals
            </h3>
            <ul className="list-disc pl-5 text-xs space-y-1">
              <li>PAGASA Official Weather &amp; Tropical Cyclone Bulletins: bagong.pagasa.dost.gov.ph</li>
              <li>Civil Aviation Authority of the Philippines (CAAP): caap.gov.ph</li>
              <li>Philippine Airlines (Basco RPUO): philippineairlines.com</li>
              <li>Philippine Coast Guard (Batan–Sabtang–Itbayat Sea Voyages): coastguard.gov.ph</li>
            </ul>
          </div>
        </section>
      )}

      {subTab === 'privacy' && (
        <section className="max-w-3xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 text-sm text-slate-700 dark:text-slate-300">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Privacy Policy &amp; Data Isolation Notice
          </h2>
          <p className="text-xs leading-relaxed">
            Batanes SkyGuard AI 1.0 is operated by <strong>Y &amp; B Technology</strong>. Public trips and briefing history clear on reload. AI requests send your question or chosen itinerary to the server and may use Gemini. For private accounts we collect the minimum information required to provide personalized weather alerts,
            saved trip tracking, and AI weather briefings: your display name, email address,
            salted password hash (or Supabase Auth identity), alert thresholds, saved trip dates,
            and alert delivery logs.
          </p>
          <ul className="list-disc pl-5 text-xs space-y-1.5 leading-relaxed">
            <li>
              <strong>Strict Per-User Isolation:</strong> Saved trips, alert subscriptions,
              preferences, AI briefing history, and notification logs are scoped to your
              authenticated user ID and enforced with PostgreSQL Row-Level Security (RLS) in
              Supabase.
            </li>
            <li>
              <strong>No Client-Side Token Persistence:</strong> Active Bearer session tokens are
              held in browser runtime memory only and are never written to localStorage or
              sessionStorage.
            </li>
            <li>
              <strong>Masked Alert Destinations &amp; Unsubscribe Control:</strong> Email and SMS
              alert destinations are masked in notification logs, external outbound messaging is
              disabled unless explicitly enabled by deployment administrators, and every
              subscription supports instant disable/unsubscribe and deletion.
            </li>
            <li>
              <strong>No Third-Party Sale of Data:</strong> Operator contact details and travel
              plans are never sold or shared with external advertisers.
            </li>
          </ul>
        </section>
      )}
    </div>
  );
}
