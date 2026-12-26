import type { Division, GameId, GameResultInput, PersonalBest } from '../types/playroom';

export function formatScore(value: number, locale: string = 'fr'): string {
  const intlLocale = locale === 'en' ? 'en-US' : locale === 'es' ? 'es-ES' : 'fr-FR';
  return new Intl.NumberFormat(intlLocale).format(Math.round(value));
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatCountdown(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function getDivisionFromPoints(points: number): Division {
  if (points >= 5000) return 'diamond';
  if (points >= 3000) return 'platinum';
  if (points >= 1500) return 'gold';
  if (points >= 500) return 'silver';
  return 'bronze';
}

/**
 * Mirrors server-side RPC `submit_game_session` league points formula exactly.
 */
export function computeLeaguePoints(
  result: Pick<GameResultInput, 'gameId' | 'score' | 'durationSec' | 'moves' | 'won'>,
  dailyValidated = false,
): number {
  let pts = 0;
  const safeScore = Math.max(0, Math.floor(result.score));
  const safeDuration = Math.max(1, Math.floor(result.durationSec));
  const safeMoves = Math.max(1, Math.floor(result.moves));

  switch (result.gameId) {
    case 'blockudoku':
      pts = Math.min(800, Math.floor(safeScore / 4) + (safeScore >= 500 ? 40 : 15));
      break;
    case 'solitaire':
      pts = result.won
        ? Math.min(600, 180 + Math.max(0, 360 - safeDuration))
        : Math.min(60, Math.floor(safeScore / 15));
      break;
    case '2048':
      pts = Math.min(900, Math.floor(safeScore / 20) + (safeScore >= 2048 ? 100 : 10));
      break;
    case 'sudoku':
      pts = result.won
        ? Math.min(650, 220 + Math.max(0, 600 - safeDuration))
        : 0;
      break;
    case 'memory':
      pts = result.won
        ? Math.min(500, 160 + Math.max(0, (48 - safeMoves) * 8))
        : 0;
      break;
    case 'chess':
      pts = result.won ? 320 : safeMoves >= 10 ? 60 : 15;
      break;
  }

  if (dailyValidated) {
    pts += 250;
  }
  return Math.max(0, Math.round(pts));
}

export function isBetterResult(
  gameId: GameId,
  candidate: Pick<GameResultInput, 'score' | 'durationSec' | 'moves' | 'won'>,
  current: PersonalBest | null | undefined,
): boolean {
  if (gameId === 'blockudoku' || gameId === '2048' || gameId === 'chess') {
    if (!current || current.bestScore === null) return candidate.score > 0;
    return candidate.score > current.bestScore;
  }
  if (gameId === 'solitaire' || gameId === 'sudoku') {
    if (!candidate.won) return false;
    if (!current || current.bestDurationSec === null) return true;
    return candidate.durationSec < current.bestDurationSec;
  }
  // memory: fewer moves, then faster time
  if (!candidate.won) return false;
  if (!current || current.bestMoves === null) return true;
  if (candidate.moves < current.bestMoves) return true;
  if (candidate.moves === current.bestMoves) {
    if (current.bestDurationSec === null) return true;
    return candidate.durationSec < current.bestDurationSec;
  }
  return false;
}

export function compareDuelPerformances(
  gameId: GameId,
  a: { score: number; durationSec: number; moves: number; won: boolean },
  b: { score: number; durationSec: number; moves: number; won: boolean },
): 'win' | 'loss' | 'draw' {
  if (gameId === 'blockudoku' || gameId === '2048') {
    if (a.score > b.score) return 'win';
    if (a.score < b.score) return 'loss';
    return 'draw';
  }
  if (gameId === 'solitaire' || gameId === 'sudoku') {
    if (a.won && !b.won) return 'win';
    if (!a.won && b.won) return 'loss';
    if (!a.won && !b.won) {
      if (a.score > b.score) return 'win';
      if (a.score < b.score) return 'loss';
      return 'draw';
    }
    if (a.durationSec < b.durationSec) return 'win';
    if (a.durationSec > b.durationSec) return 'loss';
    return 'draw';
  }
  // memory
  if (a.won && !b.won) return 'win';
  if (!a.won && b.won) return 'loss';
  if (a.moves < b.moves) return 'win';
  if (a.moves > b.moves) return 'loss';
  if (a.durationSec < b.durationSec) return 'win';
  if (a.durationSec > b.durationSec) return 'loss';
  return 'draw';
}

export function getInitials(name: string): string {
  const cleaned = name.trim().replace(/\s+/g, ' ');
  if (!cleaned) return 'PL';
  const parts = cleaned.split(' ');
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function aggregateBestAcrossModes(
  gameId: GameId,
  bests: PersonalBest[],
): PersonalBest | null {
  const relevant = bests.filter((b) => b.gameId === gameId);
  if (relevant.length === 0) return null;

  let totalPlayed = 0;
  let totalWon = 0;
  let bestScore: number | null = null;
  let bestDurationSec: number | null = null;
  let bestMoves: number | null = null;
  let updatedAt = relevant[0].updatedAt;

  for (const b of relevant) {
    totalPlayed += b.gamesPlayed;
    totalWon += b.gamesWon;
    if (b.updatedAt > updatedAt) updatedAt = b.updatedAt;
    if (b.bestScore !== null && (bestScore === null || b.bestScore > bestScore)) {
      bestScore = b.bestScore;
    }
    if (
      b.bestDurationSec !== null &&
      (bestDurationSec === null || b.bestDurationSec < bestDurationSec)
    ) {
      bestDurationSec = b.bestDurationSec;
    }
    if (b.bestMoves !== null && (bestMoves === null || b.bestMoves < bestMoves)) {
      bestMoves = b.bestMoves;
    }
  }

  return {
    gameId,
    mode: relevant[0].mode,
    bestScore,
    bestDurationSec,
    bestMoves,
    gamesPlayed: totalPlayed,
    gamesWon: totalWon,
    updatedAt,
  };
}
