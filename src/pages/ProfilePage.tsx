import { ArrowRight, LogIn, LogOut, Pencil, Settings, Shield } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AppHeader } from '../components/AppHeader';
import { usePlayroom } from '../context/PlayroomContext';
import { formatBestLabel, interpolate } from '../lib/i18n';
import { aggregateBestAcrossModes, formatDuration, formatScore } from '../lib/scoring';
import { GAME_ORDER, GAMES_META } from '../types/playroom';

export function ProfilePage() {
  const {
    t,
    settings,
    profile,
    isAuthenticated,
    bests,
    sessions,
    division,
    updateProfile,
    signOut,
    feedbackSound,
  } = usePlayroom();

  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState(profile.displayName);

  const totalPlayed = sessions.length;

  async function handleSaveName(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = nameInput.trim();
    if (!cleaned) return;
    await updateProfile({ displayName: cleaned });
    setEditingName(false);
    feedbackSound('tap');
  }

  async function handleTogglePrivacy() {
    await updateProfile({ isPublic: !profile.isPublic });
    feedbackSound('tap');
  }

  return (
    <div className="flex min-h-dvh flex-col bg-dark-surface text-dark-on-surface">
      <AppHeader
        showBack
        backTo="/"
        title={t.profile.title}
        rightAction={
          <div className="flex items-center gap-2">
            {!isAuthenticated ? (
              <Link
                to="/auth"
                className="hidden items-center gap-1.5 rounded-full border border-dark-outline-variant bg-dark-surface-low px-4 py-1.5 text-xs font-medium text-dark-on-surface transition-colors hover:bg-dark-surface-container lg:inline-flex"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>{t.profile.signIn}</span>
              </Link>
            ) : (
              <button
                type="button"
                onClick={signOut}
                className="hidden items-center gap-1.5 rounded-full border border-dark-outline-variant bg-dark-surface-low px-4 py-1.5 text-xs font-medium text-dark-on-surface-variant transition-colors hover:text-dark-on-surface lg:inline-flex"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>{t.profile.signOut}</span>
              </button>
            )}
            <Link
              to="/settings"
              aria-label={t.nav.settings}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-dark-outline-variant bg-dark-surface-low text-dark-on-surface transition-colors hover:bg-dark-surface-container"
            >
              <Settings className="h-4 w-4" />
            </Link>
          </div>
        }
      />

      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-6 lg:px-8 lg:py-10">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left profile card */}
          <aside className="flex flex-col gap-4 lg:col-span-4">
            <div className="rounded-[20px] border border-dark-outline-variant bg-dark-surface-low p-6">
              <div className="flex items-center gap-4">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-dark-primary font-display text-2xl text-dark-on-primary">
                  {profile.initials}
                </div>
                <div className="min-w-0 flex-1">
                  {editingName ? (
                    <form onSubmit={handleSaveName} className="flex flex-col gap-2">
                      <input
                        type="text"
                        maxLength={32}
                        autoFocus
                        value={nameInput}
                        onChange={(e) => setNameInput(e.target.value)}
                        placeholder={t.profile.namePlaceholder}
                        className="w-full rounded-lg border border-dark-outline bg-dark-surface px-3 py-1.5 text-sm text-dark-on-surface focus:border-dark-primary focus:outline-none"
                      />
                      <div className="flex gap-2">
                        <button
                          type="submit"
                          className="rounded-full bg-dark-primary px-3 py-1 text-xs font-semibold text-dark-on-primary"
                        >
                          {t.profile.save}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setNameInput(profile.displayName);
                            setEditingName(false);
                          }}
                          className="rounded-full border border-dark-outline-variant px-3 py-1 text-xs text-dark-on-surface-variant"
                        >
                          {t.profile.cancel}
                        </button>
                      </div>
                    </form>
                  ) : (
                    <>
                      <div className="flex items-center gap-2">
                        <h1 className="truncate font-display text-2xl text-dark-on-surface">
                          {profile.displayName}
                        </h1>
                        <button
                          type="button"
                          onClick={() => {
                            setNameInput(profile.displayName);
                            setEditingName(true);
                          }}
                          aria-label={t.profile.editName}
                          className="rounded-full p-1 text-dark-on-surface-variant hover:bg-dark-surface-container hover:text-dark-on-surface"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <p className="mt-0.5 text-xs text-dark-on-surface-variant">
                        {isAuthenticated
                          ? interpolate(t.profile.subtitleAuth, {
                              count: totalPlayed,
                              division: t.divisions[division],
                            })
                          : interpolate(t.profile.subtitleGuest, {
                              count: totalPlayed,
                            })}
                      </p>
                    </>
                  )}
                </div>
              </div>

              <div className="mt-6 grid grid-cols-2 gap-3 border-t border-dark-outline-variant pt-5">
                <div>
                  <p className="text-xs text-dark-on-surface-variant">
                    {t.profile.gamesStat}
                  </p>
                  <p className="mt-0.5 font-mono text-2xl font-medium tabular-nums text-dark-on-surface">
                    {totalPlayed}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-dark-on-surface-variant">
                    {t.profile.streakStat}
                  </p>
                  <p className="mt-0.5 font-mono text-2xl font-medium tabular-nums text-dark-on-surface">
                    {interpolate(t.profile.streakDays, {
                      count: profile.currentStreak,
                    })}
                  </p>
                </div>
              </div>

              {/* Privacy toggle */}
              <div className="mt-5 flex items-start justify-between gap-3 border-t border-dark-outline-variant pt-5">
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-dark-on-surface">
                    <Shield className="h-3.5 w-3.5 text-dark-tertiary" />
                    {t.profile.publicRanking}
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed text-dark-on-surface-variant">
                    {t.profile.publicRankingDesc}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={profile.isPublic}
                  onClick={handleTogglePrivacy}
                  className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors ${
                    profile.isPublic ? 'bg-dark-primary' : 'bg-dark-surface-highest'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 h-5 w-5 rounded-full transition-transform ${
                      profile.isPublic
                        ? 'left-5.5 bg-dark-on-primary'
                        : 'left-0.5 bg-dark-on-surface-variant'
                    }`}
                  />
                </button>
              </div>
            </div>

            {!isAuthenticated ? (
              <Link
                to="/auth"
                className="flex items-center justify-center gap-2 rounded-full bg-dark-primary py-3 text-sm font-semibold text-dark-on-primary transition-opacity hover:opacity-90 lg:hidden"
              >
                <LogIn className="h-4 w-4" />
                <span>{t.profile.signIn}</span>
              </Link>
            ) : (
              <button
                type="button"
                onClick={signOut}
                className="flex items-center justify-center gap-2 rounded-full border border-dark-outline-variant bg-dark-surface-low py-3 text-sm font-medium text-dark-on-surface-variant lg:hidden"
              >
                <LogOut className="h-4 w-4" />
                <span>{t.profile.signOut}</span>
              </button>
            )}

            <Link
              to="/settings"
              className="group flex items-center justify-between rounded-2xl border border-dark-outline-variant bg-dark-surface-low px-5 py-4 text-sm font-medium text-dark-on-surface transition-colors hover:border-dark-outline"
            >
              <span>{t.profile.preferences}</span>
              <ArrowRight className="h-4 w-4 text-dark-on-surface-variant transition-transform group-hover:translate-x-0.5" />
            </Link>
          </aside>

          {/* Right: Bests & recent sessions */}
          <div className="flex flex-col gap-6 lg:col-span-8">
            <section>
              <h2 className="mb-3 font-display text-2xl text-dark-on-surface">
                {t.profile.personalBests}
              </h2>
              <div className="overflow-hidden rounded-[20px] border border-dark-outline-variant bg-dark-surface-low divide-y divide-dark-outline-variant">
                {GAME_ORDER.map((id) => {
                  const agg = aggregateBestAcrossModes(id, bests);
                  return (
                    <Link
                      key={id}
                      to={`/games/${id}`}
                      className="flex items-center justify-between px-5 py-4 transition-colors hover:bg-dark-surface-container"
                    >
                      <div className="flex items-baseline gap-3">
                        <span className="font-mono text-xs text-dark-on-surface-variant">
                          {GAMES_META[id].index}
                        </span>
                        <span className="font-display text-base tracking-wide text-dark-on-surface">
                          {t.games[id].title}
                        </span>
                      </div>
                      <span className="font-mono text-sm font-medium tabular-nums text-dark-on-surface">
                        {formatBestLabel(id, agg, settings.locale, t)}
                      </span>
                    </Link>
                  );
                })}
              </div>
            </section>

            <section>
              <h2 className="mb-3 font-display text-2xl text-dark-on-surface">
                {t.profile.recentSessions}
              </h2>
              <div className="overflow-hidden rounded-[20px] border border-dark-outline-variant bg-dark-surface-low divide-y divide-dark-outline-variant">
                {sessions.length === 0 ? (
                  <p className="p-8 text-center text-sm text-dark-on-surface-variant">
                    {t.profile.noSessions}
                  </p>
                ) : (
                  sessions.slice(0, 12).map((s) => {
                    const value =
                      s.gameId === 'blockudoku' || s.gameId === '2048'
                        ? formatScore(s.score, settings.locale)
                        : s.gameId === 'memory'
                          ? `${s.moves} ${t.catalogue.movesUnit}`
                          : formatDuration(s.durationSec);
                    const dateLabel = new Date(s.playedAt).toLocaleDateString(
                      settings.locale === 'en'
                        ? 'en-US'
                        : settings.locale === 'es'
                          ? 'es-ES'
                          : 'fr-FR',
                      { day: 'numeric', month: 'short' },
                    );
                    return (
                      <div
                        key={s.clientSessionId}
                        className="flex items-center justify-between gap-4 px-5 py-3.5"
                      >
                        <div className="min-w-0">
                          <p className="font-display text-sm tracking-wide text-dark-on-surface">
                            {t.games[s.gameId].title}
                          </p>
                          <p className="text-xs text-dark-on-surface-variant">
                            {dateLabel} · {s.won ? t.profile.winLabel : t.profile.lossLabel}
                          </p>
                        </div>
                        <span className="shrink-0 font-mono text-sm font-medium tabular-nums text-dark-on-surface">
                          {value}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
