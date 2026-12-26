import { Delete, Lightbulb, PencilLine } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { GameOverModal, PauseModal } from '../../components/GameModals';
import { GameShell } from '../../components/GameShell';
import { usePlayroom } from '../../context/PlayroomContext';
import {
  applySudokuHint,
  clearSudokuCell,
  createSudokuState,
  getSudokuConflicts,
  setSudokuCellValue,
  toggleSudokuNote,
  type SudokuState,
} from '../../games/sudoku';
import { getDailyChallenge, getUtcDateKey } from '../../lib/daily';
import { formatDailyGoalText, formatGameModeLabel } from '../../lib/i18n';
import { generateRandomSeed } from '../../lib/prng';
import { compareDuelPerformances, formatDuration } from '../../lib/scoring';
import {
  clearGameSnapshot,
  loadGameSnapshot,
  saveGameSnapshot,
} from '../../lib/storage';
import type { DuelRecord, SudokuDifficulty } from '../../types/playroom';

export function SudokuPage() {
  const [params] = useSearchParams();
  const isDaily = params.get('daily') === '1';
  const duelCode = params.get('duel');
  const seedParam = params.get('seed');
  const rawMode = params.get('mode');
  const modeParam: SudokuDifficulty =
    rawMode === 'easy' || rawMode === 'hard' ? rawMode : 'medium';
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

  const [state, setState] = useState<SudokuState>(() => {
    if (shouldResume) {
      const saved = loadGameSnapshot<SudokuState>('sudoku');
      if (saved?.state && !saved.state.solved) return saved.state;
    }
    const seed = isDaily
      ? dailySpec.seed
      : seedParam || generateRandomSeed('SD');
    const diff: SudokuDifficulty = isDaily ? 'medium' : modeParam;
    return createSudokuState(seed, diff);
  });

  const [elapsedSec, setElapsedSec] = useState(() => {
    if (shouldResume) {
      const saved = loadGameSnapshot<SudokuState>('sudoku');
      if (saved?.state && !saved.state.solved) return saved.elapsedSec || 0;
    }
    return 0;
  });

  const [selected, setSelected] = useState<[number, number] | null>([0, 2]);
  const [notesMode, setNotesMode] = useState(false);
  const [paused, setPaused] = useState(false);
  const [outcome, setOutcome] = useState<{
    isNewBest: boolean;
    dailyValidated: boolean;
    leaguePoints: number;
    duelOutcome: 'win' | 'loss' | 'draw' | 'saved' | null;
  } | null>(null);
  const submittedRef = useRef(false);

  const conflicts = useMemo(() => getSudokuConflicts(state.board), [state.board]);

  const bestTime = useMemo(() => {
    const b = bests.find((x) => x.gameId === 'sudoku' && x.mode === state.difficulty);
    return b?.bestDurationSec ?? null;
  }, [bests, state.difficulty]);

  useEffect(() => {
    if (duelCode) {
      getDuel(duelCode).then((d) => setDuelInfo(d));
    }
  }, [duelCode, getDuel]);

  useEffect(() => {
    if (paused || state.solved) return;
    const id = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [paused, state.solved]);

  useEffect(() => {
    if (isDaily || duelCode) return;
    if (state.solved) clearGameSnapshot('sudoku');
    else if (state.moves > 0) {
      saveGameSnapshot('sudoku', state.difficulty, state, elapsedSec, state.seed);
    }
  }, [state, elapsedSec, isDaily, duelCode]);

  const handleDigit = useCallback(
    (digit: number) => {
      if (!selected || state.solved || paused) return;
      const [r, c] = selected;
      if (state.puzzle[r][c] !== 0) return;
      if (notesMode) {
        setState((prev) => toggleSudokuNote(prev, r, c, digit));
        feedbackSound('tap');
      } else {
        const next = setSudokuCellValue(state, r, c, digit);
        setState(next);
        const nextConflicts = getSudokuConflicts(next.board);
        if (nextConflicts.has(`${r},${c}`)) {
          feedbackSound('error');
          feedbackHaptic('error');
        } else {
          feedbackSound('place');
          feedbackHaptic('light');
        }
      }
    },
    [selected, state, paused, notesMode, feedbackSound, feedbackHaptic],
  );

  const handleClear = useCallback(() => {
    if (!selected || state.solved || paused) return;
    const [r, c] = selected;
    setState((prev) => clearSudokuCell(prev, r, c));
    feedbackSound('tap');
  }, [selected, state.solved, paused, feedbackSound]);

  // Keyboard support
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !state.solved) {
        setPaused((p) => !p);
        return;
      }
      if (paused || state.solved) return;
      if (e.key >= '1' && e.key <= '9') {
        handleDigit(Number(e.key));
      } else if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') {
        handleClear();
      } else if (e.key.toLowerCase() === 'n') {
        setNotesMode((m) => !m);
      } else if (selected) {
        const [r, c] = selected;
        if (e.key === 'ArrowUp') setSelected([Math.max(0, r - 1), c]);
        else if (e.key === 'ArrowDown') setSelected([Math.min(8, r + 1), c]);
        else if (e.key === 'ArrowLeft') setSelected([r, Math.max(0, c - 1)]);
        else if (e.key === 'ArrowRight') setSelected([r, Math.min(8, c + 1)]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleDigit, handleClear, paused, state.solved, selected]);

  // Solved submission
  useEffect(() => {
    if (!state.solved || submittedRef.current) return;
    submittedRef.current = true;
    clearGameSnapshot('sudoku');
    feedbackSound('win');
    feedbackHaptic('success');

    completeGameSession({
      gameId: 'sudoku',
      mode: state.difficulty,
      seed: state.seed,
      score: Math.max(100, 1000 - elapsedSec - state.hintsUsed * 40),
      durationSec: Math.max(1, elapsedSec),
      moves: state.moves,
      won: true,
      isDaily,
      dailyDate: isDaily ? dailySpec.dateKey : undefined,
      duelCode: duelCode || undefined,
      metadata: { hintsUsed: state.hintsUsed },
    }).then((res) => {
      let duelOutcome: 'win' | 'loss' | 'draw' | 'saved' | null = null;
      if (duelCode) {
        const d = res.duel || duelInfo;
        if (d && d.creatorDurationSec !== null && d.challengerDurationSec !== null) {
          duelOutcome = compareDuelPerformances(
            'sudoku',
            { score: 0, durationSec: elapsedSec, moves: state.moves, won: true },
            {
              score: 0,
              durationSec: d.creatorDurationSec,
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

  function handleRestart(nextDiff?: SudokuDifficulty) {
    clearGameSnapshot('sudoku');
    submittedRef.current = false;
    setOutcome(null);
    setPaused(false);
    setElapsedSec(0);
    setNotesMode(false);
    const seed = isDaily
      ? dailySpec.seed
      : duelCode && seedParam
        ? seedParam
        : generateRandomSeed('SD');
    setState(createSudokuState(seed, nextDiff ?? state.difficulty));
  }

  const selectedValue =
    selected && state.board[selected[0]][selected[1]]
      ? state.board[selected[0]][selected[1]]
      : 0;

  const duelTargetLabel =
    duelInfo && duelInfo.creatorDurationSec !== null
      ? formatDuration(duelInfo.creatorDurationSec)
      : null;

  return (
    <GameShell
      gameId="sudoku"
      onPause={() => setPaused(true)}
      isDaily={isDaily}
      dailyGoalText={isDaily ? formatDailyGoalText(dailySpec, settings.locale, t) : undefined}
      duelCode={duelCode}
      duelTargetLabel={duelTargetLabel}
    >
      <div className="flex flex-1 flex-col items-center justify-center gap-6 lg:grid lg:grid-cols-12 lg:items-center lg:gap-10">
        {/* Mobile header metrics */}
        <div className="flex w-full max-w-[440px] items-center justify-between rounded-2xl border border-dark-outline-variant bg-dark-surface-low px-5 py-3 lg:hidden">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-wider text-dark-on-surface-variant">
              {t.games.sudoku.difficulty}
            </p>
            <p className="text-sm font-semibold">
              {formatGameModeLabel('sudoku', state.difficulty, t)}
            </p>
          </div>
          <div className="text-right">
            <p className="font-mono text-[10px] uppercase tracking-wider text-dark-on-surface-variant">
              {t.gameHud.time}
            </p>
            <p className="font-mono text-xl font-medium tabular-nums">
              {formatDuration(elapsedSec)}
            </p>
          </div>
        </div>

        {/* 9x9 Sudoku Grid */}
        <div className="flex w-full justify-center lg:col-span-7">
          <div className="grid aspect-square w-full max-w-[468px] grid-cols-9 overflow-hidden rounded-2xl border-2 border-dark-primary bg-dark-surface-low select-none">
            {Array.from({ length: 81 }).map((_, idx) => {
              const r = Math.floor(idx / 9);
              const c = idx % 9;
              const val = state.board[r][c];
              const isGiven = state.puzzle[r][c] !== 0;
              const isSelected = selected && selected[0] === r && selected[1] === c;
              const inSameLine =
                selected && (selected[0] === r || selected[1] === c);
              const inSameBox =
                selected &&
                Math.floor(selected[0] / 3) === Math.floor(r / 3) &&
                Math.floor(selected[1] / 3) === Math.floor(c / 3);
              const isSameDigit = val > 0 && selectedValue === val;
              const hasConflict = conflicts.has(`${r},${c}`);
              const notes = state.notes[`${r},${c}`] ?? [];

              const borderRight =
                c === 2 || c === 5
                  ? 'border-r-2 border-r-dark-primary'
                  : c < 8
                    ? 'border-r border-r-dark-outline-variant'
                    : '';
              const borderBottom =
                r === 2 || r === 5
                  ? 'border-b-2 border-b-dark-primary'
                  : r < 8
                    ? 'border-b border-b-dark-outline-variant'
                    : '';

              let bg = 'bg-dark-surface';
              if (isSelected) bg = 'bg-dark-surface-highest';
              else if (hasConflict) bg = 'bg-dark-error/20';
              else if (isSameDigit) bg = 'bg-dark-tertiary/20';
              else if (inSameLine || inSameBox) bg = 'bg-dark-surface-container';

              const textCls = hasConflict
                ? 'text-dark-error'
                : isGiven
                  ? 'text-dark-primary font-semibold'
                  : 'text-dark-tertiary font-medium';

              return (
                <button
                  key={`${r}-${c}`}
                  type="button"
                  onClick={() => setSelected([r, c])}
                  className={`relative flex aspect-square items-center justify-center font-mono text-lg tabular-nums transition-colors sm:text-xl ${borderRight} ${borderBottom} ${bg} ${textCls}`}
                >
                  {val > 0 ? (
                    <span>{val}</span>
                  ) : notes.length > 0 ? (
                    <span className="grid h-full w-full grid-cols-3 grid-rows-3 p-0.5 text-[8px] leading-none text-dark-on-surface-variant sm:text-[9px]">
                      {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => (
                        <span key={d} className="flex items-center justify-center">
                          {notes.includes(d) ? d : ''}
                        </span>
                      ))}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right controls */}
        <aside className="flex w-full max-w-[440px] flex-col gap-4 lg:col-span-5 lg:max-w-none">
          <div className="hidden items-center justify-between rounded-2xl border border-dark-outline-variant bg-dark-surface-low p-5 lg:flex">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-wider text-dark-on-surface-variant">
                {t.games.sudoku.difficulty}
              </p>
              <p className="mt-1 text-lg font-semibold text-dark-on-surface">
                {formatGameModeLabel('sudoku', state.difficulty, t)}
              </p>
            </div>
            <div className="text-right">
              <p className="font-mono text-[10px] uppercase tracking-wider text-dark-on-surface-variant">
                {t.gameHud.time}
              </p>
              <p className="mt-1 font-mono text-2xl font-medium tabular-nums">
                {formatDuration(elapsedSec)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setNotesMode((m) => !m);
                feedbackSound('tap');
              }}
              className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-full py-2.5 text-xs font-semibold transition-colors ${
                notesMode
                  ? 'bg-dark-primary text-dark-on-primary'
                  : 'border border-dark-outline-variant bg-dark-surface-low text-dark-on-surface hover:bg-dark-surface-container'
              }`}
            >
              <PencilLine className="h-3.5 w-3.5" />
              <span>{notesMode ? t.games.sudoku.notesOn : t.games.sudoku.notesOff}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const res = applySudokuHint(state, selected?.[0], selected?.[1]);
                if (res) {
                  setState(res.state);
                  setSelected([res.row, res.col]);
                  feedbackSound('match');
                }
              }}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full border border-dark-outline-variant bg-dark-surface-low py-2.5 text-xs font-semibold text-dark-on-surface transition-colors hover:bg-dark-surface-container"
            >
              <Lightbulb className="h-3.5 w-3.5" />
              <span>{t.gameHud.hint}</span>
            </button>
            <button
              type="button"
              onClick={handleClear}
              aria-label="Clear"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-dark-outline-variant bg-dark-surface-low text-dark-on-surface transition-colors hover:bg-dark-surface-container"
            >
              <Delete className="h-4 w-4" />
            </button>
          </div>

          {/* 3x3 Number pad */}
          <div className="grid grid-cols-3 gap-2.5">
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((digit) => (
              <button
                key={digit}
                type="button"
                onClick={() => handleDigit(digit)}
                className="flex h-12 items-center justify-center rounded-xl border border-dark-outline-variant bg-dark-surface-low font-mono text-lg font-medium tabular-nums text-dark-on-surface transition-colors hover:bg-dark-surface-container active:bg-dark-primary active:text-dark-on-primary sm:h-14"
              >
                {digit}
              </button>
            ))}
          </div>

          <p className="hidden text-xs leading-relaxed text-dark-on-surface-variant lg:block">
            {t.games.sudoku.hintDesktop}
          </p>
        </aside>
      </div>

      <PauseModal
        open={paused}
        gameId="sudoku"
        summary={formatDuration(elapsedSec)}
        onResume={() => setPaused(false)}
        onRestart={() => handleRestart()}
      />
      <GameOverModal
        open={state.solved}
        gameId="sudoku"
        mode={state.difficulty}
        seed={state.seed}
        title={t.games.sudoku.solved}
        primaryLabel={t.gameHud.time}
        primaryValue={formatDuration(elapsedSec)}
        stats={[
          {
            label: t.gameHud.best,
            value: bestTime !== null ? formatDuration(bestTime) : formatDuration(elapsedSec),
          },
          { label: t.gameHud.hint, value: String(state.hintsUsed) },
        ]}
        score={Math.max(100, 1000 - elapsedSec - state.hintsUsed * 40)}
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
