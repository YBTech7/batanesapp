import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Calendar,
  CloudSun,
  Compass,
  HelpCircle,
  Mail,
  Map as MapIcon,
  Phone,
  Menu,
  Moon,
  Plane,
  RefreshCw,
  Shield,
  Sparkles,
  Sun,
  Waves,
  X,
} from 'lucide-react';
import type {
  AuthUser,
  PublicRuntimeConfig,
  StationId,
  StationSummarySnapshot,
  StationWeatherBundle,
  UserPreferences,
} from './shared/types.ts';
import { formatManilaDateTime } from './shared/weatherMath.ts';
import { setAuthToken, skyguardApi } from './lib/api.ts';
import { AIIntelligenceView } from './components/AIIntelligenceView.tsx';
import { AccountSettingsView } from './components/AccountSettingsView.tsx';
import { AdminConsoleView } from './components/AdminConsoleView.tsx';
import { AuthModal } from './components/AuthModal.tsx';
import { FlightWeatherView } from './components/FlightWeatherView.tsx';
import { ForecastsView } from './components/ForecastsView.tsx';
import { HelpReportsView } from './components/HelpReportsView.tsx';
import { MarineWeatherView } from './components/MarineWeatherView.tsx';
import { OverviewView, type PublicNavTab } from './components/OverviewView.tsx';
import { TravelGuideView } from './components/TravelGuideView.tsx';
import { TripsPlannerView } from './components/TripsPlannerView.tsx';
import { WeatherAlertsView } from './components/WeatherAlertsView.tsx';
import { WeatherMapView } from './components/WeatherMapView.tsx';

const PUBLIC_NAV_ITEMS: {
  id: PublicNavTab;
  label: string;
  shortLabel: string;
  icon: typeof Compass;
}[] = [
  { id: 'overview', label: 'Overview', shortLabel: 'Overview', icon: Compass },
  { id: 'forecasts', label: 'Weather Forecast', shortLabel: 'Forecast', icon: CloudSun },
  { id: 'map', label: 'Interactive Map', shortLabel: 'Map', icon: MapIcon },
  { id: 'flights', label: 'Flight Weather', shortLabel: 'Flights', icon: Plane },
  { id: 'trips', label: 'Trip Planner', shortLabel: 'Trip Planner', icon: Calendar },
  { id: 'ai', label: 'AI Assistant', shortLabel: 'AI Assistant', icon: Sparkles },
  { id: 'alerts', label: 'Weather Alerts', shortLabel: 'Alerts', icon: AlertTriangle },
  { id: 'marine', label: 'Marine Weather', shortLabel: 'Marine', icon: Waves },
  { id: 'guide', label: 'Travel Guide', shortLabel: 'Guide', icon: BookOpen },
  { id: 'help', label: 'Help Center', shortLabel: 'Help', icon: HelpCircle },
];

