-- PLAYROOM initial schema, strict RLS, triggers, and secure RPCs
-- Idempotent migration for Supabase PostgreSQL

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.compute_initials(p_name text)
returns text
language plpgsql
immutable
as $$
declare
  v_clean text;
  v_parts text[];
begin
  v_clean := trim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  if v_clean = '' then
    return 'PL';
  end if;
  v_parts := string_to_array(v_clean, ' ');
  if array_length(v_parts, 1) = 1 then
    return upper(left(v_parts[1], 2));
  end if;
  return upper(left(v_parts[1], 1) || left(v_parts[array_length(v_parts, 1)], 1));
end;
$$;

create or replace function public.week_start_utc(p_ts timestamptz default now())
returns date
language sql
immutable
as $$
  select date_trunc('week', p_ts at time zone 'UTC')::date;
$$;

create or replace function public.division_from_points(p_points bigint)
returns text
language sql
immutable
as $$
  select case
    when p_points >= 5000 then 'diamond'
    when p_points >= 3000 then 'platinum'
    when p_points >= 1500 then 'gold'
    when p_points >= 500 then 'silver'
    else 'bronze'
  end;
$$;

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
-- Tables
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(trim(display_name)) between 1 and 32),
  initials text not null check (char_length(initials) between 1 and 4),
  is_public boolean not null default true,
  preferred_locale text not null default 'fr' check (preferred_locale in ('fr', 'en', 'es')),
  current_streak integer not null default 0 check (current_streak >= 0),
  best_streak integer not null default 0 check (best_streak >= 0),
  last_daily_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.game_sessions (
  id uuid primary key default gen_random_uuid(),
  client_session_id text not null unique,
  user_id uuid not null references public.profiles (id) on delete cascade,
  game_id text not null check (game_id in ('blockudoku', 'solitaire', '2048', 'sudoku', 'memory')),
  mode text not null,
  seed text not null,
  score integer not null default 0 check (score >= 0 and score <= 5000000),
  duration_sec integer not null check (duration_sec >= 1 and duration_sec <= 86400),
  moves integer not null default 0 check (moves >= 0 and moves <= 100000),
  won boolean not null default false,
  is_daily boolean not null default false,
  daily_date date,
  daily_validated boolean not null default false,
  duel_code text,
  metadata jsonb not null default '{}'::jsonb,
  league_points integer not null default 0 check (league_points >= 0),
  week_start date not null default public.week_start_utc(now()),
  played_at timestamptz not null default now()
);

create index if not exists idx_game_sessions_week_game_user
  on public.game_sessions (week_start, game_id, user_id);

create index if not exists idx_game_sessions_user_played
  on public.game_sessions (user_id, played_at desc);

create unique index if not exists idx_game_sessions_unique_daily_bonus
  on public.game_sessions (user_id, daily_date)
  where daily_validated = true and daily_date is not null;

create table if not exists public.personal_bests (
  user_id uuid not null references public.profiles (id) on delete cascade,
  game_id text not null check (game_id in ('blockudoku', 'solitaire', '2048', 'sudoku', 'memory')),
  mode text not null,
  best_score integer,
  best_duration_sec integer,
  best_moves integer,
  games_played integer not null default 0,
  games_won integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, game_id, mode)
);

create table if not exists public.duels (
  code text primary key check (code ~ '^[A-Z0-9-]{4,16}$'),
  game_id text not null check (game_id in ('blockudoku', 'solitaire', '2048', 'sudoku', 'memory')),
  mode text not null,
  seed text not null,
  creator_id uuid references public.profiles (id) on delete set null,
  creator_name text not null,
  creator_score integer,
  creator_duration_sec integer,
  creator_moves integer,
  creator_won boolean,
  creator_submitted_at timestamptz,
  challenger_id uuid references public.profiles (id) on delete set null,
  challenger_name text,
  challenger_score integer,
  challenger_duration_sec integer,
  challenger_moves integer,
  challenger_won boolean,
  challenger_submitted_at timestamptz,
  status text not null default 'open' check (status in ('open', 'active', 'completed')),
  created_at timestamptz not null default now()
);

create index if not exists idx_duels_creator on public.duels (creator_id);
create index if not exists idx_duels_challenger on public.duels (challenger_id);

