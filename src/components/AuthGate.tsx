import React, { useState } from 'react';
import { Eye, EyeOff, KeyRound, Loader2, Lock, ShieldCheck } from 'lucide-react';
import type { AuthStatus } from '../types';

interface AuthGateProps {
  authStatus: AuthStatus;
  onAuthenticated: (token: string, username: string) => void;
  onSwitchToLogin: () => void;
}

export const AuthGate: React.FC<AuthGateProps> = ({
  authStatus,
  onAuthenticated,
  onSwitchToLogin,
}) => {
  const [mode, setMode] = useState<'setup' | 'login'>(
    authStatus.needsSetup ? 'setup' : 'login'
  );
  const isSetup = mode === 'setup';
  const [username, setUsername] = useState(authStatus.username || 'admin');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const switchToLogin = (message?: string) => {
    setMode('login');
    setConfirmPassword('');
    setError(null);
    setNotice(message || null);
    onSwitchToLogin();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (isSetup) {
      if (password.length < 6) {
        setError('Please choose a password of at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    } else if (!username.trim() || !password) {
      setError('Please enter both username and password.');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = isSetup ? '/api/auth/setup' : '/api/auth/login';
      const payload = isSetup
        ? { password }
        : { username: username.trim(), password };

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = (await response.json().catch(() => ({}))) as {
        token?: string;
        username?: string;
        error?: string;
      };

      // If admin password was already claimed or set via env, smoothly move to Sign In
      if (isSetup && response.status === 409) {
        switchToLogin(
          'Admin password is already set. Please sign in below with your password.'
        );
        return;
      }

      if (!response.ok || !data.token) {
        throw new Error(
          data.error ||
            (isSetup
              ? 'Could not complete admin setup. Please try again.'
              : 'Invalid username or password.')
        );
      }

      onAuthenticated(data.token, data.username || authStatus.username || 'admin');
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Network error. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[#F6F9F9] px-4 py-10 text-[#0F2A2E]">
      <div className="w-full max-w-sm rounded-2xl border border-[#DCE5E5] bg-white p-6 sm:p-8 shadow-[0_1px_3px_rgba(15,42,46,0.05)]">
        <div className="flex flex-col items-center text-center">
          <img
            src="/icon.svg"
            alt="DischAI mark"
            className="h-12 w-12 rounded-xl"
          />
          <h1 className="mt-4 text-xl font-bold tracking-tight text-[#0F2A2E]">
            DischAI
          </h1>
          <p className="mt-1 text-xs font-medium text-[#0D7A75]">
            AI Clinical Scribe · Shared Workspace
          </p>
        </div>

        <div className="mt-6 border-t border-[#E7EEEE] pt-6">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#0F2A2E]">
            {isSetup ? (
              <KeyRound className="h-4 w-4 text-[#0D7A75]" aria-hidden="true" />
            ) : (
              <Lock className="h-4 w-4 text-[#0D7A75]" aria-hidden="true" />
            )}
            <h2>
              {isSetup ? 'First-Time Admin Setup' : 'Sign in to DischAI'}
            </h2>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-[#4B6367]">
            {isSetup
              ? `Create the shared password for the "${authStatus.username}" account. Anyone you share it with can view the shared discharge history.`
              : 'Use the shared admin login to dictate notes and view shared discharge history.'}
          </p>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="auth-username"
                className="block text-xs font-semibold text-[#0F2A2E]"
              >
                Username
              </label>
              <input
                id="auth-username"
                type="text"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                readOnly={isSetup}
                disabled={submitting}
                className={`mt-1.5 min-h-[44px] w-full rounded-xl border border-[#DCE5E5] px-3.5 py-2.5 text-sm text-[#0F2A2E] focus:border-[#0D7A75] focus:outline-none focus:ring-2 focus:ring-[#0D7A75]/20 ${
                  isSetup ? 'bg-[#EEF4F4] text-[#4B6367]' : 'bg-[#F6F9F9] focus:bg-white'
                }`}
                placeholder="admin"
              />
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="block text-xs font-semibold text-[#0F2A2E]"
              >
                {isSetup ? 'Choose Admin Password' : 'Password'}
              </label>
              <div className="relative mt-1.5">
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={isSetup ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={submitting}
                  className="min-h-[44px] w-full rounded-xl border border-[#DCE5E5] bg-[#F6F9F9] px-3.5 py-2.5 pr-11 text-sm text-[#0F2A2E] focus:border-[#0D7A75] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0D7A75]/20"
                  placeholder={isSetup ? 'Minimum 6 characters' : 'Enter password'}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-[#667E82] hover:text-[#0F2A2E] cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            {isSetup && (
              <div>
                <label
                  htmlFor="auth-confirm-password"
                  className="block text-xs font-semibold text-[#0F2A2E]"
                >
                  Confirm Password
                </label>
                <input
                  id="auth-confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  disabled={submitting}
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#DCE5E5] bg-[#F6F9F9] px-3.5 py-2.5 text-sm text-[#0F2A2E] focus:border-[#0D7A75] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0D7A75]/20"
                  placeholder="Re-enter password"
                />
              </div>
            )}

            {notice && (
              <div
                role="status"
                className="rounded-xl border border-[#C4E0DE] bg-[#E8F4F3] px-3.5 py-2.5 text-xs leading-relaxed text-[#0D7A75]"
              >
                {notice}
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-[#F2C6C6] bg-[#FDF0F0] px-3.5 py-2.5 text-xs leading-relaxed text-[#9A2525]"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#0D7A75] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#0A615D] active:scale-[0.99] disabled:opacity-60 cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>{isSetup ? 'Saving...' : 'Signing in...'}</span>
                </>
              ) : (
                <span>
                  {isSetup ? 'Set Password & Enter' : 'Sign In'}
                </span>
              )}
            </button>

            {isSetup && (
              <button
                type="button"
                onClick={() => switchToLogin()}
                className="w-full py-1.5 text-center text-xs font-medium text-[#0D7A75] hover:underline cursor-pointer"
              >
                Already set a password? Sign in
              </button>
            )}
          </form>
        </div>
      </div>

      <p className="mt-6 flex max-w-sm items-start gap-2 text-center text-xs leading-relaxed text-[#667E82]">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#0D7A75]" aria-hidden="true" />
        <span>
          Audio is never stored on our servers. Generated summaries are saved to
          shared history for signed-in viewers.
        </span>
      </p>
    </div>
  );
};
