import { Check, Flame, Link2, Play, Swords, User } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AppHeader } from '../components/AppHeader';
import { FriendsCard } from '../components/FriendsCard';
import { usePlayroom } from '../context/PlayroomContext';
import {
  getDailyChallenge,
  getSecondsUntilUtcMidnight,
  getSecondsUntilWeekEnd,
  getUtcDateKey,
  getWeekCalendar,
} from '../lib/daily';
import { formatDailyGoalText, interpolate } from '../lib/i18n';
import {
  compareDuelPerformances,
  formatCountdown,
  formatDuration,
  formatScore,
} from '../lib/scoring';
import {
  GAME_ORDER,
  GAMES_META,
  type DuelRecord,
  type GameId,
  type LeaderboardEntry,
} from '../types/playroom';

export function LeaguePage() {
  const navigate = useNavigate();
  const {
    t,
    settings,
    profile,
    isAuthenticated,
    isSupabaseReady,
    dailyProgress,
    division,
    duels,
    createDuel,
    loadLeaderboard,
    feedbackSound,
  } = usePlayroom();

  const [countdownSec, setCountdownSec] = useState(() => getSecondsUntilUtcMidnight());
  const [selectedDuelGame, setSelectedDuelGame] = useState<GameId>('solitaire');
  const [generatedLink, setGeneratedLink] = useState<string | null>(null);
  const [scope, setScope] = useState<'global' | 'friends'>('global');
  const [gameFilter, setGameFilter] = useState<'all' | GameId>('all');
  const [ranking, setRanking] = useState<LeaderboardEntry[]>([]);
  const [rankingLoading, setRankingLoading] = useState(false);

  const todayKey = getUtcDateKey();
  const dailySpec = useMemo(() => getDailyChallenge(todayKey), [todayKey]);
  const dailyDone = dailyProgress.completedDates.includes(todayKey);
  const weekDays = useMemo(
    () => getWeekCalendar(dailyProgress.completedDates, todayKey),
    [dailyProgress.completedDates, todayKey],
  );
  const weekEndLabel = useMemo(() => {
    const secs = getSecondsUntilWeekEnd();
    const d = Math.floor(secs / 86400);
    const h = Math.floor((secs % 86400) / 3600);
    return `${d}j ${h}h`;
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setCountdownSec(getSecondsUntilUtcMidnight());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;
    setRankingLoading(true);
    loadLeaderboard(scope, gameFilter)
      .then((rows) => {
        if (active) setRanking(rows);
      })
      .finally(() => {
        if (active) setRankingLoading(false);
      });
    return () => {
      active = false;
    };
  }, [scope, gameFilter, loadLeaderboard]);

  const myRank = ranking.find((r) => r.isMe)?.rank;

  async function handleGenerateDuel() {
    const meta = GAMES_META[selectedDuelGame];
    const duel = await createDuel({
      gameId: selectedDuelGame,
      mode: meta.defaultMode,
    });
    const url = `${window.location.origin}/duel/${duel.code}`;
    setGeneratedLink(url);
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url).catch(() => {});
    }
    feedbackSound('match');
  }

  function renderDuelSummary(duel: DuelRecord) {
    const game = t.games[duel.gameId];
    const isCreator =
      duel.creatorId === profile.id || duel.creatorName === profile.displayName;
    const myScore = isCreator ? duel.creatorScore : duel.challengerScore;
    const oppScore = isCreator ? duel.challengerScore : duel.creatorScore;
    const oppName = isCreator
      ? duel.challengerName || t.duel.waitingOpponent
      : duel.creatorName;

    let statusLabel = t.league.statusOpen;
    let actionLabel = t.league.actionOpen;
    let badgeCls = 'bg-dark-surface-container text-dark-on-surface-variant';

    if (duel.creatorScore !== null && duel.challengerScore !== null) {
      const a = {
        score: myScore ?? 0,
        durationSec: (isCreator ? duel.creatorDurationSec : duel.challengerDurationSec) ?? 0,
        moves: (isCreator ? duel.creatorMoves : duel.challengerMoves) ?? 0,
        won: Boolean(isCreator ? duel.creatorWon : duel.challengerWon),
      };
      const b = {
        score: oppScore ?? 0,
        durationSec: (isCreator ? duel.challengerDurationSec : duel.creatorDurationSec) ?? 0,
        moves: (isCreator ? duel.challengerMoves : duel.creatorMoves) ?? 0,
        won: Boolean(isCreator ? duel.challengerWon : duel.creatorWon),
      };
      const res = compareDuelPerformances(duel.gameId, a, b);
      if (res === 'win') {
        statusLabel = t.league.statusWon;
        badgeCls = 'bg-dark-tertiary/15 text-dark-tertiary';
      } else if (res === 'loss') {
        statusLabel = t.league.statusLost;
        badgeCls = 'bg-dark-error/15 text-dark-error';
      } else {
        statusLabel = t.league.statusDraw;
      }
      actionLabel = t.league.actionRematch;
    } else if (duel.status === 'active') {
      statusLabel = t.league.statusActive;
      actionLabel = t.league.actionPlay;
      badgeCls = 'bg-dark-tertiary/15 text-dark-tertiary';
    }

    const scoreText =
      duel.gameId === 'solitaire' || duel.gameId === 'sudoku'
        ? oppScore !== null
          ? formatDuration(
              (isCreator ? duel.challengerDurationSec : duel.creatorDurationSec) ?? 0,
            )
          : duel.code
        : oppScore !== null
          ? formatScore(oppScore, settings.locale)
          : duel.code;

    return (
      <div
        key={duel.code}
        className="flex items-center justify-between gap-3 rounded-xl border border-dark-outline-variant bg-dark-surface px-4 py-3"
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="truncate text-sm font-semibold text-dark-on-surface">
              {oppName}
            </span>
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${badgeCls}`}>
              {statusLabel}
            </span>
          </div>
          <p className="mt-0.5 truncate font-mono text-xs text-dark-on-surface-variant">
            {GAMES_META[duel.gameId].index} {game.title} · {scoreText}
          </p>
        </div>

        <Link
          to={`/duel/${duel.code}`}
          className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
            statusLabel === t.league.statusActive
              ? 'bg-dark-primary text-dark-on-primary hover:opacity-90'
              : 'border border-dark-outline-variant bg-dark-surface-container text-dark-on-surface hover:bg-dark-surface-high'
          }`}
        >
          {actionLabel}
        </Link>
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col bg-dark-surface text-dark-on-surface">
      <AppHeader showBack backTo="/" title={t.league.title} />

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-5 py-6 lg:gap-7 lg:px-8 lg:py-8">
        {/* Guest banner */}
        {!isAuthenticated ? (
          <div className="flex flex-col gap-4 rounded-2xl border border-dark-outline-variant bg-dark-surface-low px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3.5 sm:items-center">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-dark-tertiary/15 text-dark-tertiary">
                <User className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-dark-on-surface">
                  {t.league.guestTitle}
                </p>
                <p className="text-xs text-dark-on-surface-variant">
                  {t.league.guestDesc}
                </p>
              </div>
            </div>
            <Link
              to="/auth"
              className="inline-flex shrink-0 items-center justify-center rounded-full bg-dark-primary px-5 py-2.5 text-sm font-semibold text-dark-on-primary transition-opacity hover:opacity-90"
            >
              {t.league.signIn}
            </Link>
          </div>
        ) : null}

        {/* Daily challenge card */}
        <section className="flex flex-col gap-6 rounded-[20px] border border-dark-outline-variant bg-dark-surface-low p-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-lg">
            <p className="inline-flex items-center gap-1.5 font-mono text-xs font-medium uppercase tracking-wider text-dark-tertiary">
              <Flame className="h-3.5 w-3.5" />
              {interpolate(t.league.dailyTitle, { num: dailySpec.dailyNumber })}
            </p>
            <h1 className="mt-2 font-display text-3xl tracking-wide text-dark-on-surface">
              {t.games[dailySpec.gameId].title}
            </h1>
            <p className="mt-1.5 text-sm text-dark-on-surface-variant">
              {interpolate(t.league.dailyDesc, {
                goal: formatDailyGoalText(dailySpec, settings.locale, t),
              })}
            </p>
          </div>

          <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-4 font-mono text-[11px] uppercase tracking-wider text-dark-on-surface-variant">
                <span>{t.league.weeklyTitle}</span>
                <span className="tabular-nums text-dark-on-surface">
                  {formatCountdown(countdownSec)}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {weekDays.map((day) => (
                  <div key={day.dateKey} className="flex flex-col items-center gap-1">
                    <span className="font-mono text-[10px] text-dark-on-surface-variant">
                      {t.league.days[day.dayIndex]}
                    </span>
                    <span
                      className={`flex h-7 w-7 items-center justify-center rounded-full border font-mono text-xs ${
                        day.completed
                          ? 'border-dark-primary bg-dark-primary text-dark-on-primary'
                          : day.isToday
                            ? 'border-dark-tertiary bg-dark-tertiary/15 text-dark-tertiary'
                            : 'border-dark-outline-variant bg-dark-surface text-dark-on-surface-variant'
                      }`}
                    >
                      {day.completed ? <Check className="h-3.5 w-3.5" /> : day.isToday ? '•' : '-'}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() =>
                navigate(`/play/${dailySpec.gameId}?daily=1&mode=${dailySpec.mode}`)
              }
              className={`inline-flex shrink-0 items-center justify-center gap-2 rounded-full px-6 py-3 text-sm font-semibold transition-opacity hover:opacity-90 ${
                dailyDone
                  ? 'border border-dark-outline-variant bg-dark-surface-container text-dark-on-surface'
                  : 'bg-dark-primary text-dark-on-primary'
              }`}
            >
              {dailyDone ? <Check className="h-4 w-4" /> : <Play className="h-4 w-4 fill-current" />}
              <span>{dailyDone ? t.league.dailyDone : t.league.dailyPlay}</span>
            </button>
          </div>
        </section>

        {/* Explicit Friends section */}
        <FriendsCard />

        {/* Bottom 2 columns: Duels & Weekly leaderboard */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Duels */}
          <section className="flex flex-col gap-4 lg:col-span-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl text-dark-on-surface">
                {t.league.duelsTitle}
              </h2>
              <span className="font-mono text-xs text-dark-on-surface-variant">
                {t.league.sharedSeed}
              </span>
            </div>

            <div className="rounded-2xl border border-dark-outline-variant bg-dark-surface-low p-5">
              <p className="text-sm text-dark-on-surface-variant">
                {t.league.duelsDesc}
              </p>

              <div className="mt-4 flex flex-wrap gap-2">
                {GAME_ORDER.map((id) => {
                  const active = selectedDuelGame === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setSelectedDuelGame(id);
                        feedbackSound('tap');
                      }}
                      className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                        active
                          ? 'bg-dark-primary text-dark-on-primary'
                          : 'border border-dark-outline-variant bg-dark-surface-container text-dark-on-surface hover:bg-dark-surface-high'
                      }`}
                    >
                      {t.games[id].title.charAt(0) + t.games[id].title.slice(1).toLowerCase()}
                    </button>
                  );
                })}
              </div>

              <div className="mt-4 flex items-center gap-2">
                <div className="min-w-0 flex-1 truncate rounded-full border border-dark-outline-variant bg-dark-surface px-4 py-2 font-mono text-xs text-dark-on-surface-variant">
                  {generatedLink || `${window.location.host}/duel/...`}
                </div>
                <button
                  type="button"
                  onClick={handleGenerateDuel}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-dark-surface-high px-4 py-2 text-xs font-semibold text-dark-on-surface transition-colors hover:bg-dark-surface-highest"
                >
                  <Link2 className="h-3.5 w-3.5" />
                  <span>{t.league.createDuel}</span>
                </button>
              </div>

              {generatedLink ? (
                <p className="mt-2.5 flex items-center gap-1.5 text-xs text-dark-tertiary">
                  <Check className="h-3.5 w-3.5" />
                  <span>{t.league.copied}</span>
                </p>
              ) : null}
            </div>

            <div className="flex flex-col gap-2.5">
              {duels.length === 0 ? (
                <div className="rounded-2xl border border-dark-outline-variant bg-dark-surface-low p-6 text-center text-xs text-dark-on-surface-variant">
                  <Swords className="mx-auto mb-2 h-5 w-5 opacity-60" />
                  {t.league.noDuels}
                </div>
              ) : (
                duels.slice(0, 6).map(renderDuelSummary)
              )}
            </div>
          </section>

          {/* Weekly leaderboard */}
          <section className="flex flex-col gap-4 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-2xl text-dark-on-surface">
                  {t.league.rankingTitle}
                </h2>
                <p className="text-xs text-dark-on-surface-variant">
                  {interpolate(t.league.rankingSubtitle, {
                    division: t.divisions[division],
                    time: weekEndLabel,
                  })}
                </p>
              </div>
              <span className="rounded-full border border-dark-outline-variant bg-dark-surface-low px-3.5 py-1.5 font-mono text-xs font-medium text-dark-on-surface">
                {myRank
                  ? interpolate(t.league.yourRank, { rank: myRank })
                  : t.league.noRankYet}
              </span>
            </div>

            {/* Scope + game filters */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex rounded-full border border-dark-outline-variant bg-dark-surface-low p-1">
                {(['global', 'friends'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setScope(s)}
                    className={`rounded-full px-4 py-1 text-xs font-semibold transition-colors ${
                      scope === s
                        ? 'bg-dark-primary text-dark-on-primary'
                        : 'text-dark-on-surface-variant hover:text-dark-on-surface'
                    }`}
                  >
                    {s === 'global' ? t.league.tabGlobal : t.league.tabFriends}
                  </button>
                ))}
              </div>

              <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
                {(['all', ...GAME_ORDER] as const).map((filter) => {
                  const active = gameFilter === filter;
                  return (
                    <button
                      key={filter}
                      type="button"
                      onClick={() => setGameFilter(filter)}
                      className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                        active
                          ? 'bg-dark-primary text-dark-on-primary'
                          : 'border border-dark-outline-variant bg-dark-surface-low text-dark-on-surface-variant hover:text-dark-on-surface'
                      }`}
                    >
                      {filter === 'all'
                        ? t.league.filterAll
                        : t.games[filter].title.charAt(0) +
                          t.games[filter].title.slice(1).toLowerCase()}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-2xl border border-dark-outline-variant bg-dark-surface-low overflow-hidden">
              {!isSupabaseReady ? (
                <p className="p-8 text-center text-sm text-dark-on-surface-variant">
                  {t.league.notConfigured}
                </p>
              ) : rankingLoading ? (
                <p className="p-8 text-center text-sm text-dark-on-surface-variant">
                  {t.common.loading}
                </p>
              ) : ranking.length === 0 ? (
                <p className="p-8 text-center text-sm text-dark-on-surface-variant">
                  {scope === 'friends' ? t.league.emptyFriends : t.league.emptyRanking}
                </p>
              ) : (
                <ul className="divide-y divide-dark-outline-variant">
                  {ranking.map((entry) => (
                    <li
                      key={entry.userId}
                      className={`flex items-center justify-between gap-4 px-5 py-4 ${
                        entry.isMe ? 'bg-dark-surface-container' : ''
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-4">
                        <span
                          className={`w-7 font-mono text-sm tabular-nums ${
                            entry.rank <= 3
                              ? 'font-semibold text-dark-tertiary'
                              : 'text-dark-on-surface-variant'
                          }`}
                        >
                          {String(entry.rank).padStart(2, '0')}
                        </span>
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-dark-outline-variant bg-dark-surface font-mono text-xs font-semibold text-dark-on-surface">
                          {entry.initials}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-dark-on-surface">
                            {entry.displayName}
                          </p>
                          <p className="font-mono text-xs text-dark-on-surface-variant">
                            {t.divisions[entry.division]} ·{' '}
                            {entry.dailyCount === 1
                              ? interpolate(t.league.dailyCountLabel, {
                                  count: entry.dailyCount,
                                })
                              : interpolate(t.league.dailyCountPlural, {
                                  count: entry.dailyCount,
                                })}{' '}
                            · {interpolate(t.league.streakShort, { count: entry.streak })}
                          </p>
                        </div>
                      </div>
                      <p className="shrink-0 font-mono text-sm font-semibold tabular-nums text-dark-on-surface">
                        {formatScore(entry.points, settings.locale)} {t.league.ptsUnit}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
