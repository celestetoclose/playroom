import type { FriendRequestItem, FriendSummary } from '../types/playroom';
import { supabase } from './supabase';

export interface PlayerSearchResult extends FriendSummary {
  isFriend: boolean;
  hasPendingRequest: boolean;
}

export interface FriendsStatePayload {
  myFriendCode: string;
  friends: FriendSummary[];
  incoming: FriendRequestItem[];
}

export async function fetchFriendsAndRequests(): Promise<FriendsStatePayload | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('get_my_friends_and_requests');
  if (error || !data) return null;
  const d = data as Record<string, unknown>;
  const rawFriends = Array.isArray(d.friends) ? (d.friends as Record<string, unknown>[]) : [];
  const rawIncoming = Array.isArray(d.incoming) ? (d.incoming as Record<string, unknown>[]) : [];

  return {
    myFriendCode: String(d.my_friend_code ?? ''),
    friends: rawFriends.map((f) => ({
      userId: String(f.user_id),
      displayName: String(f.display_name),
      initials: String(f.initials),
      friendCode: String(f.friend_code ?? ''),
      currentStreak: Number(f.current_streak ?? 0),
    })),
    incoming: rawIncoming.map((r) => ({
      id: String(r.id),
      senderId: String(r.sender_id),
      senderName: String(r.sender_name),
      senderInitials: String(r.sender_initials),
      receiverId: String(r.receiver_id),
      receiverName: String(r.receiver_name),
      receiverInitials: String(r.receiver_initials),
      status: (r.status as FriendRequestItem['status']) ?? 'pending',
      createdAt: String(r.created_at),
    })),
  };
}

export async function searchPlayersRemote(query: string): Promise<PlayerSearchResult[]> {
  if (!supabase || query.trim().length < 2) return [];
  const { data, error } = await supabase.rpc('search_players', { p_query: query.trim() });
  if (error || !Array.isArray(data)) return [];
  return (data as Record<string, unknown>[]).map((r) => ({
    userId: String(r.user_id),
    displayName: String(r.display_name),
    initials: String(r.initials),
    friendCode: String(r.friend_code ?? ''),
    currentStreak: Number(r.current_streak ?? 0),
    isFriend: Boolean(r.is_friend),
    hasPendingRequest: Boolean(r.has_pending_request),
  }));
}

export async function sendFriendRequestRemote(targetId: string): Promise<string | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('send_friend_request', { p_target_id: targetId });
  if (error || !data) return null;
  return String((data as Record<string, unknown>).status ?? 'pending');
}

export async function respondFriendRequestRemote(
  requestId: string,
  accept: boolean,
): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase.rpc('respond_friend_request', {
    p_request_id: requestId,
    p_accept: accept,
  });
  return !error;
}

export async function addFriendByCodeRemote(
  code: string,
): Promise<{ ok: boolean; displayName?: string; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase not configured' };
  const { data, error } = await supabase.rpc('add_friend_by_code', { p_code: code.trim() });
  if (error || !data) {
    return { ok: false, error: error?.message || 'Not found' };
  }
  const d = data as Record<string, unknown>;
  return { ok: true, displayName: String(d.display_name ?? '') };
}
