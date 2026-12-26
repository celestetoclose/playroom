import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { GameOverModal, PauseModal } from '../../components/GameModals';
import { GameShell } from '../../components/GameShell';
import { usePlayroom } from '../../context/PlayroomContext';
import {
  canPlaceShape,
  createBlockudokuState,
  placeBlockudokuPiece,
  type BlockudokuState,
} from '../../games/blockudoku';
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

export function BlockudokuPage() {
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

  const [state, setState] = useState<BlockudokuState>(() => {
    if (shouldResume) {
      const saved = loadGameSnapshot<BlockudokuState>('blockudoku');
      if (saved?.state && !saved.state.gameOver) return saved.state;
    }
    const seed = isDaily
      ? dailySpec.seed
      : seedParam || generateRandomSeed('BK');
    return createBlockudokuState(seed);
  });

  const [elapsedSec, setElapsedSec] = useState(() => {
    if (shouldResume) {
      const saved = loadGameSnapshot<BlockudokuState>('blockudoku');
      if (saved?.state && !saved.state.gameOver) return saved.elapsedSec || 0;
    }
    return 0;
  });

  const [selectedIdx, setSelectedIdx] = useState<number>(0);
  const [hoverCell, setHoverCell] = useState<[number, number] | null>(null);
  const [paused, setPaused] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [outcome, setOutcome] = useState<{
    isNewBest: boolean;
    dailyValidated: boolean;
    leaguePoints: number;
    duelOutcome: 'win' | 'loss' | 'draw' | 'saved' | null;
  } | null>(null);
  const submittedRef = useRef(false);

  const bestScore = useMemo(() => {
    const b = bests.find((x) => x.gameId === 'blockudoku');
    return Math.max(b?.bestScore ?? 0, state.score);
  }, [bests, state.score]);

  useEffect(() => {
    if (duelCode) {
      getDuel(duelCode).then((d) => setDuelInfo(d));
    }
  }, [duelCode, getDuel]);

  // Timer
  useEffect(() => {
    if (paused || state.gameOver) return;
    const id = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [paused, state.gameOver]);

  // Escape for pause
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !state.gameOver) setPaused((p) => !p);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [state.gameOver]);

  // Auto-save
  useEffect(() => {
    if (isDaily || duelCode) return;
    if (state.gameOver) {
      clearGameSnapshot('blockudoku');
    } else if (state.moves > 0) {
      saveGameSnapshot('blockudoku', 'classic', state, elapsedSec, state.seed);
    }
  }, [state, elapsedSec, isDaily, duelCode]);

  const finishGame = useCallback(
    async (finalState: BlockudokuState) => {
      if (submittedRef.current) return;
      submittedRef.current = true;
      setSubmitted(true);
      clearGameSnapshot('blockudoku');

      const res = await completeGameSession({
        gameId: 'blockudoku',
        mode: 'classic',
        seed: finalState.seed,
        score: finalState.score,
        durationSec: Math.max(1, elapsedSec),
        moves: finalState.moves,
        won: finalState.score > 0,
        isDaily,
        dailyDate: isDaily ? dailySpec.dateKey : undefined,
        duelCode: duelCode || undefined,
      });

      let duelOutcome: 'win' | 'loss' | 'draw' | 'saved' | null = null;
      if (duelCode) {
        const d = res.duel || duelInfo;
        if (d && d.creatorScore !== null && d.challengerScore !== null) {
          duelOutcome = compareDuelPerformances(
            'blockudoku',
            {
              score: finalState.score,
              durationSec: Math.max(1, elapsedSec),
              moves: finalState.moves,
              won: true,
            },
            {
              score:
                d.creatorScore === finalState.score && d.challengerScore !== null
                  ? d.challengerScore
                  : d.creatorScore,
              durationSec: d.creatorDurationSec ?? 0,
              moves: d.creatorMoves ?? 0,
              won: true,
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
      if (res.dailyValidated || res.isNewBest) {
        feedbackSound('win');
        feedbackHaptic('success');
      }
    },
    [
      elapsedSec,
      completeGameSession,
      isDaily,
      dailySpec.dateKey,
      duelCode,
      duelInfo,
      feedbackSound,
      feedbackHaptic,
    ],
  );

  useEffect(() => {
    if (state.gameOver && !submittedRef.current) {
      finishGame(state);
    }
  }, [state, finishGame]);

  const handlePlace = useCallback(
    (row: number, col: number, trayOverride?: number) => {
      const idx = trayOverride !== undefined ? trayOverride : selectedIdx;
      const result = placeBlockudokuPiece(state, idx, row, col);
      if (!result.placed) {
        feedbackSound('error');
        feedbackHaptic('error');
        return;
      }
      setState(result.state);
      setHoverCell(null);
      if (result.clearedZones > 1) {
        feedbackSound('combo');
        feedbackHaptic('success');
      } else if (result.clearedZones === 1) {
        feedbackSound('clear');
        feedbackHaptic('medium');
      } else {
        feedbackSound('place');
        feedbackHaptic('light');
      }
      const nextAvailable = result.state.tray.findIndex((p) => !p.used);
      if (nextAvailable >= 0) setSelectedIdx(nextAvailable);
    },
    [state, selectedIdx, feedbackSound, feedbackHaptic],
  );

  function handleRestart() {
    clearGameSnapshot('blockudoku');
    submittedRef.current = false;
    setSubmitted(false);
    setOutcome(null);
    setPaused(false);
    setElapsedSec(0);
    setSelectedIdx(0);
    setHoverCell(null);
    const seed = isDaily
      ? dailySpec.seed
      : duelCode && seedParam
        ? seedParam
        : generateRandomSeed('BK');
    setState(createBlockudokuState(seed));
  }

  const activePiece = state.tray[selectedIdx];
  const clearedSet = useMemo(
    () => new Set(state.lastClearedCells.map(([r, c]) => `${r},${c}`)),
    [state.lastClearedCells],
  );

  const previewSet = useMemo(() => {
    const set = new Set<string>();
    if (!hoverCell || !activePiece || activePiece.used) return { cells: set, valid: false };
    const [hr, hc] = hoverCell;
    const valid = canPlaceShape(state.board, activePiece.shape, hr, hc);
    for (let r = 0; r < activePiece.shape.length; r++) {
      for (let c = 0; c < activePiece.shape[r].length; c++) {
        if (activePiece.shape[r][c]) {
          const br = hr + r;
          const bc = hc + c;
          if (br >= 0 && br < 9 && bc >= 0 && bc < 9) {
            set.add(`${br},${bc}`);
          }
        }
      }
    }
    return { cells: set, valid };
  }, [hoverCell, activePiece, state.board]);

  const duelTargetLabel =
    duelInfo && duelInfo.creatorScore !== null
      ? formatScore(duelInfo.creatorScore, settings.locale)
      : null;

  return (
    <GameShell
      gameId="blockudoku"
      onPause={() => setPaused(true)}
      isDaily={isDaily}
      dailyGoalText={isDaily ? formatDailyGoalText(dailySpec, settings.locale, t) : undefined}
      duelCode={duelCode}
      duelTargetLabel={duelTargetLabel}
    >
      <div className="flex flex-1 flex-col items-center justify-center gap-6 lg:grid lg:grid-cols-12 lg:items-center lg:gap-10">
        {/* Mobile score strip */}
        <div className="flex w-full max-w-[440px] items-center justify-between rounded-2xl border border-dark-outline-variant bg-dark-surface-low px-5 py-3 lg:hidden">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-wider text-dark-on-surface-variant">
              {t.gameHud.score}
            </p>
            <p className="font-mono text-xl font-medium tabular-nums">{formatScore(state.score, settings.locale)}</p>
          </div>
          <div className="text-center">
            <p className="font-mono text-[10px] uppercase tracking-wider text-dark-on-surface-variant">
              {t.games.blockudoku.combo}
            </p>
            <p className="font-mono text-xl font-medium tabular-nums text-dark-tertiary">
              ×{state.combo}
            </p>
          </div>
          <div className="text-right">
            <p className="font-mono text-[10px] uppercase tracking-wider text-dark-on-surface-variant">
              {t.gameHud.best}
            </p>
            <p className="font-mono text-xl font-medium tabular-nums">{formatScore(bestScore, settings.locale)}</p>
          </div>
        </div>

        {/* 9x9 Board */}
        <div className="flex w-full justify-center lg:col-span-7">
          <div
            className="grid aspect-square w-full max-w-[460px] grid-cols-9 gap-[3px] rounded-[20px] border border-dark-outline-variant bg-dark-surface p-2.5 select-none"
            onMouseLeave={() => setHoverCell(null)}
            onDragOver={(e) => e.preventDefault()}
          >
            {Array.from({ length: 81 }).map((_, idx) => {
              const r = Math.floor(idx / 9);
              const c = idx % 9;
              const filled = state.board[r][c] === 1;
              const darkBox = (Math.floor(r / 3) + Math.floor(c / 3)) % 2 === 1;
              const key = `${r},${c}`;
              const inPreview = previewSet.cells.has(key);
              const justCleared = clearedSet.has(key);

              let bg = darkBox ? 'bg-dark-surface-high' : 'bg-dark-surface-container';
              if (filled) bg = 'bg-dark-primary';
              else if (inPreview) {
                bg = previewSet.valid ? 'bg-dark-primary/45' : 'bg-dark-error/45';
              }

              return (
                <button
                  key={key}
                  type="button"
                  aria-label={`${r + 1},${c + 1}`}
                  onMouseEnter={() => setHoverCell([r, c])}
                  onClick={() => handlePlace(r, c)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setHoverCell([r, c]);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const idxStr = e.dataTransfer.getData('text/plain');
                    const parsed = Number(idxStr);
                    handlePlace(r, c, Number.isNaN(parsed) ? selectedIdx : parsed);
                  }}
                  className={`aspect-square rounded-[5px] transition-colors ${bg} ${
                    justCleared ? 'anim-cell-clear' : ''
                  }`}
                />
              );
            })}
          </div>
        </div>

        {/* Right panel: score, tray, actions */}
        <aside className="flex w-full max-w-[440px] flex-col gap-4 lg:col-span-5 lg:max-w-none">
          <div className="hidden grid-cols-3 divide-x divide-dark-outline-variant rounded-2xl border border-dark-outline-variant bg-dark-surface-low p-5 lg:grid">
            <div className="pr-4">
              <p className="font-mono text-[10px] uppercase tracking-wider text-dark-on-surface-variant">
                {t.gameHud.score}
              </p>
              <p className="mt-1 font-mono text-2xl font-medium tabular-nums">
                {formatScore(state.score, settings.locale)}
              </p>
            </div>
            <div className="px-4">
              <p className="font-mono text-[10px] uppercase tracking-wider text-dark-on-surface-variant">
                {t.gameHud.best}
              </p>
              <p className="mt-1 font-mono text-2xl font-medium tabular-nums">
                {formatScore(bestScore, settings.locale)}
              </p>
            </div>
            <div className="pl-4">
              <p className="font-mono text-[10px] uppercase tracking-wider text-dark-on-surface-variant">
                {t.games.blockudoku.combo}
              </p>
              <p className="mt-1 font-mono text-2xl font-medium tabular-nums text-dark-tertiary">
                ×{state.combo}
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-dark-outline-variant bg-dark-surface-low p-5">
            <div className="mb-4 flex items-center justify-between gap-2">
              <p className="font-mono text-xs font-semibold uppercase tracking-wider text-dark-on-surface">
                {t.games.blockudoku.piecesAvailable}
              </p>
              <span className="text-[11px] text-dark-on-surface-variant">
                {t.games.blockudoku.hintDesktop}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-3">
              {state.tray.map((piece, idx) => {
                const selected = selectedIdx === idx && !piece.used;
                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={piece.used}
                    draggable={!piece.used}
                    onDragStart={(e) => {
                      setSelectedIdx(idx);
                      e.dataTransfer.setData('text/plain', String(idx));
                    }}
                    onClick={() => {
                      setSelectedIdx(idx);
                      feedbackSound('tap');
                    }}
                    className={`flex aspect-[4/3] items-center justify-center rounded-xl border p-2 transition-all ${
                      piece.used
                        ? 'cursor-default border-dark-outline-variant/40 bg-dark-surface opacity-25'
                        : selected
                          ? 'border-dark-primary bg-dark-surface-container ring-1 ring-dark-primary'
                          : 'border-dark-outline-variant bg-dark-surface hover:border-dark-outline'
                    }`}
                  >
                    <div
                      className="grid gap-[3px]"
                      style={{
                        gridTemplateColumns: `repeat(${piece.shape[0].length}, 14px)`,
                      }}
                    >
                      {piece.shape.flatMap((row, r) =>
                        row.map((val, c) => (
                          <div
                            key={`${r}-${c}`}
                            className={`h-3.5 w-3.5 rounded-[3px] ${
                              val ? 'bg-dark-primary' : 'bg-transparent'
                            }`}
                          />
                        )),
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
            <p className="mt-3 text-center text-[11px] text-dark-on-surface-variant lg:hidden">
              {t.games.blockudoku.hint}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => finishGame(state)}
              className="rounded-full border border-dark-outline-variant bg-dark-surface-low py-3 text-xs font-semibold text-dark-on-surface transition-colors hover:bg-dark-surface-container"
            >
              {t.games.blockudoku.endRound}
            </button>
            <button
              type="button"
              onClick={handleRestart}
              className="rounded-full bg-dark-primary py-3 text-xs font-semibold text-dark-on-primary transition-opacity hover:opacity-90"
            >
              {t.gameHud.restart}
            </button>
          </div>
        </aside>
      </div>

      <PauseModal
        open={paused}
        gameId="blockudoku"
        summary={`${t.gameHud.score} ${formatScore(state.score, settings.locale)}`}
        onResume={() => setPaused(false)}
        onRestart={handleRestart}
      />
      <GameOverModal
        open={state.gameOver || submitted}
        gameId="blockudoku"
        mode="classic"
        seed={state.seed}
        primaryLabel={t.gameHud.score}
        primaryValue={formatScore(state.score, settings.locale)}
        stats={[
          { label: t.gameHud.best, value: formatScore(bestScore, settings.locale) },
          { label: t.gameHud.moves, value: String(state.moves) },
        ]}
        score={state.score}
        durationSec={Math.max(1, elapsedSec)}
        moves={state.moves}
        won={state.score > 0}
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
