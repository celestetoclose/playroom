import { describe, expect, it } from 'vitest';
import { createRng } from '../../lib/prng';
import {
  evaluateDailyObjective,
  getDailyChallenge,
  getDailyNumber,
  getWeekCalendar,
} from '../../lib/daily';
import {
  compareDuelPerformances,
  computeLeaguePoints,
  getDivisionFromPoints,
  isBetterResult,
} from '../../lib/scoring';
import {
  canPieceFitAnywhere,
  canPlaceShape,
  createBlockudokuState,
  getClearPreviewCells,
  placeBlockudokuPiece,
} from '../blockudoku';
import {
  canAutoCompleteSolitaire,
  createSolitaireState,
  drawFromStock,
  moveTableauToFoundation,
  undoSolitaire,
} from '../solitaire';
import {
  create2048State,
  hasMoves2048,
  move2048,
  slideLineLeft,
  undo2048,
} from '../game2048';
import {
  countSolutions,
  createSudokuState,
  generateSudoku,
  getSudokuConflicts,
  isSudokuSolved,
  setSudokuCellValue,
} from '../sudoku';
import {
  createMemoryState,
  flipMemoryCard,
  resolveMemoryMismatch,
} from '../memory';
import { Chess } from 'chess.js';
import { chooseChessAiMove, getChessOutcome } from '../chessEngine';

describe('PRNG & Daily & Scoring', () => {
  it('produces identical sequences for the same seed', () => {
    const a = createRng('PLAYROOM-42');
    const b = createRng('PLAYROOM-42');
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });

  it('rotates daily challenges across all 5 games', () => {
    const games = new Set<string>();
    for (let day = 1; day <= 5; day++) {
      const spec = getDailyChallenge(`2026-01-0${day}`);
      games.add(spec.gameId);
    }
    expect(games.size).toBe(5);
    expect(getDailyNumber('2026-01-01')).toBe(1);
  });

  it('evaluates daily objectives and week calendar', () => {
    const spec = getDailyChallenge('2026-01-02');
    const pass = evaluateDailyObjective(spec, {
      gameId: spec.gameId,
      score: 10000,
      durationSec: 120,
      moves: 16,
      won: true,
    });
    expect(pass).toBe(true);
    const cal = getWeekCalendar(['2026-12-26'], '2026-12-26');
    expect(cal).toHaveLength(7);
    expect(cal.some((d) => d.isToday && d.completed)).toBe(true);
  });

  it('computes league points, divisions, and duel outcomes', () => {
    expect(getDivisionFromPoints(0)).toBe('bronze');
    expect(getDivisionFromPoints(500)).toBe('silver');
    expect(getDivisionFromPoints(1500)).toBe('gold');
    expect(getDivisionFromPoints(3000)).toBe('platinum');
    expect(getDivisionFromPoints(5000)).toBe('diamond');

    const pts = computeLeaguePoints(
      { gameId: '2048', score: 4096, durationSec: 180, moves: 200, won: false },
      true,
    );
    expect(pts).toBeGreaterThan(250);

    expect(
      isBetterResult(
        'memory',
        { score: 0, durationSec: 40, moves: 18, won: true },
        {
          gameId: 'memory',
          mode: '4',
          bestScore: null,
          bestDurationSec: 50,
          bestMoves: 20,
          gamesPlayed: 1,
          gamesWon: 1,
          updatedAt: '',
        },
      ),
    ).toBe(true);

    expect(
      compareDuelPerformances(
        'sudoku',
        { score: 0, durationSec: 200, moves: 40, won: true },
        { score: 0, durationSec: 300, moves: 40, won: true },
      ),
    ).toBe('win');
  });
});

