import { Check, Copy, Play, RefreshCw, Swords } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AppHeader } from '../components/AppHeader';
import { usePlayroom } from '../context/PlayroomContext';
import { formatGameModeLabel } from '../lib/i18n';
import {
  compareDuelPerformances,
  formatDuration,
  formatScore,
} from '../lib/scoring';
import type { DuelRecord } from '../types/playroom';

export function DuelPage() {
  const { code = '' } = useParams<{ code: string }>();
  const navigate = useNavigate();
  const { t, settings, getDuel, createDuel, feedbackSound } = usePlayroom();

  const [duel, setDuel] = useState<DuelRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    getDuel(code)
      .then((res) => {
        if (active) setDuel(res);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [code, getDuel]);

  async function handleCopy() {
    const url = `${window.location.origin}/duel/${code.toUpperCase()}`;
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url).catch(() => {});
    }
    setCopied(true);
    feedbackSound('tap');
    window.setTimeout(() => setCopied(false), 2000);
  }

  async function handleRematch() {
    if (!duel) return;
    const next = await createDuel({
      gameId: duel.gameId,
      mode: duel.mode,
    });
    navigate(`/duel/${next.code}`);
  }

  function formatMetric(
    d: DuelRecord,
    score: number | null,
    dur: number | null,
    moves: number | null,
    won: boolean | null,
  ): string {
    if (score === null) return '—';
    if (d.gameId === 'blockudoku' || d.gameId === '2048') {
      return formatScore(score, settings.locale);
    }
    if (d.gameId === 'solitaire' || d.gameId === 'sudoku') {
      return won ? formatDuration(dur ?? 0) : t.duel.lost;
    }
    return won ? `${moves ?? 0} ${t.catalogue.movesUnit}` : t.duel.lost;
  }

  const outcome =
    duel && duel.creatorScore !== null && duel.challengerScore !== null
      ? compareDuelPerformances(
          duel.gameId,
          {
            score: duel.creatorScore,
            durationSec: duel.creatorDurationSec ?? 0,
            moves: duel.creatorMoves ?? 0,
            won: Boolean(duel.creatorWon),
          },
          {
            score: duel.challengerScore,
            durationSec: duel.challengerDurationSec ?? 0,
            moves: duel.challengerMoves ?? 0,
            won: Boolean(duel.challengerWon),
          },
        )
      : null;

  return (
    <div className="flex min-h-dvh flex-col bg-dark-surface text-dark-on-surface">
      <AppHeader showBack backTo="/league" title={t.duel.title} />

      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-5 py-10">
        {loading ? (
          <div className="rounded-2xl border border-dark-outline-variant bg-dark-surface-low p-10 text-center text-sm text-dark-on-surface-variant">
            {t.duel.loading}
          </div>
        ) : !duel ? (
          <div className="flex flex-col items-center gap-4 rounded-2xl border border-dark-outline-variant bg-dark-surface-low p-8 text-center">
            <Swords className="h-8 w-8 text-dark-on-surface-variant" />
            <p className="text-sm text-dark-on-surface-variant">{t.duel.notFound}</p>
            <Link
              to="/league"
              className="rounded-full bg-dark-primary px-6 py-2.5 text-sm font-semibold text-dark-on-primary"
            >
              {t.duel.backToLeague}
            </Link>
          </div>
        ) : (
          <div className="rounded-[20px] border border-dark-outline-variant bg-dark-surface-low p-6 sm:p-8">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-widest text-dark-tertiary">
                <Swords className="h-3.5 w-3.5" />
                {duel.code}
              </span>
              <span className="rounded-full border border-dark-outline-variant bg-dark-surface px-3 py-1 font-mono text-[11px] text-dark-on-surface-variant">
                {formatGameModeLabel(duel.gameId, duel.mode, t)}
              </span>
            </div>

            <h1 className="mt-3 font-display text-3xl text-dark-on-surface">
              {t.games[duel.gameId].title}
            </h1>
            <p className="mt-1.5 text-sm text-dark-on-surface-variant">
              {t.duel.sameSeedHint}
            </p>

            {/* Scoreboard */}
            <div className="mt-6 grid grid-cols-2 gap-3">
              <div
                className={`rounded-2xl border p-4 text-center ${
                  outcome === 'win'
                    ? 'border-dark-tertiary bg-dark-tertiary/10'
                    : 'border-dark-outline-variant bg-dark-surface'
                }`}
              >
                <p className="text-xs text-dark-on-surface-variant">{t.duel.creator}</p>
                <p className="mt-1 truncate text-sm font-semibold text-dark-on-surface">
                  {duel.creatorName}
                </p>
                <p className="mt-3 font-mono text-2xl font-semibold tabular-nums text-dark-on-surface">
                  {formatMetric(
                    duel,
                    duel.creatorScore,
                    duel.creatorDurationSec,
                    duel.creatorMoves,
                    duel.creatorWon,
                  )}
                </p>
                {duel.creatorScore === null ? (
                  <p className="mt-1 text-[11px] text-dark-on-surface-variant">
                    {t.duel.waitingCreator}
                  </p>
                ) : null}
              </div>

              <div
                className={`rounded-2xl border p-4 text-center ${
                  outcome === 'loss'
                    ? 'border-dark-tertiary bg-dark-tertiary/10'
                    : 'border-dark-outline-variant bg-dark-surface'
                }`}
              >
                <p className="text-xs text-dark-on-surface-variant">
                  {t.duel.challenger}
                </p>
                <p className="mt-1 truncate text-sm font-semibold text-dark-on-surface">
                  {duel.challengerName || '—'}
                </p>
                <p className="mt-3 font-mono text-2xl font-semibold tabular-nums text-dark-on-surface">
                  {formatMetric(
                    duel,
                    duel.challengerScore,
                    duel.challengerDurationSec,
                    duel.challengerMoves,
                    duel.challengerWon,
                  )}
                </p>
                {duel.challengerScore === null ? (
                  <p className="mt-1 text-[11px] text-dark-on-surface-variant">
                    {t.duel.waitingOpponent}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="mt-6 flex flex-col gap-2.5">
              {duel.status !== 'completed' ? (
                <button
                  type="button"
                  onClick={() =>
                    navigate(
                      `/play/${duel.gameId}?duel=${encodeURIComponent(duel.code)}&seed=${encodeURIComponent(duel.seed)}&mode=${duel.mode}`,
                    )
                  }
                  className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-dark-primary py-3.5 text-sm font-semibold text-dark-on-primary transition-opacity hover:opacity-90"
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>
                    {duel.creatorScore === null ? t.duel.playOwn : t.duel.playNow}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleRematch}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-dark-primary py-3.5 text-sm font-semibold text-dark-on-primary transition-opacity hover:opacity-90"
                >
                  <RefreshCw className="h-4 w-4" />
                  <span>{t.duel.rematch}</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-dark-outline-variant bg-dark-surface-container py-3 text-sm font-medium text-dark-on-surface transition-colors hover:bg-dark-surface-high"
              >
                {copied ? <Check className="h-4 w-4 text-dark-tertiary" /> : <Copy className="h-4 w-4" />}
                <span>{copied ? t.common.copied : t.duel.copyLink}</span>
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
