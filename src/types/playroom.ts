export type GameId = 'blockudoku' | 'solitaire' | '2048' | 'sudoku' | 'memory' | 'chess';

export type Locale = 'fr' | 'en' | 'es';

export type Division = 'bronze' | 'silver' | 'gold' | 'platinum' | 'diamond';

export type SudokuDifficulty = 'easy' | 'medium' | 'hard';
export type SolitaireDrawMode = 'draw1' | 'draw3';
export type MemoryGridSize = '4' | '6';
export type ChessMode = 'ai' | 'online';

export type GameMode =
  | 'classic'
  | SolitaireDrawMode
  | SudokuDifficulty
  | MemoryGridSize
  | ChessMode;

export interface GameMeta {
  id: GameId;
  index: string;
  defaultMode: GameMode;
  modes?: GameMode[];
  metricKind: 'score' | 'time' | 'moves';
}

export const GAME_ORDER: GameId[] = [
  'blockudoku',
  'solitaire',
  '2048',
  'sudoku',
  'memory',
  'chess',
];

export const GAMES_META: Record<GameId, GameMeta> = {
  blockudoku: {
    id: 'blockudoku',
    index: '01',
    defaultMode: 'classic',
    metricKind: 'score',
  },
  solitaire: {
    id: 'solitaire',
    index: '02',
    defaultMode: 'draw1',
    modes: ['draw1', 'draw3'],
    metricKind: 'time',
  },
  '2048': {
    id: '2048',
    index: '03',
    defaultMode: 'classic',
    metricKind: 'score',
  },
  sudoku: {
    id: 'sudoku',
    index: '04',
    defaultMode: 'medium',
    modes: ['easy', 'medium', 'hard'],
    metricKind: 'time',
  },
  memory: {
    id: 'memory',
    index: '05',
    defaultMode: '4',
    modes: ['4', '6'],
    metricKind: 'moves',
  },
  chess: {
    id: 'chess',
    index: '06',
    defaultMode: 'online',
    modes: ['online', 'ai'],
    metricKind: 'score',
  },
};

export interface GameResultInput {
  gameId: GameId;
  mode: GameMode;
  seed: string;
  score: number;
  durationSec: number;
  moves: number;
  won: boolean;
  isDaily?: boolean;
  dailyDate?: string;
  dailyValidated?: boolean;
  duelCode?: string;
  metadata?: Record<string, string | number | boolean>;
}

export interface SessionRecord extends GameResultInput {
  clientSessionId: string;
  leaguePoints: number;
  playedAt: string;
  synced?: boolean;
}

export interface PersonalBest {
  gameId: GameId;
  mode: GameMode;
  bestScore: number | null;
  bestDurationSec: number | null;
  bestMoves: number | null;
  gamesPlayed: number;
  gamesWon: number;
  updatedAt: string;
}

export interface UserSettings {
  soundEnabled: boolean;
  hapticsEnabled: boolean;
  reducedMotion: boolean;
  highContrast: boolean;
  locale: Locale;
}

export interface PlayerProfile {
  id: string;
  displayName: string;
  initials: string;
  isPublic: boolean;
  isGuest: boolean;
  email?: string;
  currentStreak: number;
  bestStreak: number;
  lastDailyDate: string | null;
  preferredLocale: Locale;
}

export interface DailyChallengeSpec {
  dateKey: string;
  dailyNumber: number;
  gameId: GameId;
  mode: GameMode;
  seed: string;
  targetScore?: number;
  targetDurationSec?: number;
  targetMoves?: number;
  requiresWin: boolean;
}

export interface DuelRecord {
  code: string;
  gameId: GameId;
  mode: GameMode;
  seed: string;
  creatorId: string | null;
  creatorName: string;
  creatorScore: number | null;
  creatorDurationSec: number | null;
  creatorMoves: number | null;
  creatorWon: boolean | null;
  creatorSubmittedAt: string | null;
  challengerId: string | null;
  challengerName: string | null;
  challengerScore: number | null;
  challengerDurationSec: number | null;
  challengerMoves: number | null;
  challengerWon: boolean | null;
  challengerSubmittedAt: string | null;
  status: 'open' | 'active' | 'completed';
  createdAt: string;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  displayName: string;
  initials: string;
  points: number;
  division: Division;
  gamesCount: number;
  dailyCount: number;
  streak: number;
  isMe: boolean;
  isPublic: boolean;
}

export interface SyncQueueItem {
  id: string;
  type: 'session' | 'duel_result';
  payload: Record<string, unknown>;
  createdAt: string;
  attempts: number;
}

export interface FriendSummary {
  userId: string;
  displayName: string;
  initials: string;
  friendCode: string;
  currentStreak: number;
}

export interface FriendRequestItem {
  id: string;
  senderId: string;
  senderName: string;
  senderInitials: string;
  receiverId: string;
  receiverName: string;
  receiverInitials: string;
  status: 'pending' | 'accepted' | 'declined';
  createdAt: string;
}

export interface ChessMatchRecord {
  code: string;
  whiteId: string | null;
  whiteName: string;
  blackId: string | null;
  blackName: string | null;
  fen: string;
  pgn: string;
  turn: 'w' | 'b';
  timeControlSec: number;
  whiteTimeMs: number;
  blackTimeMs: number;
  lastMoveAt: string | null;
  lastMoveUci: string | null;
  isPublicQueue: boolean;
  status: 'waiting' | 'playing' | 'finished';
  winner: 'w' | 'b' | 'draw' | null;
  endReason: string | null;
  createdAt: string;
  updatedAt: string;
}
