import { Check, Share2, Flame, Swords, Trophy } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { usePlayroom } from '../context/PlayroomContext';
import { interpolate } from '../lib/i18n';
import type { GameId, GameMode } from '../types/playroom';

interface PauseModalProps {
  open: boolean;
  gameId: GameId;
  summary?: string;
  onResume: () => void;
  onRestart: () => void;
}

export function PauseModal({
  open,
  gameId,
  summary,
  onResume,
  onRestart,
}: PauseModalProps) {
  const { t } = usePlayroom();
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-5 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-sm rounded-[20px] border border-dark-outline-variant bg-dark-surface-low p-6">
        <p className="font-mono text-xs uppercase tracking-widest text-dark-on-surface-variant">
          {t.games[gameId].title}
          {summary ? ` · ${summary}` : ''}
        </p>
        <h2 className="mt-1 font-display text-2xl text-dark-on-surface">
          {t.gameHud.pausedTitle}
        </h2>
        <p className="mt-1.5 text-sm text-dark-on-surface-variant">
          {t.gameHud.pausedSubtitle}
        </p>

        <div className="mt-6 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="w-full rounded-full bg-dark-primary py-3 text-sm font-semibold text-dark-on-primary transition-opacity hover:opacity-90"
          >
            {t.gameHud.resume}
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="w-full rounded-full border border-dark-outline-variant bg-dark-surface-container py-3 text-sm font-medium text-dark-on-surface transition-colors hover:bg-dark-surface-high"
          >
            {t.gameHud.restart}
          </button>
          <Link
            to="/settings"
            className="w-full rounded-full border border-dark-outline-variant bg-transparent py-2.5 text-center text-sm font-medium text-dark-on-surface-variant transition-colors hover:text-dark-on-surface"
          >
            {t.gameHud.settings}
          </Link>
          <Link
            to="/"
            className="w-full py-2 text-center text-sm text-dark-on-surface-variant transition-colors hover:text-dark-on-surface"
          >
            {t.gameHud.backToCatalogue}
          </Link>
        </div>
      </div>
    </div>
  );
}

interface GameOverModalProps {
  open: boolean;
  gameId: GameId;
  mode: GameMode;
  seed: string;
  title?: string;
  primaryValue: string;
  primaryLabel: string;
  stats?: { label: string; value: string }[];
  score: number;
  durationSec: number;
  moves: number;
  won: boolean;
  isNewBest?: boolean;
  isDaily?: boolean;
  dailyValidated?: boolean;
  duelOutcome?: 'win' | 'loss' | 'draw' | 'saved' | null;
  leaguePoints?: number;
  onPlayAgain: () => void;
}

