import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { GameOverModal, PauseModal } from '../../components/GameModals';
import { GameShell } from '../../components/GameShell';
import { MemoryIcon } from '../../components/MemoryIcon';
import { usePlayroom } from '../../context/PlayroomContext';
import {
  createMemoryState,
  flipMemoryCard,
  resolveMemoryMismatch,
  type MemoryState,
} from '../../games/memory';
import { getDailyChallenge, getUtcDateKey } from '../../lib/daily';
import { formatDailyGoalText } from '../../lib/i18n';
import { generateRandomSeed } from '../../lib/prng';
import { compareDuelPerformances, formatDuration } from '../../lib/scoring';
import {
  clearGameSnapshot,
  loadGameSnapshot,
  saveGameSnapshot,
} from '../../lib/storage';
import type { DuelRecord, MemoryGridSize } from '../../types/playroom';

export function MemoryPage() {
  const [params] = useSearchParams();
  const isDaily = params.get('daily') === '1';
  const duelCode = params.get('duel');
  const seedParam = params.get('seed');
  const modeParam: MemoryGridSize = params.get('mode') === '6' ? '6' : '4';
  const shouldResume = params.get('resume') === '1' && !isDaily && !duelCode;

  const {
    t,
    settings,
    bests,
    completeGameSession,
    getDuel,
    feedbackSound,
    feedbackHaptic,
  } = usePlayroom();

  const dailySpec = useMemo(() => getDailyChallenge(getUtcDateKey()), []);
  const [duelInfo, setDuelInfo] = useState<DuelRecord | null>(null);

  const [state, setState] = useState<MemoryState>(() => {
    if (shouldResume) {
      const saved = loadGameSnapshot<MemoryState>('memory');
      if (saved?.state && !saved.state.won) return saved.state;
    }
    const seed = isDaily
      ? dailySpec.seed
      : seedParam || generateRandomSeed('MM');
    const size: MemoryGridSize = isDaily ? '4' : modeParam;
    return createMemoryState(seed, size);
  });

  const [elapsedSec, setElapsedSec] = useState(() => {
    if (shouldResume) {
      const saved = loadGameSnapshot<MemoryState>('memory');
      if (saved?.state && !saved.state.won) return saved.elapsedSec || 0;
    }
    return 0;
  });

  const [paused, setPaused] = useState(false);
  const [outcome, setOutcome] = useState<{
    isNewBest: boolean;
    dailyValidated: boolean;
    leaguePoints: number;
    duelOutcome: 'win' | 'loss' | 'draw' | 'saved' | null;
  } | null>(null);
  const submittedRef = useRef(false);
  const mismatchTimerRef = useRef<number | null>(null);

  const bestMoves = useMemo(() => {
    const b = bests.find((x) => x.gameId === 'memory' && x.mode === state.size);
    return b?.bestMoves ?? null;
  }, [bests, state.size]);

  useEffect(() => {
    if (duelCode) {
      getDuel(duelCode).then((d) => setDuelInfo(d));
    }
  }, [duelCode, getDuel]);

  useEffect(() => {
    if (paused || state.won) return;
    const id = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [paused, state.won]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !state.won) setPaused((p) => !p);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [state.won]);

  useEffect(() => {
    return () => {
      if (mismatchTimerRef.current !== null) {
        window.clearTimeout(mismatchTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (isDaily || duelCode) return;
    if (state.won) clearGameSnapshot('memory');
    else if (state.moves > 0) {
      saveGameSnapshot('memory', state.size, state, elapsedSec, state.seed);
    }
  }, [state, elapsedSec, isDaily, duelCode]);

  useEffect(() => {
    if (!state.won || submittedRef.current) return;
    submittedRef.current = true;
    clearGameSnapshot('memory');
    feedbackSound('win');
    feedbackHaptic('success');

    completeGameSession({
      gameId: 'memory',
      mode: state.size,
      seed: state.seed,
      score: Math.max(100, (state.size === '6' ? 1200 : 600) - state.moves * 15),
      durationSec: Math.max(1, elapsedSec),
      moves: state.moves,
      won: true,
      isDaily,
      dailyDate: isDaily ? dailySpec.dateKey : undefined,
      duelCode: duelCode || undefined,
    }).then((res) => {
      let duelOutcome: 'win' | 'loss' | 'draw' | 'saved' | null = null;
      if (duelCode) {
        const d = res.duel || duelInfo;
        if (d && d.creatorMoves !== null && d.challengerMoves !== null) {
          duelOutcome = compareDuelPerformances(
            'memory',
            { score: 0, durationSec: elapsedSec, moves: state.moves, won: true },
            {
              score: 0,
              durationSec: d.creatorDurationSec ?? 0,
              moves: d.creatorMoves,
              won: Boolean(d.creatorWon),
            },
          );
        } else {
          duelOutcome = 'saved';
        }
      }
      setOutcome({
        isNewBest: res.isNewBest,
        dailyValidated: res.dailyValidated,
        leaguePoints: res.leaguePoints,
        duelOutcome,
      });
    });
  }, [
    state,
    elapsedSec,
    completeGameSession,
    isDaily,
    dailySpec.dateKey,
    duelCode,
    duelInfo,
    feedbackSound,
    feedbackHaptic,
  ]);

  const handleFlip = useCallback(
    (cardIdx: number) => {
      if (paused || state.won) return;
      const res = flipMemoryCard(state, cardIdx);
      if (res.outcome === 'ignored') return;
      setState(res.state);

      if (res.outcome === 'first') {
        feedbackSound('flip');
      } else if (res.outcome === 'match') {
        feedbackSound('match');
        feedbackHaptic('medium');
      } else if (res.outcome === 'mismatch') {
        feedbackSound('tap');
        mismatchTimerRef.current = window.setTimeout(() => {
          setState((prev) => resolveMemoryMismatch(prev));
          mismatchTimerRef.current = null;
        }, 680);
      }
    },
    [paused, state, feedbackSound, feedbackHaptic],
  );

  function handleRestart(nextSize?: MemoryGridSize) {
    if (mismatchTimerRef.current !== null) {
      window.clearTimeout(mismatchTimerRef.current);
      mismatchTimerRef.current = null;
    }
    clearGameSnapshot('memory');
    submittedRef.current = false;
    setOutcome(null);
    setPaused(false);
    setElapsedSec(0);
    const seed = isDaily
      ? dailySpec.seed
      : duelCode && seedParam
        ? seedParam
        : generateRandomSeed('MM');
    setState(createMemoryState(seed, nextSize ?? state.size));
  }

  const matchedSet = useMemo(() => new Set(state.matched), [state.matched]);
  const flippedSet = useMemo(() => new Set(state.flipped), [state.flipped]);

  const duelTargetLabel =
    duelInfo && duelInfo.creatorMoves !== null
      ? `${duelInfo.creatorMoves} ${t.catalogue.movesUnit}`
      : null;

  return (
    <GameShell
      gameId="memory"
      onPause={() => setPaused(true)}
      isDaily={isDaily}
      dailyGoalText={isDaily ? formatDailyGoalText(dailySpec, settings.locale, t) : undefined}
      duelCode={duelCode}
      duelTargetLabel={duelTargetLabel}
    >
      <div className="flex flex-1 flex-col items-center justify-center gap-6 lg:grid lg:grid-cols-12 lg:items-center lg:gap-10">
        {/* Mobile counters */}
        <div className="grid w-full max-w-[440px] grid-cols-2 divide-x divide-dark-outline-variant rounded-2xl border border-dark-outline-variant bg-dark-surface-low px-5 py-3 lg:hidden">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-wider text-dark-on-surface-variant">
              {t.gameHud.moves}
            </p>
            <p className="font-mono text-2xl font-medium tabular-nums">{state.moves}</p>
          </div>
          <div className="pl-5 text-right">
            <p className="font-mono text-[10px] uppercase tracking-wider text-dark-on-surface-variant">
              {t.gameHud.time}
            </p>
            <p className="font-mono text-2xl font-medium tabular-nums">
              {formatDuration(elapsedSec)}
            </p>
          </div>
        </div>

        {/* Grid */}
        <div className="flex w-full justify-center lg:col-span-7">
          <div
            className={`grid w-full max-w-[460px] ${
              state.size === '6' ? 'grid-cols-6 gap-2' : 'grid-cols-4 gap-3'
            }`}
          >
            {state.cards.map((card, idx) => {
              const isMatched = matchedSet.has(idx);
              const isFlipped = flippedSet.has(idx);
              const revealed = isMatched || isFlipped;
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => handleFlip(idx)}
                  aria-label={revealed ? card.symbol : 'Hidden card'}
                  className={`flex aspect-square items-center justify-center rounded-xl transition-all select-none ${
                    isMatched
                      ? 'border border-dark-tertiary bg-dark-tertiary/15 text-dark-tertiary anim-card-reveal'
                      : isFlipped
                        ? 'border border-dark-primary bg-dark-primary text-dark-on-primary anim-card-reveal'
                        : 'card-back-pattern-strong border border-dark-outline-variant hover:border-dark-primary'
                  }`}
                >
                  {revealed ? (
                    <MemoryIcon
                      symbol={card.symbol}
                      pairIndex={card.pairIndex}
                      highContrast={settings.highContrast}
                      className={state.size === '6' ? 'h-5 w-5 sm:h-6 sm:w-6' : 'h-7 w-7 sm:h-8 sm:w-8'}
                    />
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right panel */}
        <aside className="flex w-full max-w-[440px] flex-col gap-4 lg:col-span-5 lg:max-w-none">
          <div className="hidden grid-cols-2 divide-x divide-dark-outline-variant rounded-2xl border border-dark-outline-variant bg-dark-surface-low p-5 lg:grid">
            <div className="pr-5">
              <p className="font-mono text-[10px] uppercase tracking-wider text-dark-on-surface-variant">
                {t.gameHud.moves}
              </p>
              <p className="mt-1 font-mono text-3xl font-medium tabular-nums">
                {state.moves}
              </p>
            </div>
            <div className="pl-5">
              <p className="font-mono text-[10px] uppercase tracking-wider text-dark-on-surface-variant">
                {t.gameHud.time}
              </p>
              <p className="mt-1 font-mono text-3xl font-medium tabular-nums">
                {formatDuration(elapsedSec)}
              </p>
            </div>
          </div>

          {!isDaily && !duelCode ? (
            <div className="rounded-2xl border border-dark-outline-variant bg-dark-surface-low p-5">
              <p className="mb-3 font-mono text-xs font-semibold uppercase tracking-wider text-dark-on-surface">
                {t.games.memory.gridSize}
              </p>
              <div className="grid grid-cols-2 gap-2">
                {(['4', '6'] as const).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => handleRestart(sz)}
                    className={`rounded-full py-2.5 text-xs font-semibold transition-colors ${
                      state.size === sz
                        ? 'bg-dark-primary text-dark-on-primary'
                        : 'border border-dark-outline-variant bg-dark-surface-container text-dark-on-surface hover:bg-dark-surface-high'
                    }`}
                  >
                    {sz === '4' ? t.games.memory.grid4 : t.games.memory.grid6}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <button
            type="button"
            onClick={() => handleRestart()}
            className="w-full rounded-full border border-dark-outline-variant bg-dark-surface-low py-3.5 text-sm font-semibold text-dark-on-surface transition-colors hover:bg-dark-surface-container"
          >
            {t.games.memory.shuffleNew}
          </button>
        </aside>
      </div>

      <PauseModal
        open={paused}
        gameId="memory"
        summary={`${state.moves} ${t.catalogue.movesUnit}`}
        onResume={() => setPaused(false)}
        onRestart={() => handleRestart()}
      />
      <GameOverModal
        open={state.won}
        gameId="memory"
        mode={state.size}
        seed={state.seed}
        title={t.games.memory.allFound}
        primaryLabel={t.gameHud.moves}
        primaryValue={`${state.moves} ${t.catalogue.movesUnit}`}
        stats={[
          { label: t.gameHud.time, value: formatDuration(elapsedSec) },
          {
            label: t.gameHud.best,
            value:
              bestMoves !== null
                ? `${bestMoves} ${t.catalogue.movesUnit}`
                : `${state.moves} ${t.catalogue.movesUnit}`,
          },
        ]}
        score={Math.max(100, (state.size === '6' ? 1200 : 600) - state.moves * 15)}
        durationSec={Math.max(1, elapsedSec)}
        moves={state.moves}
        won={true}
        isNewBest={outcome?.isNewBest}
        isDaily={isDaily}
        dailyValidated={outcome?.dailyValidated}
        duelOutcome={outcome?.duelOutcome}
        leaguePoints={outcome?.leaguePoints}
        onPlayAgain={() => handleRestart()}
      />
    </GameShell>
  );
}
