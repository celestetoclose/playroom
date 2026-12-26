import { RefreshCw, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { GameOverModal, PauseModal } from '../../components/GameModals';
import { GameShell } from '../../components/GameShell';
import { usePlayroom } from '../../context/PlayroomContext';
import {
  create2048State,
  move2048,
  undo2048,
  type Direction2048,
  type State2048,
} from '../../games/game2048';
import { getDailyChallenge, getUtcDateKey } from '../../lib/daily';
import { formatDailyGoalText } from '../../lib/i18n';
import { generateRandomSeed } from '../../lib/prng';
import { compareDuelPerformances, formatScore } from '../../lib/scoring';
import {
  clearGameSnapshot,
  loadGameSnapshot,
  saveGameSnapshot,
} from '../../lib/storage';
import type { DuelRecord } from '../../types/playroom';

function tileClass(v: number): string {
  switch (v) {
    case 0:
      return 'bg-[#16161C] text-transparent border border-white/[0.03]';
    case 2:
      return 'bg-[#2B2D38] text-white border border-white/10';
    case 4:
      return 'bg-[#433E54] text-amber-100 border border-amber-200/20';
    case 8:
      return 'bg-amber-600 text-white shadow-[inset_0_-2px_0_rgba(0,0,0,0.22)]';
    case 16:
      return 'bg-orange-600 text-white shadow-[inset_0_-2px_0_rgba(0,0,0,0.22)]';
    case 32:
      return 'bg-rose-600 text-white shadow-[inset_0_-2px_0_rgba(0,0,0,0.22)]';
    case 64:
      return 'bg-red-500 text-white shadow-[inset_0_-2px_0_rgba(0,0,0,0.25)]';
    case 128:
      return 'bg-yellow-400 text-zinc-950 shadow-[0_0_14px_rgba(250,204,21,0.35)]';
    case 256:
      return 'bg-lime-400 text-zinc-950 shadow-[0_0_16px_rgba(163,230,53,0.35)]';
    case 512:
      return 'bg-emerald-400 text-zinc-950 shadow-[0_0_18px_rgba(52,211,153,0.4)]';
    case 1024:
      return 'bg-cyan-400 text-zinc-950 shadow-[0_0_20px_rgba(34,211,238,0.45)]';
    case 2048:
      return 'bg-violet-400 text-zinc-950 ring-2 ring-violet-200 shadow-[0_0_24px_rgba(167,139,250,0.6)]';
    default:
      return 'bg-fuchsia-400 text-zinc-950 ring-2 ring-white shadow-[0_0_26px_rgba(232,121,249,0.65)]';
  }
}

export function Game2048Page() {
  const [params] = useSearchParams();
  const isDaily = params.get('daily') === '1';
  const duelCode = params.get('duel');
  const seedParam = params.get('seed');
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

  const [state, setState] = useState<State2048>(() => {
    if (shouldResume) {
      const saved = loadGameSnapshot<State2048>('2048');
      if (saved?.state && !saved.state.gameOver) return saved.state;
    }
    const seed = isDaily
      ? dailySpec.seed
      : seedParam || generateRandomSeed('G2');
    return create2048State(seed);
  });

  const [elapsedSec, setElapsedSec] = useState(() => {
    if (shouldResume) {
      const saved = loadGameSnapshot<State2048>('2048');
      if (saved?.state && !saved.state.gameOver) return saved.elapsedSec || 0;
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
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);

  const bestScore = useMemo(() => {
    const b = bests.find((x) => x.gameId === '2048');
    return Math.max(b?.bestScore ?? 0, state.score);
  }, [bests, state.score]);

  useEffect(() => {
    if (duelCode) {
      getDuel(duelCode).then((d) => setDuelInfo(d));
    }
  }, [duelCode, getDuel]);

  useEffect(() => {
    if (paused || state.gameOver) return;
    const id = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [paused, state.gameOver]);

  useEffect(() => {
    if (isDaily || duelCode) return;
    if (state.gameOver) clearGameSnapshot('2048');
    else if (state.moves > 0) {
      saveGameSnapshot('2048', 'classic', state, elapsedSec, state.seed);
    }
  }, [state, elapsedSec, isDaily, duelCode]);

  const handleMove = useCallback(
    (dir: Direction2048) => {
      if (paused || state.gameOver) return;
      const res = move2048(state, dir);
      if (!res.moved) return;
      setState(res.state);
      if (res.merged) {
        feedbackSound('match');
        feedbackHaptic('light');
      } else {
        feedbackSound('tap');
      }
    },
    [paused, state, feedbackSound, feedbackHaptic],
  );

  // Keyboard arrows / WASD
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !state.gameOver) {
        setPaused((p) => !p);
        return;
      }
      if (paused || state.gameOver) return;
      const map: Record<string, Direction2048> = {
        ArrowUp: 'up',
        ArrowDown: 'down',
        ArrowLeft: 'left',
        ArrowRight: 'right',
        w: 'up',
        s: 'down',
        a: 'left',
        d: 'right',
      };
      const dir = map[e.key];
      if (dir) {
        e.preventDefault();
        handleMove(dir);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleMove, paused, state.gameOver]);

  // Game over submission
  useEffect(() => {
    if (!state.gameOver || submittedRef.current) return;
    submittedRef.current = true;
    clearGameSnapshot('2048');

    completeGameSession({
      gameId: '2048',
      mode: 'classic',
      seed: state.seed,
      score: state.score,
      durationSec: Math.max(1, elapsedSec),
      moves: state.moves,
      won: state.won2048,
      isDaily,
      dailyDate: isDaily ? dailySpec.dateKey : undefined,
      duelCode: duelCode || undefined,
      metadata: { maxTile: state.maxTile },
    }).then((res) => {
      let duelOutcome: 'win' | 'loss' | 'draw' | 'saved' | null = null;
      if (duelCode) {
        const d = res.duel || duelInfo;
        if (d && d.creatorScore !== null && d.challengerScore !== null) {
          duelOutcome = compareDuelPerformances(
            '2048',
            { score: state.score, durationSec: elapsedSec, moves: state.moves, won: state.won2048 },
            {
              score: d.creatorScore,
              durationSec: d.creatorDurationSec ?? 0,
              moves: d.creatorMoves ?? 0,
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
      if (res.isNewBest || res.dailyValidated) {
        feedbackSound('win');
        feedbackHaptic('success');
      }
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

  function handleRestart() {
    clearGameSnapshot('2048');
    submittedRef.current = false;
    setOutcome(null);
    setPaused(false);
    setElapsedSec(0);
    const seed = isDaily
      ? dailySpec.seed
      : duelCode && seedParam
        ? seedParam
        : generateRandomSeed('G2');
    setState(create2048State(seed));
  }

  const duelTargetLabel =
    duelInfo && duelInfo.creatorScore !== null
      ? formatScore(duelInfo.creatorScore, settings.locale)
      : null;

  return (
    <GameShell
      gameId="2048"
      onPause={() => setPaused(true)}
      isDaily={isDaily}
      dailyGoalText={isDaily ? formatDailyGoalText(dailySpec, settings.locale, t) : undefined}
      duelCode={duelCode}
      duelTargetLabel={duelTargetLabel}
    >
      <div className="flex flex-1 flex-col items-center justify-center gap-6 lg:grid lg:grid-cols-12 lg:items-center lg:gap-10">
        {/* Mobile score */}
        <div className="grid w-full max-w-[420px] grid-cols-2 divide-x divide-dark-outline-variant rounded-2xl border border-dark-outline-variant bg-dark-surface-low px-5 py-3 lg:hidden">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-wider text-dark-on-surface-variant">
              {t.gameHud.score}
            </p>
            <p className="font-mono text-2xl font-medium tabular-nums">
              {formatScore(state.score, settings.locale)}
            </p>
          </div>
          <div className="pl-5 text-right">
            <p className="font-mono text-[10px] uppercase tracking-wider text-dark-on-surface-variant">
              {t.gameHud.best}
            </p>
            <p className="font-mono text-2xl font-medium tabular-nums">
              {formatScore(bestScore, settings.locale)}
            </p>
          </div>
        </div>

        {/* 4x4 swipe grid */}
        <div className="flex w-full justify-center lg:col-span-7">
          <div
            onPointerDown={(e) => {
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // ignore if synthetic pointer
              }
              pointerStartRef.current = { x: e.clientX, y: e.clientY };
            }}
            onPointerUp={(e) => {
              const start = pointerStartRef.current;
              pointerStartRef.current = null;
              if (!start) return;
              const dx = e.clientX - start.x;
              const dy = e.clientY - start.y;
              if (Math.max(Math.abs(dx), Math.abs(dy)) < 18) return;
              if (Math.abs(dx) > Math.abs(dy)) handleMove(dx > 0 ? 'right' : 'left');
              else handleMove(dy > 0 ? 'down' : 'up');
            }}
            onPointerCancel={() => {
              pointerStartRef.current = null;
            }}
            className="grid aspect-square w-full max-w-[min(94vw,440px)] touch-none select-none grid-cols-4 gap-2.5 rounded-[22px] border border-dark-outline-variant bg-dark-surface-low p-3 sm:gap-3 sm:p-3.5"
          >
            {state.grid.flatMap((row, r) =>
              row.map((v, c) => (
                <div
                  key={`${r}-${c}-${v}`}
                  className={`flex items-center justify-center rounded-xl font-mono font-semibold tabular-nums ${
                    v >= 1024 ? 'text-xl sm:text-2xl' : 'text-2xl sm:text-3xl'
                  } ${tileClass(v)} ${v > 0 ? 'anim-tile-pop' : ''}`}
                >
                  {v > 0 ? v : ''}
                </div>
              )),
            )}
          </div>
        </div>

        {/* Right controls */}
        <aside className="flex w-full max-w-[420px] flex-col gap-4 lg:col-span-5 lg:max-w-none">
          <div className="hidden grid-cols-2 divide-x divide-dark-outline-variant rounded-2xl border border-dark-outline-variant bg-dark-surface-low p-5 lg:grid">
            <div className="pr-5">
              <p className="font-mono text-[10px] uppercase tracking-wider text-dark-on-surface-variant">
                {t.gameHud.score}
              </p>
              <p className="mt-1 font-mono text-3xl font-medium tabular-nums">
                {formatScore(state.score, settings.locale)}
              </p>
            </div>
            <div className="pl-5">
              <p className="font-mono text-[10px] uppercase tracking-wider text-dark-on-surface-variant">
                {t.gameHud.best}
              </p>
              <p className="mt-1 font-mono text-3xl font-medium tabular-nums">
                {formatScore(bestScore, settings.locale)}
              </p>
            </div>
          </div>

          <div className="hidden rounded-2xl border border-dark-outline-variant bg-dark-surface-low p-5 lg:block">
            <p className="font-mono text-xs font-semibold uppercase tracking-wider text-dark-on-surface">
              {t.games['2048'].controls}
            </p>
            <p className="mt-2 text-sm leading-relaxed text-dark-on-surface-variant">
              {t.games['2048'].hintDesktop}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              disabled={state.history.length === 0}
              onClick={() => {
                setState((prev) => undo2048(prev));
                feedbackSound('tap');
              }}
              className="inline-flex items-center justify-center gap-2 rounded-full border border-dark-outline-variant bg-dark-surface-low py-3 text-sm font-medium text-dark-on-surface transition-colors hover:bg-dark-surface-container disabled:opacity-40"
            >
              <Undo2 className="h-4 w-4" />
              <span>{t.gameHud.undo}</span>
            </button>
            <button
              type="button"
              onClick={handleRestart}
              className="inline-flex items-center justify-center gap-2 rounded-full bg-dark-primary py-3 text-sm font-semibold text-dark-on-primary transition-opacity hover:opacity-90"
            >
              <RefreshCw className="h-4 w-4" />
              <span>{t.gameHud.restart}</span>
            </button>
          </div>
        </aside>
      </div>

      <PauseModal
        open={paused}
        gameId="2048"
        summary={`${t.gameHud.score} ${formatScore(state.score, settings.locale)}`}
        onResume={() => setPaused(false)}
        onRestart={handleRestart}
      />
      <GameOverModal
        open={state.gameOver}
        gameId="2048"
        mode="classic"
        seed={state.seed}
        title={t.games['2048'].noMoreMoves}
        primaryLabel={t.gameHud.score}
        primaryValue={formatScore(state.score, settings.locale)}
        stats={[
          { label: t.gameHud.best, value: formatScore(bestScore, settings.locale) },
          { label: t.gameHud.moves, value: String(state.moves) },
        ]}
        score={state.score}
        durationSec={Math.max(1, elapsedSec)}
        moves={state.moves}
        won={state.won2048}
        isNewBest={outcome?.isNewBest}
        isDaily={isDaily}
        dailyValidated={outcome?.dailyValidated}
        duelOutcome={outcome?.duelOutcome}
        leaguePoints={outcome?.leaguePoints}
        onPlayAgain={handleRestart}
      />
    </GameShell>
  );
}
