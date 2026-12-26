import { CheckCheck, Lightbulb, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { GameOverModal, PauseModal } from '../../components/GameModals';
import { GameShell } from '../../components/GameShell';
import { usePlayroom } from '../../context/PlayroomContext';
import {
  canAutoCompleteSolitaire,
  canPlaceOnTableau,
  createSolitaireState,
  drawFromStock,
  findSolitaireHint,
  isRedSuit,
  moveFoundationToTableau,
  moveTableauStack,
  moveTableauToFoundation,
  moveWasteToFoundation,
  moveWasteToTableau,
  RANK_LABELS,
  stepAutoCompleteSolitaire,
  SUITS,
  undoSolitaire,
  type SolitaireCard,
  type SolitaireHint,
  type SolitaireState,
} from '../../games/solitaire';
import { getDailyChallenge, getUtcDateKey } from '../../lib/daily';
import { formatDailyGoalText } from '../../lib/i18n';
import { generateRandomSeed } from '../../lib/prng';
import {
  compareDuelPerformances,
  formatDuration,
  formatScore,
} from '../../lib/scoring';
import {
  clearGameSnapshot,
  loadGameSnapshot,
  saveGameSnapshot,
} from '../../lib/storage';
import type { DuelRecord, SolitaireDrawMode } from '../../types/playroom';

type DragSource =
  | { source: 'waste'; cards: SolitaireCard[] }
  | { source: 'tableau'; col: number; cardIndex: number; cards: SolitaireCard[] }
  | { source: 'foundation'; idx: number; cards: SolitaireCard[] };

interface CardDragState {
  pointerId: number;
  payload: DragSource;
  clientX: number;
  clientY: number;
  startX: number;
  startY: number;
  cardWidth: number;
  moved: boolean;
}

function PlayingCard({
  card,
  highlighted = false,
  highContrast = false,
  compact = false,
  dimmed = false,
  onPointerDown,
  onClick,
}: {
  card: SolitaireCard;
  highlighted?: boolean;
  highContrast?: boolean;
  compact?: boolean;
  dimmed?: boolean;
  onPointerDown?: (e: React.PointerEvent) => void;
  onClick?: (e: React.MouseEvent) => void;
}) {
  if (!card.faceUp) {
    return (
      <div
        onClick={onClick}
        className={`card-back-pattern w-full rounded-[7px] border border-white/15 sm:rounded-lg ${
          compact ? 'h-full' : 'aspect-[2.4/3.5]'
        }`}
      />
    );
  }
  const red = isRedSuit(card.suit);
  const rank = RANK_LABELS[card.rank];
  const colorClass = red
    ? highContrast
      ? 'text-[#DC2626]'
      : 'text-[#E11D48]'
    : 'text-[#0A0A0C]';

  return (
    <div
      role="button"
      tabIndex={0}
      onPointerDown={onPointerDown}
      onClick={onClick}
      className={`flex w-full cursor-grab touch-none select-none flex-col justify-between rounded-[7px] bg-white px-1 py-1 text-left shadow-sm transition-opacity active:cursor-grabbing sm:rounded-lg sm:p-2 ${
        compact ? 'h-full' : 'aspect-[2.4/3.5]'
      } ${
        highlighted
          ? 'ring-2 ring-dark-tertiary'
          : 'border border-black/15'
      } ${dimmed ? 'opacity-25' : ''}`}
    >
      {/* Always-visible crisp top bar for stacked mobile legibility */}
      <div
        className={`flex items-center justify-between font-mono text-[12px] font-bold leading-none sm:text-sm ${colorClass}`}
      >
        <span>{rank}</span>
        <span>{card.suit}</span>
      </div>
      <div
        className={`self-center text-lg leading-none sm:text-2xl ${colorClass}`}
      >
        {card.suit}
      </div>
      <div
        className={`hidden self-end font-mono text-[10px] font-semibold leading-none sm:block ${colorClass}`}
      >
        {rank}
        {card.suit}
      </div>
    </div>
  );
}

export function SolitairePage() {
  const [params] = useSearchParams();
  const isDaily = params.get('daily') === '1';
  const duelCode = params.get('duel');
  const seedParam = params.get('seed');
  const modeParam = (
    params.get('mode') === 'draw3' ? 'draw3' : 'draw1'
  ) as SolitaireDrawMode;
  const shouldResume = params.get('resume') === '1' && !isDaily && !duelCode;

  const {
    t,
    settings,
    completeGameSession,
    getDuel,
    feedbackSound,
    feedbackHaptic,
  } = usePlayroom();

  const dailySpec = useMemo(() => getDailyChallenge(getUtcDateKey()), []);
  const [duelInfo, setDuelInfo] = useState<DuelRecord | null>(null);

  const [state, setState] = useState<SolitaireState>(() => {
    if (shouldResume) {
      const saved = loadGameSnapshot<SolitaireState>('solitaire');
      if (saved?.state && !saved.state.won) return saved.state;
    }
    const seed = isDaily
      ? dailySpec.seed
      : seedParam || generateRandomSeed('SL');
    const mode = isDaily ? 'draw1' : modeParam;
    return createSolitaireState(seed, mode);
  });

  const [elapsedSec, setElapsedSec] = useState(() => {
    if (shouldResume) {
      const saved = loadGameSnapshot<SolitaireState>('solitaire');
      if (saved?.state && !saved.state.won) return saved.elapsedSec || 0;
    }
    return 0;
  });

  const [hint, setHint] = useState<SolitaireHint | null>(null);
  const [paused, setPaused] = useState(false);
  const [autoRunning, setAutoRunning] = useState(false);
  const [drag, setDrag] = useState<CardDragState | null>(null);
  const [outcome, setOutcome] = useState<{
    isNewBest: boolean;
    dailyValidated: boolean;
    leaguePoints: number;
    duelOutcome: 'win' | 'loss' | 'draw' | 'saved' | null;
  } | null>(null);

  const submittedRef = useRef(false);
  const dragRef = useRef<CardDragState | null>(null);
  dragRef.current = drag;
  const stateRef = useRef<SolitaireState>(state);
  stateRef.current = state;

  const foundationRefs = useRef<(HTMLDivElement | null)[]>([null, null, null, null]);
  const tableauRefs = useRef<(HTMLDivElement | null)[]>([
    null,
    null,
    null,
    null,
    null,
    null,
    null,
  ]);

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
    if (isDaily || duelCode) return;
    if (state.won) clearGameSnapshot('solitaire');
    else if (state.moves > 0) {
      saveGameSnapshot('solitaire', state.mode, state, elapsedSec, state.seed);
    }
  }, [state, elapsedSec, isDaily, duelCode]);

  // Auto-complete loop
  useEffect(() => {
    if (!autoRunning || state.won) return;
    const timer = window.setTimeout(() => {
      const res = stepAutoCompleteSolitaire(state);
      if (res.moved) {
        setState(res.state);
        feedbackSound('place');
      } else {
        setAutoRunning(false);
      }
    }, 100);
    return () => window.clearTimeout(timer);
  }, [autoRunning, state, feedbackSound]);

  // Win submission
  useEffect(() => {
    if (!state.won || submittedRef.current) return;
    submittedRef.current = true;
    setAutoRunning(false);
    clearGameSnapshot('solitaire');
    feedbackSound('win');
    feedbackHaptic('success');

    completeGameSession({
      gameId: 'solitaire',
      mode: state.mode,
      seed: state.seed,
      score: state.score,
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
        if (d && d.creatorScore !== null && d.challengerScore !== null) {
          duelOutcome = compareDuelPerformances(
            'solitaire',
            {
              score: state.score,
              durationSec: Math.max(1, elapsedSec),
              moves: state.moves,
              won: true,
            },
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

  // Smart 1-tap auto-move (great for 1-thumb mobile play!)
  const smartAutoMove = useCallback(
    (payload: DragSource): boolean => {
      const cur = stateRef.current;
      setHint(null);

      if (payload.source === 'waste') {
        const toFound = moveWasteToFoundation(cur);
        if (toFound.moved) {
          setState(toFound.state);
          feedbackSound('match');
          feedbackHaptic('light');
          return true;
        }
        const card = cur.waste[cur.waste.length - 1];
        if (card) {
          // Prefer non-empty columns first, then empty columns (for Kings)
          const cols = [0, 1, 2, 3, 4, 5, 6].sort(
            (a, b) => (cur.tableau[b].length > 0 ? 1 : 0) - (cur.tableau[a].length > 0 ? 1 : 0),
          );
          for (const col of cols) {
            if (canPlaceOnTableau(card, cur.tableau[col])) {
              const res = moveWasteToTableau(cur, col);
              if (res.moved) {
                setState(res.state);
                feedbackSound('place');
                feedbackHaptic('light');
                return true;
              }
            }
          }
        }
        feedbackSound('error');
        return false;
      }

      if (payload.source === 'tableau') {
        const colCards = cur.tableau[payload.col];
        const isTop = payload.cardIndex === colCards.length - 1;
        if (isTop) {
          const toFound = moveTableauToFoundation(cur, payload.col);
          if (toFound.moved) {
            setState(toFound.state);
            feedbackSound('match');
            feedbackHaptic('light');
            return true;
          }
        }
        const lead = colCards[payload.cardIndex];
        if (lead) {
          const cols = [0, 1, 2, 3, 4, 5, 6]
            .filter((c) => c !== payload.col)
            .sort(
              (a, b) =>
                (cur.tableau[b].length > 0 ? 1 : 0) - (cur.tableau[a].length > 0 ? 1 : 0),
            );
          for (const toCol of cols) {
            if (canPlaceOnTableau(lead, cur.tableau[toCol])) {
              const res = moveTableauStack(cur, payload.col, payload.cardIndex, toCol);
              if (res.moved) {
                setState(res.state);
                feedbackSound('place');
                feedbackHaptic('light');
                return true;
              }
            }
          }
        }
        feedbackSound('error');
        return false;
      }

      if (payload.source === 'foundation') {
        for (let toCol = 0; toCol < 7; toCol++) {
          const res = moveFoundationToTableau(cur, payload.idx, toCol);
          if (res.moved) {
            setState(res.state);
            feedbackSound('place');
            feedbackHaptic('light');
            return true;
          }
        }
        return false;
      }

      return false;
    },
    [feedbackSound, feedbackHaptic],
  );

  // Drop resolution for pointer drag-and-drop
  const tryDropAt = useCallback(
    (payload: DragSource, x: number, y: number): boolean => {
      const cur = stateRef.current;
      // 1. Check foundation targets (only for single cards)
      if (payload.cards.length === 1) {
        for (let fi = 0; fi < 4; fi++) {
          const el = foundationRefs.current[fi];
          if (!el) continue;
          const r = el.getBoundingClientRect();
          if (x >= r.left - 10 && x <= r.right + 10 && y >= r.top - 10 && y <= r.bottom + 10) {
            if (payload.source === 'waste') {
              const res = moveWasteToFoundation(cur, fi);
              if (res.moved) {
                setState(res.state);
                feedbackSound('match');
                feedbackHaptic('light');
                return true;
              }
            } else if (payload.source === 'tableau') {
              const res = moveTableauToFoundation(cur, payload.col, fi);
              if (res.moved) {
                setState(res.state);
                feedbackSound('match');
                feedbackHaptic('light');
                return true;
              }
            }
          }
        }
      }

      // 2. Check tableau columns
      for (let col = 0; col < 7; col++) {
        const el = tableauRefs.current[col];
        if (!el) continue;
        const r = el.getBoundingClientRect();
        if (x >= r.left - 8 && x <= r.right + 8 && y >= r.top - 12 && y <= r.bottom + 120) {
          if (payload.source === 'waste') {
            const res = moveWasteToTableau(cur, col);
            if (res.moved) {
              setState(res.state);
              feedbackSound('place');
              feedbackHaptic('light');
              return true;
            }
          } else if (payload.source === 'tableau' && payload.col !== col) {
            const res = moveTableauStack(cur, payload.col, payload.cardIndex, col);
            if (res.moved) {
              setState(res.state);
              feedbackSound('place');
              feedbackHaptic('light');
              return true;
            }
          } else if (payload.source === 'foundation') {
            const res = moveFoundationToTableau(cur, payload.idx, col);
            if (res.moved) {
              setState(res.state);
              feedbackSound('place');
              feedbackHaptic('light');
              return true;
            }
          }
        }
      }

      return false;
    },
    [feedbackSound, feedbackHaptic],
  );

  // Global pointer drag listeners
  const isDragging = drag !== null;
  useEffect(() => {
    if (!isDragging) return;

    function onMove(e: PointerEvent) {
      const cur = dragRef.current;
      if (!cur || e.pointerId !== cur.pointerId) return;
      const dist = Math.hypot(e.clientX - cur.startX, e.clientY - cur.startY);
      setDrag((prev) =>
        prev && prev.pointerId === e.pointerId
          ? {
              ...prev,
              clientX: e.clientX,
              clientY: e.clientY,
              moved: prev.moved || dist > 8,
            }
          : prev,
      );
    }

    function onUp(e: PointerEvent) {
      const cur = dragRef.current;
      if (!cur || e.pointerId !== cur.pointerId) return;
      setDrag(null);
      if (!cur.moved) {
        smartAutoMove(cur.payload);
      } else {
        const dropped = tryDropAt(cur.payload, e.clientX, e.clientY);
        if (!dropped) {
          feedbackSound('tap');
        }
      }
    }

    function onCancel(e: PointerEvent) {
      const cur = dragRef.current;
      if (!cur || e.pointerId !== cur.pointerId) return;
      setDrag(null);
    }

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    };
  }, [isDragging, smartAutoMove, tryDropAt, feedbackSound]);

  function startCardDrag(e: React.PointerEvent, payload: DragSource) {
    if (e.button !== 0 || state.won || paused) return;
    e.stopPropagation();
    const target = e.currentTarget as HTMLElement;
    const rect = target.getBoundingClientRect();
    setDrag({
      pointerId: e.pointerId,
      payload,
      clientX: e.clientX,
      clientY: e.clientY,
      startX: e.clientX,
      startY: e.clientY,
      cardWidth: Math.max(44, rect.width),
      moved: false,
    });
  }

  const handleRestart = useCallback(
    (nextMode?: SolitaireDrawMode) => {
      clearGameSnapshot('solitaire');
      submittedRef.current = false;
      setOutcome(null);
      setPaused(false);
      setAutoRunning(false);
      setDrag(null);
      setHint(null);
      setElapsedSec(0);
      const seed = isDaily
        ? dailySpec.seed
        : duelCode && seedParam
          ? seedParam
          : generateRandomSeed('SL');
      setState(createSolitaireState(seed, nextMode ?? state.mode));
    },
    [isDaily, dailySpec.seed, duelCode, seedParam, state.mode],
  );

  function handleDraw() {
    setHint(null);
    setState((prev) => drawFromStock(prev));
    feedbackSound('flip');
    feedbackHaptic('light');
  }

  const canAuto = canAutoCompleteSolitaire(state);
  const duelTargetLabel =
    duelInfo && duelInfo.creatorDurationSec !== null
      ? formatDuration(duelInfo.creatorDurationSec)
      : null;

  const isCompactMobile = typeof window !== 'undefined' && window.innerWidth < 640;

  return (
    <GameShell
      gameId="solitaire"
      wide
      onPause={() => setPaused(true)}
      isDaily={isDaily}
      dailyGoalText={
        isDaily ? formatDailyGoalText(dailySpec, settings.locale, t) : undefined
      }
      duelCode={duelCode}
      duelTargetLabel={duelTargetLabel}
      topCenter={
        <>
          <div className="font-mono text-xs uppercase tracking-wider text-dark-on-surface-variant">
            {t.gameHud.time}{' '}
            <strong className="ml-1 text-sm tabular-nums text-dark-on-surface">
              {formatDuration(elapsedSec)}
            </strong>
          </div>
          <div className="font-mono text-xs uppercase tracking-wider text-dark-on-surface-variant">
            {t.gameHud.moves}{' '}
            <strong className="ml-1 text-sm tabular-nums text-dark-on-surface">
              {state.moves}
            </strong>
          </div>
          <div className="font-mono text-xs uppercase tracking-wider text-dark-on-surface-variant">
            {t.gameHud.score}{' '}
            <strong className="ml-1 text-sm tabular-nums text-dark-on-surface">
              {formatScore(state.score, settings.locale)}
            </strong>
          </div>
        </>
      }
      topRight={
        !isDaily && !duelCode ? (
          <div className="hidden rounded-full border border-dark-outline-variant bg-dark-surface-low p-0.5 sm:flex">
            {(['draw1', 'draw3'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => handleRestart(m)}
                className={`rounded-full px-3 py-1 text-[11px] font-semibold transition-colors ${
                  state.mode === m
                    ? 'bg-dark-primary text-dark-on-primary'
                    : 'text-dark-on-surface-variant hover:text-dark-on-surface'
                }`}
              >
                {m === 'draw1' ? t.games.solitaire.draw1 : t.games.solitaire.draw3}
              </button>
            ))}
          </div>
        ) : null
      }
    >
      {/* Negative horizontal margin on mobile to maximize card width */}
      <div className="-mx-2.5 flex flex-1 flex-col gap-3 sm:mx-0 sm:gap-5">
        {/* Mobile stats + 1/3 draw toggle */}
        <div className="flex items-center justify-between gap-2 rounded-xl border border-dark-outline-variant bg-dark-surface-low px-3 py-2 font-mono text-[11px] md:hidden">
          <div className="flex items-center gap-3">
            <span>
              <strong className="tabular-nums">{formatDuration(elapsedSec)}</strong>
            </span>
            <span className="text-dark-on-surface-variant">
              {t.gameHud.moves}{' '}
              <strong className="tabular-nums text-dark-on-surface">{state.moves}</strong>
            </span>
            <span className="text-dark-on-surface-variant">
              {t.gameHud.score}{' '}
              <strong className="tabular-nums text-dark-on-surface">{state.score}</strong>
            </span>
          </div>
          {!isDaily && !duelCode ? (
            <button
              type="button"
              onClick={() => handleRestart(state.mode === 'draw1' ? 'draw3' : 'draw1')}
              className="rounded-full border border-dark-outline-variant bg-dark-surface-container px-2.5 py-0.5 text-[10px] font-semibold text-dark-on-surface"
            >
              {state.mode === 'draw1' ? t.games.solitaire.draw1 : t.games.solitaire.draw3}
            </button>
          ) : null}
        </div>

        {/* Top row: stock, waste, foundations */}
        <div className="grid grid-cols-7 gap-1 sm:gap-2.5 lg:gap-4">
          {/* Stock */}
          <button
            type="button"
            onClick={handleDraw}
            aria-label="Stock"
            className={`relative aspect-[2.4/3.5] w-full rounded-[7px] border transition-colors sm:rounded-xl ${
              state.stock.length > 0
                ? 'card-back-pattern border-white/15 hover:border-dark-primary'
                : 'border-dashed border-dark-outline-variant bg-dark-surface-low hover:border-dark-outline'
            } ${hint?.type === 'draw' ? 'ring-2 ring-dark-tertiary' : ''}`}
          >
            <span className="absolute bottom-1 right-1 rounded bg-dark-surface/90 px-1 py-0.5 font-mono text-[9px] font-semibold tabular-nums text-dark-on-surface sm:bottom-1.5 sm:right-1.5 sm:px-1.5 sm:text-[10px]">
              {state.stock.length}
            </span>
          </button>

          {/* Waste */}
          <div className="relative aspect-[2.4/3.5] w-full">
            {state.waste.length > 0 ? (
              <PlayingCard
                card={state.waste[state.waste.length - 1]}
                highlighted={
                  hint?.type === 'waste-to-foundation' || hint?.type === 'waste-to-tableau'
                }
                highContrast={settings.highContrast}
                dimmed={drag?.moved && drag.payload.source === 'waste'}
                onPointerDown={(e) =>
                  startCardDrag(e, {
                    source: 'waste',
                    cards: [state.waste[state.waste.length - 1]],
                  })
                }
              />
            ) : (
              <div className="h-full w-full rounded-[7px] border border-dark-outline-variant/60 bg-dark-surface-lowest sm:rounded-xl" />
            )}
          </div>

          <div aria-hidden="true" />

          {/* 4 Foundations */}
          {state.foundations.map((pile, fi) => {
            const top = pile[pile.length - 1];
            const isHintTarget =
              (hint?.type === 'waste-to-foundation' || hint?.type === 'tableau-to-foundation') &&
              hint.foundationIdx === fi;
            return (
              <div
                key={fi}
                ref={(el) => {
                  foundationRefs.current[fi] = el;
                }}
                className="aspect-[2.4/3.5] w-full"
              >
                {top ? (
                  <PlayingCard
                    card={top}
                    highlighted={isHintTarget}
                    highContrast={settings.highContrast}
                    dimmed={
                      drag?.moved &&
                      drag.payload.source === 'foundation' &&
                      drag.payload.idx === fi
                    }
                    onPointerDown={(e) =>
                      startCardDrag(e, {
                        source: 'foundation',
                        idx: fi,
                        cards: [top],
                      })
                    }
                  />
                ) : (
                  <div
                    className={`flex h-full w-full items-center justify-center rounded-[7px] border border-dashed text-base sm:rounded-xl sm:text-xl ${
                      isHintTarget
                        ? 'border-dark-tertiary bg-dark-tertiary/10 text-dark-tertiary'
                        : 'border-dark-outline-variant bg-dark-surface-low text-dark-on-surface-variant'
                    }`}
                  >
                    {SUITS[fi]}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* 7 Tableau columns */}
        <div className="grid min-h-[360px] flex-1 grid-cols-7 gap-1 sm:gap-2.5 lg:gap-4">
          {state.tableau.map((col, colIdx) => {
            const isEmptyTarget =
              hint?.type === 'tableau-to-tableau' || hint?.type === 'waste-to-tableau'
                ? hint.toCol === colIdx
                : false;

            // Compute cumulative vertical offsets (compact face-down, spacious face-up)
            const offsets: number[] = [];
            let y = 0;
            for (let i = 0; i < col.length; i++) {
              offsets.push(y);
              if (col[i].faceUp) {
                y += isCompactMobile ? 22 : 28;
              } else {
                y += isCompactMobile ? 8 : 13;
              }
            }

            return (
              <div
                key={colIdx}
                ref={(el) => {
                  tableauRefs.current[colIdx] = el;
                }}
                className="relative"
                style={{ minHeight: `${Math.max(120, y + 90)}px` }}
              >
                {col.length === 0 ? (
                  <div
                    className={`aspect-[2.4/3.5] w-full rounded-[7px] border border-dashed sm:rounded-xl ${
                      isEmptyTarget
                        ? 'border-dark-tertiary bg-dark-tertiary/10'
                        : 'border-dark-outline-variant/60 bg-dark-surface-low/50'
                    }`}
                  />
                ) : (
                  col.map((card, cardIdx) => {
                    const isHint =
                      (hint?.type === 'tableau-to-foundation' &&
                        hint.col === colIdx &&
                        cardIdx === col.length - 1) ||
                      (hint?.type === 'tableau-to-tableau' &&
                        hint.fromCol === colIdx &&
                        cardIdx === hint.cardIndex);
                    const isDragged =
                      drag?.moved &&
                      drag.payload.source === 'tableau' &&
                      drag.payload.col === colIdx &&
                      cardIdx >= drag.payload.cardIndex;

                    return (
                      <div
                        key={card.id}
                        className="absolute left-0 right-0 aspect-[2.4/3.5]"
                        style={{
                          top: `${offsets[cardIdx]}px`,
                          zIndex: cardIdx + 1,
                        }}
                      >
                        <PlayingCard
                          card={card}
                          highlighted={isHint}
                          highContrast={settings.highContrast}
                          compact
                          dimmed={Boolean(isDragged)}
                          onPointerDown={
                            card.faceUp
                              ? (e) =>
                                  startCardDrag(e, {
                                    source: 'tableau',
                                    col: colIdx,
                                    cardIndex: cardIdx,
                                    cards: col.slice(cardIdx),
                                  })
                              : undefined
                          }
                        />
                      </div>
                    );
                  })
                )}
              </div>
            );
          })}
        </div>

        {/* Bottom controls bar */}
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-dark-outline-variant pt-3">
          <p className="hidden text-xs text-dark-on-surface-variant sm:block">
            {t.games.solitaire.hintDesktop}
          </p>
          <div className="grid w-full grid-cols-3 gap-2 sm:flex sm:w-auto sm:items-center">
            <button
              type="button"
              disabled={state.history.length === 0}
              onClick={() => {
                setState((prev) => undoSolitaire(prev));
                setHint(null);
                feedbackSound('tap');
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-full border border-dark-outline-variant bg-dark-surface-low px-3 py-2.5 text-xs font-semibold text-dark-on-surface transition-colors hover:bg-dark-surface-container disabled:opacity-40 sm:px-4 sm:py-2"
            >
              <Undo2 className="h-3.5 w-3.5" />
              <span>{t.gameHud.undo}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setHint(findSolitaireHint(state));
                feedbackSound('tap');
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-full border border-dark-outline-variant bg-dark-surface-low px-3 py-2.5 text-xs font-semibold text-dark-on-surface transition-colors hover:bg-dark-surface-container sm:px-4 sm:py-2"
            >
              <Lightbulb className="h-3.5 w-3.5" />
              <span>{t.gameHud.hint}</span>
            </button>
            <button
              type="button"
              disabled={!canAuto}
              onClick={() => setAutoRunning(true)}
              className="inline-flex items-center justify-center gap-1.5 rounded-full border border-dark-outline-variant bg-dark-surface-low px-3 py-2.5 text-xs font-semibold text-dark-on-surface transition-colors hover:bg-dark-surface-container disabled:opacity-40 sm:px-4 sm:py-2"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              <span>{t.games.solitaire.auto}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Floating dragged card / stack */}
      {drag?.moved ? (
        <div
          className="pointer-events-none fixed left-0 top-0 z-50"
          style={{
            width: `${drag.cardWidth}px`,
            transform: `translate3d(${drag.clientX - drag.cardWidth / 2}px, ${
              drag.clientY - drag.cardWidth * 0.7
            }px, 0)`,
          }}
        >
          <div className="relative">
            {drag.payload.cards.map((card, i) => (
              <div
                key={card.id}
                className="absolute left-0 right-0 aspect-[2.4/3.5] drop-shadow-[0_12px_20px_rgba(0,0,0,0.6)]"
                style={{ top: `${i * 22}px`, zIndex: i + 1 }}
              >
                <PlayingCard
                  card={card}
                  compact
                  highContrast={settings.highContrast}
                />
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <PauseModal
        open={paused}
        gameId="solitaire"
        summary={formatDuration(elapsedSec)}
        onResume={() => setPaused(false)}
        onRestart={() => handleRestart()}
      />
      <GameOverModal
        open={state.won}
        gameId="solitaire"
        mode={state.mode}
        seed={state.seed}
        title={t.games.solitaire.victoryTitle}
        primaryLabel={t.gameHud.time}
        primaryValue={formatDuration(elapsedSec)}
        stats={[
          { label: t.gameHud.moves, value: String(state.moves) },
          {
            label: t.gameHud.score,
            value: formatScore(state.score, settings.locale),
          },
        ]}
        score={state.score}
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