create table if not exists public.friendships (
  user_id uuid not null references public.profiles (id) on delete cascade,
  friend_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, friend_id),
  check (user_id <> friend_id)
);

-- ---------------------------------------------------------------------------
-- Auth trigger
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
begin
  v_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'Joueur'
  );
  v_name := left(v_name, 32);

  insert into public.profiles (id, display_name, initials, is_public, preferred_locale)
  values (new.id, v_name, public.compute_initials(v_name), true, 'fr')
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Row Level Security (strict)
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.game_sessions enable row level security;
alter table public.personal_bests enable row level security;
alter table public.duels enable row level security;
alter table public.friendships enable row level security;

drop policy if exists "profiles_select_own_or_public" on public.profiles;
create policy "profiles_select_own_or_public"
  on public.profiles for select
  using (auth.uid() = id or is_public = true);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

drop policy if exists "game_sessions_select_own" on public.game_sessions;
create policy "game_sessions_select_own"
  on public.game_sessions for select
  using (auth.uid() = user_id);

-- No direct INSERT/UPDATE/DELETE policies on game_sessions or personal_bests (RPC only)

drop policy if exists "personal_bests_select_own" on public.personal_bests;
create policy "personal_bests_select_own"
  on public.personal_bests for select
  using (auth.uid() = user_id);

drop policy if exists "duels_select_participant" on public.duels;
create policy "duels_select_participant"
  on public.duels for select
  using (auth.uid() = creator_id or auth.uid() = challenger_id);

drop policy if exists "friendships_select_own" on public.friendships;
create policy "friendships_select_own"
  on public.friendships for select
  using (auth.uid() = user_id or auth.uid() = friend_id);

