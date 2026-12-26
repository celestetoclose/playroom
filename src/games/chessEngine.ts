import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js';

export type { Color as ChessColor, PieceSymbol as ChessPieceSymbol, Square as ChessSquare };

export interface ChessOutcome {
  finished: boolean;
  winner: 'w' | 'b' | 'draw' | null;
  reason: 'checkmate' | 'stalemate' | 'repetition' | 'insufficient' | 'draw' | null;
}

const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

const CENTER_SQUARES = new Set(['d4', 'e4', 'd5', 'e5']);
const EXTENDED_CENTER = new Set([
  'c3', 'd3', 'e3', 'f3',
  'c4', 'f4', 'c5', 'f5',
  'c6', 'd6', 'e6', 'f6',
]);

export function evaluateChessBoard(game: Chess): number {
  if (game.isCheckmate()) {
    return game.turn() === 'w' ? -99999 : 99999;
  }
  if (game.isDraw()) return 0;

  let score = 0;
  const board = game.board();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = board[r][c];
      if (!piece) continue;
      let val = PIECE_VALUES[piece.type];
      if (CENTER_SQUARES.has(piece.square)) val += 22;
      else if (EXTENDED_CENTER.has(piece.square)) val += 8;
      // Encourage pawn advancement
      if (piece.type === 'p') {
        val += piece.color === 'w' ? (6 - r) * 8 : (r - 1) * 8;
      }
      score += piece.color === 'w' ? val : -val;
    }
  }
  return score;
}

function minimax(
  game: Chess,
  depth: number,
  alpha: number,
  beta: number,
  maximizingWhite: boolean,
): number {
  if (depth === 0 || game.isGameOver()) {
    return evaluateChessBoard(game);
  }

  const moves = game.moves({ verbose: true });
  // Order captures & checks first for better alpha-beta pruning
  moves.sort((a, b) => (b.captured ? 1 : 0) - (a.captured ? 1 : 0));

  if (maximizingWhite) {
    let best = -Infinity;
    for (const m of moves) {
      game.move(m);
      const val = minimax(game, depth - 1, alpha, beta, false);
      game.undo();
      if (val > best) best = val;
      if (best > alpha) alpha = best;
      if (beta <= alpha) break;
    }
    return best;
  } else {
    let best = Infinity;
    for (const m of moves) {
      game.move(m);
      const val = minimax(game, depth - 1, alpha, beta, true);
      game.undo();
      if (val < best) best = val;
      if (best < beta) beta = best;
      if (beta <= alpha) break;
    }
    return best;
  }
}

export function chooseChessAiMove(fen: string, depth = 2): Move | null {
  const game = new Chess(fen);
  const moves = game.moves({ verbose: true });
  if (moves.length === 0) return null;

  const isWhite = game.turn() === 'w';
  let bestMove = moves[0];
  let bestScore = isWhite ? -Infinity : Infinity;

  // Shuffle slightly among equal moves for variety
  moves.sort((a, b) => (b.captured ? 1 : 0) - (a.captured ? 1 : 0));

  for (const m of moves) {
    game.move(m);
    const score = minimax(game, Math.max(1, depth - 1), -Infinity, Infinity, !isWhite);
    game.undo();
    if (isWhite ? score > bestScore : score < bestScore) {
      bestScore = score;
      bestMove = m;
    }
  }
  return bestMove;
}

export function getChessOutcome(game: Chess): ChessOutcome {
  if (game.isCheckmate()) {
    return {
      finished: true,
      winner: game.turn() === 'w' ? 'b' : 'w',
      reason: 'checkmate',
    };
  }
  if (game.isStalemate()) {
    return { finished: true, winner: 'draw', reason: 'stalemate' };
  }
  if (game.isThreefoldRepetition()) {
    return { finished: true, winner: 'draw', reason: 'repetition' };
  }
  if (game.isInsufficientMaterial()) {
    return { finished: true, winner: 'draw', reason: 'insufficient' };
  }
  if (game.isDraw()) {
    return { finished: true, winner: 'draw', reason: 'draw' };
  }
  return { finished: false, winner: null, reason: null };
}

export function isPromotionMove(game: Chess, from: Square, to: Square): boolean {
  const moves = game.moves({ square: from, verbose: true });
  return moves.some((m) => m.to === to && Boolean(m.promotion));
}

export const CHESS_UNICODE: Record<Color, Record<PieceSymbol, string>> = {
  w: { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' },
  b: { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' },
};

export interface CapturedPiecesSummary {
  byWhite: PieceSymbol[]; // black pieces captured by white
  byBlack: PieceSymbol[]; // white pieces captured by black
  whiteAdvantage: number; // positive if white is ahead in material
}

const START_COUNTS: Record<Exclude<PieceSymbol, 'k'>, number> = {
  q: 1,
  r: 2,
  b: 2,
  n: 2,
  p: 8,
};

const CAPTURE_ORDER: Exclude<PieceSymbol, 'k'>[] = ['q', 'r', 'b', 'n', 'p'];
const MAT_POINTS: Record<Exclude<PieceSymbol, 'k'>, number> = {
  q: 9,
  r: 5,
  b: 3,
  n: 3,
  p: 1,
};

export function getCapturedPieces(fen: string): CapturedPiecesSummary {
  const game = new Chess();
  try {
    game.load(fen);
  } catch {
    return { byWhite: [], byBlack: [], whiteAdvantage: 0 };
  }

  const remainingW: Record<string, number> = { q: 0, r: 0, b: 0, n: 0, p: 0 };
  const remainingB: Record<string, number> = { q: 0, r: 0, b: 0, n: 0, p: 0 };

  for (const row of game.board()) {
    for (const sq of row) {
      if (!sq || sq.type === 'k') continue;
      if (sq.color === 'w') remainingW[sq.type]++;
      else remainingB[sq.type]++;
    }
  }

  const byWhite: PieceSymbol[] = [];
  const byBlack: PieceSymbol[] = [];
  let whiteMat = 0;
  let blackMat = 0;

  for (const p of CAPTURE_ORDER) {
    whiteMat += remainingW[p] * MAT_POINTS[p];
    blackMat += remainingB[p] * MAT_POINTS[p];
    const lostB = Math.max(0, START_COUNTS[p] - remainingB[p]);
    const lostW = Math.max(0, START_COUNTS[p] - remainingW[p]);
    for (let i = 0; i < lostB; i++) byWhite.push(p);
    for (let i = 0; i < lostW; i++) byBlack.push(p);
  }

  return {
    byWhite,
    byBlack,
    whiteAdvantage: whiteMat - blackMat,
  };
}

export interface ChessHistoryStep {
  fen: string;
  san: string | null;
  uci: string | null;
}

export function buildChessHistory(pgn: string): ChessHistoryStep[] {
  const start = new Chess();
  const steps: ChessHistoryStep[] = [{ fen: start.fen(), san: null, uci: null }];
  if (!pgn.trim()) return steps;

  const loader = new Chess();
  try {
    loader.loadPgn(pgn);
  } catch {
    return steps;
  }

  const verbose = loader.history({ verbose: true });
  const replay = new Chess();
  for (const m of verbose) {
    replay.move(m);
    steps.push({
      fen: replay.fen(),
      san: m.san,
      uci: `${m.from}${m.to}`,
    });
  }
  return steps;
}
