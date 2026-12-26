-- PLAYROOM migration 002: Online Chess (Realtime + Matchmaking) & Explicit Friends System
-- Idempotent migration for Supabase PostgreSQL

-- ---------------------------------------------------------------------------
-- 1. Extend game_id constraints and league points to support 'chess'
-- ---------------------------------------------------------------------------
alter table public.game_sessions drop constraint if exists game_sessions_game_id_check;
alter table public.game_sessions
  add constraint game_sessions_game_id_check
  check (game_id in ('blockudoku', 'solitaire', '2048', 'sudoku', 'memory', 'chess'));

alter table public.personal_bests drop constraint if exists personal_bests_game_id_check;
alter table public.personal_bests
  add constraint personal_bests_game_id_check
  check (game_id in ('blockudoku', 'solitaire', '2048', 'sudoku', 'memory', 'chess'));

alter table public.duels drop constraint if exists duels_game_id_check;
alter table public.duels
  add constraint duels_game_id_check
  check (game_id in ('blockudoku', 'solitaire', '2048', 'sudoku', 'memory', 'chess'));

create or replace function public.compute_league_points_sql(
  p_game_id text,
  p_score integer,
  p_duration_sec integer,
  p_moves integer,
  p_won boolean,
  p_daily_validated boolean
)
returns integer
language plpgsql
immutable
as $$
declare
  v_pts integer := 0;
  v_score integer := greatest(0, coalesce(p_score, 0));
  v_duration integer := greatest(1, coalesce(p_duration_sec, 1));
  v_moves integer := greatest(1, coalesce(p_moves, 1));
begin
  case p_game_id
    when 'blockudoku' then
      v_pts := least(800, floor(v_score / 4.0)::integer + case when v_score >= 500 then 40 else 15 end);
    when 'solitaire' then
      if coalesce(p_won, false) then
        v_pts := least(600, 180 + greatest(0, 360 - v_duration));
      else
        v_pts := least(60, floor(v_score / 15.0)::integer);
      end if;
    when '2048' then
      v_pts := least(900, floor(v_score / 20.0)::integer + case when v_score >= 2048 then 100 else 10 end);
    when 'sudoku' then
      if coalesce(p_won, false) then
        v_pts := least(650, 220 + greatest(0, 600 - v_duration));
      else
        v_pts := 0;
      end if;
    when 'memory' then
      if coalesce(p_won, false) then
        v_pts := least(500, 160 + greatest(0, (48 - v_moves) * 8));
      else
        v_pts := 0;
      end if;
    when 'chess' then
      if coalesce(p_won, false) then
        v_pts := 320;
      elsif v_moves >= 10 then
        v_pts := 60;
      else
        v_pts := 15;
      end if;
    else
      v_pts := 0;
  end case;

  if coalesce(p_daily_validated, false) then
    v_pts := v_pts + 250;
  end if;

  return greatest(0, v_pts);
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Explicit Friends System (friend_code + friend_requests + RPCs)
-- ---------------------------------------------------------------------------
create or replace function public.generate_friend_code()
returns text
language plpgsql
volatile
as $$
declare
  v_chars text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code text;
  i integer;
begin
  v_code := 'PR-';
  for i in 1..4 loop
    v_code := v_code || substr(v_chars, 1 + floor(random() * length(v_chars))::integer, 1);
  end loop;
  return v_code;
end;
$$;

alter table public.profiles
  add column if not exists friend_code text;

update public.profiles
set friend_code = public.generate_friend_code()
where friend_code is null;

alter table public.profiles
  alter column friend_code set default public.generate_friend_code();

create unique index if not exists idx_profiles_friend_code
  on public.profiles (friend_code)
  where friend_code is not null;

create table if not exists public.friend_requests (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles (id) on delete cascade,
  receiver_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  check (sender_id <> receiver_id),
  unique (sender_id, receiver_id)
);

alter table public.friend_requests enable row level security;

drop policy if exists "friend_requests_select_own" on public.friend_requests;
create policy "friend_requests_select_own"
  on public.friend_requests for select
  using (auth.uid() = sender_id or auth.uid() = receiver_id);

