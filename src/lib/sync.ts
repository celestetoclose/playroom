import type {
  DuelRecord,
  GameId,
  GameMode,
  LeaderboardEntry,
  PersonalBest,
  PlayerProfile,
  SessionRecord,
  SyncQueueItem,
} from '../types/playroom';
import { supabase } from './supabase';
import { loadSyncQueue, saveSyncQueue } from './storage';

export function enqueueSyncItem(item: Omit<SyncQueueItem, 'createdAt' | 'attempts'>): SyncQueueItem[] {
  const current = loadSyncQueue();
  if (current.some((x) => x.id === item.id)) {
    return current;
  }
  const next: SyncQueueItem[] = [
    ...current,
    { ...item, createdAt: new Date().toISOString(), attempts: 0 },
  ];
  saveSyncQueue(next);
  return next;
}

export async function pushSessionToRemote(session: SessionRecord): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase.rpc('submit_game_session', {
    p_client_session_id: session.clientSessionId,
    p_game_id: session.gameId,
    p_mode: session.mode,
    p_seed: session.seed,
    p_score: Math.round(session.score),
    p_duration_sec: Math.max(1, Math.round(session.durationSec)),
    p_moves: Math.max(0, Math.round(session.moves)),
    p_won: Boolean(session.won),
    p_is_daily: Boolean(session.isDaily),
    p_daily_date: session.dailyDate ?? null,
    p_daily_validated: Boolean(session.dailyValidated),
    p_duel_code: session.duelCode ?? null,
    p_metadata: session.metadata ?? {},
  });
  return !error;
}

export async function pushDuelResultToRemote(payload: {
  code: string;
  playerName: string;
  score: number;
  durationSec: number;
  moves: number;
  won: boolean;
}): Promise<DuelRecord | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('submit_duel_result', {
    p_code: payload.code,
    p_player_name: payload.playerName,
    p_score: Math.round(payload.score),
    p_duration_sec: Math.max(1, Math.round(payload.durationSec)),
    p_moves: Math.max(0, Math.round(payload.moves)),
    p_won: Boolean(payload.won),
  });
  if (error || !data) return null;
  return mapRemoteDuel(data as Record<string, unknown>);
}

export async function flushSyncQueue(): Promise<number> {
  if (!supabase) return loadSyncQueue().length;
  const queue = loadSyncQueue();
  if (queue.length === 0) return 0;

  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session) return queue.length;

  const remaining: SyncQueueItem[] = [];
  for (const item of queue) {
    let ok = false;
    try {
      if (item.type === 'session') {
        ok = await pushSessionToRemote(item.payload as unknown as SessionRecord);
      } else if (item.type === 'duel_result') {
        const res = await pushDuelResultToRemote(
          item.payload as {
            code: string;
            playerName: string;
            score: number;
            durationSec: number;
            moves: number;
            won: boolean;
          },
        );
        ok = res !== null;
      }
    } catch {
      ok = false;
    }
    if (!ok && item.attempts < 5) {
      remaining.push({ ...item, attempts: item.attempts + 1 });
    }
  }
  saveSyncQueue(remaining);
  return remaining.length;
}

export async function claimGuestSessionsRemote(sessions: SessionRecord[]): Promise<boolean> {
  if (!supabase || sessions.length === 0) return true;
  const formatted = sessions.slice(0, 60).map((s) => ({
    client_session_id: s.clientSessionId,
    game_id: s.gameId,
    mode: s.mode,
    seed: s.seed,
    score: Math.round(s.score),
    duration_sec: Math.max(1, Math.round(s.durationSec)),
    moves: Math.max(0, Math.round(s.moves)),
    won: Boolean(s.won),
    is_daily: Boolean(s.isDaily),
    daily_date: s.dailyDate ?? null,
    daily_validated: Boolean(s.dailyValidated),
    duel_code: s.duelCode ?? null,
    played_at: s.playedAt,
    metadata: s.metadata ?? {},
  }));
  const { error } = await supabase.rpc('claim_guest_progress', {
    p_sessions: formatted,
  });
  return !error;
}

export function mapRemoteDuel(row: Record<string, unknown>): DuelRecord {
  return {
    code: String(row.code),
    gameId: row.game_id as GameId,
    mode: row.mode as GameMode,
    seed: String(row.seed),
    creatorId: (row.creator_id as string | null) ?? null,
    creatorName: String(row.creator_name ?? 'Joueur'),
    creatorScore: row.creator_score !== null && row.creator_score !== undefined ? Number(row.creator_score) : null,
    creatorDurationSec:
      row.creator_duration_sec !== null && row.creator_duration_sec !== undefined
        ? Number(row.creator_duration_sec)
        : null,
    creatorMoves: row.creator_moves !== null && row.creator_moves !== undefined ? Number(row.creator_moves) : null,
    creatorWon: row.creator_won !== null && row.creator_won !== undefined ? Boolean(row.creator_won) : null,
    creatorSubmittedAt: (row.creator_submitted_at as string | null) ?? null,
    challengerId: (row.challenger_id as string | null) ?? null,
    challengerName: (row.challenger_name as string | null) ?? null,
    challengerScore:
      row.challenger_score !== null && row.challenger_score !== undefined
        ? Number(row.challenger_score)
        : null,
    challengerDurationSec:
      row.challenger_duration_sec !== null && row.challenger_duration_sec !== undefined
        ? Number(row.challenger_duration_sec)
        : null,
    challengerMoves:
      row.challenger_moves !== null && row.challenger_moves !== undefined
        ? Number(row.challenger_moves)
        : null,
    challengerWon:
      row.challenger_won !== null && row.challenger_won !== undefined
        ? Boolean(row.challenger_won)
        : null,
    challengerSubmittedAt: (row.challenger_submitted_at as string | null) ?? null,
    status: (row.status as DuelRecord['status']) ?? 'open',
    createdAt: String(row.created_at ?? new Date().toISOString()),
  };
}