describe('Blockudoku engine', () => {
  it('is deterministic per seed', () => {
    const a = createBlockudokuState('SEED-BK');
    const b = createBlockudokuState('SEED-BK');
    expect(a.tray).toEqual(b.tray);
  });

  it('clears row, column, and 3x3 box simultaneously before emptying cells', () => {
    const state = createBlockudokuState('CLEAR-TEST');
    // Fill row 0 except (0,0), col 0 except (0,0), and 3x3 top-left box except (0,0)
    for (let c = 1; c < 9; c++) state.board[0][c] = 1;
    for (let r = 1; r < 9; r++) state.board[r][0] = 1;
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        if (r !== 0 || c !== 0) state.board[r][c] = 1;
      }
    }
    // Single 1x1 block in tray slot 0
    state.tray[0] = { shape: [[1]], used: false };
    expect(canPlaceShape(state.board, [[1]], 0, 0)).toBe(true);

    const res = placeBlockudokuPiece(state, 0, 0, 0);
    expect(res.placed).toBe(true);
    expect(res.clearedZones).toBe(3); // 1 row + 1 col + 1 box
    expect(res.state.combo).toBe(2);
    // Entire row 0, col 0, and 3x3 box must be cleared
    expect(res.state.board[0].every((v) => v === 0)).toBe(true);
    expect(res.state.board.every((row) => row[0] === 0)).toBe(true);
    expect(res.state.board[2][2]).toBe(0);
  });

  it('previews cells that will clear and checks piece fit accurately', () => {
    const state = createBlockudokuState('PREVIEW-TEST');
    for (let c = 1; c < 9; c++) state.board[0][c] = 1;
    const preview = getClearPreviewCells(state.board, [[1]], 0, 0);
    expect(preview.size).toBe(9);
    expect(preview.has('0,0')).toBe(true);
    expect(preview.has('0,8')).toBe(true);

    // Invalid placement returns empty preview
    const invalidPreview = getClearPreviewCells(state.board, [[1]], 0, 1);
    expect(invalidPreview.size).toBe(0);

    // Fill entire board except (0,0) -> 1x1 fits, 2x1 does not
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        state.board[r][c] = r === 0 && c === 0 ? 0 : 1;
      }
    }
    expect(canPieceFitAnywhere(state.board, [[1]])).toBe(true);
    expect(canPieceFitAnywhere(state.board, [[1, 1]])).toBe(false);
  });
});

describe('Solitaire engine', () => {
  it('deals 28 cards to tableau and 24 to stock deterministically', () => {
    const a = createSolitaireState('SOL-1', 'draw1');
    const b = createSolitaireState('SOL-1', 'draw1');
    expect(a.stock).toHaveLength(24);
    expect(a.tableau.reduce((acc, col) => acc + col.length, 0)).toBe(28);
    expect(a.tableau.map((c) => c[c.length - 1].id)).toEqual(
      b.tableau.map((c) => c[c.length - 1].id),
    );
  });

  it('draws, recycles in order, and supports undo', () => {
    let state = createSolitaireState('SOL-2', 'draw1');
    const initialStockOrder = state.stock.map((c) => c.id);
    for (let i = 0; i < 24; i++) {
      state = drawFromStock(state);
    }
    expect(state.stock).toHaveLength(0);
    expect(state.waste).toHaveLength(24);
    // Recycle
    state = drawFromStock(state);
    expect(state.stock).toHaveLength(24);
    expect(state.stock.map((c) => c.id)).toEqual(initialStockOrder);
    // Undo recycle
    state = undoSolitaire(state);
    expect(state.waste).toHaveLength(24);
  });

  it('detects auto-complete and moves Aces to foundation', () => {
    const state = createSolitaireState('SOL-3', 'draw1');
    state.stock = [];
    state.waste = [];
    state.tableau = [
      [{ id: '♠-1', suit: '♠', rank: 1, faceUp: true }],
      [],
      [],
      [],
      [],
      [],
      [],
    ];
    expect(canAutoCompleteSolitaire(state)).toBe(true);
    const res = moveTableauToFoundation(state, 0);
    expect(res.moved).toBe(true);
    expect(res.state.foundations[0]).toHaveLength(1);
  });
});

