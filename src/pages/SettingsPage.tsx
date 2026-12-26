import { Check, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { AppHeader } from '../components/AppHeader';
import { usePlayroom } from '../context/PlayroomContext';
import type { Locale } from '../types/playroom';

interface ToggleRowProps {
  title: string;
  description: string;
  checked: boolean;
  onChange: () => void;
}

function ToggleRow({ title, description, checked, onChange }: ToggleRowProps) {
  return (
    <div className="flex items-center justify-between gap-4 px-5 py-4">
      <div className="min-w-0">
        <p className="text-sm font-medium text-dark-on-surface">{title}</p>
        <p className="mt-0.5 text-xs text-dark-on-surface-variant">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={onChange}
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
          checked ? 'bg-dark-primary' : 'bg-dark-surface-highest'
        }`}
      >
        <span
          className={`absolute top-0.5 h-5 w-5 rounded-full transition-transform ${
            checked
              ? 'left-5.5 bg-dark-on-primary'
              : 'left-0.5 bg-dark-on-surface-variant'
          }`}
        />
      </button>
    </div>
  );
}

const LANGUAGES: { code: Locale; label: string }[] = [
  { code: 'fr', label: 'Français' },
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Español' },
];

export function SettingsPage() {
  const {
    t,
    settings,
    profile,
    updateSettings,
    updateProfile,
    resetLocalData,
    feedbackSound,
  } = usePlayroom();

  const [confirmReset, setConfirmReset] = useState(false);
  const [resetDone, setResetDone] = useState(false);

  function handleReset() {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    resetLocalData();
    setConfirmReset(false);
    setResetDone(true);
    window.setTimeout(() => setResetDone(false), 3000);
  }

  return (
    <div className="flex min-h-dvh flex-col bg-dark-surface text-dark-on-surface">
      <AppHeader showBack backTo="/profile" title={t.settings.title} />

      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-5 py-6 lg:px-8 lg:py-10">
        <div>
          <h1 className="font-display text-3xl tracking-wide text-dark-on-surface">
            {t.settings.title}
          </h1>
          <p className="mt-1.5 text-sm text-dark-on-surface-variant">
            {t.settings.subtitle}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {/* Audio & Haptics */}
          <section className="flex flex-col gap-2.5">
            <h2 className="font-mono text-xs uppercase tracking-widest text-dark-on-surface-variant">
              {t.settings.audioSection}
            </h2>
            <div className="overflow-hidden rounded-2xl border border-dark-outline-variant bg-dark-surface-low divide-y divide-dark-outline-variant">
              <ToggleRow
                title={t.settings.soundTitle}
                description={t.settings.soundDesc}
                checked={settings.soundEnabled}
                onChange={() => {
                  const next = !settings.soundEnabled;
                  updateSettings({ soundEnabled: next });
                  if (next) {
                    setTimeout(() => feedbackSound('match'), 10);
                  }
                }}
              />
              <ToggleRow
                title={t.settings.hapticsTitle}
                description={t.settings.hapticsDesc}
                checked={settings.hapticsEnabled}
                onChange={() =>
                  updateSettings({ hapticsEnabled: !settings.hapticsEnabled })
                }
              />
            </div>
          </section>

          {/* Accessibility */}
          <section className="flex flex-col gap-2.5">
            <h2 className="font-mono text-xs uppercase tracking-widest text-dark-on-surface-variant">
              {t.settings.accessibilitySection}
            </h2>
            <div className="overflow-hidden rounded-2xl border border-dark-outline-variant bg-dark-surface-low divide-y divide-dark-outline-variant">
              <ToggleRow
                title={t.settings.reducedMotionTitle}
                description={t.settings.reducedMotionDesc}
                checked={settings.reducedMotion}
                onChange={() =>
                  updateSettings({ reducedMotion: !settings.reducedMotion })
                }
              />
              <ToggleRow
                title={t.settings.highContrastTitle}
                description={t.settings.highContrastDesc}
                checked={settings.highContrast}
                onChange={() =>
                  updateSettings({ highContrast: !settings.highContrast })
                }
              />
            </div>
          </section>

          {/* Appearance & Language */}
          <section className="flex flex-col gap-2.5 md:col-span-2">
            <h2 className="font-mono text-xs uppercase tracking-widest text-dark-on-surface-variant">
              {t.settings.appearanceSection}
            </h2>
            <div className="overflow-hidden rounded-2xl border border-dark-outline-variant bg-dark-surface-low divide-y divide-dark-outline-variant">
              <div className="flex items-center justify-between px-5 py-4">
                <div>
                  <p className="text-sm font-medium text-dark-on-surface">
                    {t.settings.themeTitle}
                  </p>
                  <p className="mt-0.5 text-xs text-dark-on-surface-variant">
                    {t.settings.themeDesc}
                  </p>
                </div>
                <span className="rounded-full border border-dark-outline-variant bg-dark-surface-container px-3 py-1 font-mono text-xs text-dark-on-surface">
                  {t.settings.themeValue}
                </span>
              </div>
              <div className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm font-medium text-dark-on-surface">
                  {t.settings.languageTitle}
                </p>
                <div className="flex gap-2">
                  {LANGUAGES.map((lang) => {
                    const active = settings.locale === lang.code;
                    return (
                      <button
                        key={lang.code}
                        type="button"
                        onClick={() => {
                          updateSettings({ locale: lang.code });
                          feedbackSound('tap');
                        }}
                        className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
                          active
                            ? 'bg-dark-primary text-dark-on-primary'
                            : 'border border-dark-outline-variant bg-dark-surface-container text-dark-on-surface hover:bg-dark-surface-high'
                        }`}
                      >
                        {lang.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>

          {/* Privacy */}
          <section className="flex flex-col gap-2.5 md:col-span-2">
            <h2 className="font-mono text-xs uppercase tracking-widest text-dark-on-surface-variant">
              {t.settings.privacySection}
            </h2>
            <div className="overflow-hidden rounded-2xl border border-dark-outline-variant bg-dark-surface-low">
              <ToggleRow
                title={t.profile.publicRanking}
                description={t.profile.publicRankingDesc}
                checked={profile.isPublic}
                onChange={() => updateProfile({ isPublic: !profile.isPublic })}
              />
            </div>
          </section>

          {/* Local Data Reset */}
          <section className="flex flex-col gap-2.5 md:col-span-2">
            <h2 className="font-mono text-xs uppercase tracking-widest text-dark-on-surface-variant">
              {t.settings.dataSection}
            </h2>
            <div className="flex flex-col gap-4 rounded-2xl border border-dark-outline-variant bg-dark-surface-low p-5 sm:flex-row sm:items-center sm:justify-between">
              <p className="max-w-md text-xs leading-relaxed text-dark-on-surface-variant">
                {t.settings.dataDesc}
              </p>
              <div className="flex shrink-0 items-center gap-2">
                {resetDone ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-dark-tertiary">
                    <Check className="h-4 w-4" />
                    {t.settings.resetDone}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={handleReset}
                    className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition-colors ${
                      confirmReset
                        ? 'bg-dark-error text-dark-on-error'
                        : 'border border-dark-outline-variant bg-dark-surface-container text-dark-error hover:bg-dark-surface-high'
                    }`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>
                      {confirmReset ? t.settings.resetConfirm : t.settings.resetRecords}
                    </span>
                  </button>
                )}
              </div>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
