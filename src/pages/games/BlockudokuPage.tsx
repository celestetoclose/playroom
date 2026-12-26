import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { GameOverModal, PauseModal } from '../../components/GameModals';
import { GameShell } from '../../components/GameShell';
import { usePlayroom } from '../../context/PlayroomContext';
import {
  canPieceFitAnywhere,
  canPlaceShape,
  createBlockudokuState,
  getClearPreviewCells,
  placeBlockudokuPiece,
  type BlockShape,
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

const TOUCH_DRAG_OFFSET_Y = 82;

interface DragState {
  pointerId: number;
  trayIdx: number;
  clientX: number;
  clientY: number;
  startX: number;
  startY: number;
  pointerType: string;
  cellSize: number;
}

interface InnerRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

function getBoardInnerRect(el: HTMLElement): InnerRect {
  const rect = el.getBoundingClientRect();
  const style = window.getComputedStyle(el);
  const padLeft = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.borderLeftWidth) || 0);
  const padRight = (parseFloat(style.paddingRight) || 0) + (parseFloat(style.borderRightWidth) || 0);
  const padTop = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.borderTopWidth) || 0);
  const padBottom = (parseFloat(style.paddingBottom) || 0) + (parseFloat(style.borderBottomWidth) || 0);
  const left = rect.left + padLeft;
  const top = rect.top + padTop;
  const width = Math.max(0, rect.width - padLeft - padRight);
  const height = Math.max(0, rect.height - padTop - padBottom);
  return { left, top, right: left + width, bottom: top + height, width, height };
}

function clampAnchorToBoard(
  shape: BlockShape,
  row: number,
  col: number,
): [number, number] {
  const maxR = Math.max(0, 9 - shape.length);
  const maxC = Math.max(0, 9 - shape[0].length);
  return [
    Math.min(maxR, Math.max(0, row)),
    Math.min(maxC, Math.max(0, col)),
  ];
}

