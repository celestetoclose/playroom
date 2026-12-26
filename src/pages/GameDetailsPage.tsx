import { Check, ChevronRight, Play, Share2, Trophy } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AppHeader } from '../components/AppHeader';
import { GamePreviewById } from '../components/CataloguePreviews';
import { usePlayroom } from '../context/PlayroomContext';
import { formatBestLabel, formatGameModeLabel, interpolate } from '../lib/i18n';
import { aggregateBestAcrossModes } from '../lib/scoring';
import { hasSavedGame } from '../lib/storage';
import { GAMES_META, type GameId, type GameMode } from '../types/playroom';

const VALID_GAMES: GameId[] = ['blockudoku', 'solitaire', '2048', 'sudoku', 'memory', 'chess'];

export function GameDetailsPage() {
  const { gameId: rawId } = useParams<{ gameId: string }>();
  const navigate = useNavigate();
  const { t, settings, bests, division, createDuel, feedbackSound } = usePlayroom();

  const gameId = VALID_GAMES.includes(rawId as GameId)
    ? (rawId as GameId)
    : 'blockudoku';
  const meta = GAMES_META[gameId];
  const copy = t.games[gameId];

  const [selectedMode, setSelectedMode] = useState<GameMode>(meta.defaultMode);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);

  const savedExists = useMemo(() => hasSavedGame(gameId), [gameId]);
  const modeBest = useMemo(() => {
    const exact = bests.find((b) => b.gameId === gameId && b.mode === selectedMode);
    if (exact) return exact;
    return aggregateBestAcrossModes(gameId, bests);
  }, [bests, gameId, selectedMode]);

  const aggBest = useMemo(() => aggregateBestAcrossModes(gameId, bests), [bests, gameId]);

  const bestDisplay = formatBestLabel(gameId, modeBest, settings.locale, t);
  const sessionsDisplay =
    gameId === 'solitaire' || gameId === 'sudoku'
      ? interpolate(t.details.wonCount, { count: aggBest?.gamesWon ?? 0 })
      : interpolate(t.details.sessionsCount, { count: aggBest?.gamesPlayed ?? 0 });

  async function handleCreateDuel() {
    const duel = await createDuel({ gameId, mode: selectedMode });
    const url = `${window.location.origin}/duel/${duel.code}`;
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url).catch(() => {});
    }
    setCopiedUrl(url);
    feedbackSound('match');
  }

  function handleLaunch(resume = false) {
    const q = new URLSearchParams();
    if (meta.modes) q.set('mode', selectedMode);
    if (resume) q.set('resume', '1');
    const qs = q.toString();
    navigate(`/play/${gameId}${qs ? `?${qs}` : ''}`);
  }

  return (
    <div className="flex min-h-dvh flex-col bg-dark-surface text-dark-on-surface">
      <AppHeader showBack backTo="/" title={`${meta.index} · ${copy.title}`} />

      <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-6 lg:px-8 lg:py-10">
        <div className="mb-6 hidden items-center gap-2 font-mono text-xs text-dark-on-surface-variant lg:flex">
          <Link to="/" className="hover:text-dark-on-surface">
            {t.nav.catalogue}
          </Link>
          <span>/</span>
          <span className="text-dark-on-surface">{meta.index}</span>
        </div>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
          {/* Left column: overview & preview */}
          <div className="flex flex-col gap-6 lg:col-span-7">
            <div>
              <p className="font-mono text-xs uppercase tracking-widest text-dark-on-surface-variant">
                {meta.index} · {copy.category}
              </p>
              <h1 className="mt-2 font-display text-4xl tracking-wide text-dark-on-surface lg:text-5xl">
                {copy.title}
              </h1>
              <p className="mt-3 max-w-xl text-base leading-relaxed text-dark-on-surface-variant">
                {copy.description}
              </p>
            </div>

            <div className="flex items-center justify-center rounded-2xl border border-dark-outline-variant bg-dark-surface-low p-8">
              <GamePreviewById gameId={gameId} />
            </div>

            {/* Rules */}
            <section className="rounded-2xl border border-dark-outline-variant bg-dark-surface-low p-6">
              <h2 className="font-display text-xl text-dark-on-surface">
                {t.details.rules}
              </h2>
              <ul className="mt-4 flex flex-col gap-3">
                {copy.rules.map((rule, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-3 text-sm leading-relaxed text-dark-on-surface-variant"
                  >
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-dark-outline-variant font-mono text-[10px] text-dark-on-surface">
                      {idx + 1}
                    </span>
                    <span>{rule}</span>
                  </li>
                ))}
              </ul>
            </section>
          </div>

          {/* Right column: stats, mode selector, CTA */}
          <aside className="flex flex-col gap-4 lg:sticky lg:top-24 lg:col-span-5">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-2xl border border-dark-outline-variant bg-dark-surface-low p-4">
                <p className="text-xs text-dark-on-surface-variant">
                  {t.details.personalBest}
                </p>
                <p className="mt-1 font-mono text-2xl font-medium tabular-nums text-dark-on-surface">
                  {bestDisplay}
                </p>
              </div>
              <div className="rounded-2xl border border-dark-outline-variant bg-dark-surface-low p-4">
                <p className="text-xs text-dark-on-surface-variant">
                  {gameId === 'solitaire' || gameId === 'sudoku'
                    ? t.details.sessionsWon
                    : t.details.sessionsPlayed}
                </p>
                <p className="mt-1 font-mono text-lg font-medium tabular-nums text-dark-on-surface">
                  {sessionsDisplay}
                </p>
              </div>
            </div>

            {meta.modes ? (
              <div className="rounded-2xl border border-dark-outline-variant bg-dark-surface-low p-4">
                <p className="mb-3 text-xs font-medium uppercase tracking-wider text-dark-on-surface-variant">
                  {gameId === 'sudoku'
                    ? t.games.sudoku.difficulty
                    : gameId === 'memory'
                      ? t.games.memory.gridSize
                      : t.details.modeLabel}
                </p>
                <div className="flex flex-wrap gap-2">
                  {meta.modes.map((m) => {
                    const active = selectedMode === m;
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() => {
                          setSelectedMode(m);
                          feedbackSound('tap');
                        }}
                        className={`flex-1 rounded-full px-4 py-2 text-sm font-medium transition-colors ${
                          active
                            ? 'bg-dark-primary text-dark-on-primary'
                            : 'border border-dark-outline-variant bg-dark-surface-container text-dark-on-surface hover:bg-dark-surface-high'
                        }`}
                      >
                        {formatGameModeLabel(gameId, m, t)}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            <Link
              to="/league"
              className="group flex items-center justify-between gap-3 rounded-2xl border border-dark-outline-variant bg-dark-surface-low p-4 transition-colors hover:border-dark-outline"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-dark-tertiary/15 text-dark-tertiary">
                  <Trophy className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-dark-on-surface">
                    {interpolate(t.details.leagueTitle, {
                      division: t.divisions[division],
                    })}
                  </p>
                  <p className="text-xs text-dark-on-surface-variant">
                    {t.details.leagueSubtitle}
                  </p>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 text-dark-on-surface-variant transition-transform group-hover:translate-x-0.5" />
            </Link>

            {copiedUrl ? (
              <div className="rounded-xl border border-dark-tertiary/30 bg-dark-tertiary/10 px-4 py-2.5 text-xs text-dark-tertiary">
                <p className="flex items-center gap-1.5 font-medium">
                  <Check className="h-3.5 w-3.5" />
                  {t.gameHud.duelCopied}
                </p>
                <p className="mt-0.5 truncate font-mono">{copiedUrl}</p>
              </div>
            ) : null}

            <div className="flex flex-col gap-2.5 pt-1">
              {savedExists ? (
                <button
                  type="button"
                  onClick={() => handleLaunch(true)}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-dark-primary py-3.5 text-sm font-semibold text-dark-on-primary transition-opacity hover:opacity-90"
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>{t.details.resumeGame}</span>
                </button>
              ) : null}

              <button
                type="button"
                onClick={() => handleLaunch(false)}
                className={`inline-flex w-full items-center justify-center gap-2 rounded-full py-3.5 text-sm font-semibold transition-colors ${
                  savedExists
                    ? 'border border-dark-outline-variant bg-dark-surface-container text-dark-on-surface hover:bg-dark-surface-high'
                    : 'bg-dark-primary text-dark-on-primary hover:opacity-90'
                }`}
              >
                <Play className="h-4 w-4 fill-current" />
                <span>{t.details.launch}</span>
              </button>

              <button
                type="button"
                onClick={handleCreateDuel}
                className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-dark-outline-variant bg-transparent py-3 text-sm font-medium text-dark-on-surface transition-colors hover:bg-dark-surface-low"
              >
                <Share2 className="h-4 w-4" />
                <span>{t.details.challenge}</span>
              </button>
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}
