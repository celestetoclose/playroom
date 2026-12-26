import { createRng, randomInt } from '../lib/prng';

export type BlockShape = number[][];

export const BLOCKUDOKU_SHAPES: BlockShape[] = [
  [[1]],
  [[1, 1]],
  [[1], [1]],
  [[1, 1, 1]],
  [[1], [1], [1]],
  [[1, 1, 1, 1]],
  [[1], [1], [1], [1]],
  [
    [1, 1],
    [1, 0],
  ],
  [
    [1, 1],
    [0, 1],
  ],
  [
    [1, 0],
    [1, 1],
  ],
  [
    [0, 1],
    [1, 1],
  ],
  [
    [1, 1],
    [1, 1],
  ],
  [
    [1, 1, 1],
    [0, 1, 0],
  ],
  [
    [1, 0, 0],
    [1, 0, 0],
    [1, 1, 1],
  ],
];

export interface BlockudokuTrayPiece {
  shape: BlockShape;
  used: boolean;
}

export interface BlockudokuState {
  seed: string;
  board: number[][];
  tray: BlockudokuTrayPiece[];
  trayIndex: number;
  score: number;
  combo: number;
  moves: number;
  linesCleared: number;
  gameOver: boolean;
  lastClearedCells: [number, number][];
}

function generateTray(seed: string, trayIndex: number): BlockudokuTrayPiece[] {
  const rng = createRng(`${seed}:tray:${trayIndex}`);
  const pieces: BlockudokuTrayPiece[] = [];
  for (let i = 0; i < 3; i++) {
    const shape = BLOCKUDOKU_SHAPES[randomInt(rng, BLOCKUDOKU_SHAPES.length)];
    pieces.push({ shape, used: false });
  }
  return pieces;
}

export function createBlockudokuState(seed: string): BlockudokuState {
  const board = Array.from({ length: 9 }, () => Array<number>(9).fill(0));
  return {
    seed,
    board,
    tray: generateTray(seed, 0),
    trayIndex: 0,
    score: 0,
    combo: 1,
    moves: 0,
    linesCleared: 0,
    gameOver: false,
    lastClearedCells: [],
  };
}

export function canPlaceShape(
  board: number[][],
  shape: BlockShape,
  row: number,
  col: number,
): boolean {
  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (!shape[r][c]) continue;
      const br = row + r;
      const bc = col + c;
      if (br < 0 || br >= 9 || bc < 0 || bc >= 9) return false;
      if (board[br][bc] !== 0) return false;
    }
  }
  return true;
}

export function canPieceFitAnywhere(
  board: number[][],
  shape: BlockShape,
): boolean {
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      if (canPlaceShape(board, shape, r, c)) {
        return true;
      }
    }
  }
  return false;
}

export function hasAnyValidMove(
  board: number[][],
  tray: BlockudokuTrayPiece[],
): boolean {
  for (const piece of tray) {
    if (piece.used) continue;
    if (canPieceFitAnywhere(board, piece.shape)) {
      return true;
    }
  }
  return false;
}

export function getClearPreviewCells(
  board: number[][],
  shape: BlockShape,
  row: number,
  col: number,
): Set<string> {
  const toClear = new Set<string>();
  if (!canPlaceShape(board, shape, row, col)) return toClear;

  const nextBoard = board.map((r) => r.slice());
  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (shape[r][c]) nextBoard[row + r][col + c] = 1;
    }
  }

  for (let r = 0; r < 9; r++) {
    if (nextBoard[r].every((v) => v === 1)) {
      for (let c = 0; c < 9; c++) toClear.add(`${r},${c}`);
    }
  }
  for (let c = 0; c < 9; c++) {
    let full = true;
    for (let r = 0; r < 9; r++) {
      if (nextBoard[r][c] !== 1) {
        full = false;
        break;
      }
    }
    if (full) {
      for (let r = 0; r < 9; r++) toClear.add(`${r},${c}`);
    }
  }
  for (let br = 0; br < 3; br++) {
    for (let bc = 0; bc < 3; bc++) {
      let full = true;
      for (let r = br * 3; r < br * 3 + 3; r++) {
        for (let c = bc * 3; c < bc * 3 + 3; c++) {
          if (nextBoard[r][c] !== 1) {
            full = false;
            break;
          }
        }
        if (!full) break;
      }
      if (full) {
        for (let r = br * 3; r < br * 3 + 3; r++) {
          for (let c = bc * 3; c < bc * 3 + 3; c++) {
            toClear.add(`${r},${c}`);
          }
        }
      }
    }
  }

  return toClear;
}

