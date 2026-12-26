import type {
  DuelRecord,
  GameId,
  GameMode,
  Locale,
  PersonalBest,
  PlayerProfile,
  SessionRecord,
  SyncQueueItem,
  UserSettings,
} from '../types/playroom';
import { getInitials, isBetterResult } from './scoring';
import { getUtcDateKey } from './daily';

const KEYS = {
  settings: 'playroom_settings_v1',
  guestProfile: 'playroom_guest_profile_v1',
  bests: 'playroom_bests_v1',
  sessions: 'playroom_sessions_v1',
  dailyDates: 'playroom_daily_v1',
  duels: 'playroom_duels_v1',
  syncQueue: 'playroom_sync_queue_v1',
  savePrefix: 'playroom_save_',
} as const;

export interface DailyProgressState {
  completedDates: string[];
  currentStreak: number;
  bestStreak: number;
  lastDailyDate: string | null;
}

function safeRead<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota errors
  }
}

function detectInitialLocale(): Locale {
  if (typeof navigator === 'undefined') return 'fr';
  const lang = navigator.language?.toLowerCase() ?? 'fr';
  if (lang.startsWith('en')) return 'en';
  if (lang.startsWith('es')) return 'es';
  return 'fr';
}

export function loadSettings(): UserSettings {
  const prefersReduced =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fallback: UserSettings = {
    soundEnabled: true,
    hapticsEnabled: true,
    reducedMotion: prefersReduced,
    highContrast: false,
    locale: detectInitialLocale(),
  };
  const stored = safeRead<Partial<UserSettings>>(KEYS.settings, {});
  return { ...fallback, ...stored };
}

export function saveSettings(settings: UserSettings): void {
  safeWrite(KEYS.settings, settings);
}

export function loadGuestProfile(locale: Locale): PlayerProfile {
  const stored = safeRead<Partial<PlayerProfile> | null>(KEYS.guestProfile, null);
  const defaultName =
    locale === 'en' ? 'Guest player' : locale === 'es' ? 'Jugador invitado' : 'Joueur invité';
  const displayName = stored?.displayName?.trim() || defaultName;
  const daily = loadDailyProgress();
  return {
    id: stored?.id || `guest-${Math.random().toString(36).slice(2, 10)}`,
    displayName,
    initials: getInitials(displayName),
    isPublic: stored?.isPublic ?? true,
    isGuest: true,
    currentStreak: daily.currentStreak,
    bestStreak: daily.bestStreak,
    lastDailyDate: daily.lastDailyDate,
    preferredLocale: stored?.preferredLocale ?? locale,
  };
}

export function saveGuestProfile(profile: PlayerProfile): void {
  safeWrite(KEYS.guestProfile, {
    ...profile,
    initials: getInitials(profile.displayName),
  });
}

export function loadPersonalBests(): PersonalBest[] {
  return safeRead<PersonalBest[]>(KEYS.bests, []);
}

export function savePersonalBests(bests: PersonalBest[]): void {
  safeWrite(KEYS.bests, bests);
}

export function applySessionToBests(
  bests: PersonalBest[],
  session: SessionRecord,
): { updated: PersonalBest[]; isNewBest: boolean } {
  const list = bests.slice();
  const idx = list.findIndex(
    (b) => b.gameId === session.gameId && b.mode === session.mode,
  );
  const current = idx >= 0 ? list[idx] : null;
  const isNewBest = isBetterResult(session.gameId, session, current);

  const next: PersonalBest = current
    ? {
        ...current,
        gamesPlayed: current.gamesPlayed + 1,
        gamesWon: current.gamesWon + (session.won ? 1 : 0),
        updatedAt: session.playedAt,
      }
    : {
        gameId: session.gameId,
        mode: session.mode,
        bestScore: null,
        bestDurationSec: null,
        bestMoves: null,
        gamesPlayed: 1,
        gamesWon: session.won ? 1 : 0,
        updatedAt: session.playedAt,
      };

  if (session.gameId === 'blockudoku' || session.gameId === '2048') {
    if (next.bestScore === null || session.score > next.bestScore) {
      next.bestScore = session.score;
    }
  } else if (session.gameId === 'solitaire' || session.gameId === 'sudoku') {
    if (session.won) {
      if (next.bestDurationSec === null || session.durationSec < next.bestDurationSec) {
        next.bestDurationSec = session.durationSec;
      }
    }
  } else if (session.gameId === 'memory') {
    if (session.won) {
      if (
        next.bestMoves === null ||
        session.moves < next.bestMoves ||
        (session.moves === next.bestMoves &&
          (next.bestDurationSec === null || session.durationSec < next.bestDurationSec))
      ) {
        next.bestMoves = session.moves;
        next.bestDurationSec = session.durationSec;
      }
    }
  }

  if (idx >= 0) {
    list[idx] = next;
  } else {
    list.push(next);
  }
  savePersonalBests(list);
  return { updated: list, isNewBest };
}

