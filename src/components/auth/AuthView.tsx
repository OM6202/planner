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
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-[#FAF9F6] px-4 py-10 text-[#1E1B2E] transition-colors duration-200 dark:bg-[#13141B] dark:text-[#F2F0F7]">
      {/* Subtle Theme Toggle */}
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={state.theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
        className="absolute top-5 right-5 flex h-10 w-10 items-center justify-center rounded-xl border border-[#E6E2D8] bg-white text-[#5B556B] shadow-xs transition-colors hover:bg-[#F2F0EA] dark:border-[#2C2F40] dark:bg-[#1C1E2A] dark:text-[#B8B3C8] dark:hover:bg-[#242736]"
      >
        {state.theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
      </button>

      <div className="w-full max-w-[440px]">
        {/* Brand */}
        <div className="mb-7 flex flex-col items-center text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EFEBF9] text-[#5A42A8] shadow-xs dark:bg-[#2A2542] dark:text-[#CFC3FA]">
            <span className="font-display text-[17px] font-bold tracking-tight">27</span>
          </div>
          <h1 className="font-display text-[26px] font-bold tracking-tight text-[#1E1B2E] dark:text-[#F2F0F7]">
            MY 2027 – Life Planner
          </h1>
          <p className="mt-1 text-[14px] text-[#5B556B] dark:text-[#B8B3C8]">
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
            <div className="mb-5 grid grid-cols-2 gap-1 rounded-xl bg-[#F2F0EA] p-1 dark:bg-[#242736]">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className={`rounded-lg py-2 text-[13px] font-medium transition-colors ${
                  mode === 'login'
                    ? 'bg-white text-[#1E1B2E] shadow-xs dark:bg-[#1C1E2A] dark:text-[#F2F0F7]'
                    : 'text-[#5B556B] hover:text-[#1E1B2E] dark:text-[#B8B3C8] dark:hover:text-[#F2F0F7]'
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => switchMode('register')}
                className={`rounded-lg py-2 text-[13px] font-medium transition-colors ${
                  mode === 'register'
                    ? 'bg-white text-[#1E1B2E] shadow-xs dark:bg-[#1C1E2A] dark:text-[#F2F0F7]'
                    : 'text-[#5B556B] hover:text-[#1E1B2E] dark:text-[#B8B3C8] dark:hover:text-[#F2F0F7]'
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
              className="mb-4 inline-flex items-center gap-1.5 text-[13px] font-medium text-[#735BC4] hover:text-[#5842A6] dark:text-[#B9A7F8]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to sign in
            </button>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && !modeOverride && (
              <div>
                <label className="mb-1.5 block text-[12.5px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
                  Your name
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#7B758A] dark:text-[#8E89A3]" />
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="e.g., Maya"
                    autoComplete="name"
                    className="w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] py-2.5 pr-3.5 pl-10 text-[14px] text-[#1E1B2E] focus:border-[#735BC4] focus:outline-none dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
                  />
                </div>
              </div>
            )}

            {modeOverride !== 'recovery' && (
              <div>
                <label className="mb-1.5 block text-[12.5px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
                  Email address
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#7B758A] dark:text-[#8E89A3]" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    autoComplete="email"
                    className="w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] py-2.5 pr-3.5 pl-10 text-[14px] text-[#1E1B2E] focus:border-[#735BC4] focus:outline-none dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
                  />
                </div>
              </div>
            )}

            {(mode !== 'forgot' || modeOverride === 'recovery') && (
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-[12.5px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
                    {modeOverride === 'recovery' ? 'New password' : 'Password'}
                  </label>
                  {mode === 'login' && !modeOverride && (
                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      className="text-[12px] font-medium text-[#735BC4] hover:text-[#5842A6] dark:text-[#B9A7F8]"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#7B758A] dark:text-[#8E89A3]" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    className="w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] py-2.5 pr-10 pl-10 text-[14px] text-[#1E1B2E] focus:border-[#735BC4] focus:outline-none dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute top-1/2 right-3 -translate-y-1/2 text-[#7B758A] dark:text-[#8E89A3] hover:text-[#1E1B2E] dark:hover:text-[#F2F0F7]"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            )}

            {(mode === 'register' || modeOverride === 'recovery') && (
              <div>
                <label className="mb-1.5 block text-[12.5px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
                  Confirm password
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#7B758A] dark:text-[#8E89A3]" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your password"
                    autoComplete="new-password"
                    className="w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] py-2.5 pr-3.5 pl-10 text-[14px] text-[#1E1B2E] focus:border-[#735BC4] focus:outline-none dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
                  />
                </div>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-[#F2D0DE] bg-[#FAE8EF] px-3.5 py-2.5 text-[13px] text-[#A13E65] dark:border-[#4F3143] dark:bg-[#382330] dark:text-[#F4B8CE]"
              >
                {error}
              </div>
            )}

            {notice && (
              <div
                role="status"
                className="flex items-start gap-2 rounded-xl border border-[#C7E6D8] bg-[#E3F4EC] px-3.5 py-2.5 text-[13px] text-[#1F6A4E] dark:border-[#2C4A3E] dark:bg-[#1E332C] dark:text-[#9CE0C5]"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{notice}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex h-11 w-full items-center justify-center rounded-xl bg-[#735BC4] px-4 text-[14px] font-medium text-white transition-colors hover:bg-[#6149B0] disabled:opacity-60"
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
          <p className="mt-4 text-center text-[12.5px] text-[#7B758A] dark:text-[#8E89A3]">
            Your <span className="font-mono font-medium tabular-nums">{localCount}</span> local
            browser records are safely preserved and can be migrated to your account from Settings
            after signing in.
          </p>
        )}
      </div>
    </div>
  );
}
