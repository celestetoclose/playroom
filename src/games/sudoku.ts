import { createRng, shuffleDeterministic, type RngFn } from '../lib/prng';
import type { SudokuDifficulty } from '../types/playroom';

export type SudokuBoard = number[][];

export interface SudokuState {
  seed: string;
  difficulty: SudokuDifficulty;
  puzzle: SudokuBoard;
  solution: SudokuBoard;
  board: SudokuBoard;
  notes: Record<string, number[]>; // "r,c" -> sorted digits
  moves: number;
  hintsUsed: number;
  solved: boolean;
}

const TARGET_CLUES: Record<SudokuDifficulty, number> = {
  easy: 40,
  medium: 32,
  hard: 26,
};

function cloneBoard(board: SudokuBoard): SudokuBoard {
  return board.map((r) => r.slice());
}

function getCandidatesMask(board: SudokuBoard, row: number, col: number): number {
  let used = 0;
  for (let i = 0; i < 9; i++) {
    const rv = board[row][i];
    if (rv) used |= 1 << rv;
    const cv = board[i][col];
    if (cv) used |= 1 << cv;
  }
  const br = Math.floor(row / 3) * 3;
  const bc = Math.floor(col / 3) * 3;
  for (let r = br; r < br + 3; r++) {
    for (let c = bc; c < bc + 3; c++) {
      const bv = board[r][c];
      if (bv) used |= 1 << bv;
    }
  }
  return (~used) & 0x3fe; // bits 1..9
}

function maskToDigits(mask: number): number[] {
  const digits: number[] = [];
  for (let d = 1; d <= 9; d++) {
    if (mask & (1 << d)) digits.push(d);
  }
  return digits;
}

function popCount9(mask: number): number {
  let count = 0;
  for (let d = 1; d <= 9; d++) {
    if (mask & (1 << d)) count++;
  }
  return count;
}

function findMrvCell(
  board: SudokuBoard,
): { row: number; col: number; mask: number } | null {
  let bestRow = -1;
  let bestCol = -1;
  let bestMask = 0;
  let bestCount = 10;

  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      if (board[r][c] !== 0) continue;
      const mask = getCandidatesMask(board, r, c);
      const count = popCount9(mask);
      if (count === 0) {
        return { row: r, col: c, mask: 0 };
      }
      if (count < bestCount) {
        bestCount = count;
        bestRow = r;
        bestCol = c;
        bestMask = mask;
        if (count === 1) {
          return { row: bestRow, col: bestCol, mask: bestMask };
        }
      }
    }
  }

  if (bestRow === -1) return null;
  return { row: bestRow, col: bestCol, mask: bestMask };
}

export function countSolutions(board: SudokuBoard, limit = 2): number {
  const work = cloneBoard(board);
  let count = 0;

  function solve(): void {
    if (count >= limit) return;
    const cell = findMrvCell(work);
    if (!cell) {
      count++;
      return;
    }
    if (cell.mask === 0) return;

    for (let d = 1; d <= 9; d++) {
      if (!(cell.mask & (1 << d))) continue;
      work[cell.row][cell.col] = d;
      solve();
      if (count >= limit) {
        work[cell.row][cell.col] = 0;
        return;
      }
    }
    work[cell.row][cell.col] = 0;
  }

  solve();
  return count;
}

export function generateSolvedBoard(rng: RngFn): SudokuBoard {
  const board: SudokuBoard = Array.from({ length: 9 }, () => Array<number>(9).fill(0));
  const baseDigits = [1, 2, 3, 4, 5, 6, 7, 8, 9];

  // Fill diagonal 3x3 boxes independently to speed up generation dramatically
  for (let box = 0; box < 3; box++) {
    const shuffled = shuffleDeterministic(baseDigits, rng);
    let idx = 0;
    for (let r = box * 3; r < box * 3 + 3; r++) {
      for (let c = box * 3; c < box * 3 + 3; c++) {
        board[r][c] = shuffled[idx++];
      }
    }
  }

  function fill(): boolean {
    const cell = findMrvCell(board);
    if (!cell) return true;
    if (cell.mask === 0) return false;
    const candidates = shuffleDeterministic(maskToDigits(cell.mask), rng);
    for (const d of candidates) {
      board[cell.row][cell.col] = d;
      if (fill()) return true;
    }
    board[cell.row][cell.col] = 0;
    return false;
  }

  fill();
  return board;
}

export function generateSudoku(
  seed: string,
  difficulty: SudokuDifficulty = 'medium',
): { puzzle: SudokuBoard; solution: SudokuBoard } {
  const rng = createRng(`${seed}:sudoku:${difficulty}`);
  const solution = generateSolvedBoard(rng);
  const puzzle = cloneBoard(solution);
  const targetClues = TARGET_CLUES[difficulty];

  const coords: [number, number][] = [];
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) coords.push([r, c]);
  }
  const order = shuffleDeterministic(coords, rng);
  let clues = 81;

  for (const [r, c] of order) {
    if (clues <= targetClues) break;
    const saved = puzzle[r][c];
    puzzle[r][c] = 0;
    if (countSolutions(puzzle, 2) !== 1) {
      puzzle[r][c] = saved;
    } else {
      clues--;
    }
  }

  return { puzzle, solution };
}

export function createSudokuState(
  seed: string,
  difficulty: SudokuDifficulty = 'medium',
): SudokuState {
  const { puzzle, solution } = generateSudoku(seed, difficulty);
  return {
    seed,
    difficulty,
    puzzle,
    solution,
    board: cloneBoard(puzzle),
    notes: {},
    moves: 0,
    hintsUsed: 0,
    solved: false,
  };
}

