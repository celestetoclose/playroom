import { Check, Lock, Mail, RefreshCw, Swords, Trophy, User } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppHeader } from '../components/AppHeader';
import { BrandMark } from '../components/BrandMark';
import { usePlayroom } from '../context/PlayroomContext';
import { interpolate } from '../lib/i18n';
import {
  fetchEnabledAuthProviders,
  isSupabaseConfigured,
  supabase,
  type AuthProvidersState,
} from '../lib/supabase';

type AuthMode = 'signin' | 'signup' | 'magic';

export function AuthPage() {
  const navigate = useNavigate();
  const { t, isAuthenticated } = usePlayroom();

  const [mode, setMode] = useState<AuthMode>('signin');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [providers, setProviders] = useState<AuthProvidersState>({
    email: true,
    google: false,
    apple: false,
  });

  useEffect(() => {
    let active = true;
    if (!isSupabaseConfigured) return;
    fetchEnabledAuthProviders().then((state) => {
      if (active) setProviders(state);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (isAuthenticated) {
      setStatusMessage(t.auth.connectedMsg);
      const timer = window.setTimeout(() => navigate('/profile'), 900);
      return () => window.clearTimeout(timer);
    }
  }, [isAuthenticated, navigate, t.auth.connectedMsg]);

  function mapAuthError(msg?: string): string {
    const lower = (msg || '').toLowerCase();
    if (lower.includes('invalid login credentials')) return t.auth.errorInvalidCreds;
    if (lower.includes('email not confirmed')) return t.auth.errorEmailNotConfirmed;
    if (lower.includes('rate limit') || lower.includes('too many requests')) {
      return t.auth.errorRateLimit;
    }
    return msg || t.auth.errorGeneric;
  }

  async function handleOAuth(provider: 'google' | 'apple') {
    if (!supabase) {
      setErrorMessage(t.auth.notConfigured);
      return;
    }
    if (!providers[provider]) {
      setErrorMessage(t.auth.providerNotEnabled);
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
      setErrorMessage(mapAuthError(error.message));
      setBusy(false);
    }
  }

  async function handlePasswordAuth(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) {
      setErrorMessage(t.auth.notConfigured);
      return;
    }
    const cleanEmail = email.trim();
    if (!cleanEmail || !password) return;
    setBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);

    if (mode === 'signin') {
      const { error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });
      setBusy(false);
      if (error) {
        setErrorMessage(mapAuthError(error.message));
      }
      return;
    }

    const { data, error } = await supabase.auth.signUp({
      email: cleanEmail,
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback`,
        data: {
          full_name: displayName.trim() || cleanEmail.split('@')[0],
        },
      },
    });
    setBusy(false);
    if (error) {
      setErrorMessage(mapAuthError(error.message));
    } else if (data.session) {
      setStatusMessage(t.auth.connectedMsg);
    } else {
      setStatusMessage(interpolate(t.auth.checkInboxConfirm, { email: cleanEmail }));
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
      setErrorMessage(mapAuthError(error.message));
    } else {
      setOtpSent(true);
      setStatusMessage(interpolate(t.auth.magicLinkSent, { email: cleanEmail }));
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    const token = otpCode.trim();
    if (token.length < 6) return;
    setBusy(true);
    setErrorMessage(null);
    const { error } = await supabase.auth.verifyOtp({
      email: email.trim(),
      token,
      type: 'email',
    });
    setBusy(false);
    if (error) {
      setErrorMessage(mapAuthError(error.message));
    }
  }

  const hasOAuth = providers.google || providers.apple;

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

            {/* Show OAuth buttons ONLY when enabled in Supabase */}
            {hasOAuth ? (
              <>
                <div className="flex flex-col gap-3">
                  {providers.google ? (
                    <button
                      type="button"
                      disabled={busy || !isSupabaseConfigured}
                      onClick={() => handleOAuth('google')}
                      className="flex w-full items-center justify-center gap-2.5 rounded-full bg-dark-primary py-3 text-sm font-semibold text-dark-on-primary transition-opacity hover:opacity-90 disabled:opacity-50"
                    >
                      <span>{t.auth.continueGoogle}</span>
                    </button>
                  ) : null}

                  {providers.apple ? (
                    <button
                      type="button"
                      disabled={busy || !isSupabaseConfigured}
                      onClick={() => handleOAuth('apple')}
                      className="flex w-full items-center justify-center gap-2.5 rounded-full border border-dark-outline-variant bg-dark-surface-container py-3 text-sm font-semibold text-dark-on-surface transition-colors hover:bg-dark-surface-high disabled:opacity-50"
                    >
                      <span>{t.auth.continueApple}</span>
                    </button>
                  ) : null}
                </div>

                <div className="my-5 flex items-center gap-3 text-xs text-dark-on-surface-variant">
                  <span className="h-px flex-1 bg-dark-outline-variant" />
                  <span>{t.auth.or}</span>
                  <span className="h-px flex-1 bg-dark-outline-variant" />
                </div>
              </>
            ) : null}

            {mode !== 'magic' ? (
              <>
                {/* Tabs: Sign in / Create account */}
                <div className="mb-5 grid grid-cols-2 rounded-full border border-dark-outline-variant bg-dark-surface p-1">
                  {(['signin', 'signup'] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => {
                        setMode(tab);
                        setErrorMessage(null);
                        setStatusMessage(null);
                      }}
                      className={`rounded-full py-2 text-xs font-semibold transition-colors ${
                        mode === tab
                          ? 'bg-dark-primary text-dark-on-primary'
                          : 'text-dark-on-surface-variant hover:text-dark-on-surface'
                      }`}
                    >
                      {tab === 'signin' ? t.auth.tabSignIn : t.auth.tabSignUp}
                    </button>
                  ))}
                </div>

                <form onSubmit={handlePasswordAuth} className="flex flex-col gap-3.5">
                  {mode === 'signup' ? (
                    <div className="flex flex-col gap-1.5">
                      <label
                        htmlFor="auth-name"
                        className="text-xs font-medium text-dark-on-surface-variant"
                      >
                        {t.auth.nameLabel}
                      </label>
                      <div className="relative">
                        <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-dark-on-surface-variant" />
                        <input
                          id="auth-name"
                          type="text"
                          maxLength={32}
                          value={displayName}
                          onChange={(e) => setDisplayName(e.target.value)}
                          placeholder={t.auth.namePlaceholder}
                          className="h-11 w-full rounded-full border border-dark-outline-variant bg-dark-surface pl-10 pr-4 text-sm text-dark-on-surface placeholder:text-dark-on-surface-variant focus:border-dark-primary focus:outline-none"
                        />
                      </div>
                    </div>
                  ) : null}

                  <div className="flex flex-col gap-1.5">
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
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder={t.auth.emailPlaceholder}
                        className="h-11 w-full rounded-full border border-dark-outline-variant bg-dark-surface pl-10 pr-4 text-sm text-dark-on-surface placeholder:text-dark-on-surface-variant focus:border-dark-primary focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="auth-password"
                      className="text-xs font-medium text-dark-on-surface-variant"
                    >
                      {t.auth.passwordLabel}
                    </label>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-dark-on-surface-variant" />
                      <input
                        id="auth-password"
                        type="password"
                        required
                        minLength={6}
                        autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={t.auth.passwordPlaceholder}
                        className="h-11 w-full rounded-full border border-dark-outline-variant bg-dark-surface pl-10 pr-4 text-sm text-dark-on-surface placeholder:text-dark-on-surface-variant focus:border-dark-primary focus:outline-none"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={busy || !isSupabaseConfigured || !providers.email}
                    className="mt-1 w-full rounded-full bg-dark-primary py-3 text-sm font-semibold text-dark-on-primary transition-opacity hover:opacity-90 disabled:opacity-50"
                  >
                    {mode === 'signin' ? t.auth.signInButton : t.auth.signUpButton}
                  </button>
                </form>

                <button
                  type="button"
                  onClick={() => {
                    setMode('magic');
                    setOtpSent(false);
                    setErrorMessage(null);
                    setStatusMessage(null);
                  }}
                  className="mt-4 w-full text-center text-xs text-dark-on-surface-variant transition-colors hover:text-dark-on-surface"
                >
                  {t.auth.magicLinkToggle}
                </button>
              </>
            ) : !otpSent ? (
              <form onSubmit={handleSendOtp} className="flex flex-col gap-3">
                <label
                  htmlFor="auth-email-magic"
                  className="text-xs font-medium text-dark-on-surface-variant"
                >
                  {t.auth.emailLabel}
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-dark-on-surface-variant" />
                  <input
                    id="auth-email-magic"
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
                  disabled={busy || !isSupabaseConfigured || !providers.email}
                  className="w-full rounded-full bg-dark-primary py-3 text-sm font-semibold text-dark-on-primary transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  {t.auth.sendCode}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('signin');
                    setErrorMessage(null);
                    setStatusMessage(null);
                  }}
                  className="mt-1 w-full text-center text-xs text-dark-on-surface-variant transition-colors hover:text-dark-on-surface"
                >
                  {t.auth.backToPassword}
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
                  maxLength={8}
                  required
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                  placeholder={t.auth.codePlaceholder}
                  className="h-11 w-full rounded-full border border-dark-outline-variant bg-dark-surface px-4 text-center font-mono text-base tracking-[0.35em] text-dark-on-surface focus:border-dark-primary focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={busy || otpCode.length < 6}
                  className="w-full rounded-full bg-dark-primary py-3 text-sm font-semibold text-dark-on-primary disabled:opacity-50"
                >
                  {t.auth.verifyCode}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('signin');
                    setOtpSent(false);
                    setErrorMessage(null);
                    setStatusMessage(null);
                  }}
                  className="mt-1 w-full text-center text-xs text-dark-on-surface-variant transition-colors hover:text-dark-on-surface"
                >
                  {t.auth.backToPassword}
                </button>
              </form>
            )}

            {statusMessage ? (
              <p className="mt-4 flex items-start justify-center gap-1.5 text-center text-xs leading-relaxed text-dark-tertiary">
                <Check className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{statusMessage}</span>
              </p>
            ) : null}

            {errorMessage ? (
              <p className="mt-4 text-center text-xs leading-relaxed text-dark-error">
                {errorMessage}
              </p>
            ) : null}

            {!hasOAuth ? (
              <p className="mt-4 text-center text-[11px] text-dark-on-surface-variant">
                {t.auth.oauthHint}
              </p>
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