describe('2048 engine', () => {
  it('merges each tile at most once per move', () => {
    expect(slideLineLeft([2, 2, 4, 0]).line).toEqual([4, 4, 0, 0]);
    expect(slideLineLeft([2, 2, 2, 2]).line).toEqual([4, 4, 0, 0]);
    expect(slideLineLeft([4, 0, 4, 4]).line).toEqual([8, 4, 0, 0]);
  });

  it('supports seeded initialization, movement, undo, and game over detection', () => {
    const a = create2048State('G2-SEED');
    const b = create2048State('G2-SEED');
    expect(a.grid).toEqual(b.grid);

    const moved = move2048(a, 'left');
    if (moved.moved) {
      const undone = undo2048(moved.state);
      expect(undone.grid).toEqual(a.grid);
    }

    const stuck = [
      [2, 4, 2, 4],
      [4, 2, 4, 2],
      [2, 4, 2, 4],
      [4, 2, 4, 2],
    ];
    expect(hasMoves2048(stuck)).toBe(false);
  });
});

describe('Sudoku engine', () => {
  it('generates reproducible unique-solution grids for easy, medium, and hard under 150ms each', () => {
    for (const diff of ['easy', 'medium', 'hard'] as const) {
      const start = performance.now();
      const first = generateSudoku(`SD-${diff}`, diff);
      const elapsed = performance.now() - start;
      const second = generateSudoku(`SD-${diff}`, diff);

      expect(first.puzzle).toEqual(second.puzzle);
      expect(first.solution).toEqual(second.solution);
      expect(countSolutions(first.puzzle, 2)).toBe(1);
      expect(elapsed).toBeLessThan(150);
    }
  });

  it('detects conflicts and win condition accurately', () => {
    let state = createSudokuState('SD-SOLVE', 'easy');
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        if (state.puzzle[r][c] === 0) {
          state = setSudokuCellValue(state, r, c, state.solution[r][c]);
        }
      }
    }
    expect(getSudokuConflicts(state.board).size).toBe(0);
    expect(isSudokuSolved(state.board, state.solution)).toBe(true);
    expect(state.solved).toBe(true);
  });
});

describe('Memory engine', () => {
  it('creates exact 4x4 and 6x6 seeded boards and plays to completion', () => {
    const m4a = createMemoryState('MM-1', '4');
    const m4b = createMemoryState('MM-1', '4');
    expect(m4a.cards).toHaveLength(16);
    expect(m4a.cards).toEqual(m4b.cards);
    expect(createMemoryState('MM-2', '6').cards).toHaveLength(36);

    // Find all matching pairs by symbol
    let state = m4a;
    const bySymbol = new Map<string, number[]>();
    state.cards.forEach((card, idx) => {
      const list = bySymbol.get(card.symbol) ?? [];
      list.push(idx);
      bySymbol.set(card.symbol, list);
    });
    for (const [i, j] of bySymbol.values()) {
      state = flipMemoryCard(state, i).state;
      state = flipMemoryCard(state, j).state;
    }
    expect(state.won).toBe(true);
    expect(state.moves).toBe(8);
  });

  it('handles mismatches cleanly', () => {
    const state = createMemoryState('MM-MIS', '4');
    const firstIdx = 0;
    const diffIdx = state.cards.findIndex(
      (c) => c.symbol !== state.cards[firstIdx].symbol,
    );
    const s1 = flipMemoryCard(state, firstIdx);
    expect(s1.outcome).toBe('first');
    const s2 = flipMemoryCard(s1.state, diffIdx);
    expect(s2.outcome).toBe('mismatch');
    expect(s2.state.flipped).toHaveLength(2);
    const s3 = resolveMemoryMismatch(s2.state);
    expect(s3.flipped).toHaveLength(0);
  });
});

describe('Chess engine & AI', () => {
  it('picks a legal AI move and detects checkmate', () => {
    const startFen = new Chess().fen();
    const move = chooseChessAiMove(startFen, 2);
    expect(move).not.toBeNull();

    // Fool's mate position
    const mate = new Chess();
    mate.move('f3');
    mate.move('e5');
    mate.move('g4');
    mate.move('Qh4');
    const out = getChessOutcome(mate);
    expect(out.finished).toBe(true);
    expect(out.winner).toBe('b');
    expect(out.reason).toBe('checkmate');
  });
});