export function getSudokuConflicts(board: SudokuBoard): Set<string> {
  const conflicts = new Set<string>();

  for (let r = 0; r < 9; r++) {
    const seen = new Map<number, number[]>();
    for (let c = 0; c < 9; c++) {
      const v = board[r][c];
      if (!v) continue;
      const list = seen.get(v) ?? [];
      list.push(c);
      seen.set(v, list);
    }
    for (const cols of seen.values()) {
      if (cols.length > 1) {
        for (const c of cols) conflicts.add(`${r},${c}`);
      }
    }
  }

  for (let c = 0; c < 9; c++) {
    const seen = new Map<number, number[]>();
    for (let r = 0; r < 9; r++) {
      const v = board[r][c];
      if (!v) continue;
      const list = seen.get(v) ?? [];
      list.push(r);
      seen.set(v, list);
    }
    for (const rows of seen.values()) {
      if (rows.length > 1) {
        for (const r of rows) conflicts.add(`${r},${c}`);
      }
    }
  }

  for (let br = 0; br < 3; br++) {
    for (let bc = 0; bc < 3; bc++) {
      const seen = new Map<number, [number, number][]>();
      for (let r = br * 3; r < br * 3 + 3; r++) {
        for (let c = bc * 3; c < bc * 3 + 3; c++) {
          const v = board[r][c];
          if (!v) continue;
          const list = seen.get(v) ?? [];
          list.push([r, c]);
          seen.set(v, list);
        }
      }
      for (const cells of seen.values()) {
        if (cells.length > 1) {
          for (const [r, c] of cells) conflicts.add(`${r},${c}`);
        }
      }
    }
  }

  return conflicts;
}

export function isSudokuSolved(board: SudokuBoard, solution: SudokuBoard): boolean {
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      if (board[r][c] !== solution[r][c]) return false;
    }
  }
  return true;
}

function clearPeerNotes(
  notes: Record<string, number[]>,
  row: number,
  col: number,
  digit: number,
): Record<string, number[]> {
  const next: Record<string, number[]> = { ...notes };
  const br = Math.floor(row / 3) * 3;
  const bc = Math.floor(col / 3) * 3;
  delete next[`${row},${col}`];

  for (let i = 0; i < 9; i++) {
    const rk = `${row},${i}`;
    if (next[rk]) next[rk] = next[rk].filter((d) => d !== digit);
    const ck = `${i},${col}`;
    if (next[ck]) next[ck] = next[ck].filter((d) => d !== digit);
  }
  for (let r = br; r < br + 3; r++) {
    for (let c = bc; c < bc + 3; c++) {
      const bk = `${r},${c}`;
      if (next[bk]) next[bk] = next[bk].filter((d) => d !== digit);
    }
  }
  return next;
}

export function setSudokuCellValue(
  state: SudokuState,
  row: number,
  col: number,
  digit: number,
): SudokuState {
  if (state.solved || state.puzzle[row][col] !== 0) return state;
  const board = cloneBoard(state.board);
  board[row][col] = digit;
  const notes = digit > 0 ? clearPeerNotes(state.notes, row, col, digit) : { ...state.notes };
  const solved = isSudokuSolved(board, state.solution);
  return {
    ...state,
    board,
    notes,
    moves: state.moves + 1,
    solved,
  };
}

export function toggleSudokuNote(
  state: SudokuState,
  row: number,
  col: number,
  digit: number,
): SudokuState {
  if (state.solved || state.puzzle[row][col] !== 0 || state.board[row][col] !== 0) {
    return state;
  }
  const key = `${row},${col}`;
  const current = state.notes[key] ?? [];
  const nextList = current.includes(digit)
    ? current.filter((d) => d !== digit)
    : [...current, digit].sort((a, b) => a - b);
  return {
    ...state,
    notes: {
      ...state.notes,
      [key]: nextList,
    },
  };
}

export function clearSudokuCell(
  state: SudokuState,
  row: number,
  col: number,
): SudokuState {
  if (state.solved || state.puzzle[row][col] !== 0) return state;
  const board = cloneBoard(state.board);
  board[row][col] = 0;
  const notes = { ...state.notes };
  delete notes[`${row},${col}`];
  return {
    ...state,
    board,
    notes,
  };
}

export function applySudokuHint(
  state: SudokuState,
  preferredRow?: number,
  preferredCol?: number,
): { state: SudokuState; row: number; col: number } | null {
  if (state.solved) return null;
  let targetRow = -1;
  let targetCol = -1;

  if (
    preferredRow !== undefined &&
    preferredCol !== undefined &&
    state.puzzle[preferredRow][preferredCol] === 0 &&
    state.board[preferredRow][preferredCol] !== state.solution[preferredRow][preferredCol]
  ) {
    targetRow = preferredRow;
    targetCol = preferredCol;
  } else {
    for (let r = 0; r < 9 && targetRow === -1; r++) {
      for (let c = 0; c < 9; c++) {
        if (state.board[r][c] !== state.solution[r][c]) {
          targetRow = r;
          targetCol = c;
          break;
        }
      }
    }
  }

  if (targetRow === -1) return null;
  const digit = state.solution[targetRow][targetCol];
  const board = cloneBoard(state.board);
  board[targetRow][targetCol] = digit;
  const notes = clearPeerNotes(state.notes, targetRow, targetCol, digit);
  const solved = isSudokuSolved(board, state.solution);
  return {
    state: {
      ...state,
      board,
      notes,
      hintsUsed: state.hintsUsed + 1,
      moves: state.moves + 1,
      solved,
    },
    row: targetRow,
    col: targetCol,
  };
}