export function GameOverModal({
  open,
  gameId,
  mode,
  seed,
  title,
  primaryValue,
  primaryLabel,
  stats = [],
  score,
  durationSec,
  moves,
  won,
  isNewBest = false,
  isDaily = false,
  dailyValidated = false,
  duelOutcome = null,
  leaguePoints = 0,
  onPlayAgain,
}: GameOverModalProps) {
  const { t, createDuel, feedbackSound } = usePlayroom();
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  if (!open) return null;

  async function handleChallenge() {
    if (creating) return;
    setCreating(true);
    try {
      const duel = await createDuel({
        gameId,
        mode,
        seed,
        score,
        durationSec,
        moves,
        won,
      });
      const url = `${window.location.origin}/duel/${duel.code}`;
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url).catch(() => {});
      }
      setCopiedUrl(url);
      feedbackSound('match');
    } finally {
      setCreating(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-5 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-sm rounded-[20px] border border-dark-outline-variant bg-dark-surface-low p-6">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-xs uppercase tracking-widest text-dark-on-surface-variant">
            {t.games[gameId].title}
          </span>
          {isNewBest ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-dark-tertiary/15 px-2.5 py-0.5 text-[11px] font-semibold text-dark-tertiary">
              <Trophy className="h-3 w-3" />
              {t.gameHud.newBest}
            </span>
          ) : null}
        </div>

        <h2 className="mt-2 font-display text-2xl text-dark-on-surface">
          {title || t.gameHud.gameOver}
        </h2>

        <div className="mt-4 rounded-xl border border-dark-outline-variant bg-dark-surface-container p-4 text-center">
          <p className="font-mono text-[11px] uppercase tracking-wider text-dark-on-surface-variant">
            {primaryLabel}
          </p>
          <p className="mt-1 font-mono text-4xl font-medium tabular-nums text-dark-on-surface">
            {primaryValue}
          </p>
          {leaguePoints > 0 ? (
            <p className="mt-1.5 font-mono text-xs text-dark-tertiary">
              {interpolate(t.gameHud.pointsEarned, { pts: leaguePoints })}
            </p>
          ) : null}
        </div>

        {stats.length > 0 ? (
          <div className="mt-3 grid grid-cols-2 gap-2">
            {stats.map((s) => (
              <div
                key={s.label}
                className="rounded-lg border border-dark-outline-variant bg-dark-surface px-3 py-2 text-center"
              >
                <p className="text-[11px] text-dark-on-surface-variant">{s.label}</p>
                <p className="font-mono text-sm font-medium tabular-nums text-dark-on-surface">
                  {s.value}
                </p>
              </div>
            ))}
          </div>
        ) : null}

        {isDaily ? (
          <div
            className={`mt-3 flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium ${
              dailyValidated
                ? 'border-dark-tertiary/40 bg-dark-tertiary/10 text-dark-tertiary'
                : 'border-dark-outline-variant bg-dark-surface text-dark-on-surface-variant'
            }`}
          >
            <Flame className="h-3.5 w-3.5" />
            <span>
              {dailyValidated ? t.gameHud.dailyValidated : t.gameHud.dailyMissed}
            </span>
          </div>
        ) : null}

        {duelOutcome ? (
          <div className="mt-3 flex items-center justify-center gap-2 rounded-lg border border-dark-outline-variant bg-dark-surface px-3 py-2 text-xs font-medium text-dark-on-surface">
            <Swords className="h-3.5 w-3.5 text-dark-tertiary" />
            <span>
              {duelOutcome === 'win'
                ? t.gameHud.duelWon
                : duelOutcome === 'loss'
                  ? t.gameHud.duelLost
                  : duelOutcome === 'draw'
                    ? t.gameHud.duelDraw
                    : t.gameHud.duelSaved}
            </span>
          </div>
        ) : null}

        {copiedUrl ? (
          <div className="mt-3 rounded-lg border border-dark-tertiary/30 bg-dark-tertiary/10 px-3 py-2 text-center text-xs text-dark-tertiary">
            <p className="flex items-center justify-center gap-1.5 font-medium">
              <Check className="h-3.5 w-3.5" />
              {t.gameHud.duelCopied}
            </p>
            <p className="mt-0.5 truncate font-mono text-[11px] opacity-90">
              {copiedUrl}
            </p>
          </div>
        ) : null}

        <div className="mt-5 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={handleChallenge}
            disabled={creating}
            className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-dark-outline-variant bg-dark-surface-container py-3 text-sm font-semibold text-dark-on-surface transition-colors hover:bg-dark-surface-high disabled:opacity-60"
          >
            <Share2 className="h-4 w-4" />
            <span>{t.gameHud.challengeFriend}</span>
          </button>
          <button
            type="button"
            onClick={onPlayAgain}
            className="w-full rounded-full bg-dark-primary py-3 text-sm font-semibold text-dark-on-primary transition-opacity hover:opacity-90"
          >
            {t.gameHud.playAgain}
          </button>
          <Link
            to="/"
            className="w-full py-2 text-center text-sm text-dark-on-surface-variant transition-colors hover:text-dark-on-surface"
          >
            {t.gameHud.home}
          </Link>
        </div>
      </div>
    </div>
  );
}