-- ---------------------------------------------------------------------------
-- RPC 1: submit_game_session
-- ---------------------------------------------------------------------------
create or replace function public.submit_game_session(
  p_client_session_id text,
  p_game_id text,
  p_mode text,
  p_seed text,
  p_score integer,
  p_duration_sec integer,
  p_moves integer,
  p_won boolean,
  p_is_daily boolean default false,
  p_daily_date date default null,
  p_daily_validated boolean default false,
  p_duel_code text default null,
  p_metadata jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_existing public.game_sessions%rowtype;
  v_duration integer := greatest(1, least(86400, coalesce(p_duration_sec, 1)));
  v_score integer := greatest(0, coalesce(p_score, 0));
  v_moves integer := greatest(0, coalesce(p_moves, 0));
  v_won boolean := coalesce(p_won, false);
  v_daily_ok boolean := coalesce(p_daily_validated, false);
  v_daily_date date := case when coalesce(p_is_daily, false) then coalesce(p_daily_date, (now() at time zone 'UTC')::date) else null end;
  v_pts integer;
  v_week date := public.week_start_utc(now());
  v_profile public.profiles%rowtype;
  v_new_streak integer;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if p_game_id not in ('blockudoku', 'solitaire', '2048', 'sudoku', 'memory') then
    raise exception 'Invalid game_id';
  end if;

  -- Idempotency check
  select * into v_existing from public.game_sessions where client_session_id = p_client_session_id;
  if found then
    return jsonb_build_object(
      'status', 'duplicate',
      'league_points', v_existing.league_points,
      'daily_validated', v_existing.daily_validated
    );
  end if;

  -- Sanity bounds per game
  if p_game_id = 'blockudoku' and v_score > 100000 then
    v_score := 100000;
  elsif p_game_id = '2048' and v_score > 4000000 then
    v_score := 4000000;
  elsif p_game_id = 'solitaire' and v_won and v_duration < 15 then
    v_won := false;
  elsif p_game_id = 'sudoku' and v_won and v_duration < 20 then
    v_won := false;
  elsif p_game_id = 'memory' and v_won and v_moves < 8 then
    v_won := false;
  end if;

  -- Enforce daily bonus uniqueness per UTC day
  if v_daily_ok and v_daily_date is not null then
    if exists (
      select 1 from public.game_sessions
      where user_id = v_user_id and daily_date = v_daily_date and daily_validated = true
    ) then
      v_daily_ok := false;
    end if;
  else
    v_daily_ok := false;
  end if;

  v_pts := public.compute_league_points_sql(p_game_id, v_score, v_duration, v_moves, v_won, v_daily_ok);

  insert into public.game_sessions (
    client_session_id,
    user_id,
    game_id,
    mode,
    seed,
    score,
    duration_sec,
    moves,
    won,
    is_daily,
    daily_date,
    daily_validated,
    duel_code,
    metadata,
    league_points,
    week_start,
    played_at
  )
  values (
    p_client_session_id,
    v_user_id,
    p_game_id,
    coalesce(nullif(trim(p_mode), ''), 'classic'),
    coalesce(nullif(trim(p_seed), ''), 'DEFAULT'),
    v_score,
    v_duration,
    v_moves,
    v_won,
    coalesce(p_is_daily, false),
    v_daily_date,
    v_daily_ok,
    nullif(trim(coalesce(p_duel_code, '')), ''),
    coalesce(p_metadata, '{}'::jsonb),
    v_pts,
    v_week,
    now()
  );

  -- Atomic upsert into personal_bests
  insert into public.personal_bests (
    user_id, game_id, mode, best_score, best_duration_sec, best_moves, games_played, games_won, updated_at
  )
  values (
    v_user_id,
    p_game_id,
    coalesce(nullif(trim(p_mode), ''), 'classic'),
    case when p_game_id in ('blockudoku', '2048') then v_score else null end,
    case when p_game_id in ('solitaire', 'sudoku', 'memory') and v_won then v_duration else null end,
    case when p_game_id = 'memory' and v_won then v_moves else null end,
    1,
    case when v_won then 1 else 0 end,
    now()
  )
  on conflict (user_id, game_id, mode) do update set
    games_played = public.personal_bests.games_played + 1,
    games_won = public.personal_bests.games_won + case when v_won then 1 else 0 end,
    best_score = case
      when p_game_id in ('blockudoku', '2048') then
        greatest(coalesce(public.personal_bests.best_score, 0), v_score)
      else public.personal_bests.best_score
    end,
    best_duration_sec = case
      when p_game_id in ('solitaire', 'sudoku') and v_won then
        least(coalesce(public.personal_bests.best_duration_sec, v_duration), v_duration)
      when p_game_id = 'memory' and v_won and (
        public.personal_bests.best_moves is null or v_moves < public.personal_bests.best_moves or
        (v_moves = public.personal_bests.best_moves and v_duration < coalesce(public.personal_bests.best_duration_sec, v_duration + 1))
      ) then v_duration
      else public.personal_bests.best_duration_sec
    end,
    best_moves = case
      when p_game_id = 'memory' and v_won then
        least(coalesce(public.personal_bests.best_moves, v_moves), v_moves)
      else public.personal_bests.best_moves
    end,
    updated_at = now();

  -- Update daily streak if validated today
  if v_daily_ok and v_daily_date is not null then
    select * into v_profile from public.profiles where id = v_user_id for update;
    if v_profile.last_daily_date is distinct from v_daily_date then
      if v_profile.last_daily_date = (v_daily_date - interval '1 day')::date then
        v_new_streak := v_profile.current_streak + 1;
      else
        v_new_streak := 1;
      end if;
      update public.profiles
      set
        current_streak = v_new_streak,
        best_streak = greatest(best_streak, v_new_streak),
        last_daily_date = v_daily_date,
        updated_at = now()
      where id = v_user_id;
    end if;
  end if;

  return jsonb_build_object(
    'status', 'ok',
    'league_points', v_pts,
    'daily_validated', v_daily_ok
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC 2: claim_guest_progress
-- ---------------------------------------------------------------------------
create or replace function public.claim_guest_progress(p_sessions jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item jsonb;
  v_imported integer := 0;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if jsonb_typeof(coalesce(p_sessions, '[]'::jsonb)) <> 'array' then
    return jsonb_build_object('imported', 0);
  end if;

  for v_item in select value from jsonb_array_elements(p_sessions) limit 60
  loop
    begin
      perform public.submit_game_session(
        v_item ->> 'client_session_id',
        v_item ->> 'game_id',
        coalesce(v_item ->> 'mode', 'classic'),
        coalesce(v_item ->> 'seed', 'GUEST'),
        coalesce((v_item ->> 'score')::integer, 0),
        coalesce((v_item ->> 'duration_sec')::integer, 1),
        coalesce((v_item ->> 'moves')::integer, 0),
        coalesce((v_item ->> 'won')::boolean, false),
        coalesce((v_item ->> 'is_daily')::boolean, false),
        nullif(v_item ->> 'daily_date', '')::date,
        coalesce((v_item ->> 'daily_validated')::boolean, false),
        nullif(v_item ->> 'duel_code', ''),
        coalesce(v_item -> 'metadata', '{}'::jsonb)
      );
      v_imported := v_imported + 1;
    exception when others then
      continue;
    end;
  end loop;

  return jsonb_build_object('imported', v_imported);
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC 3: create_duel (works for both signed-in users and guests)
-- ---------------------------------------------------------------------------
create or replace function public.create_duel(
  p_code text,
  p_game_id text,
  p_mode text,
  p_seed text,
  p_creator_name text,
  p_score integer default null,
  p_duration_sec integer default null,
  p_moves integer default null,
  p_won boolean default null
)
returns public.duels
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text := upper(trim(p_code));
  v_row public.duels%rowtype;
  v_has_score boolean := p_score is not null;
begin
  if p_game_id not in ('blockudoku', 'solitaire', '2048', 'sudoku', 'memory') then
    raise exception 'Invalid game_id';
  end if;

  insert into public.duels (
    code,
    game_id,
    mode,
    seed,
    creator_id,
    creator_name,
    creator_score,
    creator_duration_sec,
    creator_moves,
    creator_won,
    creator_submitted_at,
    status
  )
  values (
    v_code,
    p_game_id,
    coalesce(nullif(trim(p_mode), ''), 'classic'),
    coalesce(nullif(trim(p_seed), ''), v_code),
    auth.uid(),
    left(coalesce(nullif(trim(p_creator_name), ''), 'Joueur'), 32),
    p_score,
    p_duration_sec,
    p_moves,
    p_won,
    case when v_has_score then now() else null end,
    case when v_has_score then 'active' else 'open' end
  )
  returning * into v_row;

  return v_row;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC 4: get_duel_by_code (readable by anon for direct link invites)
-- ---------------------------------------------------------------------------
create or replace function public.get_duel_by_code(p_code text)
returns setof public.duels
language sql
security definer
set search_path = public
as $$
  select * from public.duels where code = upper(trim(p_code)) limit 1;
$$;

-- ---------------------------------------------------------------------------
-- RPC 5: submit_duel_result
-- ---------------------------------------------------------------------------
create or replace function public.submit_duel_result(
  p_code text,
  p_player_name text,
  p_score integer,
  p_duration_sec integer,
  p_moves integer,
  p_won boolean
)
returns public.duels
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text := upper(trim(p_code));
  v_uid uuid := auth.uid();
  v_duel public.duels%rowtype;
  v_name text := left(coalesce(nullif(trim(p_player_name), ''), 'Joueur'), 32);
begin
  select * into v_duel from public.duels where code = v_code for update;
  if not found then
    raise exception 'Duel not found';
  end if;

  if v_duel.creator_score is null and (
    (v_uid is not null and v_duel.creator_id = v_uid) or
    (v_uid is null and v_duel.creator_id is null)
  ) then
    update public.duels
    set
      creator_name = v_name,
      creator_score = greatest(0, p_score),
      creator_duration_sec = greatest(1, p_duration_sec),
      creator_moves = greatest(0, p_moves),
      creator_won = coalesce(p_won, false),
      creator_submitted_at = now(),
      status = case when challenger_score is not null then 'completed' else 'active' end
    where code = v_code
    returning * into v_duel;
  else
    update public.duels
    set
      challenger_id = coalesce(v_uid, challenger_id),
      challenger_name = v_name,
      challenger_score = greatest(0, p_score),
      challenger_duration_sec = greatest(1, p_duration_sec),
      challenger_moves = greatest(0, p_moves),
      challenger_won = coalesce(p_won, false),
      challenger_submitted_at = now(),
      status = case when creator_score is not null then 'completed' else 'active' end
    where code = v_code
    returning * into v_duel;

    -- Automatically link signed-in duel opponents as friends
    if v_uid is not null and v_duel.creator_id is not null and v_uid <> v_duel.creator_id then
      insert into public.friendships (user_id, friend_id)
      values (v_uid, v_duel.creator_id), (v_duel.creator_id, v_uid)
      on conflict do nothing;
    end if;
  end if;

  return v_duel;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC 6: get_weekly_leaderboard (real players only, respects privacy)
-- ---------------------------------------------------------------------------
create or replace function public.get_weekly_leaderboard(
  p_scope text default 'global',
  p_game_id text default null
)
returns table (
  rank bigint,
  user_id uuid,
  display_name text,
  initials text,
  points bigint,
  division text,
  games_count bigint,
  daily_count bigint,
  streak integer,
  is_me boolean,
  is_public boolean
)
language sql
security definer
set search_path = public
as $$
  with week_scores as (
    select
      gs.user_id,
      sum(gs.league_points)::bigint as pts,
      count(*)::bigint as games_count,
      count(*) filter (where gs.daily_validated)::bigint as daily_count
    from public.game_sessions gs
    where gs.week_start = public.week_start_utc(now())
      and (p_game_id is null or p_game_id = '' or gs.game_id = p_game_id)
    group by gs.user_id
  ),
  filtered as (
    select
      p.id as user_id,
      p.display_name,
      p.initials,
      ws.pts,
      ws.games_count,
      ws.daily_count,
      p.current_streak,
      (p.id = auth.uid()) as is_me,
      p.is_public
    from week_scores ws
    join public.profiles p on p.id = ws.user_id
    where
      (
        coalesce(p_scope, 'global') = 'friends'
        and auth.uid() is not null
        and (
          p.id = auth.uid()
          or exists (
            select 1 from public.friendships f
            where f.user_id = auth.uid() and f.friend_id = p.id
          )
        )
      )
      or (
        coalesce(p_scope, 'global') <> 'friends'
        and (p.is_public = true or p.id = auth.uid())
      )
  )
  select
    row_number() over (order by f.pts desc, f.daily_count desc, f.display_name asc) as rank,
    f.user_id,
    f.display_name,
    f.initials,
    f.pts as points,
    public.division_from_points(f.pts) as division,
    f.games_count,
    f.daily_count,
    f.current_streak as streak,
    f.is_me,
    f.is_public
  from filtered f
  order by rank asc
  limit 100;
$$;

-- ---------------------------------------------------------------------------
-- RPC 7: update_my_profile
-- ---------------------------------------------------------------------------
create or replace function public.update_my_profile(
  p_display_name text,
  p_is_public boolean,
  p_preferred_locale text default 'fr'
)
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_clean text := left(trim(coalesce(p_display_name, '')), 32);
  v_locale text := case when p_preferred_locale in ('fr', 'en', 'es') then p_preferred_locale else 'fr' end;
  v_row public.profiles%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;
  if char_length(v_clean) < 1 then
    raise exception 'Display name cannot be empty';
  end if;

  update public.profiles
  set
    display_name = v_clean,
    initials = public.compute_initials(v_clean),
    is_public = coalesce(p_is_public, true),
    preferred_locale = v_locale,
    updated_at = now()
  where id = v_uid
  returning * into v_row;

  return v_row;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke all on function public.submit_game_session(text, text, text, text, integer, integer, integer, boolean, boolean, date, boolean, text, jsonb) from public;
revoke all on function public.claim_guest_progress(jsonb) from public;
revoke all on function public.create_duel(text, text, text, text, text, integer, integer, integer, boolean) from public;
revoke all on function public.get_duel_by_code(text) from public;
revoke all on function public.submit_duel_result(text, text, integer, integer, integer, boolean) from public;
revoke all on function public.get_weekly_leaderboard(text, text) from public;
revoke all on function public.update_my_profile(text, boolean, text) from public;

grant execute on function public.submit_game_session(text, text, text, text, integer, integer, integer, boolean, boolean, date, boolean, text, jsonb) to authenticated;
grant execute on function public.claim_guest_progress(jsonb) to authenticated;
grant execute on function public.create_duel(text, text, text, text, text, integer, integer, integer, boolean) to anon, authenticated;
grant execute on function public.get_duel_by_code(text) to anon, authenticated;
grant execute on function public.submit_duel_result(text, text, integer, integer, integer, boolean) to anon, authenticated;
grant execute on function public.get_weekly_leaderboard(text, text) to anon, authenticated;
grant execute on function public.update_my_profile(text, boolean, text) to authenticated;
