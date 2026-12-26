import { createRng } from '../lib/prng';

export type Direction2048 = 'up' | 'down' | 'left' | 'right';

export interface History2048Entry {
  grid: number[][];
  score: number;
  moves: number;
}

export interface State2048 {
  seed: string;
  grid: number[][];
  score: number;
  moves: number;
  maxTile: number;
  spawnIndex: number;
  won2048: boolean;
  gameOver: boolean;
  history: History2048Entry[];
}

function cloneGrid(grid: number[][]): number[][] {
  return grid.map((row) => row.slice());
}

function getMaxTile(grid: number[][]): number {
  let max = 0;
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      if (grid[r][c] > max) max = grid[r][c];
    }
  }
  return max;
}

function spawnTile(
  grid: number[][],
  seed: string,
  spawnIndex: number,
): number[][] {
  const empty: [number, number][] = [];
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      if (grid[r][c] === 0) empty.push([r, c]);
    }
  }
  if (empty.length === 0) return grid;

  const rng = createRng(`${seed}:2048:${spawnIndex}`);
  const [r, c] = empty[Math.floor(rng() * empty.length)];
  const value = rng() < 0.9 ? 2 : 4;
  const next = cloneGrid(grid);
  next[r][c] = value;
  return next;
}

export function create2048State(seed: string): State2048 {
  let grid = Array.from({ length: 4 }, () => Array<number>(4).fill(0));
  grid = spawnTile(grid, seed, 0);
  grid = spawnTile(grid, seed, 1);
  return {
    seed,
    grid,
    score: 0,
    moves: 0,
    maxTile: getMaxTile(grid),
    spawnIndex: 2,
    won2048: false,
    gameOver: false,
    history: [],
  };
}

/**
 * Slides a 4-cell line toward index 0 with at most one merge per tile per move.
 * E.g. [2, 2, 4, 0] -> [4, 4, 0, 0]; [2, 2, 2, 2] -> [4, 4, 0, 0].
 */
export function slideLineLeft(line: number[]): {
  line: number[];
  gained: number;
  merged: boolean;
} {
  const nonZero = line.filter((v) => v !== 0);
  const out: number[] = [];
  let gained = 0;
  let merged = false;
  let i = 0;

  while (i < nonZero.length) {
    if (i + 1 < nonZero.length && nonZero[i] === nonZero[i + 1]) {
      const value = nonZero[i] * 2;
      out.push(value);
      gained += value;
      merged = true;
      i += 2;
    } else {
      out.push(nonZero[i]);
      i += 1;
    }
  }
  while (out.length < 4) out.push(0);
  return { line: out, gained, merged };
}

export function hasMoves2048(grid: number[][]): boolean {
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const v = grid[r][c];
      if (v === 0) return true;
      if (c + 1 < 4 && grid[r][c + 1] === v) return true;
      if (r + 1 < 4 && grid[r + 1][c] === v) return true;
    }
  }
  return false;
}

export function move2048(
  state: State2048,
  dir: Direction2048,
): { state: State2048; moved: boolean; merged: boolean } {
  if (state.gameOver) return { state, moved: false, merged: false };

  const next = cloneGrid(state.grid);
  let moved = false;
  let mergedAny = false;
  let scoreGain = 0;

  for (let i = 0; i < 4; i++) {
    const raw: number[] = [];
    for (let j = 0; j < 4; j++) {
      if (dir === 'left') raw.push(state.grid[i][j]);
      else if (dir === 'right') raw.push(state.grid[i][3 - j]);
      else if (dir === 'up') raw.push(state.grid[j][i]);
      else raw.push(state.grid[3 - j][i]);
    }

    const res = slideLineLeft(raw);
    scoreGain += res.gained;
    if (res.merged) mergedAny = true;

    for (let j = 0; j < 4; j++) {
      if (res.line[j] !== raw[j]) moved = true;
      if (dir === 'left') next[i][j] = res.line[j];
      else if (dir === 'right') next[i][3 - j] = res.line[j];
      else if (dir === 'up') next[j][i] = res.line[j];
      else next[3 - j][i] = res.line[j];
    }
  }

  if (!moved) return { state, moved: false, merged: false };

  const history = [
    ...state.history,
    { grid: cloneGrid(state.grid), score: state.score, moves: state.moves },
  ].slice(-10);

  const withSpawn = spawnTile(next, state.seed, state.spawnIndex);
  const maxTile = getMaxTile(withSpawn);

  return {
    state: {
      seed: state.seed,
      grid: withSpawn,
      score: state.score + scoreGain,
      moves: state.moves + 1,
      maxTile,
      spawnIndex: state.spawnIndex + 1,
      won2048: state.won2048 || maxTile >= 2048,
      gameOver: !hasMoves2048(withSpawn),
      history,
    },
    moved: true,
    merged: mergedAny,
  };
}

export function undo2048(state: State2048): State2048 {
  if (state.history.length === 0) return state;
  const last = state.history[state.history.length - 1];
  return {
    ...state,
    grid: cloneGrid(last.grid),
    score: last.score,
    moves: last.moves,
    maxTile: getMaxTile(last.grid),
    gameOver: false,
    history: state.history.slice(0, -1),
  };
}
