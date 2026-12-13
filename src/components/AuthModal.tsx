import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { AuthUser } from '../shared/types.ts';
import { setAuthToken, skyguardApi } from '../lib/api.ts';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (user: AuthUser) => void;
}

type AuthMode = 'login' | 'register' | 'recover' | 'admin_bootstrap';

export function AuthModal({ open, onClose, onAuthenticated }: AuthModalProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [passcode, setPasscode] = useState('');
  const [recoveryToken, setRecoveryToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [recoveryStep, setRecoveryStep] = useState<'request' | 'confirm'>('request');
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bootstrapInfo, setBootstrapInfo] = useState<{
    hasAdmin: boolean;
    requiresPasscode: boolean;
    canClaimFirstAdmin: boolean;
    databaseProvider: 'supabase' | 'local_fallback';
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setInfoMessage(null);
    void skyguardApi
      .getBootstrapStatus()
      .then((info) => setBootstrapInfo(info))
      .catch(() => {
        // ignore non-critical status fetch error
      });
  }, [open]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    setSubmitting(true);
    try {
      if (mode === 'recover') {
        if (recoveryStep === 'request') {
          const res = await skyguardApi.requestPasswordRecovery({ email });
          setInfoMessage(
            res.localCaptureToken
              ? `${res.message} Dev capture token: ${res.localCaptureToken}`
              : res.message
          );
          if (res.localCaptureToken) {
            setRecoveryToken(res.localCaptureToken);
          }
          setRecoveryStep('confirm');
        } else {
          const res = await skyguardApi.confirmPasswordRecovery({
            token: recoveryToken,
            newPassword,
          });
          setInfoMessage(res.message);
          setRecoveryToken('');
          setNewPassword('');
          setRecoveryStep('request');
          setMode('login');
        }
        return;
      }

      let res: { user: AuthUser; token: string };
      if (mode === 'login') {
        res = await skyguardApi.login({ email, password });
      } else if (mode === 'register') {
        res = await skyguardApi.register({ email, fullName, password });
      } else {
        res = await skyguardApi.claimAdmin({
          email,
          fullName,
          password,
          passcode: passcode || undefined,
        });
      }
      setAuthToken(res.token);
      onAuthenticated(res.user);
      setPassword('');
      setPasscode('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="auth-modal-title"
              className="text-lg font-bold text-slate-900 dark:text-white"
            >
              {mode === 'login'
                ? 'Sign In to SkyGuard AI'
                : mode === 'register'
                  ? 'Create Operator Account'
                  : mode === 'recover'
                    ? 'Password Recovery'
                    : 'First-Run Administrator Setup'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {bootstrapInfo?.databaseProvider === 'supabase'
                ? 'Backed by Supabase PostgreSQL authentication & RLS'
                : 'Development local fallback active (production requires Supabase credentials)'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close authentication modal"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-lg border border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`flex-1 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              mode === 'login'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`flex-1 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              mode === 'register'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Register
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('recover');
              setRecoveryStep('request');
              setError(null);
            }}
            className={`flex-1 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              mode === 'recover'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Recover
          </button>
          {bootstrapInfo?.canClaimFirstAdmin && (
            <button
              type="button"
              onClick={() => {
                setMode('admin_bootstrap');
                setError(null);
              }}
              className={`flex-1 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                mode === 'admin_bootstrap'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Claim Admin
            </button>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300"
          >
            {error}
          </div>
        )}

        {infoMessage && (
          <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-300 break-all">
            {infoMessage}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
          {(mode === 'register' || mode === 'admin_bootstrap') && (
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Full Name
              </label>
              <input
                type="text"
                required
                minLength={2}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Juan Dela Cruz"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
              />
            </div>
          )}

          {(mode !== 'recover' || recoveryStep === 'request') && (
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Email Address
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="operator@ybtechnology.ph"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
              />
            </div>
          )}

          {mode === 'recover' && recoveryStep === 'confirm' && (
            <>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Recovery Token
                </label>
                <input
                  type="text"
                  required
                  minLength={12}
                  value={recoveryToken}
                  onChange={(e) => setRecoveryToken(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono-tabular rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  New Password (min. 8 characters)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>
            </>
          )}

          {mode !== 'recover' && (
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Password{' '}
                {mode === 'admin_bootstrap' ? '(min. 10 characters)' : '(min. 8 characters)'}
              </label>
              <input
                type="password"
                required
                minLength={mode === 'admin_bootstrap' ? 10 : mode === 'register' ? 8 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
              />
            </div>
          )}

          {mode === 'admin_bootstrap' && bootstrapInfo?.requiresPasscode && (
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Server Admin Bootstrap Passcode
              </label>
              <input
                type="password"
                required
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 text-xs font-semibold rounded-lg bg-[#0F4C81] hover:bg-[#135d9e] text-white disabled:opacity-50 cursor-pointer"
          >
            {submitting
              ? 'Processing...'
              : mode === 'login'
                ? 'Sign In'
                : mode === 'register'
                  ? 'Create Account'
                  : mode === 'recover'
                    ? recoveryStep === 'request'
                      ? 'Issue Recovery Token'
                      : 'Reset Password'
                    : 'Initialize Administrator Account'}
          </button>
        </form>
      </div>
    </div>
  );
}