-- RPC: search_players by display_name or friend_code
create or replace function public.search_players(p_query text)
returns table (
  user_id uuid,
  display_name text,
  initials text,
  friend_code text,
  current_streak integer,
  is_friend boolean,
  has_pending_request boolean
)
language sql
security definer
set search_path = public
as $$
  with q as (
    select trim(coalesce(p_query, '')) as val
  )
  select
    p.id as user_id,
    p.display_name,
    p.initials,
    p.friend_code,
    p.current_streak,
    exists (
      select 1 from public.friendships f
      where f.user_id = auth.uid() and f.friend_id = p.id
    ) as is_friend,
    exists (
      select 1 from public.friend_requests fr
      where fr.status = 'pending'
        and ((fr.sender_id = auth.uid() and fr.receiver_id = p.id)
          or (fr.sender_id = p.id and fr.receiver_id = auth.uid()))
    ) as has_pending_request
  from public.profiles p, q
  where auth.uid() is not null
    and p.id <> auth.uid()
    and char_length(q.val) >= 2
    and (
      p.display_name ilike '%' || q.val || '%'
      or upper(coalesce(p.friend_code, '')) = upper(q.val)
    )
  order by p.display_name asc
  limit 12;
$$;

-- RPC: send_friend_request
create or replace function public.send_friend_request(p_target_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;
  if p_target_id = v_uid then
    raise exception 'Cannot add yourself';
  end if;

  if exists (select 1 from public.friendships where user_id = v_uid and friend_id = p_target_id) then
    return jsonb_build_object('status', 'already_friends');
  end if;

  -- If target already sent us a request, accept immediately!
  if exists (
    select 1 from public.friend_requests
    where sender_id = p_target_id and receiver_id = v_uid and status = 'pending'
  ) then
    update public.friend_requests
    set status = 'accepted'
    where sender_id = p_target_id and receiver_id = v_uid;

    insert into public.friendships (user_id, friend_id)
    values (v_uid, p_target_id), (p_target_id, v_uid)
    on conflict do nothing;

    return jsonb_build_object('status', 'accepted');
  end if;

  insert into public.friend_requests (sender_id, receiver_id, status)
  values (v_uid, p_target_id, 'pending')
  on conflict (sender_id, receiver_id) do update set status = 'pending', created_at = now();

  return jsonb_build_object('status', 'pending');
end;
$$;

-- RPC: respond_friend_request
create or replace function public.respond_friend_request(p_request_id uuid, p_accept boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_req public.friend_requests%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select * into v_req
  from public.friend_requests
  where id = p_request_id and receiver_id = v_uid and status = 'pending'
  for update;

  if not found then
    raise exception 'Request not found';
  end if;

  update public.friend_requests
  set status = case when p_accept then 'accepted' else 'declined' end
  where id = p_request_id;

  if p_accept then
    insert into public.friendships (user_id, friend_id)
    values (v_uid, v_req.sender_id), (v_req.sender_id, v_uid)
    on conflict do nothing;
  end if;

  return jsonb_build_object('status', case when p_accept then 'accepted' else 'declined' end);
end;
$$;

-- RPC: add_friend_by_code (instant mutual add via shared friend code/link)
create or replace function public.add_friend_by_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_target public.profiles%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select * into v_target
  from public.profiles
  where upper(friend_code) = upper(trim(coalesce(p_code, '')))
  limit 1;

  if not found then
    raise exception 'Friend code not found';
  end if;

  if v_target.id = v_uid then
    raise exception 'Cannot add yourself';
  end if;

  insert into public.friendships (user_id, friend_id)
  values (v_uid, v_target.id), (v_target.id, v_uid)
  on conflict do nothing;

  return jsonb_build_object(
    'status', 'added',
    'display_name', v_target.display_name,
    'initials', v_target.initials
  );
end;
$$;

-- RPC: get_my_friends_and_requests
create or replace function public.get_my_friends_and_requests()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_my_code text;
  v_friends jsonb;
  v_incoming jsonb;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select friend_code into v_my_code from public.profiles where id = v_uid;
  if v_my_code is null then
    v_my_code := public.generate_friend_code();
    update public.profiles set friend_code = v_my_code where id = v_uid;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'user_id', p.id,
    'display_name', p.display_name,
    'initials', p.initials,
    'friend_code', p.friend_code,
    'current_streak', p.current_streak
  ) order by p.display_name asc), '[]'::jsonb)
  into v_friends
  from public.friendships f
  join public.profiles p on p.id = f.friend_id
  where f.user_id = v_uid;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', fr.id,
    'sender_id', fr.sender_id,
    'sender_name', s.display_name,
    'sender_initials', s.initials,
    'receiver_id', fr.receiver_id,
    'receiver_name', r.display_name,
    'receiver_initials', r.initials,
    'status', fr.status,
    'created_at', fr.created_at
  ) order by fr.created_at desc), '[]'::jsonb)
  into v_incoming
  from public.friend_requests fr
  join public.profiles s on s.id = fr.sender_id
  join public.profiles r on r.id = fr.receiver_id
  where fr.receiver_id = v_uid and fr.status = 'pending';

  return jsonb_build_object(
    'my_friend_code', v_my_code,
    'friends', v_friends,
    'incoming', v_incoming
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Online Chess (Realtime table + Matchmaking + Move RPCs)
-- ---------------------------------------------------------------------------
create table if not exists public.chess_matches (
  code text primary key check (code ~ '^[A-Z0-9-]{4,16}$'),
  white_id uuid references public.profiles (id) on delete set null,
  white_name text not null,
  black_id uuid references public.profiles (id) on delete set null,
  black_name text,
  fen text not null default 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  pgn text not null default '',
  turn text not null default 'w' check (turn in ('w', 'b')),
  time_control_sec integer not null default 600 check (time_control_sec in (0, 300, 600)),
  white_time_ms integer not null default 600000,
  black_time_ms integer not null default 600000,
  last_move_at timestamptz,
  last_move_uci text,
  is_public_queue boolean not null default false,
  status text not null default 'waiting' check (status in ('waiting', 'playing', 'finished')),
  winner text check (winner in ('w', 'b', 'draw')),
  end_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_chess_matches_public_queue
  on public.chess_matches (is_public_queue, status, time_control_sec, created_at);

alter table public.chess_matches enable row level security;

drop policy if exists "chess_matches_select_public_read" on public.chess_matches;
create policy "chess_matches_select_public_read"
  on public.chess_matches for select
  using (true);

-- Enable Realtime broadcasts for live chess moves
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'chess_matches'
  ) then
    alter publication supabase_realtime add table public.chess_matches;
  end if;
exception when others then
  null;
end $$;

create or replace function public.create_chess_match(
  p_code text,
  p_player_name text,
  p_time_control_sec integer default 600,
  p_is_public_queue boolean default false
)
returns public.chess_matches
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text := upper(trim(p_code));
  v_tc integer := case when p_time_control_sec in (0, 300, 600) then p_time_control_sec else 600 end;
  v_ms integer := case when v_tc = 0 then 0 else v_tc * 1000 end;
  v_row public.chess_matches%rowtype;
begin
  insert into public.chess_matches (
    code, white_id, white_name, time_control_sec, white_time_ms, black_time_ms, is_public_queue, status
  )
  values (
    v_code,
    auth.uid(),
    left(coalesce(nullif(trim(p_player_name), ''), 'Joueur'), 32),
    v_tc,
    v_ms,
    v_ms,
    coalesce(p_is_public_queue, false),
    'waiting'
  )
  returning * into v_row;

  return v_row;
end;
$$;

create or replace function public.find_or_create_public_chess_match(
  p_code text,
  p_player_name text,
  p_time_control_sec integer default 600
)
returns public.chess_matches
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_name text := left(coalesce(nullif(trim(p_player_name), ''), 'Joueur'), 32);
  v_tc integer := case when p_time_control_sec in (0, 300, 600) then p_time_control_sec else 600 end;
  v_existing public.chess_matches%rowtype;
begin
  select * into v_existing
  from public.chess_matches
  where is_public_queue = true
    and status = 'waiting'
    and time_control_sec = v_tc
    and created_at > now() - interval '15 minutes'
    and (v_uid is null or white_id is distinct from v_uid)
  order by created_at asc
  limit 1
  for update skip locked;

  if found then
    update public.chess_matches
    set
      black_id = v_uid,
      black_name = v_name,
      status = 'playing',
      last_move_at = now(),
      updated_at = now()
    where code = v_existing.code
    returning * into v_existing;

    return v_existing;
  end if;

  return public.create_chess_match(p_code, v_name, v_tc, true);
end;
$$;

create or replace function public.join_chess_match(
  p_code text,
  p_player_name text
)
returns public.chess_matches
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_name text := left(coalesce(nullif(trim(p_player_name), ''), 'Joueur'), 32);
  v_row public.chess_matches%rowtype;
begin
  select * into v_row from public.chess_matches where code = upper(trim(p_code)) for update;
  if not found then
    raise exception 'Chess match not found';
  end if;

  if v_row.status = 'waiting' and v_row.black_name is null and (v_uid is null or v_row.white_id is distinct from v_uid) then
    update public.chess_matches
    set
      black_id = v_uid,
      black_name = v_name,
      status = 'playing',
      last_move_at = now(),
      updated_at = now()
    where code = v_row.code
    returning * into v_row;

    if v_uid is not null and v_row.white_id is not null and v_uid <> v_row.white_id then
      insert into public.friendships (user_id, friend_id)
      values (v_uid, v_row.white_id), (v_row.white_id, v_uid)
      on conflict do nothing;
    end if;
  end if;

  return v_row;
end;
$$;

create or replace function public.get_chess_match(p_code text)
returns setof public.chess_matches
language sql
security definer
set search_path = public
as $$
  select * from public.chess_matches where code = upper(trim(p_code)) limit 1;
$$;

create or replace function public.submit_chess_move(
  p_code text,
  p_fen text,
  p_pgn text,
  p_turn text,
  p_last_move_uci text,
  p_white_time_ms integer,
  p_black_time_ms integer,
  p_status text default 'playing',
  p_winner text default null,
  p_end_reason text default null
)
returns public.chess_matches
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.chess_matches%rowtype;
begin
  select * into v_row from public.chess_matches where code = upper(trim(p_code)) for update;
  if not found then
    raise exception 'Chess match not found';
  end if;
  if v_row.status = 'finished' then
    return v_row;
  end if;

  update public.chess_matches
  set
    fen = p_fen,
    pgn = coalesce(p_pgn, ''),
    turn = case when p_turn in ('w', 'b') then p_turn else v_row.turn end,
    last_move_uci = p_last_move_uci,
    white_time_ms = greatest(0, coalesce(p_white_time_ms, v_row.white_time_ms)),
    black_time_ms = greatest(0, coalesce(p_black_time_ms, v_row.black_time_ms)),
    last_move_at = now(),
    status = case when p_status in ('waiting', 'playing', 'finished') then p_status else 'playing' end,
    winner = case when p_winner in ('w', 'b', 'draw') then p_winner else null end,
    end_reason = p_end_reason,
    updated_at = now()
  where code = v_row.code
  returning * into v_row;

  return v_row;
end;
$$;

create or replace function public.resign_chess_match(
  p_code text,
  p_winner text
)
returns public.chess_matches
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.chess_matches%rowtype;
begin
  update public.chess_matches
  set
    status = 'finished',
    winner = case when p_winner in ('w', 'b', 'draw') then p_winner else 'draw' end,
    end_reason = 'resign',
    updated_at = now()
  where code = upper(trim(p_code)) and status <> 'finished'
  returning * into v_row;

  return v_row;
end;
$$;

-- Grants
grant execute on function public.search_players(text) to authenticated;
grant execute on function public.send_friend_request(uuid) to authenticated;
grant execute on function public.respond_friend_request(uuid, boolean) to authenticated;
grant execute on function public.add_friend_by_code(text) to authenticated;
grant execute on function public.get_my_friends_and_requests() to authenticated;

grant execute on function public.create_chess_match(text, text, integer, boolean) to anon, authenticated;
grant execute on function public.find_or_create_public_chess_match(text, text, integer) to anon, authenticated;
grant execute on function public.join_chess_match(text, text) to anon, authenticated;
grant execute on function public.get_chess_match(text) to anon, authenticated;
grant execute on function public.submit_chess_move(text, text, text, text, text, integer, integer, text, text, text) to anon, authenticated;
grant execute on function public.resign_chess_match(text, text) to anon, authenticated;