function computeSnappedAnchor(
  board: number[][],
  shape: BlockShape,
  boardRect: InnerRect,
  centerX: number,
  centerY: number,
): [number, number] | null {
  const cellSize = boardRect.width / 9;
  if (cellSize <= 0) return null;

  const rows = shape.length;
  const cols = shape[0].length;
  const topLeftX = centerX - (cols * cellSize) / 2;
  const topLeftY = centerY - (rows * cellSize) / 2;

  const rawR = (topLeftY - boardRect.top) / cellSize;
  const rawC = (topLeftX - boardRect.left) / cellSize;

  // Reject if far outside the board
  if (rawR < -1.5 || rawR > 9 - rows + 1.5 || rawC < -1.5 || rawC > 9 - cols + 1.5) {
    return null;
  }

  const [baseR, baseC] = clampAnchorToBoard(shape, Math.round(rawR), Math.round(rawC));

  if (canPlaceShape(board, shape, baseR, baseC)) {
    return [baseR, baseC];
  }

  // Magnetic snap to closest valid adjacent cell within a forgiving radius
  let best: [number, number] | null = null;
  let bestDist = 0.9;
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const nr = baseR + dr;
      const nc = baseC + dc;
      if (!canPlaceShape(board, shape, nr, nc)) continue;
      const dist = Math.hypot(nr - rawR, nc - rawC);
      if (dist < bestDist) {
        bestDist = dist;
        best = [nr, nc];
      }
    }
  }
  return best;
}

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
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [dragAnchor, setDragAnchor] = useState<[number, number] | null>(null);
  const [paused, setPaused] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [outcome, setOutcome] = useState<{
    isNewBest: boolean;
    dailyValidated: boolean;
    leaguePoints: number;
    duelOutcome: 'win' | 'loss' | 'draw' | 'saved' | null;
  } | null>(null);

  const submittedRef = useRef(false);
  const boardRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<DragState | null>(null);
  dragStateRef.current = dragState;
  const dragAnchorRef = useRef<[number, number] | null>(null);
  dragAnchorRef.current = dragAnchor;
  const isDragging = dragState !== null;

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
        return false;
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
      return true;
    },
    [state, selectedIdx, feedbackSound, feedbackHaptic],
  );

  // Global pointer listeners while dragging a piece (touch & mouse)
  useEffect(() => {
    if (!isDragging) return;

    const onPointerMove = (e: PointerEvent) => {
      const currentDrag = dragStateRef.current;
      if (!currentDrag || e.pointerId !== currentDrag.pointerId) return;
      const piece = state.tray[currentDrag.trayIdx];
      if (!piece || piece.used) {
        setDragState(null);
        setDragAnchor(null);
        return;
      }

      e.preventDefault();
      const offsetY = currentDrag.pointerType === 'touch' ? TOUCH_DRAG_OFFSET_Y : 0;
      const centerX = e.clientX;
      const centerY = e.clientY - offsetY;

      setDragState((prev) =>
        prev ? { ...prev, clientX: e.clientX, clientY: e.clientY } : null,
      );

      if (boardRef.current) {
        const boardRect = getBoardInnerRect(boardRef.current);
        const anchor = computeSnappedAnchor(
          state.board,
          piece.shape,
          boardRect,
          centerX,
          centerY,
        );
        setDragAnchor(anchor);
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      const currentDrag = dragStateRef.current;
      if (!currentDrag || e.pointerId !== currentDrag.pointerId) return;
      const piece = state.tray[currentDrag.trayIdx];
      const anchor = dragAnchorRef.current;
      const movedDist = Math.hypot(
        e.clientX - currentDrag.startX,
        e.clientY - currentDrag.startY,
      );

      if (
        piece &&
        !piece.used &&
        anchor &&
        canPlaceShape(state.board, piece.shape, anchor[0], anchor[1])
      ) {
        handlePlace(anchor[0], anchor[1], currentDrag.trayIdx);
      } else if (movedDist < 8) {
        // Simple tap: select piece for tap-to-place fallback
        setSelectedIdx(currentDrag.trayIdx);
        feedbackSound('tap');
      } else if (anchor) {
        feedbackSound('error');
        feedbackHaptic('error');
      }

      setDragState(null);
      setDragAnchor(null);
    };

    const onPointerCancel = (e: PointerEvent) => {
      const currentDrag = dragStateRef.current;
      if (!currentDrag || e.pointerId !== currentDrag.pointerId) return;
      setDragState(null);
      setDragAnchor(null);
    };

    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
    };
  }, [isDragging, state.board, state.tray, handlePlace, feedbackSound, feedbackHaptic]);

  function startPieceDrag(idx: number, e: React.PointerEvent<HTMLButtonElement>) {
    const piece = state.tray[idx];
    if (!piece || piece.used || paused || state.gameOver) return;
    e.preventDefault();
    setSelectedIdx(idx);
    setHoverCell(null);

    const boardRect = boardRef.current ? getBoardInnerRect(boardRef.current) : null;
    const cellSize = boardRect ? boardRect.width / 9 : 40;
    const offsetY = e.pointerType === 'touch' ? TOUCH_DRAG_OFFSET_Y : 0;

    setDragState({
      pointerId: e.pointerId,
      trayIdx: idx,
      clientX: e.clientX,
      clientY: e.clientY,
      startX: e.clientX,
      startY: e.clientY,
      pointerType: e.pointerType,
      cellSize,
    });

    if (boardRect) {
      setDragAnchor(
        computeSnappedAnchor(
          state.board,
          piece.shape,
          boardRect,
          e.clientX,
          e.clientY - offsetY,
        ),
      );
    }
  }

  function handleRestart() {
    clearGameSnapshot('blockudoku');
    submittedRef.current = false;
    setSubmitted(false);
    setOutcome(null);
    setPaused(false);
    setElapsedSec(0);
    setSelectedIdx(0);
    setHoverCell(null);
    setDragState(null);
    setDragAnchor(null);
    const seed = isDaily
      ? dailySpec.seed
      : duelCode && seedParam
        ? seedParam
        : generateRandomSeed('BK');
    setState(createBlockudokuState(seed));
  }

  const activeTrayIdx = dragState ? dragState.trayIdx : selectedIdx;
  const activePiece = state.tray[activeTrayIdx];
  const activeAnchor = dragState ? dragAnchor : hoverCell;

  const clearedSet = useMemo(
    () => new Set(state.lastClearedCells.map(([r, c]) => `${r},${c}`)),
    [state.lastClearedCells],
  );

  const previewInfo = useMemo(() => {
    const cells = new Set<string>();
    const clearCells = new Set<string>();
    if (!activeAnchor || !activePiece || activePiece.used) {
      return { cells, clearCells, valid: false };
    }
    const [hr, hc] = clampAnchorToBoard(activePiece.shape, activeAnchor[0], activeAnchor[1]);
    const valid = canPlaceShape(state.board, activePiece.shape, hr, hc);
    if (!valid) {
      return { cells, clearCells, valid: false };
    }
    for (let r = 0; r < activePiece.shape.length; r++) {
      for (let c = 0; c < activePiece.shape[r].length; c++) {
        if (activePiece.shape[r][c]) {
          cells.add(`${hr + r},${hc + c}`);
        }
      }
    }
    const willClear = getClearPreviewCells(state.board, activePiece.shape, hr, hc);
    for (const k of willClear) clearCells.add(k);
    return { cells, clearCells, valid: true };
  }, [activeAnchor, activePiece, state.board]);

  const pieceFits = useMemo(
    () => state.tray.map((p) => !p.used && canPieceFitAnywhere(state.board, p.shape)),
    [state.board, state.tray],
  );

  const duelTargetLabel =
    duelInfo && duelInfo.creatorScore !== null
      ? formatScore(duelInfo.creatorScore, settings.locale)
      : null;

  const draggedPiece = dragState ? state.tray[dragState.trayIdx] : null;
  const dragOffsetY = dragState?.pointerType === 'touch' ? TOUCH_DRAG_OFFSET_Y : 0;

  return (
    <GameShell
      gameId="blockudoku"
      onPause={() => setPaused(true)}
      isDaily={isDaily}
      dailyGoalText={isDaily ? formatDailyGoalText(dailySpec, settings.locale, t) : undefined}
      duelCode={duelCode}
      duelTargetLabel={duelTargetLabel}
    >
      <div className="flex flex-1 flex-col items-center justify-center gap-3.5 lg:grid lg:grid-cols-12 lg:items-center lg:gap-10">
        {/* Mobile score strip */}
        <div className="flex w-full max-w-[440px] items-center justify-between rounded-2xl border border-dark-outline-variant bg-dark-surface-low px-4 py-2.5 lg:hidden">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-wider text-dark-on-surface-variant">
              {t.gameHud.score}
            </p>
            <p className="font-mono text-lg font-medium tabular-nums">
              {formatScore(state.score, settings.locale)}
            </p>
          </div>
          <div className="text-center">
            <p className="font-mono text-[10px] uppercase tracking-wider text-dark-on-surface-variant">
              {t.games.blockudoku.combo}
            </p>
            <p className="font-mono text-lg font-medium tabular-nums text-dark-tertiary">
              ×{state.combo}
            </p>
          </div>
          <div className="text-right">
            <p className="font-mono text-[10px] uppercase tracking-wider text-dark-on-surface-variant">
              {t.gameHud.best}
            </p>
            <p className="font-mono text-lg font-medium tabular-nums">
              {formatScore(bestScore, settings.locale)}
            </p>
          </div>
        </div>

        {/* 9x9 Board */}
        <div className="flex w-full justify-center lg:col-span-7">
          <div
            ref={boardRef}
            className="grid aspect-square w-full max-w-[min(94vw,440px)] touch-none select-none grid-cols-9 gap-[3px] rounded-[20px] border border-dark-outline-variant bg-[#0C0C10] p-2 sm:p-2.5"
            onMouseLeave={() => {
              if (!dragState) setHoverCell(null);
            }}
          >
            {Array.from({ length: 81 }).map((_, idx) => {
              const r = Math.floor(idx / 9);
              const c = idx % 9;
              const filled = state.board[r][c] === 1;
              const darkBox = (Math.floor(r / 3) + Math.floor(c / 3)) % 2 === 1;
              const key = `${r},${c}`;
              const inPreview = previewInfo.cells.has(key);
              const willClear = previewInfo.clearCells.has(key);
              const justCleared = clearedSet.has(key);

              // Subtle 3x3 subgrid visual separation
              const gapRight = c === 2 || c === 5 ? 'mr-[2px]' : '';
              const gapBottom = r === 2 || r === 5 ? 'mb-[2px]' : '';

              let cellStyle = darkBox
                ? 'bg-[#262630] border border-white/[0.04]'
                : 'bg-[#15151B] border border-white/[0.03]';

              if (willClear && inPreview) {
                cellStyle =
                  'bg-amber-300 border border-amber-100 shadow-[0_0_12px_rgba(251,191,36,0.65)]';
              } else if (willClear && filled) {
                cellStyle =
                  'bg-amber-400/90 border border-amber-200/80 shadow-[0_0_10px_rgba(251,191,36,0.45)]';
              } else if (filled) {
                cellStyle =
                  'bg-indigo-400 border border-indigo-200/40 shadow-[inset_0_-2px_0_rgba(0,0,0,0.28)]';
              } else if (inPreview) {
                cellStyle = 'bg-indigo-400/50 border border-indigo-300/70';
              }

              return (
                <button
                  key={key}
                  type="button"
                  aria-label={`${r + 1},${c + 1}`}
                  onMouseEnter={() => {
                    if (!dragState) setHoverCell([r, c]);
                  }}
                  onClick={() => {
                    if (!dragState && activePiece && !activePiece.used) {
                      const [cr, cc] = clampAnchorToBoard(activePiece.shape, r, c);
                      handlePlace(cr, cc);
                    }
                  }}
                  className={`aspect-square rounded-[5px] transition-colors duration-100 ${gapRight} ${gapBottom} ${cellStyle} ${
                    justCleared ? 'anim-cell-clear' : ''
                  }`}
                />
              );
            })}
          </div>
        </div>

        {/* Right / Bottom panel: score, tray, actions */}
        <aside className="flex w-full max-w-[440px] flex-col gap-3 lg:col-span-5 lg:max-w-none lg:gap-4">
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

          <div className="rounded-2xl border border-dark-outline-variant bg-dark-surface-low p-3.5 sm:p-5">
            <div className="mb-3 hidden items-center justify-between gap-2 sm:flex">
              <p className="font-mono text-xs font-semibold uppercase tracking-wider text-dark-on-surface">
                {t.games.blockudoku.piecesAvailable}
              </p>
              <span className="text-[11px] text-dark-on-surface-variant">
                {t.games.blockudoku.hintDesktop}
              </span>
            </div>

            <div className="grid touch-none select-none grid-cols-3 gap-2.5 sm:gap-3">
              {state.tray.map((piece, idx) => {
                const selected = selectedIdx === idx && !piece.used;
                const isDraggingThis = dragState?.trayIdx === idx;
                const fits = pieceFits[idx];
                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={piece.used}
                    onPointerDown={(e) => startPieceDrag(idx, e)}
                    className={`flex aspect-[4/3] touch-none select-none items-center justify-center rounded-xl border p-2 transition-all ${
                      piece.used
                        ? 'cursor-default border-dark-outline-variant/30 bg-dark-surface opacity-20'
                        : isDraggingThis
                          ? 'scale-95 border-indigo-400/50 bg-dark-surface opacity-30'
                          : !fits
                            ? 'border-dark-outline-variant/40 bg-dark-surface opacity-45'
                            : selected
                              ? 'border-indigo-400 bg-dark-surface-container ring-1 ring-indigo-400/70'
                              : 'border-dark-outline-variant bg-dark-surface hover:border-dark-outline'
                    }`}
                  >
                    {(() => {
                      const maxDim = Math.max(piece.shape.length, piece.shape[0].length);
                      const previewPx = maxDim >= 5 ? 10 : maxDim === 4 ? 12 : 14;
                      return (
                        <div
                          className="grid gap-[2.5px]"
                          style={{
                            gridTemplateColumns: `repeat(${piece.shape[0].length}, ${previewPx}px)`,
                          }}
                        >
                          {piece.shape.flatMap((row, r) =>
                            row.map((val, c) => (
                              <div
                                key={`${r}-${c}`}
                                style={{ width: `${previewPx}px`, height: `${previewPx}px` }}
                                className={`rounded-[3px] ${
                                  val
                                    ? 'bg-indigo-400 shadow-[inset_0_-1.5px_0_rgba(0,0,0,0.28)]'
                                    : 'bg-transparent'
                                }`}
                              />
                            )),
                          )}
                        </div>
                      );
                    })()}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => finishGame(state)}
              className="rounded-full border border-dark-outline-variant bg-dark-surface-low py-2.5 text-xs font-semibold text-dark-on-surface transition-colors hover:bg-dark-surface-container sm:py-3"
            >
              {t.games.blockudoku.endRound}
            </button>
            <button
              type="button"
              onClick={handleRestart}
              className="rounded-full bg-dark-primary py-2.5 text-xs font-semibold text-dark-on-primary transition-opacity hover:opacity-90 sm:py-3"
            >
              {t.gameHud.restart}
            </button>
          </div>
        </aside>
      </div>

      {/* Floating dragged piece at board scale (lifted above finger on touch) */}
      {dragState && draggedPiece && !draggedPiece.used && (
        <div
          className="pointer-events-none fixed z-50"
          style={{
            left: dragState.clientX,
            top: dragState.clientY - dragOffsetY,
            transform: 'translate(-50%, -50%)',
          }}
        >
          <div
            className="grid gap-[3px] drop-shadow-[0_12px_24px_rgba(0,0,0,0.55)]"
            style={{
              gridTemplateColumns: `repeat(${draggedPiece.shape[0].length}, ${Math.max(
                24,
                dragState.cellSize - 3,
              )}px)`,
            }}
          >
            {draggedPiece.shape.flatMap((row, r) =>
              row.map((val, c) => (
                <div
                  key={`${r}-${c}`}
                  style={{
                    width: `${Math.max(24, dragState.cellSize - 3)}px`,
                    height: `${Math.max(24, dragState.cellSize - 3)}px`,
                  }}
                  className={`rounded-[6px] ${
                    val
                      ? 'bg-indigo-400 border border-indigo-200/70 shadow-[inset_0_-2px_0_rgba(0,0,0,0.28)]'
                      : 'bg-transparent'
                  }`}
                />
              )),
            )}
          </div>
        </div>
      )}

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