export async function createRemoteDuel(params: {
  code: string;
  gameId: GameId;
  mode: GameMode;
  seed: string;
  creatorName: string;
  score?: number | null;
  durationSec?: number | null;
  moves?: number | null;
  won?: boolean | null;
}): Promise<DuelRecord | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('create_duel', {
    p_code: params.code,
    p_game_id: params.gameId,
    p_mode: params.mode,
    p_seed: params.seed,
    p_creator_name: params.creatorName,
    p_score: params.score ?? null,
    p_duration_sec: params.durationSec ?? null,
    p_moves: params.moves ?? null,
    p_won: params.won ?? null,
  });
  if (error || !data) return null;
  return mapRemoteDuel(data as Record<string, unknown>);
}

export async function fetchRemoteDuelByCode(code: string): Promise<DuelRecord | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('get_duel_by_code', { p_code: code });
  if (error || !data) return null;
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return null;
  return mapRemoteDuel(row as Record<string, unknown>);
}

export async function fetchRemoteDuelsForUser(userId: string): Promise<DuelRecord[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('duels')
    .select('*')
    .or(`creator_id.eq.${userId},challenger_id.eq.${userId}`)
    .order('created_at', { ascending: false })
    .limit(30);
  if (error || !data) return [];
  return data.map((row) => mapRemoteDuel(row as Record<string, unknown>));
}

export async function fetchWeeklyLeaderboard(
  scope: 'global' | 'friends',
  gameId: 'all' | GameId,
): Promise<LeaderboardEntry[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.rpc('get_weekly_leaderboard', {
    p_scope: scope,
    p_game_id: gameId === 'all' ? null : gameId,
  });
  if (error || !Array.isArray(data)) return [];
  return data.map((row) => ({
    rank: Number(row.rank),
    userId: String(row.user_id),
    displayName: String(row.display_name),
    initials: String(row.initials),
    points: Number(row.points),
    division: row.division as LeaderboardEntry['division'],
    gamesCount: Number(row.games_count ?? 0),
    dailyCount: Number(row.daily_count ?? 0),
    streak: Number(row.streak ?? 0),
    isMe: Boolean(row.is_me),
    isPublic: Boolean(row.is_public),
  }));
}

export async function fetchRemoteProfile(
  userId: string,
  email?: string,
): Promise<PlayerProfile | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .single();
  if (error || !data) return null;
  return {
    id: String(data.id),
    displayName: String(data.display_name),
    initials: String(data.initials),
    isPublic: Boolean(data.is_public),
    isGuest: false,
    email,
    currentStreak: Number(data.current_streak ?? 0),
    bestStreak: Number(data.best_streak ?? 0),
    lastDailyDate: (data.last_daily_date as string | null) ?? null,
    preferredLocale: (data.preferred_locale as PlayerProfile['preferredLocale']) ?? 'fr',
  };
}

export async function fetchRemoteBests(userId: string): Promise<PersonalBest[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('personal_bests')
    .select('*')
    .eq('user_id', userId);
  if (error || !data) return [];
  return data.map((row) => ({
    gameId: row.game_id as GameId,
    mode: row.mode as GameMode,
    bestScore: row.best_score !== null ? Number(row.best_score) : null,
    bestDurationSec: row.best_duration_sec !== null ? Number(row.best_duration_sec) : null,
    bestMoves: row.best_moves !== null ? Number(row.best_moves) : null,
    gamesPlayed: Number(row.games_played ?? 0),
    gamesWon: Number(row.games_won ?? 0),
    updatedAt: String(row.updated_at),
  }));
}

export async function fetchRemoteSessions(userId: string): Promise<SessionRecord[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('game_sessions')
    .select('*')
    .eq('user_id', userId)
    .order('played_at', { ascending: false })
    .limit(40);
  if (error || !data) return [];
  return data.map((row) => ({
    clientSessionId: String(row.client_session_id),
    gameId: row.game_id as GameId,
    mode: row.mode as GameMode,
    seed: String(row.seed),
    score: Number(row.score ?? 0),
    durationSec: Number(row.duration_sec ?? 0),
    moves: Number(row.moves ?? 0),
    won: Boolean(row.won),
    isDaily: Boolean(row.is_daily),
    dailyDate: (row.daily_date as string | null) ?? undefined,
    dailyValidated: Boolean(row.daily_validated),
    duelCode: (row.duel_code as string | null) ?? undefined,
    leaguePoints: Number(row.league_points ?? 0),
    playedAt: String(row.played_at),
    synced: true,
  }));
}

export async function updateRemoteProfile(params: {
  displayName: string;
  isPublic: boolean;
  preferredLocale: string;
}): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase.rpc('update_my_profile', {
    p_display_name: params.displayName,
    p_is_public: params.isPublic,
    p_preferred_locale: params.preferredLocale,
  });
  return !error;
}
