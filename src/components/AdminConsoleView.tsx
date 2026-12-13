import { useCallback, useEffect, useState } from 'react';
import { Play, RefreshCw, Save, ShieldCheck } from 'lucide-react';
import type {
  AuditLogRecord,
  AuthUser,
  IntegrationHealthSnapshot,
  MonitoringRule,
  MonitoringRunRecord,
} from '../shared/types.ts';
import { skyguardApi } from '../lib/api.ts';
import { AdvisoryLabel } from './AdvisoryBadge.tsx';

interface AdminConsoleViewProps {
  user: AuthUser;
}

export function AdminConsoleView({ user }: AdminConsoleViewProps) {
  const [health, setHealth] = useState<IntegrationHealthSnapshot | null>(null);
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [rules, setRules] = useState<MonitoringRule[]>([]);
  const [runs, setRuns] = useState<MonitoringRunRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [schedulerActive, setSchedulerActive] = useState(false);
  const [loading, setLoading] = useState(true);
  const [runningSweep, setRunningSweep] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [h, overview] = await Promise.all([
        skyguardApi.getIntegrationsStatus(),
        skyguardApi.getAdminOverview(),
      ]);
      setHealth(h);
      setUsers(overview.users);
      setRules(overview.rules);
      setRuns(overview.runs);
      setAuditLogs(overview.auditLogs);
      setSchedulerActive(overview.schedulerActive);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin console.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleToggleScheduler = async () => {
    try {
      const res = await skyguardApi.toggleScheduler(!schedulerActive);
      setSchedulerActive(res.schedulerActive);
      setMessage(`Automated monitoring scheduler ${res.schedulerActive ? 'enabled' : 'paused'}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to toggle scheduler.');
    }
  };

  const handleRunSweep = async () => {
    setRunningSweep(true);
    setError(null);
    setMessage(null);
    try {
      const res = await skyguardApi.triggerMonitoringSweep();
      setMessage(res.run.summary);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Monitoring sweep failed.');
    } finally {
      setRunningSweep(false);
    }
  };

  const handleUpdateRuleField = (
    id: string,
    field: keyof MonitoringRule,
    value: number | boolean
  ) => {
    setRules((prev) => prev.map((r) => (r.id === id ? { ...r, [field]: value } : r)));
  };

  const handleSaveRule = async (rule: MonitoringRule) => {
    setError(null);
    setMessage(null);
    try {
      await skyguardApi.saveMonitoringRule({
        id: rule.id,
        stationId: rule.stationId,
        name: rule.name,
        windThresholdKt: Number(rule.windThresholdKt),
        gustThresholdKt: Number(rule.gustThresholdKt),
        rainThresholdMm: Number(rule.rainThresholdMm),
        waveThresholdM: Number(rule.waveThresholdM),
        enabled: rule.enabled,
      });
      setMessage(`Saved threshold rule "${rule.name}".`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save rule.');
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Operations &amp; Administrator Console
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Signed in as administrator {user.email} · Y &amp; B Technology governance, monitoring
            &amp; audit trail
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleToggleScheduler()}
            className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            {schedulerActive ? 'Pause Scheduler' : 'Start Scheduler'}
          </button>
          <button
            type="button"
            onClick={() => void handleRunSweep()}
            disabled={runningSweep}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#0F4C81] hover:bg-[#135d9e] text-white disabled:opacity-50 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{runningSweep ? 'Running Sweep...' : 'Run Monitoring Sweep'}</span>
          </button>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 cursor-pointer"
            aria-label="Reload admin diagnostics"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}
      {message && (
        <div className="p-3.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-300">
          {message}
        </div>
      )}

      {/* Integration & Credential Matrix */}
      {health && (
        <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-1.5">
            <div className="text-xs text-slate-500">Database ({health.nodeEnv})</div>
            <div className="text-sm font-semibold text-slate-900 dark:text-white">
              {health.database.provider === 'supabase' ? '● Supabase Connected' : '▲ Dev Fallback'}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {health.database.missingEnvVars.length > 0
                ? `Missing: ${health.database.missingEnvVars.join(', ')}`
                : 'Supabase PostgreSQL active.'}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-1.5">
            <div className="text-xs text-slate-500">Gemini AI Engine</div>
            <div className="text-sm font-semibold text-slate-900 dark:text-white">
              {health.gemini.configured ? '● Configured' : '▲ Fallback Mode'}
            </div>
            <p className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
              {health.gemini.model} · Req {health.gemini.usage.totalRequests} · OK{' '}
              {health.gemini.usage.geminiSuccessCount}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-1.5">
            <div className="text-xs text-slate-500">Weather, Radar &amp; Satellite</div>
            <div className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">
              ● Live Multi-Provider Feeds
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Open-Meteo · RainViewer · NASA GIBS Himawari · NOAA METAR
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-1.5">
            <div className="text-xs text-slate-500">Automated Monitoring</div>
            <div className="text-sm font-semibold text-slate-900 dark:text-white">
              {schedulerActive ? '● Scheduler Active' : '▲ Scheduler Paused'}
            </div>
            <p className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
              Runs: {health.monitoring.totalRuns} · Last:{' '}
              {health.monitoring.lastRunManila ?? 'None yet'}
            </p>
          </div>
        </section>
      )}

      {/* Editable Monitoring Threshold Rules */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Provincial Automated Monitoring Rules
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-500">
                <th className="py-2.5 px-5 font-medium">Rule Name</th>
                <th className="py-2.5 px-3 font-medium">Wind (kt)</th>
                <th className="py-2.5 px-3 font-medium">Gust (kt)</th>
                <th className="py-2.5 px-3 font-medium">Rain (mm/h)</th>
                <th className="py-2.5 px-3 font-medium">Wave (m)</th>
                <th className="py-2.5 px-3 font-medium">Enabled</th>
                <th className="py-2.5 px-5 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {rules.map((r) => (
                <tr key={r.id}>
                  <td className="py-3 px-5 font-medium text-slate-900 dark:text-white">
                    {r.name}
                    <div className="text-[11px] font-mono-tabular text-slate-500">{r.stationId}</div>
                  </td>
                  <td className="py-3 px-3">
                    <input
                      type="number"
                      value={r.windThresholdKt}
                      onChange={(e) =>
                        handleUpdateRuleField(r.id, 'windThresholdKt', Number(e.target.value))
                      }
                      className="w-16 px-2 py-1 font-mono-tabular rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                    />
                  </td>
                  <td className="py-3 px-3">
                    <input
                      type="number"
                      value={r.gustThresholdKt}
                      onChange={(e) =>
                        handleUpdateRuleField(r.id, 'gustThresholdKt', Number(e.target.value))
                      }
                      className="w-16 px-2 py-1 font-mono-tabular rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                    />
                  </td>
                  <td className="py-3 px-3">
                    <input
                      type="number"
                      step={0.5}
                      value={r.rainThresholdMm}
                      onChange={(e) =>
                        handleUpdateRuleField(r.id, 'rainThresholdMm', Number(e.target.value))
                      }
                      className="w-16 px-2 py-1 font-mono-tabular rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                    />
                  </td>
                  <td className="py-3 px-3">
                    <input
                      type="number"
                      step={0.1}
                      value={r.waveThresholdM}
                      onChange={(e) =>
                        handleUpdateRuleField(r.id, 'waveThresholdM', Number(e.target.value))
                      }
                      className="w-16 px-2 py-1 font-mono-tabular rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                    />
                  </td>
                  <td className="py-3 px-3">
                    <input
                      type="checkbox"
                      checked={r.enabled}
                      onChange={(e) => handleUpdateRuleField(r.id, 'enabled', e.target.checked)}
                    />
                  </td>
                  <td className="py-3 px-5 text-right">
                    <button
                      type="button"
                      onClick={() => void handleSaveRule(r)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>Save</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Monitoring Runs + Users & Audit Logs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold text-slate-900 dark:text-white">
            Recent Monitoring Sweeps ({runs.length})
          </div>
          {runs.length === 0 ? (
            <p className="p-5 text-xs text-slate-500">
              No monitoring sweeps executed yet. Click &ldquo;Run Monitoring Sweep&rdquo; above.
            </p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-80 overflow-y-auto">
              {runs.map((run) => (
                <div key={run.id} className="px-5 py-3 space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono-tabular text-slate-500">{run.executedAtManila}</span>
                    <AdvisoryLabel band={run.highestAdvisoryBand} />
                  </div>
                  <p className="text-xs text-slate-800 dark:text-slate-200">{run.summary}</p>
                  <div className="text-[11px] font-mono-tabular text-slate-500">
                    Alerts: {run.alertsTriggered} · Trip Reminders: {run.tripRemindersTriggered}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <span className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-slate-500" />
              Users ({users.length}) &amp; Audit Trail
            </span>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-80 overflow-y-auto">
            {auditLogs.map((log) => (
              <div key={log.id} className="px-5 py-3 text-xs space-y-0.5">
                <div className="flex justify-between gap-2">
                  <span className="font-semibold text-slate-900 dark:text-white">{log.action}</span>
                  <span className="font-mono-tabular text-slate-500">{log.createdAtManila}</span>
                </div>
                <div className="text-slate-600 dark:text-slate-400">
                  {log.actorEmail} — {log.detail}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
