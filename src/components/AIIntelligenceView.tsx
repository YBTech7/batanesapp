import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Printer,
  RotateCw,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  AIAnalysisRecord,
  AICapabilityId,
  AILanguage,
  SessionTripInput,
  StationId,
} from '../shared/types.ts';
import { AI_CAPABILITIES, BATANES_STATIONS } from '../shared/weatherMath.ts';
import { skyguardApi } from '../lib/api.ts';
import { downloadReportPdf, printCurrentView } from '../lib/reportExport.ts';
import { AdvisoryLabel } from './AdvisoryBadge.tsx';
import { SESSION_TRIPS_STORAGE_KEY } from './TripsPlannerView.tsx';

interface AIIntelligenceViewProps {
  selectedStation: StationId;
  onSelectStation: (id: StationId) => void;
  defaultLanguage: 'en' | 'fil';
}

function getActiveSessionTrip(): SessionTripInput | undefined {
  try {
    const raw = window.sessionStorage.getItem(SESSION_TRIPS_STORAGE_KEY);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed[0] as SessionTripInput;
    }
  } catch {
    // ignore
  }
  return undefined;
}

export function AIIntelligenceView({
  selectedStation,
  onSelectStation,
  defaultLanguage,
}: AIIntelligenceViewProps) {
  const [selectedCapability, setSelectedCapability] =
    useState<AICapabilityId>('weather_interpretation');
  const [language, setLanguage] = useState<AILanguage>(defaultLanguage);
  const [question, setQuestion] = useState('');
  const [modelName, setModelName] = useState('gemini-4-hydrogen');
  const [geminiConfigured, setGeminiConfigured] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [latestResult, setLatestResult] = useState<AIAnalysisRecord | null>(null);
  const [sessionHistory, setSessionHistory] = useState<AIAnalysisRecord[]>([]);
  const [copied, setCopied] = useState(false);

  const activeDef =
    AI_CAPABILITIES.find((c) => c.id === selectedCapability) ?? AI_CAPABILITIES[0];

  useEffect(() => {
    setLanguage(defaultLanguage);
  }, [defaultLanguage]);

  useEffect(() => {
    void skyguardApi
      .getAICapabilities()
      .then((res) => {
        setModelName(res.model);
        setGeminiConfigured(res.configured);
      })
      .catch(() => {
        // Ignore non-fatal metadata read error
      });
  }, []);

  const handleRun = async (capOverride?: AICapabilityId) => {
    const capId = capOverride ?? selectedCapability;
    const capDef = AI_CAPABILITIES.find((c) => c.id === capId) ?? activeDef;
    if (capDef.requiresQuestion && question.trim().length < 3) {
      setError('Please enter a weather question (at least 3 characters) for AI-08 Passenger Assistant.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const tripContext =
        capId === 'personalized_travel_briefing' ? getActiveSessionTrip() : undefined;
      const record = await skyguardApi.runAIAnalysis({
        capabilityId: capId,
        stationId: selectedStation,
        language,
        question: capDef.requiresQuestion ? question.trim() : undefined,
        tripContext,
      });
      setLatestResult(record);
      setSessionHistory((prev) => [record, ...prev.filter((r) => r.id !== record.id)].slice(0, 12));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate AI weather analysis.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!latestResult) return;
    const text = [
      `${latestResult.capabilityCode} — ${latestResult.capabilityTitle} (${latestResult.stationName})`,
      `Generated (Asia/Manila): ${latestResult.generatedAtManila} | Model: ${latestResult.model}`,
      '',
      latestResult.summary,
      '',
      ...latestResult.sections.map((s) => `${s.heading}\n${s.body}`),
      '',
      `Sources: ${latestResult.sources.join(' | ')}`,
      latestResult.complianceDisclaimer,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleDownloadPdf = async () => {
    if (!latestResult) return;
    const report = await skyguardApi.generatePublicReport({
      reportType: 'ai_travel_report',
      stationId: selectedStation,
      aiRecord: {
        capabilityTitle: `${latestResult.capabilityCode} — ${latestResult.capabilityTitle}`,
        summary: latestResult.summary,
        sections: latestResult.sections,
        generatedAtManila: latestResult.generatedAtManila,
        sources: latestResult.sources,
      },
    });
    downloadReportPdf(report);
  };

  const handleClear = () => {
    setLatestResult(null);
    setError(null);
    setQuestion('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-bold text-[#08243B] dark:text-white">
            Public AI Weather &amp; Travel Assistant (AI-01 – AI-10)
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            All 10 Gemini AI capabilities available immediately with zero login · Grounded strictly in live Batanes telemetry ({modelName})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 no-print">
          <select
            aria-label="Select station for AI analysis"
            value={selectedStation}
            onChange={(e) => onSelectStation(e.target.value as StationId)}
            className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-[#08243B] dark:text-white"
          >
            {BATANES_STATIONS.map((st) => (
              <option key={st.id} value={st.id}>
                {st.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Select AI response language"
            value={language}
            onChange={(e) => setLanguage(e.target.value as AILanguage)}
            className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-[#08243B] dark:text-white"
          >
            <option value="en">English</option>
            <option value="fil">Filipino (Tagalog)</option>
            <option value="bilingual">Bilingual (EN + FIL)</option>
          </select>
        </div>
      </div>

      {!geminiConfigured && (
        <div className="p-3.5 rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200">
          GEMINI_API_KEY is not configured on this server. Requests will automatically return a clearly labeled deterministic live-telemetry digest.
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: All 10 Public AI Capabilities */}
        <aside className="lg:col-span-4 space-y-2 no-print">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 px-1">
            Select Capability (All Public)
          </div>
          <div className="space-y-1.5">
            {AI_CAPABILITIES.map((cap) => {
              const active = cap.id === selectedCapability;
              return (
                <button
                  key={cap.id}
                  type="button"
                  onClick={() => {
                    setSelectedCapability(cap.id);
                    setError(null);
                  }}
                  className={`w-full text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                    active
                      ? 'border-[#0F4C81] bg-[#0F4C81] text-white'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-[#08243B] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-tabular text-[11px] font-bold opacity-85">
                      {cap.code}
                    </span>
                    <span
                      className={`text-[10px] font-medium ${
                        active ? 'text-[#70E9CE]' : 'text-[#006E70] dark:text-[#70E9CE]'
                      }`}
                    >
                      Public
                    </span>
                  </div>
                  <div className="text-xs font-bold mt-0.5">{cap.title}</div>
                  <div
                    className={`text-[11px] mt-0.5 line-clamp-2 ${
                      active ? 'text-slate-200' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {cap.description}
                  </div>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Right: Execution Console & Output */}
        <section className="lg:col-span-8 space-y-5">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="text-xs font-mono-tabular font-bold text-[#006E70] dark:text-[#70E9CE]">
                  {activeDef.code}
                </div>
                <h2 className="text-lg font-bold text-[#08243B] dark:text-white">
                  {activeDef.title}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {activeDef.description}
                </p>
              </div>
              <button
                type="button"
                disabled={loading}
                onClick={() => void handleRun()}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg bg-[#0F4C81] hover:bg-[#1460a3] text-white cursor-pointer disabled:opacity-50"
              >
                {loading ? (
                  <RotateCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5 text-[#70E9CE]" />
                )}
                <span>{loading ? 'Analyzing Live Telemetry...' : `Run ${activeDef.code}`}</span>
              </button>
            </div>

            {activeDef.requiresQuestion && (
              <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Ask a Batanes Flight or Travel Weather Question
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder="e.g., How windy is Basco runway tomorrow morning, and what should I pack for Sabtang?"
                    className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-[#08243B] dark:text-white"
                  />
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void handleRun('passenger_assistant')}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#006E70] hover:bg-[#008688] text-white cursor-pointer disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Ask AI</span>
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    'What is the wind and crosswind outlook at Basco today?',
                    'Are sea conditions rough for a Sabtang crossing tomorrow?',
                    'Ano ang lagay ng panahon sa Batanes sa susunod na 3 araw?',
                  ].map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => setQuestion(prompt)}
                      className="px-2.5 py-1 text-[11px] rounded-md bg-[#F0F5F6] dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="p-3.5 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 flex flex-wrap items-center justify-between gap-2 text-xs text-red-800 dark:text-red-200"
              >
                <span>{error}</span>
                <button
                  type="button"
                  onClick={() => void handleRun()}
                  className="px-3 py-1 rounded-md bg-red-700 text-white font-semibold cursor-pointer"
                >
                  Retry
                </button>
              </div>
            )}
          </div>

          {/* Latest AI Result */}
          {latestResult && (
            <article className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-mono-tabular font-bold text-[#006E70] dark:text-[#70E9CE]">
                      {latestResult.capabilityCode}
                    </span>
                    <AdvisoryLabel band={latestResult.advisoryBand} />
                    {latestResult.fallbackUsed && (
                      <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                        Deterministic Fallback
                      </span>
                    )}
                  </div>
                  <h3 className="text-lg font-bold text-[#08243B] dark:text-white mt-1">
                    {latestResult.capabilityTitle} — {latestResult.stationName}
                  </h3>
                  <div className="text-[11px] font-mono-tabular text-slate-500 mt-0.5">
                    Generated {latestResult.generatedAtManila} · Model: {latestResult.model}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 no-print">
                  <button
                    type="button"
                    onClick={() => void handleCopy()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copied ? 'Copied' : 'Copy'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDownloadPdf()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-[#0F4C81] dark:text-[#70E9CE] cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={printCurrentView}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleClear}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear</span>
                  </button>
                </div>
              </div>

              <div className="p-4 rounded-lg bg-[#F0F5F6] dark:bg-slate-950/70 text-sm text-[#08243B] dark:text-slate-100 leading-relaxed whitespace-pre-line">
                {latestResult.summary}
              </div>

              <div className="space-y-3">
                {latestResult.sections.map((sec) => (
                  <div
                    key={sec.heading}
                    className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1"
                  >
                    <h4 className="text-xs font-bold text-[#0F4C81] dark:text-[#70E9CE]">
                      {sec.heading}
                    </h4>
                    <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                      {sec.body}
                    </p>
                  </div>
                ))}
              </div>

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                <div>
                  <strong>Telemetry Sources:</strong> {latestResult.sources.join(' · ')}
                </div>
                <p>{latestResult.complianceDisclaimer}</p>
              </div>
            </article>
          )}

          {/* Session-Local History (never shared across visitors) */}
          {sessionHistory.length > 1 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2 no-print">
              <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Recent Briefings in This Browser Session ({sessionHistory.length})
              </div>
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {sessionHistory.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setLatestResult(item)}
                    className="w-full py-2 flex items-center justify-between gap-2 text-left text-xs hover:text-[#0F4C81] dark:hover:text-[#70E9CE] cursor-pointer"
                  >
                    <span className="font-medium">
                      {item.capabilityCode} · {item.capabilityTitle} ({item.stationName})
                    </span>
                    <span className="font-mono-tabular text-[11px] text-slate-500">
                      {item.generatedAtManila}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
