-- Banana Quest shared database setup
-- Run these steps in order in the Supabase SQL Editor.
-- Account passwords are stored and verified only by Supabase Auth; never add
-- plaintext passwords or password hashes to the game tables.

-- Step 1: Create one minimal game profile for each Supabase Auth user.
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  nickname text not null default 'Banana Explorer'
    check (
      nickname = btrim(nickname)
      and char_length(nickname) between 2 and 20
      and nickname !~ '[^[:alnum:] _-]'
    ),
  created_at timestamptz not null default now()
);

-- Step 2: Create the registration table and a sequence for public player IDs.
-- IDs are generated in order as Player001, Player002, Player003, and so on.
create sequence if not exists public.register_player_id_seq
  as bigint
  start with 1
  increment by 1
  minvalue 1
  no cycle;

create or replace function public.generate_player_id()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  next_player_number bigint;
  player_number_text text;
begin
  next_player_number := nextval('public.register_player_id_seq'::regclass);
  player_number_text := next_player_number::text;

  return 'Player' || lpad(
    player_number_text,
    greatest(3, char_length(player_number_text)),
    '0'
  );
end;
$$;

create table if not exists public.register (
  player_id text primary key default public.generate_player_id(),
  auth_user_id uuid not null unique references auth.users (id) on delete cascade,
  nickname text not null
    check (
      nickname = btrim(nickname)
      and char_length(nickname) between 2 and 20
      and nickname !~ '[^[:alnum:] _-]'
    ),
  email text,
  created_at timestamptz not null default now()
);

