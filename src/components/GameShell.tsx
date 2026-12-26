import { ArrowLeft, Flame, Pause, Swords } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import type { ReactNode } from 'react';
import { BrandMark } from './BrandMark';
import { usePlayroom } from '../context/PlayroomContext';
import type { GameId } from '../types/playroom';
import { GAMES_META } from '../types/playroom';

interface GameShellProps {
  gameId: GameId;
  onPause: () => void;
  topCenter?: ReactNode;
  topRight?: ReactNode;
  isDaily?: boolean;
  dailyGoalText?: string;
  duelCode?: string | null;
  duelTargetLabel?: string | null;
  children: ReactNode;
  wide?: boolean;
}

export function GameShell({
  gameId,
  onPause,
  topCenter,
  topRight,
  isDaily = false,
  dailyGoalText,
  duelCode,
  duelTargetLabel,
  children,
  wide = false,
}: GameShellProps) {
  const { t } = usePlayroom();
  const navigate = useNavigate();
  const meta = GAMES_META[gameId];

  return (
    <div className="flex min-h-dvh flex-col bg-dark-surface text-dark-on-surface">
      <header className="sticky top-0 z-20 border-b border-dark-outline-variant bg-dark-surface/95 backdrop-blur-sm">
        <div
          className={`mx-auto flex ${
            wide ? 'max-w-7xl' : 'max-w-6xl'
          } items-center justify-between gap-3 px-4 py-3 lg:px-8`}
        >
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => navigate('/')}
              aria-label={t.nav.catalogue}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-dark-outline-variant bg-dark-surface-low text-dark-on-surface transition-colors hover:bg-dark-surface-container lg:hidden"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>

            <Link
              to="/"
              className="hidden items-center gap-2.5 lg:flex"
            >
              <BrandMark size="md" />
              <span className="font-display text-lg tracking-wider">
                {t.app.name}
              </span>
            </Link>

            <span className="truncate font-mono text-xs uppercase tracking-widest text-dark-on-surface-variant lg:ml-2">
              {meta.index} — {t.games[gameId].title}
            </span>
          </div>

          {topCenter ? (
            <div className="hidden items-center gap-5 md:flex">{topCenter}</div>
          ) : null}

          <div className="flex items-center gap-2">
            {topRight}
            <Link
              to="/"
              className="hidden rounded-full border border-dark-outline-variant bg-dark-surface-low px-4 py-1.5 text-xs font-medium text-dark-on-surface transition-colors hover:bg-dark-surface-container lg:inline-flex"
            >
              {t.nav.catalogue}
            </Link>
            <button
              type="button"
              onClick={onPause}
              aria-label={t.gameHud.pause}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-dark-outline-variant bg-dark-surface-low text-dark-on-surface transition-colors hover:bg-dark-surface-container"
            >
              <Pause className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {(isDaily || duelCode) && (
        <div className="border-b border-dark-outline-variant bg-dark-surface-low">
          <div
            className={`mx-auto flex ${
              wide ? 'max-w-7xl' : 'max-w-6xl'
            } flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs lg:px-8`}
          >
            {isDaily ? (
              <div className="flex items-center gap-2 text-dark-tertiary">
                <Flame className="h-3.5 w-3.5 shrink-0" />
                <span className="font-semibold uppercase tracking-wide">
                  {t.gameHud.dailyBadge}
                </span>
                {dailyGoalText ? (
                  <span className="text-dark-on-surface-variant">
                    · {dailyGoalText}
                  </span>
                ) : null}
              </div>
            ) : (
              <div className="flex items-center gap-2 text-dark-on-surface">
                <Swords className="h-3.5 w-3.5 shrink-0 text-dark-tertiary" />
                <span className="font-semibold uppercase tracking-wide">
                  {t.gameHud.duelBadge} {duelCode}
                </span>
                {duelTargetLabel ? (
                  <span className="font-mono text-dark-on-surface-variant">
                    · {t.gameHud.duelTarget}: {duelTargetLabel}
                  </span>
                ) : null}
              </div>
            )}
          </div>
        </div>
      )}

      <main
        className={`mx-auto flex w-full flex-1 flex-col ${
          wide ? 'max-w-7xl' : 'max-w-6xl'
        } px-4 py-4 lg:px-8 lg:py-8`}
      >
        {children}
      </main>
    </div>
  );
}
