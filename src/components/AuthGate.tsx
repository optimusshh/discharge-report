import React, { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { Eye, EyeOff, KeyRound, Loader2, Lock, ShieldCheck } from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase';
import type { AuthStatus } from '../types';

interface AuthGateProps {
  authStatus: AuthStatus | null;
  onAdminAuthenticated: (token: string, username: string) => void;
  onSwitchToLogin: () => void;
  externalError?: string | null;
}

const GoogleMark: React.FC = () => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 24 24"
    aria-hidden="true"
    className="shrink-0"
  >
    <path
      fill="#4285F4"
      d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
    />
    <path
      fill="#FBBC05"
      d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
    />
  </svg>
);

function formatGoogleAuthError(err: unknown): string {
  const code =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';

  switch (code) {
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before finishing. Please try again.';
    case 'auth/cancelled-popup-request':
      return 'Sign-in request was cancelled. Please click Continue with Google again.';
    case 'auth/popup-blocked':
      return 'Popup was blocked by your browser. Please allow popups for this site and retry.';
    case 'auth/unauthorized-domain':
      return 'This domain is not yet authorized for Google sign-in. Add this site domain in Authentication authorized domains.';
    case 'auth/network-request-failed':
      return 'Network error while connecting to Google. Please check your connection and retry.';
    case 'auth/account-exists-with-different-credential':
      return 'An account already exists with this email using a different sign-in method.';
    default:
      return err instanceof Error && err.message
        ? err.message
        : 'Could not sign in with Google. Please try again.';
  }
}