export function countShapeCells(shape: BlockShape): number {
  let count = 0;
  for (const row of shape) {
    for (const v of row) {
      if (v) count++;
    }
  }
  return count;
}

export interface BlockudokuPlaceResult {
  state: BlockudokuState;
  placed: boolean;
  clearedZones: number;
  pointsAdded: number;
}

export function placeBlockudokuPiece(
  state: BlockudokuState,
  trayIdx: number,
  row: number,
  col: number,
): BlockudokuPlaceResult {
  if (state.gameOver) {
    return { state, placed: false, clearedZones: 0, pointsAdded: 0 };
  }
  const piece = state.tray[trayIdx];
  if (!piece || piece.used || !canPlaceShape(state.board, piece.shape, row, col)) {
    return { state, placed: false, clearedZones: 0, pointsAdded: 0 };
  }

  const nextBoard = state.board.map((r) => r.slice());
  let placedCells = 0;
  for (let r = 0; r < piece.shape.length; r++) {
    for (let c = 0; c < piece.shape[r].length; c++) {
      if (piece.shape[r][c]) {
        nextBoard[row + r][col + c] = 1;
        placedCells++;
      }
    }
  }

  // Detect ALL full rows, columns, and 3x3 boxes simultaneously before clearing
  const fullRows: number[] = [];
  const fullCols: number[] = [];
  const fullBoxes: [number, number][] = [];

  for (let r = 0; r < 9; r++) {
    if (nextBoard[r].every((v) => v === 1)) fullRows.push(r);
  }
  for (let c = 0; c < 9; c++) {
    let full = true;
    for (let r = 0; r < 9; r++) {
      if (nextBoard[r][c] !== 1) {
        full = false;
        break;
      }
    }
    if (full) fullCols.push(c);
  }
  for (let br = 0; br < 3; br++) {
    for (let bc = 0; bc < 3; bc++) {
      let full = true;
      for (let r = br * 3; r < br * 3 + 3; r++) {
        for (let c = bc * 3; c < bc * 3 + 3; c++) {
          if (nextBoard[r][c] !== 1) {
            full = false;
            break;
          }
        }
        if (!full) break;
      }
      if (full) fullBoxes.push([br, bc]);
    }
  }

  const toClear = new Set<string>();
  for (const r of fullRows) {
    for (let c = 0; c < 9; c++) toClear.add(`${r},${c}`);
  }
  for (const c of fullCols) {
    for (let r = 0; r < 9; r++) toClear.add(`${r},${c}`);
  }
  for (const [br, bc] of fullBoxes) {
    for (let r = br * 3; r < br * 3 + 3; r++) {
      for (let c = bc * 3; c < bc * 3 + 3; c++) {
        toClear.add(`${r},${c}`);
      }
    }
  }

  const lastClearedCells: [number, number][] = [];
  for (const key of toClear) {
    const [r, c] = key.split(',').map(Number);
    nextBoard[r][c] = 0;
    lastClearedCells.push([r, c]);
  }

  const clearedZones = fullRows.length + fullCols.length + fullBoxes.length;
  let nextCombo = state.combo;
  let pointsAdded = placedCells;

  if (clearedZones > 0) {
    const multiBonus = clearedZones > 1 ? (clearedZones - 1) * 12 : 0;
    pointsAdded += clearedZones * 18 * nextCombo + multiBonus;
    nextCombo = Math.min(8, nextCombo + 1);
  } else {
    nextCombo = 1;
  }

  let nextTray = state.tray.map((p, idx) =>
    idx === trayIdx ? { ...p, used: true } : p,
  );
  let nextTrayIndex = state.trayIndex;
  if (nextTray.every((p) => p.used)) {
    nextTrayIndex += 1;
    nextTray = generateTray(state.seed, nextTrayIndex);
  }

  const gameOver = !hasAnyValidMove(nextBoard, nextTray);

  return {
    state: {
      seed: state.seed,
      board: nextBoard,
      tray: nextTray,
      trayIndex: nextTrayIndex,
      score: state.score + pointsAdded,
      combo: nextCombo,
      moves: state.moves + 1,
      linesCleared: state.linesCleared + clearedZones,
      gameOver,
      lastClearedCells,
    },
    placed: true,
    clearedZones,
    pointsAdded,
  };
}
