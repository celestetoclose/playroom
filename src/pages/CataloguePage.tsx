import { ArrowRight, Flame, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AppHeader } from '../components/AppHeader';
import {
  BlockudokuPreview,
  ChessPreview,
  Game2048Preview,
  MemoryPreview,
  SolitairePreview,
  SudokuPreview,
} from '../components/CataloguePreviews';
import { usePlayroom } from '../context/PlayroomContext';
import { getDailyChallenge, getUtcDateKey } from '../lib/daily';
import { formatBestLabel, interpolate } from '../lib/i18n';
import { aggregateBestAcrossModes } from '../lib/scoring';
import { hasSavedGame } from '../lib/storage';
import { GAME_ORDER, GAMES_META, type GameId } from '../types/playroom';

export function CataloguePage() {
  const { t, settings, bests, profile, dailyProgress, division } = usePlayroom();
  const [search, setSearch] = useState('');
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);

  const todayKey = getUtcDateKey();
  const dailySpec = useMemo(() => getDailyChallenge(todayKey), [todayKey]);
  const dailyDone = dailyProgress.completedDates.includes(todayKey);

  const filteredGames = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return GAME_ORDER;
    return GAME_ORDER.filter((id) => {
      const g = t.games[id];
      return (
        g.title.toLowerCase().includes(q) ||
        g.category.toLowerCase().includes(q) ||
        g.shortDesc.toLowerCase().includes(q)
      );
    });
  }, [search, t]);

  function getBestText(id: GameId): string {
    const agg = aggregateBestAcrossModes(id, bests);
    const label = formatBestLabel(id, agg, settings.locale, t);
    return label === '—' ? t.catalogue.noBest : label;
  }

  return (
    <div className="flex min-h-dvh flex-col bg-dark-surface text-dark-on-surface">
      <AppHeader
        showSearch
        searchValue={search}
        onSearchChange={setSearch}
        onToggleMobileSearch={() => setMobileSearchOpen((prev) => !prev)}
      />

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 px-5 py-7 lg:gap-10 lg:px-8 lg:py-10">
        {mobileSearchOpen ? (
          <div className="relative lg:hidden">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-dark-on-surface-variant" />
            <input
              type="search"
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.nav.searchPlaceholder}
              className="h-11 w-full rounded-full border border-dark-outline-variant bg-dark-surface-low pl-10 pr-4 text-sm text-dark-on-surface placeholder:text-dark-on-surface-variant focus:border-dark-primary focus:outline-none"
            />
          </div>
        ) : null}

        {/* Hero + Daily challenge banner */}
        <section className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between lg:gap-10">
          <div className="max-w-xl">
            <h1 className="font-display text-[30px] leading-[1.12] tracking-tight text-dark-on-surface sm:text-[38px] lg:text-[42px]">
              {t.app.tagline}
            </h1>
            <p className="mt-2.5 text-sm text-dark-on-surface-variant sm:text-base">
              {t.app.subtitle}
            </p>
          </div>

          <Link
            to="/league"
            className="group flex items-center justify-between gap-4 rounded-2xl border border-dark-outline-variant bg-dark-surface-low px-4 py-3.5 transition-colors hover:border-dark-outline lg:min-w-[330px] lg:px-5 lg:py-4"
          >
            <div className="flex items-center gap-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-dark-tertiary/15 text-dark-tertiary">
                <Flame className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-dark-on-surface">
                  {t.catalogue.dailyBannerPrefix} · {t.games[dailySpec.gameId].title} #{dailySpec.dailyNumber}
                </p>
                <p className="truncate font-mono text-xs text-dark-on-surface-variant">
                  {dailyDone
                    ? interpolate(t.catalogue.dailyBannerDone, {
                        streak: profile.currentStreak,
                      })
                    : interpolate(t.catalogue.dailyBannerMeta, {
                        streak: profile.currentStreak,
                        division: t.divisions[division],
                      })}
                </p>
              </div>
            </div>
            <ArrowRight className="h-4 w-4 shrink-0 text-dark-on-surface-variant transition-transform group-hover:translate-x-0.5 group-hover:text-dark-on-surface" />
          </Link>
        </section>

        {/* Empty search */}
        {filteredGames.length === 0 ? (
          <div className="rounded-2xl border border-dark-outline-variant bg-dark-surface-low p-10 text-center text-sm text-dark-on-surface-variant">
            {t.catalogue.emptySearch}
          </div>
        ) : (
          /* Responsive bento grid matching Stitch Desktop / iPad / Mobile */
          <section className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3 lg:gap-6">
            {filteredGames.includes('blockudoku') ? (
              <Link
                to="/games/blockudoku"
                className="group flex flex-col justify-between gap-6 rounded-[20px] border border-dark-outline-variant bg-dark-surface-low p-6 transition-colors hover:border-dark-outline md:col-span-2 lg:flex-row lg:items-center lg:p-7"
              >
                <div className="flex flex-1 flex-col justify-between gap-6 lg:self-stretch">
                  <div>
                    <p className="font-mono text-xs uppercase tracking-widest text-dark-on-surface-variant">
                      {GAMES_META.blockudoku.index} · {t.games.blockudoku.category}
                    </p>
                    <h2 className="mt-2 font-display text-3xl tracking-wide text-dark-on-surface lg:text-[34px]">
                      {t.games.blockudoku.title}
                    </h2>
                    <p className="mt-2 max-w-sm text-sm text-dark-on-surface-variant">
                      {t.games.blockudoku.shortDesc}
                    </p>
                  </div>
                  <div className="flex items-center justify-between border-t border-dark-outline-variant pt-4 text-sm">
                    <span className="font-mono text-xs text-dark-on-surface-variant">
                      {t.catalogue.best}{' '}
                      <strong className="ml-1 font-semibold tabular-nums text-dark-on-surface">
                        {getBestText('blockudoku')}
                      </strong>
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-medium text-dark-on-surface">
                      {hasSavedGame('blockudoku') ? t.catalogue.resume : t.catalogue.play}
                      <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                    </span>
                  </div>
                </div>
                <div className="flex justify-center">
                  <BlockudokuPreview />
                </div>
              </Link>
            ) : null}

            {filteredGames.includes('solitaire') ? (
              <Link
                to="/games/solitaire"
                className="group flex flex-col justify-between gap-6 rounded-[20px] border border-dark-outline-variant bg-dark-surface-low p-6 transition-colors hover:border-dark-outline"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-baseline gap-2.5">
                    <span className="font-mono text-xs text-dark-on-surface-variant">
                      {GAMES_META.solitaire.index}
                    </span>
                    <h2 className="font-display text-2xl tracking-wide text-dark-on-surface">
                      {t.games.solitaire.title}
                    </h2>
                  </div>
                  <ArrowRight className="h-4 w-4 text-dark-on-surface-variant transition-transform group-hover:translate-x-0.5 group-hover:text-dark-on-surface" />
                </div>
                <div className="flex items-center py-2">
                  <SolitairePreview />
                </div>
                <div className="flex items-center justify-between border-t border-dark-outline-variant pt-4 text-xs">
                  <span className="text-dark-on-surface-variant">
                    {hasSavedGame('solitaire')
                      ? t.catalogue.resume
                      : t.games.solitaire.category}
                  </span>
                  <span className="font-mono font-medium tabular-nums text-dark-on-surface">
                    {getBestText('solitaire')}
                  </span>
                </div>
              </Link>
            ) : null}

            {filteredGames.includes('2048') ? (
              <Link
                to="/games/2048"
                className="group flex flex-col justify-between gap-6 rounded-[20px] border border-dark-outline-variant bg-dark-surface-low p-6 transition-colors hover:border-dark-outline"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-baseline gap-2.5">
                    <span className="font-mono text-xs text-dark-on-surface-variant">
                      {GAMES_META['2048'].index}
                    </span>
                    <h2 className="font-display text-2xl tracking-wide text-dark-on-surface">
                      {t.games['2048'].title}
                    </h2>
                  </div>
                  <ArrowRight className="h-4 w-4 text-dark-on-surface-variant transition-transform group-hover:translate-x-0.5 group-hover:text-dark-on-surface" />
                </div>
                <div className="flex items-center py-2">
                  <Game2048Preview />
                </div>
                <div className="flex items-center justify-between border-t border-dark-outline-variant pt-4 text-xs">
                  <span className="text-dark-on-surface-variant">
                    {hasSavedGame('2048') ? t.catalogue.resume : t.games['2048'].category}
                  </span>
                  <span className="font-mono font-medium tabular-nums text-dark-on-surface">
                    {getBestText('2048')}
                  </span>
                </div>
              </Link>
            ) : null}

            {filteredGames.includes('sudoku') ? (
              <Link
                to="/games/sudoku"
                className="group flex flex-col justify-between gap-6 rounded-[20px] border border-dark-outline-variant bg-dark-surface-low p-6 transition-colors hover:border-dark-outline"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-baseline gap-2.5">
                    <span className="font-mono text-xs text-dark-on-surface-variant">
                      {GAMES_META.sudoku.index}
                    </span>
                    <h2 className="font-display text-2xl tracking-wide text-dark-on-surface">
                      {t.games.sudoku.title}
                    </h2>
                  </div>
                  <ArrowRight className="h-4 w-4 text-dark-on-surface-variant transition-transform group-hover:translate-x-0.5 group-hover:text-dark-on-surface" />
                </div>
                <div className="flex items-center py-2">
                  <SudokuPreview />
                </div>
                <div className="flex items-center justify-between border-t border-dark-outline-variant pt-4 text-xs">
                  <span className="text-dark-on-surface-variant">
                    {hasSavedGame('sudoku')
                      ? t.catalogue.resume
                      : t.games.sudoku.category}
                  </span>
                  <span className="font-mono font-medium tabular-nums text-dark-on-surface">
                    {getBestText('sudoku')}
                  </span>
                </div>
              </Link>
            ) : null}

            {filteredGames.includes('memory') ? (
              <Link
                to="/games/memory"
                className="group flex flex-col justify-between gap-6 rounded-[20px] border border-dark-outline-variant bg-dark-surface-low p-6 transition-colors hover:border-dark-outline"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-baseline gap-2.5">
                    <span className="font-mono text-xs text-dark-on-surface-variant">
                      {GAMES_META.memory.index}
                    </span>
                    <h2 className="font-display text-2xl tracking-wide text-dark-on-surface">
                      {t.games.memory.title}
                    </h2>
                  </div>
                  <ArrowRight className="h-4 w-4 text-dark-on-surface-variant transition-transform group-hover:translate-x-0.5 group-hover:text-dark-on-surface" />
                </div>
                <div className="flex items-center py-2">
                  <MemoryPreview />
                </div>
                <div className="flex items-center justify-between border-t border-dark-outline-variant pt-4 text-xs">
                  <span className="text-dark-on-surface-variant">
                    {hasSavedGame('memory')
                      ? t.catalogue.resume
                      : t.games.memory.category}
                  </span>
                  <span className="font-mono font-medium tabular-nums text-dark-on-surface">
                    {getBestText('memory')}
                  </span>
                </div>
              </Link>
            ) : null}

            {filteredGames.includes('chess') ? (
              <Link
                to="/games/chess"
                className="group flex flex-col justify-between gap-6 rounded-[20px] border border-dark-outline-variant bg-dark-surface-low p-6 transition-colors hover:border-dark-outline md:col-span-2 lg:col-span-3 lg:flex-row lg:items-center lg:p-7"
              >
                <div className="flex flex-1 flex-col justify-between gap-5 lg:self-stretch">
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="font-mono text-xs uppercase tracking-widest text-dark-on-surface-variant">
                        {GAMES_META.chess.index} · {t.games.chess.category}
                      </p>
                      <span className="rounded-full bg-dark-tertiary/15 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-dark-tertiary">
                        {t.games.chess.online}
                      </span>
                    </div>
                    <h2 className="mt-2 font-display text-3xl tracking-wide text-dark-on-surface">
                      {t.games.chess.title}
                    </h2>
                    <p className="mt-2 max-w-md text-sm text-dark-on-surface-variant">
                      {t.games.chess.shortDesc}
                    </p>
                  </div>
                  <div className="flex items-center justify-between border-t border-dark-outline-variant pt-4 text-sm">
                    <span className="font-mono text-xs text-dark-on-surface-variant">
                      {t.games.chess.tc5} · {t.games.chess.tc10} · {t.games.chess.ai}
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-medium text-dark-on-surface">
                      {t.catalogue.play}
                      <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                    </span>
                  </div>
                </div>
                <div className="flex justify-center">
                  <ChessPreview />
                </div>
              </Link>
            ) : null}
          </section>
        )}
      </main>
    </div>
  );
}