export function loadSessions(): SessionRecord[] {
  return safeRead<SessionRecord[]>(KEYS.sessions, []);
}

export function saveSessions(sessions: SessionRecord[]): void {
  safeWrite(KEYS.sessions, sessions.slice(0, 120));
}

export function loadDailyProgress(): DailyProgressState {
  const state = safeRead<DailyProgressState>(KEYS.dailyDates, {
    completedDates: [],
    currentStreak: 0,
    bestStreak: 0,
    lastDailyDate: null,
  });
  return {
    completedDates: Array.isArray(state.completedDates) ? state.completedDates : [],
    currentStreak: state.currentStreak || 0,
    bestStreak: state.bestStreak || 0,
    lastDailyDate: state.lastDailyDate || null,
  };
}

function getPreviousDateKey(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d - 1));
  return getUtcDateKey(dt);
}

export function recordDailyCompletion(dateKey: string): DailyProgressState {
  const current = loadDailyProgress();
  if (current.completedDates.includes(dateKey)) {
    return current;
  }
  const completedDates = [...current.completedDates, dateKey].sort();
  const prevKey = getPreviousDateKey(dateKey);
  const nextStreak =
    current.lastDailyDate === prevKey ? current.currentStreak + 1 : 1;
  const next: DailyProgressState = {
    completedDates,
    currentStreak: nextStreak,
    bestStreak: Math.max(current.bestStreak, nextStreak),
    lastDailyDate: dateKey,
  };
  safeWrite(KEYS.dailyDates, next);
  return next;
}

export function loadLocalDuels(): DuelRecord[] {
  return safeRead<DuelRecord[]>(KEYS.duels, []);
}

export function saveLocalDuels(duels: DuelRecord[]): void {
  safeWrite(KEYS.duels, duels.slice(0, 50));
}

export function upsertLocalDuel(duel: DuelRecord): DuelRecord[] {
  const list = loadLocalDuels();
  const idx = list.findIndex((d) => d.code === duel.code);
  if (idx >= 0) {
    list[idx] = duel;
  } else {
    list.unshift(duel);
  }
  saveLocalDuels(list);
  return list;
}

export function loadSyncQueue(): SyncQueueItem[] {
  return safeRead<SyncQueueItem[]>(KEYS.syncQueue, []);
}

export function saveSyncQueue(items: SyncQueueItem[]): void {
  safeWrite(KEYS.syncQueue, items);
}

export function saveGameSnapshot<T>(
  gameId: GameId,
  mode: GameMode,
  state: T,
  elapsedSec: number,
  seed: string,
): void {
  safeWrite(`${KEYS.savePrefix}${gameId}`, {
    gameId,
    mode,
    seed,
    elapsedSec,
    state,
    savedAt: new Date().toISOString(),
  });
}

export interface StoredGameSnapshot<T> {
  gameId: GameId;
  mode: GameMode;
  seed: string;
  elapsedSec: number;
  state: T;
  savedAt: string;
}

export function loadGameSnapshot<T>(gameId: GameId): StoredGameSnapshot<T> | null {
  return safeRead<StoredGameSnapshot<T> | null>(`${KEYS.savePrefix}${gameId}`, null);
}

export function clearGameSnapshot(gameId: GameId): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(`${KEYS.savePrefix}${gameId}`);
  } catch {
    // ignore
  }
}

export function hasSavedGame(gameId: GameId): boolean {
  return loadGameSnapshot(gameId) !== null;
}

export function clearLocalRecords(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(KEYS.bests);
    window.localStorage.removeItem(KEYS.sessions);
    window.localStorage.removeItem(KEYS.dailyDates);
    window.localStorage.removeItem(KEYS.duels);
    window.localStorage.removeItem(KEYS.syncQueue);
    const games: GameId[] = ['blockudoku', 'solitaire', '2048', 'sudoku', 'memory'];
    for (const g of games) {
      window.localStorage.removeItem(`${KEYS.savePrefix}${g}`);
    }
  } catch {
    // ignore
  }
}