-- Step 3: Create the profile and registration records whenever Auth creates a user.
-- The nickname comes from signup metadata and is checked before it is stored.
create or replace function public.create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  safe_nickname text;
begin
  safe_nickname := btrim(coalesce(new.raw_user_meta_data ->> 'nickname', ''));

  if char_length(safe_nickname) not between 2 and 20
    or safe_nickname ~ '[^[:alnum:] _-]' then
    safe_nickname := 'Banana Explorer';
  end if;

  insert into public.profiles (id, nickname)
  values (new.id, safe_nickname)
  on conflict (id) do nothing;

  insert into public.register (auth_user_id, nickname, email)
  values (new.id, safe_nickname, nullif(lower(btrim(new.email)), ''))
  on conflict (auth_user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists create_profile_after_signup on auth.users;
create trigger create_profile_after_signup
  after insert on auth.users
  for each row execute procedure public.create_profile_for_new_user();

-- Step 4: Backfill profiles and registration rows for accounts created before
-- this SQL was applied. Existing users receive IDs in account-creation order.
insert into public.profiles (id, nickname)
select
  users.id,
  case
    when char_length(btrim(coalesce(users.raw_user_meta_data ->> 'nickname', '')))
      between 2 and 20
      and btrim(coalesce(users.raw_user_meta_data ->> 'nickname', ''))
        !~ '[^[:alnum:] _-]'
      then btrim(users.raw_user_meta_data ->> 'nickname')
    else 'Banana Explorer'
  end
from auth.users as users
on conflict (id) do nothing;

insert into public.register (auth_user_id, nickname, email)
select
  users.id,
  case
    when char_length(btrim(coalesce(users.raw_user_meta_data ->> 'nickname', '')))
      between 2 and 20
      and btrim(coalesce(users.raw_user_meta_data ->> 'nickname', ''))
        !~ '[^[:alnum:] _-]'
      then btrim(users.raw_user_meta_data ->> 'nickname')
    else 'Banana Explorer'
  end,
  nullif(lower(btrim(users.email)), '')
from auth.users as users
order by users.created_at, users.id
on conflict (auth_user_id) do nothing;

-- Step 5: Let each signed-in player read their own profile and change only
-- their nickname. Registration rows are read-only to clients.
alter table public.profiles enable row level security;
alter table public.register enable row level security;

drop policy if exists "Players can read their own profile" on public.profiles;
create policy "Players can read their own profile"
  on public.profiles
  for select
  to authenticated
  using ((select auth.uid()) = id);

drop policy if exists "Players can update their own nickname" on public.profiles;
create policy "Players can update their own nickname"
  on public.profiles
  for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

drop policy if exists "Players can read their own registration" on public.register;
create policy "Players can read their own registration"
  on public.register
  for select
  to authenticated
  using ((select auth.uid()) = auth_user_id);

-- Step 6: Grant only the client permissions required by the game.
grant select on table public.profiles to authenticated;
revoke update on table public.profiles from authenticated;
grant update (nickname) on table public.profiles to authenticated;

revoke all on table public.register from anon, authenticated;
grant select on table public.register to authenticated;
revoke all on sequence public.register_player_id_seq from public, anon, authenticated;
revoke all on function public.generate_player_id() from public, anon, authenticated;
revoke all on function public.create_profile_for_new_user() from public, anon, authenticated;

-- Step 7: Store completed game attempts for dashboard stats and rankings.
create table if not exists public.game_scores (
  game_id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  nickname text not null
    check (
      nickname = btrim(nickname)
      and char_length(nickname) between 2 and 20
      and nickname !~ '[^[:alnum:] _-]'
    ),
  score integer not null check (score >= 0),
  correct_answers integer not null check (correct_answers between 0 and 5),
  rounds_played integer not null check (rounds_played between 1 and 5),
  best_streak integer not null check (best_streak between 0 and 5),
  created_at timestamptz not null default now()
);

alter table public.game_scores enable row level security;
revoke all on table public.game_scores from public, anon, authenticated;
grant all on table public.game_scores to service_role;

-- The API uses the backend-only service key to write validated scores and
-- expose only the aggregate player stats and leaderboard.
create or replace view public.player_rankings
with (security_invoker = true)
as
select
  user_id,
  max(nickname) as nickname,
  count(*)::integer as games_played,
  sum(score)::bigint as total_score,
  max(score)::integer as best_score,
  sum(correct_answers)::integer as total_correct,
  max(best_streak)::integer as best_streak
from public.game_scores
group by user_id;

revoke all on table public.player_rankings from public, anon, authenticated;
grant select on table public.player_rankings to service_role;

create or replace function public.get_player_rank(target_user_id uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select ranked.player_rank
  from (
    select
      user_id,
      row_number() over (
        order by total_score desc, best_score desc, nickname asc, user_id asc
      ) as player_rank
    from public.player_rankings
  ) as ranked
  where ranked.user_id = target_user_id;
$$;

revoke all on function public.get_player_rank(uuid) from public, anon, authenticated;
grant execute on function public.get_player_rank(uuid) to service_role;

-- Step 8: Add persistent lives and a server-only recharge operation.
-- Existing installations can run this section alone after applying the
-- original schema above.
alter table public.profiles
  add column if not exists lives integer not null default 3
    check (lives between 0 and 3),
  add column if not exists next_life_at timestamptz;

create or replace function public.update_player_lives(
  target_user_id uuid,
  life_change integer default 0
)
returns table (lives integer, next_life_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  player_lives integer;
  recharge_at timestamptz;
  now_at timestamptz := clock_timestamp();
  elapsed_intervals integer;
begin
  if life_change not between -1 and 1 then
    raise exception 'Life change must be -1, 0, or 1.';
  end if;

  select profile.lives, profile.next_life_at
  into player_lives, recharge_at
  from public.profiles as profile
  where profile.id = target_user_id
  for update;

  if not found then
    raise exception 'Player profile not found.';
  end if;

  if player_lives >= 3 then
    recharge_at := null;
  elsif recharge_at is not null and recharge_at <= now_at then
    elapsed_intervals :=
      floor(extract(epoch from (now_at - recharge_at)) / 600)::integer + 1;
    player_lives := least(3, player_lives + elapsed_intervals);
    recharge_at := case
      when player_lives >= 3 then null
      else recharge_at + make_interval(secs => elapsed_intervals * 600)
    end;
  end if;

  if life_change < 0 then
    player_lives := greatest(0, player_lives + life_change);
  elsif life_change > 0 then
    player_lives := least(3, player_lives + life_change);
  end if;

  if player_lives >= 3 then
    recharge_at := null;
  elsif recharge_at is null then
    recharge_at := now_at + interval '10 minutes';
  end if;

  update public.profiles as profile
  set lives = player_lives,
      next_life_at = recharge_at
  where profile.id = target_user_id;

  return query select player_lives, recharge_at;
end;
$$;

revoke all on function public.update_player_lives(uuid, integer)
  from public, anon, authenticated;
grant execute on function public.update_player_lives(uuid, integer)
  to service_role;

-- Step 9: Track level progression and XP independently of puzzle points.
alter table public.profiles
  add column if not exists current_level integer not null default 1
    check (current_level between 1 and 100),
  add column if not exists experience_points bigint not null default 0
    check (experience_points >= 0);

alter table public.game_scores
  add column if not exists level_number integer not null default 1
    check (level_number between 1 and 100),
  add column if not exists xp_earned integer not null default 0
    check (xp_earned between 0 and 500),
  add column if not exists xp_awarded boolean not null default false;

create or replace view public.player_rankings
with (security_invoker = true)
as
select
  scores.user_id,
  max(scores.nickname) as nickname,
  count(*)::integer as games_played,
  profile.experience_points::bigint as total_score,
  max(scores.score)::integer as best_score,
  sum(scores.correct_answers)::integer as total_correct,
  max(scores.best_streak)::integer as best_streak
from public.game_scores as scores
join public.profiles as profile on profile.id = scores.user_id
group by scores.user_id, profile.experience_points;

revoke all on table public.player_rankings from public, anon, authenticated;
grant select on table public.player_rankings to service_role;

create or replace function public.award_player_level(
  target_user_id uuid,
  target_game_id uuid
)
returns table (current_level integer, experience_points bigint)
language plpgsql
security definer
set search_path = ''
as $$
declare
  completed_level integer;
  awarded_xp integer;
  already_awarded boolean;
  player_level integer;
  player_xp bigint;
begin
  select scores.level_number, scores.xp_earned, scores.xp_awarded
  into completed_level, awarded_xp, already_awarded
  from public.game_scores as scores
  where scores.game_id = target_game_id
    and scores.user_id = target_user_id
    and scores.rounds_played = 5
    and scores.correct_answers = 5
    and scores.xp_earned between 50 and 500
  for update;

  if not found then
    raise exception 'A fully cleared level score is required.';
  end if;

  select profile.current_level, profile.experience_points
  into player_level, player_xp
  from public.profiles as profile
  where profile.id = target_user_id
  for update;

  if not found then
    raise exception 'Player profile not found.';
  end if;

  if already_awarded then
    return query select player_level, player_xp;
    return;
  end if;

  if player_level <> completed_level then
    raise exception 'The completed level does not match the player level.';
  end if;

  player_xp := player_xp + awarded_xp;
  player_level := least(100, player_level + 1);

  update public.profiles as profile
  set current_level = player_level,
      experience_points = player_xp
  where profile.id = target_user_id;

  update public.game_scores as scores
  set xp_awarded = true
  where scores.game_id = target_game_id;

  return query select player_level, player_xp;
end;
$$;

revoke all on function public.award_player_level(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.award_player_level(uuid, uuid)
  to service_role;

-- Step 10: Add fictional sample players to the leaderboard.
-- These names are fictional; the entries are not Auth accounts and cannot sign in.
create or replace view public.player_rankings
with (security_invoker = true)
as
select
  scores.user_id,
  max(scores.nickname) as nickname,
  count(*)::integer as games_played,
  profile.experience_points::bigint as total_score,
  max(scores.score)::integer as best_score,
  sum(scores.correct_answers)::integer as total_correct,
  max(scores.best_streak)::integer as best_streak
from public.game_scores as scores
join public.profiles as profile on profile.id = scores.user_id
group by scores.user_id, profile.experience_points

union all

select
  sample.user_id,
  sample.nickname,
  sample.games_played,
  sample.total_score,
  sample.best_score,
  sample.total_correct,
  sample.best_streak
from (
  values
    ('00000000-0000-4000-8000-000000000001'::uuid, 'Aria Bennett', 8, 2500::bigint, 420, 34, 5),
    ('00000000-0000-4000-8000-000000000002'::uuid, 'Ethan Cole', 6, 1800::bigint, 360, 27, 4),
    ('00000000-0000-4000-8000-000000000003'::uuid, 'Maya Patel', 5, 1250::bigint, 300, 21, 4),
    ('00000000-0000-4000-8000-000000000004'::uuid, 'Liam Carter', 4, 800::bigint, 240, 16, 3),
    ('00000000-0000-4000-8000-000000000005'::uuid, 'Sofia Reyes', 3, 450::bigint, 180, 11, 3)
) as sample(user_id, nickname, games_played, total_score, best_score, total_correct, best_streak);

revoke all on table public.player_rankings from public, anon, authenticated;
grant select on table public.player_rankings to service_role;
