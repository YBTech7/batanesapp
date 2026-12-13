import { useRef, useCallback, useEffect, useState } from 'react';
import { PublicPlanner, type PublicTrip } from './components/PublicPlanner.tsx';
import type { AIAnalysisRecord } from './shared/types.ts';
import { Menu, X } from 'lucide-react';
import type {
  AILanguage,
  AuthUser,
  StationId,
  StationSummarySnapshot,
  StationWeatherBundle,
  UserPreferences,
} from './shared/types.ts';
import { setAuthToken, skyguardApi } from './lib/api.ts';
import { AccountSettingsView } from './components/AccountSettingsView.tsx';
import { AdminConsoleView } from './components/AdminConsoleView.tsx';
import { AIIntelligenceView } from './components/AIIntelligenceView.tsx';
import { AuthModal } from './components/AuthModal.tsx';
import { FlightsAlertsView } from './components/FlightsAlertsView.tsx';
import { ForecastsView } from './components/ForecastsView.tsx';
import { OverviewView } from './components/OverviewView.tsx';
import { TripsPlannerView } from './components/TripsPlannerView.tsx';
import { WeatherMapView } from './components/WeatherMapView.tsx';

type ActiveTab = 'overview' | 'forecasts' | 'map' | 'ai' | 'trips' | 'flights' | 'account' | 'admin';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [accountSubTab, setAccountSubTab] = useState<'profile' | 'help' | 'privacy'>('profile');
  const [selectedStation, setSelectedStation] = useState<StationId>('basco_airport');
  const [bundle, setBundle] = useState<StationWeatherBundle | null>(null);
  const [summaries, setSummaries] = useState<StationSummarySnapshot[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [weatherError, setWeatherError] = useState<string | null>(null);

  const privatePortal = window.location.pathname === '/account';
  const [trips, setTrips] = useState<PublicTrip[]>([]);
  const [context, setContext] = useState<PublicTrip | null>(null);
  const [history, setHistory] = useState<AIAnalysisRecord[]>([]);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [preferences, setPreferences] = useState<UserPreferences | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('skyguard_theme') === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem('skyguard_theme', darkMode ? 'dark' : 'light');
    } catch {
      // ignore storage failure
    }
  }, [darkMode]);

  const request = useRef(0);
  const loadStationData = useCallback(async (stationId: StationId, forceRefresh = false) => {
    const id = ++request.current;
    setRefreshing(true);
    setBundle(null);
    setSummaries([]);
    setWeatherError(null);
    void skyguardApi.getWeatherSummary(forceRefresh).then(res => {
      if (id === request.current) setSummaries(res.summaries);
    }).catch(() => {
      if (id === request.current) setSummaries([]);
    });
    try {
      const stationBundle = await skyguardApi.getStationWeather(stationId, forceRefresh);
      if (id === request.current) setBundle(stationBundle);
    } catch (err) {
      if (id !== request.current) return;
      setWeatherError(
        err instanceof Error ? err.message : 'Unable to fetch live Batanes meteorological feeds.'
      );
    } finally {
      if (id === request.current) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadStationData(selectedStation, false);
  }, [selectedStation, loadStationData]);

  // Load user preferences whenever user authenticates
  useEffect(() => {
    if (!user) {
      setPreferences(null);
      return;
    }
    void skyguardApi
      .getPreferences()
      .then((res) => {
        setPreferences(res.preferences);
        setSelectedStation(res.preferences.defaultStationId);
      })
      .catch(() => {
        // Non-blocking preference load
      });
  }, [user]);

  const handleSignOut = async () => {
    try {
      await skyguardApi.logout();
    } catch {
      // ignore network error on logout
    }
    setAuthToken(null);
    setUser(null);
    setPreferences(null);
    if (activeTab === 'admin') {
      setActiveTab('overview');
    }
  };

  const windUnit: 'kt' | 'kmh' = preferences?.windUnit ?? 'kt';
  const defaultLanguage: AILanguage = preferences?.preferredLanguage ?? 'en';

  const navItems: { id: ActiveTab; label: string }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'forecasts', label: 'Forecasts' },
    { id: 'map', label: 'Weather Map' },
    { id: 'ai', label: 'AI Intelligence' },
    { id: 'trips', label: 'Trips' },
    { id: 'flights', label: 'Flights & Alerts' },
  ];
  if (user?.role === 'admin') {
    navItems.push({ id: 'admin', label: 'Admin' });
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 h-16 bg-white/95 dark:bg-slate-950/95 backdrop-blur-xs border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-[1440px] mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-6">
          {/* Zone 1: Single-line Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className="font-display text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            Batanes SkyGuard AI
          </button>

          {/* Zone 2: Concise single-line navigation links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-5 lg:gap-6 text-sm font-medium"
          >
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                    active
                      ? 'border-[#0F4C81] text-slate-900 dark:border-sky-400 dark:text-white'
                      : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Primary Action + Mobile Drawer Toggle */}
          <div className="flex items-center gap-2 shrink-0">
            {!privatePortal ? (
              <button className="rounded-lg bg-[#0F4C81] text-white px-3 py-2 text-xs" onClick={() => {setActiveTab('trips');setMobileMenuOpen(false)}}>Plan trip</button>
            ) : user ? (
              <button
                type="button"
                onClick={() => {
                  setAccountSubTab(privatePortal ? 'profile' : 'help');
                  setActiveTab('account');
                }}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                title={`Account & Settings (${user.email})`}
              >
                <span className="max-w-[120px] truncate">{user.fullName}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#0F4C81] hover:bg-[#135d9e] text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Sign In
              </button>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="md:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <nav
          aria-label="Mobile navigation"
          className="md:hidden border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 flex flex-col gap-1"
        >
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id);
                setMobileMenuOpen(false);
              }}
              className={`text-left px-3 py-2.5 text-sm font-medium rounded-lg ${
                activeTab === item.id
                  ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {item.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setAccountSubTab(privatePortal ? 'profile' : 'help');
              setActiveTab('account');
              setMobileMenuOpen(false);
            }}
            className="text-left px-3 py-2.5 text-sm font-medium rounded-lg text-slate-600 dark:text-slate-400"
          >
            Help &amp; Privacy
          </button>
        </nav>
      )}

      {/* Main Content Viewport */}
      <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        {!privatePortal && activeTab === 'overview' && <p className="mb-4 text-sm">Public weather outlook · Explore forecasts, plan a trip or generate a briefing without an account.</p>}
        {activeTab === 'overview'  && (
          <OverviewView
            bundle={bundle}
            summaries={summaries}
            selectedStation={selectedStation}
            onSelectStation={setSelectedStation}
            onRefresh={() => void loadStationData(selectedStation, true)}
            refreshing={refreshing}
            error={weatherError}
            darkMode={darkMode}
            onToggleDarkMode={() => setDarkMode((d) => !d)}
            windUnit={windUnit}
            onNavigateTab={(tab) => setActiveTab(tab)}
          />
        )}

        {activeTab === 'forecasts' && (
          <ForecastsView
            bundle={bundle}
            selectedStation={selectedStation}
            onSelectStation={setSelectedStation}
            windUnit={windUnit}
          />
        )}

        {activeTab === 'map' && (
          <WeatherMapView
            summaries={summaries}
            selectedStation={selectedStation}
            onSelectStation={setSelectedStation}
          />
        )}

        {activeTab === 'ai' && (
          <AIIntelligenceView
            selectedStation={selectedStation}
            onSelectStation={setSelectedStation}
            user={user}
            guestHistory={history}
            onHistoryChange={setHistory}
            trip={context?.station === selectedStation ? context : null}
            defaultLanguage={defaultLanguage}
          />
        )}

        {activeTab === 'trips' && !privatePortal && (
          <PublicPlanner station={selectedStation} select={setSelectedStation} bundle={bundle}
            pending={refreshing} retry={() => void loadStationData(selectedStation,true)}
            trips={trips} update={items => {setTrips(items);setContext(null)}}
            explain={trip => {setContext(trip);setActiveTab('ai')}} />
        )}
        {activeTab === 'trips' && privatePortal && (
          <TripsPlannerView
            user={user}
            bundle={bundle}
            onOpenAuth={() => setAuthModalOpen(true)}
            onNavigateAI={() => setActiveTab('ai')}
          />
        )}

        {activeTab === 'flights' && (
          <FlightsAlertsView publicStations={privatePortal ? undefined : summaries} user={user} onOpenAuth={() => setAuthModalOpen(true)} />
        )}

        {activeTab === 'account' && (
          <AccountSettingsView publicMode={!privatePortal}
            user={user}
            preferences={preferences}
            initialSubTab={accountSubTab}
            onOpenAuth={() => setAuthModalOpen(true)}
            onUserUpdated={setUser}
            onPreferencesUpdated={(prefs) => {
              setPreferences(prefs);
              setSelectedStation(prefs.defaultStationId);
            }}
            onSignOut={() => void handleSignOut()}
          />
        )}

        {activeTab === 'admin' && user?.role === 'admin' && <AdminConsoleView user={user} />}
      </main>

      {/* Quiet Footer with Help Center & Privacy Policy Access */}
      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
          <div>
            Batanes SkyGuard AI 1.0 · Y &amp; B Technology · Philippine Standard Time (Asia/Manila)
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => {
                setAccountSubTab('help');
                setActiveTab('account');
              }}
              className="hover:text-slate-900 dark:hover:text-white underline cursor-pointer"
            >
              Help Center
            </button>
            <button
              type="button"
              onClick={() => {
                setAccountSubTab('privacy');
                setActiveTab('account');
              }}
              className="hover:text-slate-900 dark:hover:text-white underline cursor-pointer"
            >
              Privacy Policy
            </button>
            <span>
              Open-Meteo · RainViewer · NASA GIBS Himawari · NOAA METAR · Weather advisory only
            </span>
          </div>
        </div>
      </footer>

      {privatePortal && <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={(authedUser) => {
          setUser(authedUser);
          if (authedUser.role === 'admin') {
            setActiveTab('admin');
          }
        }}
      />}
    </div>
  );
}
