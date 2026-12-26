import { Check, Mail, RefreshCw, Swords, Trophy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppHeader } from '../components/AppHeader';
import { BrandMark } from '../components/BrandMark';
import { usePlayroom } from '../context/PlayroomContext';
import { interpolate } from '../lib/i18n';
import { isAppleAuthEnabled, isSupabaseConfigured, supabase } from '../lib/supabase';

export function AuthPage() {
  const navigate = useNavigate();
  const { t, isAuthenticated } = usePlayroom();

  const [email, setEmail] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (isAuthenticated) {
      setStatusMessage(t.auth.connectedMsg);
      const timer = window.setTimeout(() => navigate('/profile'), 900);
      return () => window.clearTimeout(timer);
    }
  }, [isAuthenticated, navigate, t.auth.connectedMsg]);

  async function handleOAuth(provider: 'google' | 'apple') {
    if (!supabase) {
      setErrorMessage(t.auth.notConfigured);
      return;
    }
    setBusy(true);
    setErrorMessage(null);
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
      },
    });
    if (error) {
      setErrorMessage(error.message || t.auth.errorGeneric);
      setBusy(false);
    }
  }

  async function handleSendOtp(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) {
      setErrorMessage(t.auth.notConfigured);
      return;
    }
    const cleanEmail = email.trim();
    if (!cleanEmail) return;
    setBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    const { error } = await supabase.auth.signInWithOtp({
      email: cleanEmail,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback`,
      },
    });
    setBusy(false);
    if (error) {
      setErrorMessage(error.message || t.auth.errorGeneric);
    } else {
      setOtpSent(true);
      setStatusMessage(interpolate(t.auth.codeSent, { email: cleanEmail }));
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    const token = otpCode.trim();
    if (!token) return;
    setBusy(true);
    setErrorMessage(null);
    const { error } = await supabase.auth.verifyOtp({
      email: email.trim(),
      token,
      type: 'email',
    });
    setBusy(false);
    if (error) {
      setErrorMessage(error.message || t.auth.errorGeneric);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col bg-dark-surface text-dark-on-surface">
      <AppHeader showBack backTo="/" title={t.auth.navLabel} />

      <main className="mx-auto flex w-full max-w-5xl flex-1 items-center px-5 py-8 lg:px-8 lg:py-12">
        <div className="grid w-full grid-cols-1 items-center gap-10 lg:grid-cols-12">
          {/* Left editorial column */}
          <div className="flex flex-col gap-6 lg:col-span-6">
            <div className="flex items-center gap-3">
              <BrandMark size="xl" />
              <span className="font-display text-2xl tracking-wider text-dark-on-surface">
                {t.app.name}
              </span>
            </div>

            <div>
              <h1 className="font-display text-3xl leading-tight text-dark-on-surface sm:text-4xl">
                {t.auth.title}
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-dark-on-surface-variant sm:text-base">
                {t.auth.subtitle}
              </p>
            </div>

            <div className="hidden rounded-2xl border border-dark-outline-variant bg-dark-surface-low p-5 lg:block">
              <div className="mb-4 flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wider text-dark-on-surface">
                  {t.auth.benefitsTitle}
                </p>
                <span className="rounded-full bg-dark-tertiary/15 px-2.5 py-0.5 text-[11px] font-semibold text-dark-tertiary">
                  {t.auth.freeBadge}
                </span>
              </div>
              <ul className="flex flex-col gap-3 text-sm text-dark-on-surface-variant">
                <li className="flex items-center gap-3">
                  <RefreshCw className="h-4 w-4 shrink-0 text-dark-on-surface" />
                  <span>{t.auth.benefit1}</span>
                </li>
                <li className="flex items-center gap-3">
                  <Trophy className="h-4 w-4 shrink-0 text-dark-on-surface" />
                  <span>{t.auth.benefit2}</span>
                </li>
                <li className="flex items-center gap-3">
                  <Swords className="h-4 w-4 shrink-0 text-dark-on-surface" />
                  <span>{t.auth.benefit3}</span>
                </li>
              </ul>
            </div>
          </div>

          {/* Right auth card */}
          <div className="rounded-[24px] border border-dark-outline-variant bg-dark-surface-low p-6 sm:p-8 lg:col-span-6">
            {!isSupabaseConfigured ? (
              <div className="mb-5 rounded-xl border border-dark-outline-variant bg-dark-surface p-3.5 text-xs text-dark-on-surface-variant">
                {t.auth.notConfigured}
              </div>
            ) : null}

            <div className="flex flex-col gap-3">
              <button
                type="button"
                disabled={busy || !isSupabaseConfigured}
                onClick={() => handleOAuth('google')}
                className="flex w-full items-center justify-center gap-2.5 rounded-full bg-dark-primary py-3 text-sm font-semibold text-dark-on-primary transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                <span>{t.auth.continueGoogle}</span>
              </button>

              <div>
                <button
                  type="button"
                  disabled={busy || !isSupabaseConfigured || !isAppleAuthEnabled}
                  onClick={() => handleOAuth('apple')}
                  className="flex w-full items-center justify-center gap-2.5 rounded-full border border-dark-outline-variant bg-dark-surface-container py-3 text-sm font-semibold text-dark-on-surface transition-colors hover:bg-dark-surface-high disabled:opacity-45"
                >
                  <span>{t.auth.continueApple}</span>
                </button>
                {!isAppleAuthEnabled ? (
                  <p className="mt-1.5 text-center text-[11px] text-dark-on-surface-variant">
                    {t.auth.appleDisabledHint}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="my-5 flex items-center gap-3 text-xs text-dark-on-surface-variant">
              <span className="h-px flex-1 bg-dark-outline-variant" />
              <span>{t.auth.or}</span>
              <span className="h-px flex-1 bg-dark-outline-variant" />
            </div>

            {!otpSent ? (
              <form onSubmit={handleSendOtp} className="flex flex-col gap-3">
                <label
                  htmlFor="auth-email"
                  className="text-xs font-medium text-dark-on-surface-variant"
                >
                  {t.auth.emailLabel}
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-dark-on-surface-variant" />
                  <input
                    id="auth-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={t.auth.emailPlaceholder}
                    className="h-11 w-full rounded-full border border-dark-outline-variant bg-dark-surface pl-10 pr-4 text-sm text-dark-on-surface placeholder:text-dark-on-surface-variant focus:border-dark-primary focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy || !isSupabaseConfigured}
                  className="w-full rounded-full border border-dark-outline-variant bg-dark-surface-container py-3 text-sm font-semibold text-dark-on-surface transition-colors hover:bg-dark-surface-high disabled:opacity-50"
                >
                  {t.auth.sendCode}
                </button>
              </form>
            ) : (
              <form onSubmit={handleVerifyOtp} className="flex flex-col gap-3">
                <label
                  htmlFor="auth-otp"
                  className="text-xs font-medium text-dark-on-surface-variant"
                >
                  {t.auth.codeLabel}
                </label>
                <input
                  id="auth-otp"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                  placeholder={t.auth.codePlaceholder}
                  className="h-11 w-full rounded-full border border-dark-outline-variant bg-dark-surface px-4 text-center font-mono text-base tracking-[0.4em] text-dark-on-surface focus:border-dark-primary focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={busy || otpCode.length < 6}
                  className="w-full rounded-full bg-dark-primary py-3 text-sm font-semibold text-dark-on-primary disabled:opacity-50"
                >
                  {t.auth.verifyCode}
                </button>
              </form>
            )}

            {statusMessage ? (
              <p className="mt-4 flex items-center justify-center gap-1.5 text-center text-xs text-dark-tertiary">
                <Check className="h-4 w-4 shrink-0" />
                <span>{statusMessage}</span>
              </p>
            ) : null}

            {errorMessage ? (
              <p className="mt-4 text-center text-xs text-dark-error">{errorMessage}</p>
            ) : null}

            <div className="mt-6 border-t border-dark-outline-variant pt-5 text-center">
              <button
                type="button"
                onClick={() => navigate('/')}
                className="text-xs font-medium text-dark-on-surface underline-offset-4 hover:underline"
              >
                {t.auth.continueGuest}
              </button>
              <p className="mt-1.5 text-[11px] text-dark-on-surface-variant">
                {t.auth.guestNote}
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
