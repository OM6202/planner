import React, { useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Moon,
  Sun,
  User,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { usePlanner } from '../../context/PlannerContext';
import { countLocalRecords } from '../../services/supabaseSync';

type AuthMode = 'login' | 'register' | 'forgot';

export function AuthView({ modeOverride }: { modeOverride?: 'recovery' }) {
  const { signIn, signUp, requestPasswordReset, updatePassword, clearPasswordRecovery } = useAuth();
  const { state, toggleTheme } = usePlanner();

  const [mode, setMode] = useState<AuthMode>('login');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const localCount = countLocalRecords(state);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError(null);
    setNotice(null);
    setPassword('');
    setConfirmPassword('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (modeOverride === 'recovery') {
      if (password.length < 6) {
        setError('Please choose a password with at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      setSubmitting(true);
      const res = await updatePassword(password);
      setSubmitting(false);
      if (res.error) {
        setError(res.error);
      } else {
        setNotice('Password updated! Opening your planner...');
        clearPasswordRecovery();
      }
      return;
    }

    if (!email.trim() || !email.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }

    if (mode === 'forgot') {
      setSubmitting(true);
      const res = await requestPasswordReset(email);
      setSubmitting(false);
      if (res.error) {
        setError(res.error);
      } else {
        setNotice(
          'Password reset link sent! Check your inbox and open the link to set a new password.'
        );
      }
      return;
    }

    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    if (mode === 'register') {
      if (!displayName.trim()) {
        setError('Please enter your name.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      setSubmitting(true);
      const res = await signUp(email, password, displayName);
      setSubmitting(false);
      if (res.error) {
        setError(res.error);
      } else if (res.needsEmailConfirmation) {
        setNotice(
          'Account created! Please check your email and click the confirmation link before signing in.'
        );
        setPassword('');
        setConfirmPassword('');
      }
      return;
    }

    setSubmitting(true);
    const res = await signIn(email, password);
    setSubmitting(false);
    if (res.error) {
      setError(res.error);
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-[var(--bg-canvas)] px-4 py-10 text-[var(--text-primary)] transition-colors duration-200">
      {/* Subtle Theme Toggle */}
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={state.theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
        className="absolute top-5 right-5 flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] shadow-[var(--shadow-xs)] transition-colors duration-[var(--duration-fast)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
      >
        {state.theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
      </button>

      <div className="view-enter w-full max-w-[440px]">
        {/* Brand */}
        <div className="mb-7 flex flex-col items-center text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-[var(--radius-lg)] border border-[var(--accent-brand-border)] bg-[var(--accent-brand-soft)] text-[var(--accent-brand-text)] shadow-[var(--shadow-xs)]">
            <span className="font-display text-[17px] font-bold tracking-tight">27</span>
          </div>
          <h1 className="font-editorial text-[28px] font-semibold tracking-tight text-[var(--text-primary)] sm:text-[30px]">
            MY 2027 – Life Planner
          </h1>
          <p className="mt-1.5 text-[14px] text-[var(--text-secondary)]">
            {modeOverride === 'recovery'
              ? 'Choose a new password for your account.'
              : mode === 'login'
                ? 'Sign in to access your private 2027 workspace.'
                : mode === 'register'
                  ? 'Create an account to sync your planner securely.'
                  : 'We will email you a secure password reset link.'}
          </p>
        </div>

        <div className="planner-card p-6 sm:p-7">
          {!modeOverride && mode !== 'forgot' && (
            <div className="mb-5 grid grid-cols-2 gap-1 rounded-[var(--radius-md)] bg-[var(--bg-subtle)] p-1">
              <button
                type="button"
                aria-pressed={mode === 'login'}
                onClick={() => switchMode('login')}
                className={`rounded-[var(--radius-sm)] py-2 text-[13px] font-medium transition-colors duration-[var(--duration-fast)] ${
                  mode === 'login'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-xs)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                aria-pressed={mode === 'register'}
                onClick={() => switchMode('register')}
                className={`rounded-[var(--radius-sm)] py-2 text-[13px] font-medium transition-colors duration-[var(--duration-fast)] ${
                  mode === 'register'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-xs)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Create account
              </button>
            </div>
          )}

          {!modeOverride && mode === 'forgot' && (
            <button
              type="button"
              onClick={() => switchMode('login')}
              className="mb-4 inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--accent-brand-text)] hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to sign in
            </button>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && !modeOverride && (
              <div>
                <label
                  htmlFor="auth-display-name"
                  className="mb-1.5 block text-[12.5px] font-medium text-[var(--text-secondary)]"
                >
                  Your name
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                  <input
                    id="auth-display-name"
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="e.g., Maya"
                    autoComplete="name"
                    className="planner-input pl-10"
                  />
                </div>
              </div>
            )}

            {modeOverride !== 'recovery' && (
              <div>
                <label
                  htmlFor="auth-email"
                  className="mb-1.5 block text-[12.5px] font-medium text-[var(--text-secondary)]"
                >
                  Email address
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                  <input
                    id="auth-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    autoComplete="email"
                    className="planner-input pl-10"
                  />
                </div>
              </div>
            )}

            {(mode !== 'forgot' || modeOverride === 'recovery') && (
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label
                    htmlFor="auth-password"
                    className="text-[12.5px] font-medium text-[var(--text-secondary)]"
                  >
                    {modeOverride === 'recovery' ? 'New password' : 'Password'}
                  </label>
                  {mode === 'login' && !modeOverride && (
                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      className="text-[12px] font-medium text-[var(--accent-brand-text)] hover:underline"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    className="planner-input pr-10 pl-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute top-1/2 right-3 -translate-y-1/2 rounded-[var(--radius-sm)] p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            )}

            {(mode === 'register' || modeOverride === 'recovery') && (
              <div>
                <label
                  htmlFor="auth-confirm-password"
                  className="mb-1.5 block text-[12.5px] font-medium text-[var(--text-secondary)]"
                >
                  Confirm password
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                  <input
                    id="auth-confirm-password"
                    type={showPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your password"
                    autoComplete="new-password"
                    className="planner-input pl-10"
                  />
                </div>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-[var(--radius-md)] border border-[var(--semantic-danger-border)] bg-[var(--semantic-danger-soft)] px-3.5 py-2.5 text-[13px] text-[var(--semantic-danger-text)]"
              >
                {error}
              </div>
            )}

            {notice && (
              <div
                role="status"
                className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--semantic-success-border)] bg-[var(--semantic-success-soft)] px-3.5 py-2.5 text-[13px] text-[var(--semantic-success-text)]"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{notice}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="planner-btn planner-btn-primary h-11 w-full text-[14px]"
            >
              {submitting
                ? 'Please wait...'
                : modeOverride === 'recovery'
                  ? 'Save new password'
                  : mode === 'login'
                    ? 'Sign in'
                    : mode === 'register'
                      ? 'Create account'
                      : 'Send reset link'}
            </button>
          </form>
        </div>

        {localCount > 0 && !modeOverride && (
          <p className="mt-4 text-center text-[12.5px] text-[var(--text-muted)]">
            Your <span className="font-mono font-medium tabular-nums">{localCount}</span> local
            browser records are safely preserved and can be migrated to your account from Settings
            after signing in.
          </p>
        )}
      </div>
    </div>
  );
}
