import { useEffect, useState } from 'react';
import { Check, Copy, History, Play } from 'lucide-react';
import type {
  AIAnalysisRecord,
  AICapabilityId,
  AILanguage,
  AIUsageMetrics,
  AuthUser,
  StationId,
} from '../shared/types.ts';
import { AI_CAPABILITIES, BATANES_STATIONS } from '../shared/weatherMath.ts';
import { skyguardApi } from '../lib/api.ts';
import { AdvisoryLabel } from './AdvisoryBadge.tsx';

interface AIIntelligenceViewProps {
  trip: import('./PublicPlanner.tsx').PublicTrip | null;
  guestHistory: AIAnalysisRecord[];
  onHistoryChange: (items: AIAnalysisRecord[]) => void;
  selectedStation: StationId;
  onSelectStation: (id: StationId) => void;
  user: AuthUser | null;
  defaultLanguage: AILanguage;
}

export function AIIntelligenceView({
  selectedStation,
  onSelectStation,
  user,
  trip, guestHistory, onHistoryChange, defaultLanguage,
}: AIIntelligenceViewProps) {
  const [selectedCapability, setSelectedCapability] =
    useState<AICapabilityId>(trip ? 'personalized_travel_briefing' : 'weather_interpretation');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [language, setLanguage] = useState<AILanguage>(defaultLanguage);
  const [question, setQuestion] = useState('');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AIAnalysisRecord | null>(null);
  const [savedHistory, setHistory] = useState<AIAnalysisRecord[]>([]);
  const history = user ? savedHistory : guestHistory;
  const [copied, setCopied] = useState(false);
  const [aiConfigured, setAiConfigured] = useState<boolean | null>(null);
  const [modelName, setModelName] = useState<string>('gemini-4-hydrogen');
  const [usage, setUsage] = useState<AIUsageMetrics | null>(null);

  useEffect(() => {
    setLanguage(defaultLanguage);
  }, [defaultLanguage]);

  const loadCapabilitiesMeta = () => {
    void skyguardApi
      .getAICapabilities()
      .then((res) => {
        setAiConfigured(res.configured);
        setModelName(res.model);
        setUsage(res.usage);
      })
      .catch(() => {
        setAiConfigured(false);
      });
  };

  useEffect(() => {
    loadCapabilitiesMeta();
  }, []);

  useEffect(() => {
    if (!user) {
      setHistory([]);
      return;
    }
    void skyguardApi
      .getAIHistory()
      .then((res) => setHistory(res.history))
      .catch(() => {
        // Non-blocking history read
      });
  }, [user]);

  const activeCap =
    AI_CAPABILITIES.find((c) => c.id === selectedCapability) ?? AI_CAPABILITIES[0];

  const categories = ['All', 'Weather', 'Forecast', 'Aviation', 'Traveler', 'Operations'];
  const visibleCapabilities =
    categoryFilter === 'All'
      ? AI_CAPABILITIES
      : AI_CAPABILITIES.filter((c) => c.category === categoryFilter);

  const handleRunAnalysis = async () => {
    setError(null);
    if (activeCap.requiresQuestion && question.trim().length < 3) {
      setError(
        'Enter a specific Batanes weather question (at least 3 characters) before running the passenger assistant.'
      );
      return;
    }
    setRunning(true);
    try {
      const output = await skyguardApi.runAIAnalysis({
        capabilityId: selectedCapability,
        stationId: selectedStation,
        language,
        question: activeCap.requiresQuestion ? question.trim() :
          selectedCapability === 'personalized_travel_briefing' && trip ? trip.route + ' on ' + trip.date : undefined,
      });
      setResult(output);
      loadCapabilitiesMeta();
      if (!user) onHistoryChange([output, ...guestHistory.filter(h => h.id !== output.id)].slice(0,8));
      if (user) {
        setHistory((prev) => [output, ...prev.filter((h) => h.id !== output.id)].slice(0, 30));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI analysis failed.');
    } finally {
      setRunning(false);
    }
  };

  const handleCopyBriefing = async () => {
    if (!result) return;
    const text = [
      `BATANES SKYGUARD AI 1.0 — ${result.capabilityCode} ${result.capabilityTitle}`,
      `Station: ${result.stationName} | Generated: ${result.generatedAtManila}`,
      `Engine: ${result.model}${result.fallbackUsed ? ' (NON-AI DETERMINISTIC FALLBACK)' : ''}`,
      `Advisory Band: ${result.advisoryBand}`,
      '',
      result.summary,
      '',
      ...result.sections.flatMap((s) => [s.heading, s.body, '']),
      `Sources: ${result.sources.join(' | ')}`,
      result.complianceDisclaimer,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable in sandboxed iframe
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Ten AI Meteorological Intelligence Capabilities (AI-01 – AI-10)
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Server-side Gemini analysis grounded in live Open-Meteo, Marine &amp; METAR telemetry ·
            Model: <span className="font-mono-tabular">{modelName}</span>
            {aiConfigured === false &&
              ' · GEMINI_API_KEY not configured (explicit non-AI deterministic telemetry fallback active)'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Select output language"
            value={language}
            onChange={(e) => setLanguage(e.target.value as AILanguage)}
            className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
          >
            <option value="en">English</option>
            <option value="fil">Filipino / Tagalog</option>
            <option value="bilingual">Bilingual (EN + FIL)</option>
          </select>

          <select
            aria-label="Select station for AI analysis"
            value={selectedStation}
            onChange={(e) => onSelectStation(e.target.value as StationId)}
            className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
          >
            {BATANES_STATIONS.map((st) => (
              <option key={st.id} value={st.id}>
                {st.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Category Filter Buttons + Usage Counter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 w-fit">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                categoryFilter === cat
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {usage && (
          <div className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
            Requests: {usage.totalRequests} · Gemini OK: {usage.geminiSuccessCount} · Fallback:{' '}
            {usage.fallbackCount} · Cache Hits: {usage.deduplicatedCacheHits}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: All 10 Capabilities List */}
        <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-200 dark:divide-slate-800">
          {visibleCapabilities.map((cap) => {
            const active = cap.id === selectedCapability;
            return (
              <button
                key={cap.id}
                type="button"
                onClick={() => {
                  setSelectedCapability(cap.id);
                  setError(null);
                }}
                className={`w-full text-left px-5 py-4 transition-colors cursor-pointer ${
                  active
                    ? 'bg-slate-100/90 dark:bg-slate-800/80'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-mono-tabular font-semibold">{cap.code}</span>
                  <span>{cap.category}</span>
                </div>
                <div className="text-sm font-semibold text-slate-900 dark:text-white mt-1">
                  {cap.title}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                  {cap.description}
                </p>
              </button>
            );
          })}
        </div>

        {/* Right: Active Capability Execution & Output */}
        <div className="lg:col-span-7 space-y-6">
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                  {activeCap.code} · {activeCap.category} · Language: {language.toUpperCase()}
                </div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  {activeCap.title}
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 max-w-xl">
                  {activeCap.description}
                {selectedCapability === 'personalized_travel_briefing' && trip && <strong className="block">{trip.route} · {trip.date}</strong>}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleRunAnalysis()}
                disabled={running}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#0F4C81] hover:bg-[#135d9e] text-white transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{running ? 'Generating Briefing...' : `Run ${activeCap.code}`}</span>
              </button>
            </div>

            {activeCap.requiresQuestion && (
              <div className="space-y-1.5 pt-2">
                <label
                  htmlFor="skyguard-qa-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Ask a Batanes Meteorological Question
                </label>
                <textarea
                  id="skyguard-qa-input"
                  rows={3}
                  maxLength={600}
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="Example: What are the calmest daylight hours tomorrow for a Sabtang boat crossing and transfer to Basco Airport?"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
                />
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="p-3.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-xs text-red-800 dark:text-red-200"
              >
                {error}
              </div>
            )}

            {result ? (
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-5">
                {result.fallbackUsed && (
                  <div className="p-3.5 rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200 space-y-0.5">
                    <div className="font-semibold">
                      Non-AI Deterministic Telemetry Summary (Gemini Unavailable)
                    </div>
                    <div>
                      {result.fallbackReason ??
                        'Generated directly from verified server weather data without LLM inference.'}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-mono-tabular font-semibold text-slate-900 dark:text-white">
                      {result.capabilityCode}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {result.stationName}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">{result.generatedAtManila}</span>
                    <span aria-hidden="true">·</span>
                    <AdvisoryLabel band={result.advisoryBand} />
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyBriefing()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copied ? 'Copied' : 'Copy Briefing'}</span>
                  </button>
                </div>

                <p className="text-sm font-medium leading-relaxed text-slate-900 dark:text-slate-100">
                  {result.summary}
                </p>

                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  {result.sections.map((sec) => (
                    <div key={sec.heading} className="py-3.5 space-y-1">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                        {sec.heading}
                      </h3>
                      <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300 whitespace-pre-line">
                        {sec.body}
                      </p>
                    </div>
                  ))}
                </div>

                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-1.5 text-xs text-slate-500 dark:text-slate-400">
                  <div className="font-mono-tabular">
                    Engine: {result.model} · Timestamp validated:{' '}
                    {result.timestampValidated ? 'Yes' : 'No'} · Sources:{' '}
                    {result.sources.join(' · ')}
                  </div>
                  <p className="leading-relaxed">{result.complianceDisclaimer}</p>
                </div>
              </div>
            ) : (
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                Select any capability from <strong>AI-01 through AI-10</strong>, choose English,
                Filipino, or Bilingual output, and click <strong>Run</strong> to generate a
                telemetry-grounded briefing.
              </div>
            )}
          </section>

          {/* Persisted User AI Briefing History */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <History className="w-4 h-4 text-slate-500" />
                <span>{user ? 'Saved Analysis History' : 'Briefings in this tab'}</span>
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {user ? `${history.length} saved` : <button className="underline" onClick={() => {onHistoryChange([]);setResult(null);setQuestion('')}}>Clear history</button>}
              </span>
            </div>

            {history.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Run a briefing to see it here. Visitor history clears on reload.
              </p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {history.slice(0, 8).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setResult(item)}
                    className="w-full text-left py-3 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {item.capabilityCode} · {item.capabilityTitle}
                      </span>
                      <span className="font-mono-tabular text-slate-500 dark:text-slate-400">
                        {item.generatedAtManila}
                      </span>
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-400 mt-1 line-clamp-1">
                      {item.stationName} ({item.language.toUpperCase()}) — {item.summary}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