export const AuthGate: React.FC<AuthGateProps> = ({
  authStatus,
  onAdminAuthenticated,
  onSwitchToLogin,
  externalError,
}) => {
  const [showAdminForm, setShowAdminForm] = useState(false);
  const [mode, setMode] = useState<'setup' | 'login'>(
    authStatus?.needsSetup ? 'setup' : 'login'
  );
  const isSetup = mode === 'setup' && Boolean(authStatus?.needsSetup);

  const [googleLoading, setGoogleLoading] = useState(false);
  const [googleError, setGoogleError] = useState<string | null>(null);

  const [username, setUsername] = useState(authStatus?.username || 'admin');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setGoogleError(null);
    setError(null);
    setNotice(null);
    setGoogleLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
      // App.tsx listens to onAuthStateChanged to complete sign-in & profile sync
    } catch (err: unknown) {
      setGoogleError(formatGoogleAuthError(err));
    } finally {
      setGoogleLoading(false);
    }
  };

  const switchToLogin = (message?: string) => {
    setMode('login');
    setConfirmPassword('');
    setError(null);
    setNotice(message || null);
    onSwitchToLogin();
  };

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setGoogleError(null);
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

      onAdminAuthenticated(
        data.token,
        data.username || authStatus?.username || 'admin'
      );
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Network error. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const displayGoogleError = googleError || externalError;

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
            AI Clinical Scribe · Indian Hospitals
          </p>
        </div>

        {/* Primary Google Sign-In / Registration */}
        <div className="mt-6 border-t border-[#E7EEEE] pt-6">
          <h2 className="text-sm font-semibold text-[#0F2A2E]">
            Sign in or Register
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[#4B6367]">
            Use your Google account to create your workspace, save hospital letterhead details, and access your discharge summaries on any device.
          </p>

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={googleLoading || submitting}
            className="mt-4 flex min-h-[48px] w-full items-center justify-center gap-3 rounded-xl border border-[#DCE5E5] bg-white px-4 py-2.5 text-sm font-semibold text-[#0F2A2E] shadow-xs transition-colors hover:border-[#0D7A75]/50 hover:bg-[#F6F9F9] active:scale-[0.99] disabled:opacity-60 cursor-pointer"
          >
            {googleLoading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin text-[#0D7A75]" aria-hidden="true" />
                <span>Connecting to Google...</span>
              </>
            ) : (
              <>
                <GoogleMark />
                <span>Continue with Google</span>
              </>
            )}
          </button>

          {displayGoogleError && (
            <div
              role="alert"
              className="mt-3 rounded-xl border border-[#F2C6C6] bg-[#FDF0F0] px-3.5 py-2.5 text-xs leading-relaxed text-[#9A2525]"
            >
              {displayGoogleError}
            </div>
          )}
        </div>

        {/* Secondary Legacy Admin Login Toggle */}
        {authStatus && (
          <div className="mt-5 border-t border-[#E7EEEE] pt-4">
            {!showAdminForm ? (
              <button
                type="button"
                onClick={() => setShowAdminForm(true)}
                className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-[#4B6367] transition-colors hover:bg-[#F6F9F9] hover:text-[#0F2A2E] cursor-pointer"
              >
                <Lock className="h-3.5 w-3.5 text-[#667E82]" aria-hidden="true" />
                <span>Sign in with shared Admin password</span>
              </button>
            ) : (
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0F2A2E]">
                    {isSetup ? (
                      <KeyRound className="h-3.5 w-3.5 text-[#0D7A75]" aria-hidden="true" />
                    ) : (
                      <Lock className="h-3.5 w-3.5 text-[#0D7A75]" aria-hidden="true" />
                    )}
                    <span>
                      {isSetup ? 'First-Time Admin Setup' : 'Shared Admin Sign In'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAdminForm(false);
                      setError(null);
                      setNotice(null);
                    }}
                    className="text-xs font-medium text-[#667E82] hover:text-[#0F2A2E] cursor-pointer"
                  >
                    Hide
                  </button>
                </div>

                <form onSubmit={handleAdminSubmit} className="mt-3 space-y-3">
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
                      className={`mt-1 min-h-[42px] w-full rounded-xl border border-[#DCE5E5] px-3 py-2 text-sm text-[#0F2A2E] focus:border-[#0D7A75] focus:outline-none focus:ring-2 focus:ring-[#0D7A75]/20 ${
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
                    <div className="relative mt-1">
                      <input
                        id="auth-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete={isSetup ? 'new-password' : 'current-password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        disabled={submitting}
                        className="min-h-[42px] w-full rounded-xl border border-[#DCE5E5] bg-[#F6F9F9] px-3 py-2 pr-10 text-sm text-[#0F2A2E] focus:border-[#0D7A75] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0D7A75]/20"
                        placeholder={isSetup ? 'Minimum 6 characters' : 'Enter password'}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-[#667E82] hover:text-[#0F2A2E] cursor-pointer"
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
                        className="mt-1 min-h-[42px] w-full rounded-xl border border-[#DCE5E5] bg-[#F6F9F9] px-3 py-2 text-sm text-[#0F2A2E] focus:border-[#0D7A75] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0D7A75]/20"
                        placeholder="Re-enter password"
                      />
                    </div>
                  )}

                  {notice && (
                    <div
                      role="status"
                      className="rounded-xl border border-[#C4E0DE] bg-[#E8F4F3] px-3 py-2 text-xs leading-relaxed text-[#0D7A75]"
                    >
                      {notice}
                    </div>
                  )}

                  {error && (
                    <div
                      role="alert"
                      className="rounded-xl border border-[#F2C6C6] bg-[#FDF0F0] px-3 py-2 text-xs leading-relaxed text-[#9A2525]"
                    >
                      {error}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting || googleLoading}
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#0D7A75] px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#0A615D] active:scale-[0.99] disabled:opacity-60 cursor-pointer"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        <span>{isSetup ? 'Saving...' : 'Signing in...'}</span>
                      </>
                    ) : (
                      <span>{isSetup ? 'Set Password & Enter' : 'Sign In'}</span>
                    )}
                  </button>

                  {isSetup && (
                    <button
                      type="button"
                      onClick={() => switchToLogin()}
                      className="w-full py-1 text-center text-xs font-medium text-[#0D7A75] hover:underline cursor-pointer"
                    >
                      Already set a password? Sign in
                    </button>
                  )}
                </form>
              </div>
            )}
          </div>
        )}
      </div>

      <p className="mt-6 flex max-w-sm items-start gap-2 text-center text-xs leading-relaxed text-[#667E82]">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#0D7A75]" aria-hidden="true" />
        <span>
          Audio is never stored on our servers. Google accounts securely store
          each doctor&apos;s own discharge summaries in the cloud.
        </span>
      </p>
    </div>
  );
};
