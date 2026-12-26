import type { ChessMatchRecord } from '../types/playroom';
import { supabase } from './supabase';

export function generateChessCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(4);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 4; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let s = '';
  for (let i = 0; i < 4; i++) s += chars[bytes[i] % chars.length];
  return `CH-${s}`;
}

export function mapChessMatch(row: Record<string, unknown>): ChessMatchRecord {
  return {
    code: String(row.code),
    whiteId: (row.white_id as string | null) ?? null,
    whiteName: String(row.white_name ?? 'Blancs'),
    blackId: (row.black_id as string | null) ?? null,
    blackName: (row.black_name as string | null) ?? null,
    fen: String(row.fen),
    pgn: String(row.pgn ?? ''),
    turn: row.turn === 'b' ? 'b' : 'w',
    timeControlSec: Number(row.time_control_sec ?? 600),
    whiteTimeMs: Number(row.white_time_ms ?? 600000),
    blackTimeMs: Number(row.black_time_ms ?? 600000),
    lastMoveAt: (row.last_move_at as string | null) ?? null,
    lastMoveUci: (row.last_move_uci as string | null) ?? null,
    isPublicQueue: Boolean(row.is_public_queue),
    status: (row.status as ChessMatchRecord['status']) ?? 'waiting',
    winner: (row.winner as ChessMatchRecord['winner']) ?? null,
    endReason: (row.end_reason as string | null) ?? null,
    createdAt: String(row.created_at ?? new Date().toISOString()),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

export async function createOnlineChessMatch(
  playerName: string,
  timeControlSec: number,
  isPublicQueue = false,
): Promise<ChessMatchRecord | null> {
  if (!supabase) return null;
  const code = generateChessCode();
  const rpc = isPublicQueue ? 'find_or_create_public_chess_match' : 'create_chess_match';
  const payload = isPublicQueue
    ? { p_code: code, p_player_name: playerName, p_time_control_sec: timeControlSec }
    : {
        p_code: code,
        p_player_name: playerName,
        p_time_control_sec: timeControlSec,
        p_is_public_queue: false,
      };
  const { data, error } = await supabase.rpc(rpc, payload);
  if (error || !data) return null;
  return mapChessMatch(data as Record<string, unknown>);
}

export async function fetchChessMatch(code: string): Promise<ChessMatchRecord | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('get_chess_match', { p_code: code.trim().toUpperCase() });
  if (error || !data) return null;
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return null;
  return mapChessMatch(row as Record<string, unknown>);
}

export async function joinOnlineChessMatch(
  code: string,
  playerName: string,
): Promise<ChessMatchRecord | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('join_chess_match', {
    p_code: code.trim().toUpperCase(),
    p_player_name: playerName,
  });
  if (error || !data) return null;
  return mapChessMatch(data as Record<string, unknown>);
}

export async function submitOnlineChessMove(params: {
  code: string;
  fen: string;
  pgn: string;
  turn: 'w' | 'b';
  lastMoveUci: string;
  whiteTimeMs: number;
  blackTimeMs: number;
  status: 'playing' | 'finished';
  winner: 'w' | 'b' | 'draw' | null;
  endReason: string | null;
}): Promise<ChessMatchRecord | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('submit_chess_move', {
    p_code: params.code,
    p_fen: params.fen,
    p_pgn: params.pgn,
    p_turn: params.turn,
    p_last_move_uci: params.lastMoveUci,
    p_white_time_ms: params.whiteTimeMs,
    p_black_time_ms: params.blackTimeMs,
    p_status: params.status,
    p_winner: params.winner,
    p_end_reason: params.endReason,
  });
  if (error || !data) return null;
  return mapChessMatch(data as Record<string, unknown>);
}

export async function resignOnlineChessMatch(
  code: string,
  winner: 'w' | 'b',
): Promise<ChessMatchRecord | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('resign_chess_match', {
    p_code: code,
    p_winner: winner,
  });
  if (error || !data) return null;
  return mapChessMatch(data as Record<string, unknown>);
}
