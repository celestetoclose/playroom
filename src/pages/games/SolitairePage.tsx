import { CheckCheck, Lightbulb, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { GameOverModal, PauseModal } from '../../components/GameModals';
import { GameShell } from '../../components/GameShell';
import { usePlayroom } from '../../context/PlayroomContext';
import {
  canAutoCompleteSolitaire,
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

type Selection =
  | { source: 'waste' }
  | { source: 'tableau'; col: number; cardIndex: number }
  | { source: 'foundation'; idx: number }
  | null;

function PlayingCard({
  card,
  selected = false,
  highlighted = false,
  highContrast = false,
  compact = false,
  onClick,
  onDoubleClick,
}: {
  card: SolitaireCard;
  selected?: boolean;
  highlighted?: boolean;
  highContrast?: boolean;
  compact?: boolean;
  onClick?: (e: React.MouseEvent) => void;
  onDoubleClick?: (e: React.MouseEvent) => void;
}) {
  if (!card.faceUp) {
    return (
      <div
        onClick={onClick}
        className={`card-back-pattern w-full rounded-lg border border-dark-outline-variant ${
          compact ? 'h-full' : 'aspect-[2.5/3.5]'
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
    <button
      type="button"
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      className={`flex w-full flex-col justify-between rounded-lg bg-white p-1.5 text-left transition-transform select-none sm:p-2 ${
        compact ? 'h-full' : 'aspect-[2.5/3.5]'
      } ${
        selected
          ? 'ring-2 ring-dark-tertiary -translate-y-0.5'
          : highlighted
            ? 'ring-2 ring-dark-tertiary/80'
            : 'border border-black/10'
      }`}
    >
      <div className={`flex items-center justify-between font-mono text-[11px] font-bold leading-none sm:text-xs ${colorClass}`}>
        <span>{rank}</span>
        <span>{card.suit}</span>
      </div>
      <div className={`self-center text-base leading-none sm:text-xl ${colorClass}`}>
        {card.suit}
      </div>
      <div className={`hidden self-end font-mono text-[10px] font-semibold leading-none sm:block ${colorClass}`}>
        {rank}{card.suit}
      </div>
    </button>
  );
}

export function SolitairePage() {
  const [params] = useSearchParams();
  const isDaily = params.get('daily') === '1';
  const duelCode = params.get('duel');
  const seedParam = params.get('seed');
  const modeParam = (params.get('mode') === 'draw3' ? 'draw3' : 'draw1') as SolitaireDrawMode;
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

  const [selection, setSelection] = useState<Selection>(null);
  const [hint, setHint] = useState<SolitaireHint | null>(null);
  const [paused, setPaused] = useState(false);
  const [autoRunning, setAutoRunning] = useState(false);
  const [outcome, setOutcome] = useState<{
    isNewBest: boolean;
    dailyValidated: boolean;
    leaguePoints: number;
    duelOutcome: 'win' | 'loss' | 'draw' | 'saved' | null;
  } | null>(null);
  const submittedRef = useRef(false);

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
      if (e.key === 'Escape') {
        if (selection) setSelection(null);
        else if (!state.won) setPaused((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selection, state.won]);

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
    }, 110);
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
            { score: state.score, durationSec: Math.max(1, elapsedSec), moves: state.moves, won: true },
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

  const handleRestart = useCallback(
    (nextMode?: SolitaireDrawMode) => {
      clearGameSnapshot('solitaire');
      submittedRef.current = false;
      setOutcome(null);
      setPaused(false);
      setAutoRunning(false);
      setSelection(null);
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
    setSelection(null);
    setState((prev) => drawFromStock(prev));
    feedbackSound('flip');
    feedbackHaptic('light');
  }

  function handleFoundationClick(fi: number) {
    setHint(null);
    if (selection?.source === 'waste') {
      const res = moveWasteToFoundation(state, fi);
      if (res.moved) {
        setState(res.state);
        setSelection(null);
        feedbackSound('match');
        return;
      }
    } else if (selection?.source === 'tableau') {
      const col = state.tableau[selection.col];
      if (selection.cardIndex === col.length - 1) {
        const res = moveTableauToFoundation(state, selection.col, fi);
        if (res.moved) {
          setState(res.state);
          setSelection(null);
          feedbackSound('match');
          return;
        }
      }
    }
    if (state.foundations[fi].length > 0) {
      setSelection({ source: 'foundation', idx: fi });
    }
  }

  function handleEmptyTableauClick(toCol: number) {
    setHint(null);
    if (selection?.source === 'waste') {
      const res = moveWasteToTableau(state, toCol);
      if (res.moved) {
        setState(res.state);
        setSelection(null);
        feedbackSound('place');
      }
    } else if (selection?.source === 'tableau') {
      const res = moveTableauStack(state, selection.col, selection.cardIndex, toCol);
      if (res.moved) {
        setState(res.state);
        setSelection(null);
        feedbackSound('place');
      }
    } else if (selection?.source === 'foundation') {
      const res = moveFoundationToTableau(state, selection.idx, toCol);
      if (res.moved) {
        setState(res.state);
        setSelection(null);
        feedbackSound('place');
      }
    }
  }

  function handleTableauCardClick(colIdx: number, cardIndex: number) {
    setHint(null);
    const card = state.tableau[colIdx][cardIndex];
    if (!card?.faceUp) return;

    if (selection) {
      if (selection.source === 'tableau' && selection.col === colIdx && selection.cardIndex === cardIndex) {
        // Quick second tap tries foundation
        if (cardIndex === state.tableau[colIdx].length - 1) {
          const res = moveTableauToFoundation(state, colIdx);
          if (res.moved) {
            setState(res.state);
            setSelection(null);
            feedbackSound('match');
            return;
          }
        }
        setSelection(null);
        return;
      }
      if (selection.source === 'waste') {
        const res = moveWasteToTableau(state, colIdx);
        if (res.moved) {
          setState(res.state);
          setSelection(null);
          feedbackSound('place');
          return;
        }
      } else if (selection.source === 'tableau') {
        const res = moveTableauStack(state, selection.col, selection.cardIndex, colIdx);
        if (res.moved) {
          setState(res.state);
          setSelection(null);
          feedbackSound('place');
          return;
        }
      } else if (selection.source === 'foundation') {
        const res = moveFoundationToTableau(state, selection.idx, colIdx);
        if (res.moved) {
          setState(res.state);
          setSelection(null);
          feedbackSound('place');
          return;
        }
      }
    }

    setSelection({ source: 'tableau', col: colIdx, cardIndex });
    feedbackSound('tap');
  }

  function handleWasteClick() {
    setHint(null);
    if (state.waste.length === 0) return;
    if (selection?.source === 'waste') {
      const res = moveWasteToFoundation(state);
      if (res.moved) {
        setState(res.state);
        setSelection(null);
        feedbackSound('match');
        return;
      }
      setSelection(null);
    } else {
      setSelection({ source: 'waste' });
      feedbackSound('tap');
    }
  }

  function handleWasteDoubleClick() {
    const res = moveWasteToFoundation(state);
    if (res.moved) {
      setState(res.state);
      setSelection(null);
      feedbackSound('match');
    }
  }

  function handleTableauDoubleClick(colIdx: number, cardIndex: number) {
    if (cardIndex !== state.tableau[colIdx].length - 1) return;
    const res = moveTableauToFoundation(state, colIdx);
    if (res.moved) {
      setState(res.state);
      setSelection(null);
      feedbackSound('match');
    }
  }

  const canAuto = canAutoCompleteSolitaire(state);
  const duelTargetLabel =
    duelInfo && duelInfo.creatorDurationSec !== null
      ? formatDuration(duelInfo.creatorDurationSec)
      : null;

  return (
    <GameShell
      gameId="solitaire"
      wide
      onPause={() => setPaused(true)}
      isDaily={isDaily}
      dailyGoalText={isDaily ? formatDailyGoalText(dailySpec, settings.locale, t) : undefined}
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
      <div className="flex flex-1 flex-col gap-5">
        {/* Mobile stats */}
        <div className="flex items-center justify-between rounded-xl border border-dark-outline-variant bg-dark-surface-low px-4 py-2 font-mono text-xs md:hidden">
          <span>
            {t.gameHud.time} <strong className="tabular-nums">{formatDuration(elapsedSec)}</strong>
          </span>
          <span>
            {t.gameHud.moves} <strong className="tabular-nums">{state.moves}</strong>
          </span>
          <span>
            {t.gameHud.score} <strong className="tabular-nums">{state.score}</strong>
          </span>
        </div>

        {/* Top row: stock, waste, foundations */}
        <div className="grid grid-cols-7 gap-2 sm:gap-3 lg:gap-4">
          {/* Stock */}
          <button
            type="button"
            onClick={handleDraw}
            aria-label="Stock"
            className={`relative aspect-[2.5/3.5] w-full rounded-xl border transition-colors ${
              state.stock.length > 0
                ? 'card-back-pattern border-dark-outline-variant hover:border-dark-primary'
                : 'border-dashed border-dark-outline-variant bg-dark-surface-low hover:border-dark-outline'
            } ${hint?.type === 'draw' ? 'ring-2 ring-dark-tertiary' : ''}`}
          >
            <span className="absolute bottom-1.5 right-1.5 rounded bg-dark-surface/90 px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-dark-on-surface">
              {state.stock.length}
            </span>
          </button>

          {/* Waste */}
          <div className="relative aspect-[2.5/3.5] w-full">
            {state.waste.length > 0 ? (
              <PlayingCard
                card={state.waste[state.waste.length - 1]}
                selected={selection?.source === 'waste'}
                highlighted={
                  hint?.type === 'waste-to-foundation' || hint?.type === 'waste-to-tableau'
                }
                highContrast={settings.highContrast}
                onClick={handleWasteClick}
                onDoubleClick={handleWasteDoubleClick}
              />
            ) : (
              <div className="h-full w-full rounded-xl border border-dark-outline-variant/60 bg-dark-surface-lowest" />
            )}
          </div>

          {/* Spacer */}
          <div aria-hidden="true" />

          {/* 4 Foundations */}
          {state.foundations.map((pile, fi) => {
            const top = pile[pile.length - 1];
            const isHintTarget =
              (hint?.type === 'waste-to-foundation' || hint?.type === 'tableau-to-foundation') &&
              hint.foundationIdx === fi;
            return (
              <div key={fi} className="aspect-[2.5/3.5] w-full">
                {top ? (
                  <PlayingCard
                    card={top}
                    selected={selection?.source === 'foundation' && selection.idx === fi}
                    highlighted={isHintTarget}
                    highContrast={settings.highContrast}
                    onClick={() => handleFoundationClick(fi)}
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => handleFoundationClick(fi)}
                    aria-label={`Foundation ${SUITS[fi]}`}
                    className={`flex h-full w-full items-center justify-center rounded-xl border border-dashed text-xl transition-colors ${
                      isHintTarget
                        ? 'border-dark-tertiary bg-dark-tertiary/10 text-dark-tertiary'
                        : 'border-dark-outline-variant bg-dark-surface-low text-dark-on-surface-variant hover:border-dark-outline'
                    }`}
                  >
                    {SUITS[fi]}
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* 7 Tableau columns */}
        <div className="grid min-h-[340px] flex-1 grid-cols-7 gap-2 sm:gap-3 lg:gap-4">
          {state.tableau.map((col, colIdx) => {
            const isEmptyTarget =
              hint?.type === 'tableau-to-tableau' || hint?.type === 'waste-to-tableau'
                ? hint.toCol === colIdx
                : false;
            return (
              <div
                key={colIdx}
                className="relative"
              >
                {col.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => handleEmptyTableauClick(colIdx)}
                    aria-label={`Column ${colIdx + 1}`}
                    className={`aspect-[2.5/3.5] w-full rounded-xl border border-dashed transition-colors ${
                      isEmptyTarget
                        ? 'border-dark-tertiary bg-dark-tertiary/10'
                        : 'border-dark-outline-variant/60 bg-dark-surface-low/50 hover:border-dark-outline'
                    }`}
                  />
                ) : (
                  <div className="relative" style={{ paddingBottom: `${Math.max(0, col.length - 1) * 28 + 140}%` }}>
                    {col.map((card, cardIdx) => {
                      const isSel =
                        selection?.source === 'tableau' &&
                        selection.col === colIdx &&
                        cardIdx >= selection.cardIndex;
                      const isHint =
                        (hint?.type === 'tableau-to-foundation' &&
                          hint.col === colIdx &&
                          cardIdx === col.length - 1) ||
                        (hint?.type === 'tableau-to-tableau' &&
                          hint.fromCol === colIdx &&
                          cardIdx === hint.cardIndex);
                      return (
                        <div
                          key={card.id}
                          className="absolute left-0 right-0 aspect-[2.5/3.5]"
                          style={{
                            top: `${cardIdx * (card.faceUp ? 26 : 14)}px`,
                            zIndex: cardIdx + 1,
                          }}
                        >
                          <PlayingCard
                            card={card}
                            selected={isSel}
                            highlighted={isHint}
                            highContrast={settings.highContrast}
                            compact
                            onClick={(e) => {
                              e.stopPropagation();
                              handleTableauCardClick(colIdx, cardIdx);
                            }}
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              handleTableauDoubleClick(colIdx, cardIdx);
                            }}
                          />
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Bottom controls bar */}
        <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-dark-outline-variant pt-4">
          <p className="text-xs text-dark-on-surface-variant">
            {t.games.solitaire.hintDesktop}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={state.history.length === 0}
              onClick={() => {
                setState((prev) => undoSolitaire(prev));
                setSelection(null);
                setHint(null);
                feedbackSound('tap');
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-dark-outline-variant bg-dark-surface-low px-4 py-2 text-xs font-semibold text-dark-on-surface transition-colors hover:bg-dark-surface-container disabled:opacity-40"
            >
              <Undo2 className="h-3.5 w-3.5" />
              <span>{t.gameHud.undo}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const h = findSolitaireHint(state);
                setHint(h);
                feedbackSound('tap');
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-dark-outline-variant bg-dark-surface-low px-4 py-2 text-xs font-semibold text-dark-on-surface transition-colors hover:bg-dark-surface-container"
            >
              <Lightbulb className="h-3.5 w-3.5" />
              <span>{t.gameHud.hint}</span>
            </button>
            <button
              type="button"
              disabled={!canAuto}
              onClick={() => setAutoRunning(true)}
              className="inline-flex items-center gap-1.5 rounded-full border border-dark-outline-variant bg-dark-surface-low px-4 py-2 text-xs font-semibold text-dark-on-surface transition-colors hover:bg-dark-surface-container disabled:opacity-40"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              <span>{t.games.solitaire.auto}</span>
            </button>
          </div>
        </div>
      </div>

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
          { label: t.gameHud.score, value: formatScore(state.score, settings.locale) },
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