export default function App() {
  const pathname = typeof window !== 'undefined' ? window.location.pathname : '/';
  const isPrivateAdminRoute = pathname === '/admin' || pathname.startsWith('/admin/');
  const isPrivateAccountRoute = pathname === '/account' || pathname.startsWith('/account/');

  const [publicConfig, setPublicConfig] = useState<PublicRuntimeConfig | null>(null);
  const [activeTab, setActiveTab] = useState<PublicNavTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [selectedStation, setSelectedStation] = useState<StationId>('basco_airport');
  const [bundle, setBundle] = useState<StationWeatherBundle | null>(null);
  const [summaries, setSummaries] = useState<StationSummarySnapshot[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [weatherError, setWeatherError] = useState<string | null>(null);

  const [language, setLanguage] = useState<'en' | 'fil'>('en');
  const [windUnit, setWindUnit] = useState<'kt' | 'kmh'>('kt');
  const [manilaClock, setManilaClock] = useState<string>(() => formatManilaDateTime(new Date()));

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('skyguard_theme') === 'dark';
    } catch {
      return false;
    }
  });

  // Strictly isolated state used ONLY on direct /admin or /account routes
  const [privateUser, setPrivateUser] = useState<AuthUser | null>(null);
  const [privatePrefs, setPrivatePrefs] = useState<UserPreferences | null>(null);
  const [privateAuthOpen, setPrivateAuthOpen] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      window.localStorage.setItem('skyguard_theme', darkMode ? 'dark' : 'light');
    } catch {
      // Ignore storage restrictions
    }
  }, [darkMode]);

  useEffect(() => {
    const timer = setInterval(() => {
      setManilaClock(formatManilaDateTime(new Date()));
    }, 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    void skyguardApi
      .getPublicConfig()
      .then((cfg) => setPublicConfig(cfg))
      .catch(() => {
        // Non-blocking fallback defaults
      });
  }, []);

  const latestRequest = useRef(0);
  const loadWeather = useCallback(async (stationId: StationId, forceRefresh = false) => {
    const request = ++latestRequest.current;
    setBundle(previous => previous?.station.id === stationId ? previous : null);
    setRefreshing(true);
    setWeatherError(null);
    try {
      const [stationBundle, summaryRes] = await Promise.all([
        skyguardApi.getStationWeather(stationId, forceRefresh),
        skyguardApi.getWeatherSummary(forceRefresh),
      ]);
      if (request !== latestRequest.current) return;
      setBundle(stationBundle);
      setSummaries(Array.isArray(summaryRes?.summaries) ? summaryRes.summaries : []);
    } catch (err) {
      if (request !== latestRequest.current) return;
      setWeatherError(
        err instanceof TypeError ? 'Weather provider unreachable. Check your connection and select Refresh.' :
          err instanceof Error ? err.message : 'Unable to retrieve live Batanes weather telemetry.'
      );
    } finally {
      if (request === latestRequest.current) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!isPrivateAdminRoute && !isPrivateAccountRoute) {
      void loadWeather(selectedStation, false);
    }
  }, [selectedStation, loadWeather, isPrivateAdminRoute, isPrivateAccountRoute]);

  const handleSelectTab = (tab: PublicNavTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // ---------------- STRICTLY ISOLATED PRIVATE / ADMIN ROUTES ----------------
  if (isPrivateAdminRoute || isPrivateAccountRoute) {
    const portalEnabled = isPrivateAdminRoute
      ? publicConfig?.adminEnabled ?? false
      : publicConfig?.privateAccountPortalEnabled ?? false;

    const handlePrivateAuth = (user: AuthUser) => {
      setPrivateUser(user);
      setPrivateAuthOpen(false);
    };
    const handlePrivateLogout = () => {
      void skyguardApi.logout().catch(() => {
        // Ignore logout network errors on local clear
      });
      setAuthToken(null);
      setPrivateUser(null);
      setPrivatePrefs(null);
    };

    return (
      <div className="min-h-screen bg-[#F0F5F6] dark:bg-[#061726] text-[#08243B] dark:text-slate-100 p-6">
        <div className="max-w-5xl mx-auto space-y-6">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
            <div className="font-bold text-sm">
              Batanes SkyGuard AI · Restricted Operational Portal ({pathname})
            </div>
            <a
              href="/"
              className="text-xs font-semibold text-[#0F4C81] dark:text-[#70E9CE] hover:underline"
            >
              Return to Public Weather Platform
            </a>
          </div>
          {publicConfig && !portalEnabled ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-sm text-slate-600 dark:text-slate-300">
              This private portal is disabled in Public-Only Deployment Mode.
            </div>
          ) : isPrivateAdminRoute && privateUser?.role === 'admin' ? (
            <AdminConsoleView user={privateUser} />
          ) : (
            <AccountSettingsView
              user={privateUser}
              preferences={privatePrefs}
              onOpenAuth={() => setPrivateAuthOpen(true)}
              onUserUpdated={setPrivateUser}
              onPreferencesUpdated={(prefs: UserPreferences) => {
                setPrivatePrefs(prefs);
                setSelectedStation(prefs.defaultStationId);
                setWindUnit(prefs.windUnit);
              }}
              onSignOut={handlePrivateLogout}
            />
          )}
          <AuthModal
            open={privateAuthOpen}
            onClose={() => setPrivateAuthOpen(false)}
            onAuthenticated={handlePrivateAuth}
          />
        </div>
      </div>
    );
  }

  // ---------------- 100% PUBLIC PLATFORM SHELL (ZERO SIGN-IN UI) ----------------
  return (
    <div className="min-h-screen flex flex-col bg-[#F0F5F6] dark:bg-[#061726] text-[#08243B] dark:text-slate-100">
      {/* Public Header — Left Brand, Right Utilities + Plan My Trip, Dedicated Responsive Nav Row */}
      <header className="sticky top-0 z-40 bg-[#08243B] text-white border-b border-white/10 shadow-sm no-print">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
          {/* Top Utility & Brand Bar */}
          <div className="min-h-16 flex items-center justify-between gap-1 sm:gap-3">
            {/* LEFT: Batanes SkyGuard AI Logo + Y & B Technology */}
            <button
              type="button"
              onClick={() => handleSelectTab('overview')}
              className="flex items-center gap-2.5 text-left min-w-0 cursor-pointer"
            >
              <div className="w-9 h-9 rounded-lg bg-[#0F4C81] border border-[#70E9CE]/40 hidden sm:flex items-center justify-center shrink-0">
                <Shield className="w-5 h-5 text-[#70E9CE]" />
              </div>
              <div className="leading-tight min-w-0">
                <div className="text-balance text-xs sm:text-base font-extrabold tracking-tight text-white">
                  Batanes SkyGuard AI
                </div>
                <div className="hidden sm:block text-[11px] font-medium tracking-wider uppercase text-[#70E9CE]">
                  Y &amp; B Technology
                </div>
              </div>
            </button>

            {/* RIGHT: Live Philippine Date/Time, Refresh, Dark/Light, Language, Plan My Trip */}
            <div className="flex items-center gap-1 sm:gap-2 shrink-0 max-sm:[&>button]:min-h-10 max-sm:[&>button]:min-w-10 max-sm:[&>button]:justify-center max-sm:[&>select]:min-h-10">
              <div
                className="hidden xl:flex flex-col text-right pr-2 border-r border-white/15"
                aria-label="Current Philippine Standard Time"
              >
                <span className="text-[10px] uppercase tracking-wider text-slate-300">
                  Philippine Time (PHT)
                </span>
                <span className="text-xs font-mono-tabular font-semibold text-[#70E9CE]">
                  {manilaClock}
                </span>
              </div>

              <button
                type="button"
                onClick={() => void loadWeather(selectedStation, true)}
                disabled={refreshing}
                aria-label="Refresh weather data"
                title="Refresh live weather"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg bg-white/10 hover:bg-white/18 text-white transition-colors cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                <span className="hidden md:inline">Refresh</span>
              </button>

              <button
                type="button"
                onClick={() => setDarkMode((d) => !d)}
                aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg bg-white/10 hover:bg-white/18 text-white transition-colors cursor-pointer"
              >
                {darkMode ? <Sun className="w-3.5 h-3.5 text-[#FFD177]" /> : <Moon className="w-3.5 h-3.5" />}
                <span className="hidden lg:inline">{darkMode ? 'Light' : 'Dark'}</span>
              </button>

              <select
                aria-label="Display language"
                value={language}
                onChange={(e) => setLanguage(e.target.value as 'en' | 'fil')}
                className="px-2 py-1.5 text-xs font-semibold rounded-lg bg-white/10 text-white border border-white/15 cursor-pointer"
              >
                <option value="en" className="text-[#08243B]">
                  EN
                </option>
                <option value="fil" className="text-[#08243B]">
                  FIL
                </option>
              </select>

              <button
                type="button"
                onClick={() => handleSelectTab('trips')}
                className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rounded-lg bg-[#FFD177] hover:bg-[#f6c35a] text-[#08243B] transition-colors whitespace-nowrap cursor-pointer"
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>Plan My Trip</span>
              </button>

              <button
                type="button"
                onClick={() => setMobileMenuOpen((o) => !o)}
                aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
                className="lg:hidden p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </button>
            </div>
          </div>

          {/* CENTER / PRIMARY NAVIGATION BAR (Desktop — All 10 Public Sections, Clean & Zero Overflow) */}
          <nav
            aria-label="Primary Public Navigation"
            className="hidden lg:flex items-center justify-between gap-1 py-2 border-t border-white/10"
          >
            {PUBLIC_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectTab(item.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-[#0F4C81] text-white ring-1 ring-[#70E9CE]/50'
                      : 'text-slate-200 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{item.shortLabel}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Responsive Mobile & Tablet Navigation Drawer */}
        {mobileMenuOpen && (
          <nav
            aria-label="Mobile Public Navigation"
            className="lg:hidden border-t border-white/10 bg-[#08243B] px-4 py-3 space-y-2"
          >
            <div className="flex items-center justify-between text-[11px] font-mono-tabular text-[#70E9CE] pb-2 border-b border-white/10">
              <span>Philippine Time (Asia/Manila)</span>
              <span>{manilaClock}</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {PUBLIC_NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectTab(item.id)}
                    className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-left cursor-pointer ${
                      active
                        ? 'bg-[#0F4C81] text-white'
                        : 'bg-white/5 text-slate-200 hover:bg-white/12'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0 text-[#70E9CE]" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </nav>
        )}
      </header>

      {/* Main Content Stage */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 py-3 sm:py-8">
        {activeTab === 'overview' && (
          <OverviewView
            bundle={bundle}
            summaries={summaries}
            selectedStation={selectedStation}
            onSelectStation={setSelectedStation}
            error={weatherError}
            windUnit={windUnit}
            onToggleWindUnit={() => setWindUnit((u) => (u === 'kt' ? 'kmh' : 'kt'))}
            language={language}
            onNavigateTab={handleSelectTab}
          />
        )}

        {activeTab === 'forecasts' && (
          <ForecastsView
            bundle={bundle}
            selectedStation={selectedStation}
            onSelectStation={setSelectedStation}
            windUnit={windUnit}
            language={language}
          />
        )}

        {activeTab === 'map' && (
          <WeatherMapView
            summaries={summaries}
            selectedStation={selectedStation}
            onSelectStation={setSelectedStation}
          />
        )}

        {activeTab === 'flights' && (
          <FlightWeatherView windUnit={windUnit} language={language} />
        )}

        {activeTab === 'trips' && (
          <TripsPlannerView language={language} windUnit={windUnit} />
        )}

        {activeTab === 'ai' && (
          <AIIntelligenceView
            selectedStation={selectedStation}
            onSelectStation={setSelectedStation}
            defaultLanguage={language}
          />
        )}

        {activeTab === 'alerts' && <WeatherAlertsView />}

        {activeTab === 'marine' && (
          <MarineWeatherView
            selectedStation={selectedStation}
            onSelectStation={setSelectedStation}
          />
        )}

        {activeTab === 'guide' && <TravelGuideView />}

        {activeTab === 'help' && (
          <HelpReportsView
            selectedStation={selectedStation}
            onSelectStation={setSelectedStation}
          />
        )}
      </main>

      {/* Public Footer — Brand Identity, Quick Links, Official Authorities & Compliance */}
      <footer className="bg-[#08243B] text-slate-300 border-t border-white/10 mt-10 no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 grid grid-cols-1 md:grid-cols-[1.25fr_1fr_1fr] gap-6 text-xs">
          <div className="min-w-0">
            <div className="text-base font-bold text-white">Batanes SkyGuard AI 1.0</div>
            <div className="mt-1 font-semibold text-[#70E9CE]">A project of Y &amp; B Technology</div>
            <p className="mt-3 leading-relaxed text-slate-300">
              Flight forecasts, marine conditions, radar and travel briefings for Batanes, Philippines.
            </p>
            <address className="mt-4 border-t border-white/15 pt-4 not-italic">
              <p className="mb-1">Developed by <strong className="text-white">Pio Orly Languisan</strong></p>
              <a href="tel:+639294391755" className="flex min-h-11 w-fit items-center gap-2.5 rounded text-sm font-medium tabular-nums text-[#70E9CE] hover:underline underline-offset-4 focus-visible:outline-2">
                <Phone aria-hidden="true" className="size-4 shrink-0" />
                <span className="whitespace-nowrap">+63 929 439 1755</span>
              </a>
              <a href="mailto:pioorlylanguisan@gmail.com" className="flex min-h-11 w-fit max-w-full items-center gap-2.5 rounded text-sm font-medium text-[#70E9CE] hover:underline underline-offset-4 focus-visible:outline-2">
                <Mail aria-hidden="true" className="size-4 shrink-0" />
                <span className="min-w-0 [overflow-wrap:anywhere]">pioorlylanguisan@gmail.com</span>
              </a>
            </address>
          </div>

          <div className="space-y-2">
            <div className="font-bold text-white uppercase tracking-wider text-[11px]">
              Public Modules
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {PUBLIC_NAV_ITEMS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectTab(item.id)}
                  className="text-left text-slate-300 hover:text-[#70E9CE] cursor-pointer"
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="font-bold text-white uppercase tracking-wider text-[11px]">
              Official Philippine Authorities
            </div>
            <ul className="space-y-1 text-slate-300">
              <li>
                <a
                  href="https://www.pagasa.dost.gov.ph/"
                  target="_blank"
                  rel="noreferrer noopener"
                  className="hover:text-[#70E9CE] underline"
                >
                  DOST-PAGASA Weather &amp; Tropical Cyclone Bulletins
                </a>
              </li>
              <li>
                <a
                  href="https://caap.gov.ph/"
                  target="_blank"
                  rel="noreferrer noopener"
                  className="hover:text-[#70E9CE] underline"
                >
                  Civil Aviation Authority of the Philippines (CAAP)
                </a>
              </li>
              <li>
                <a
                  href="https://coastguard.gov.ph/"
                  target="_blank"
                  rel="noreferrer noopener"
                  className="hover:text-[#70E9CE] underline"
                >
                  Philippine Coast Guard (PCG)
                </a>
              </li>
              <li>
                <a
                  href="https://www.philippineairlines.com/en/flight-status"
                  target="_blank"
                  rel="noreferrer noopener"
                  className="hover:text-[#70E9CE] underline"
                >
                  Philippine Airlines Official Flight Status
                </a>
              </li>
            </ul>
            <p className="text-[11px] text-slate-400 pt-1">
              Informational weather telemetry only. Does not replace airline dispatch, CAAP ATC, PAGASA warnings, or PCG clearances.
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
