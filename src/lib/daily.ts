import type { DailyChallengeSpec, GameId, GameMode, GameResultInput } from '../types/playroom';

const EPOCH_UTC_MS = Date.UTC(2026, 0, 1);
const MS_PER_DAY = 86_400_000;

export function getUtcDateKey(date: Date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDailyNumber(dateKey: string): number {
  const [y, m, d] = dateKey.split('-').map(Number);
  const currentMs = Date.UTC(y, m - 1, d);
  const diffDays = Math.floor((currentMs - EPOCH_UTC_MS) / MS_PER_DAY);
  return Math.max(1, diffDays + 1);
}

export function getSecondsUntilUtcMidnight(now: Date = new Date()): number {
  const nextMidnight = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 1,
    0,
    0,
    0,
  );
  return Math.max(0, Math.floor((nextMidnight - now.getTime()) / 1000));
}

export function getSecondsUntilWeekEnd(now: Date = new Date()): number {
  const day = now.getUTCDay(); // 0 = Sun, 1 = Mon, ...
  const daysUntilNextMonday = day === 0 ? 1 : 8 - day;
  const endMs = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + daysUntilNextMonday,
    0,
    0,
    0,
  );
  return Math.max(0, Math.floor((endMs - now.getTime()) / 1000));
}

export function getWeekStartUtcKey(now: Date = new Date()): string {
  const day = now.getUTCDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + diffToMonday),
  );
  return getUtcDateKey(monday);
}

interface DailyTemplate {
  gameId: GameId;
  mode: GameMode;
  targetScore?: number;
  targetDurationSec?: number;
  targetMoves?: number;
  requiresWin: boolean;
}

const DAILY_ROTATION: DailyTemplate[] = [
  {
    gameId: 'blockudoku',
    mode: 'classic',
    targetScore: 800,
    requiresWin: false,
  },
  {
    gameId: 'solitaire',
    mode: 'draw1',
    targetDurationSec: 240,
    requiresWin: true,
  },
  {
    gameId: '2048',
    mode: 'classic',
    targetScore: 4096,
    requiresWin: false,
  },
  {
    gameId: 'sudoku',
    mode: 'medium',
    targetDurationSec: 600,
    requiresWin: true,
  },
  {
    gameId: 'memory',
    mode: '4',
    targetMoves: 24,
    requiresWin: true,
  },
];

export function getDailyChallenge(dateKey: string = getUtcDateKey()): DailyChallengeSpec {
  const dailyNumber = getDailyNumber(dateKey);
  const template = DAILY_ROTATION[dailyNumber % DAILY_ROTATION.length];
  return {
    dateKey,
    dailyNumber,
    gameId: template.gameId,
    mode: template.mode,
    seed: `DAILY-${dateKey}-${template.gameId}`,
    targetScore: template.targetScore,
    targetDurationSec: template.targetDurationSec,
    targetMoves: template.targetMoves,
    requiresWin: template.requiresWin,
  };
}

export function evaluateDailyObjective(
  spec: DailyChallengeSpec,
  result: Pick<GameResultInput, 'gameId' | 'score' | 'durationSec' | 'moves' | 'won'>,
): boolean {
  if (result.gameId !== spec.gameId) return false;
  if (spec.requiresWin && !result.won) return false;
  if (spec.targetScore !== undefined && result.score < spec.targetScore) return false;
  if (spec.targetDurationSec !== undefined && result.durationSec > spec.targetDurationSec) {
    return false;
  }
  if (spec.targetMoves !== undefined && result.moves > spec.targetMoves) return false;
  return true;
}

export interface WeekDayStatus {
  dateKey: string;
  dayIndex: number; // 0 = Mon ... 6 = Sun
  completed: boolean;
  isToday: boolean;
  isFuture: boolean;
}

export function getWeekCalendar(
  completedDates: readonly string[],
  todayKey: string = getUtcDateKey(),
): WeekDayStatus[] {
  const [y, m, d] = todayKey.split('-').map(Number);
  const today = new Date(Date.UTC(y, m - 1, d));
  const day = today.getUTCDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const set = new Set(completedDates);

  const result: WeekDayStatus[] = [];
  for (let i = 0; i < 7; i++) {
    const dt = new Date(Date.UTC(y, m - 1, d + diffToMonday + i));
    const key = getUtcDateKey(dt);
    result.push({
      dateKey: key,
      dayIndex: i,
      completed: set.has(key),
      isToday: key === todayKey,
      isFuture: key > todayKey,
    });
  }
  return result;
}
