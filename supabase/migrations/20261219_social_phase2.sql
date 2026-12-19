-- SSN World Phase 2: Social Multiplayer v0.2
-- Extends player_profiles and adds friendships, blocks, reports, and atomic vehicle seats.

-- 1. Extend public.player_profiles
alter table public.player_profiles
  add column if not exists avatar text not null default 'kenney-medium',
  add column if not exists skin text not null default 'skater-masculine',
  add column if not exists car_color text not null default '#c93b32',
  add column if not exists bio text not null default '',
  add column if not exists created_at timestamptz not null default now();

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'player_profiles_avatar_check') then
    alter table public.player_profiles
      add constraint player_profiles_avatar_check
      check (avatar in ('casual-hoodie', 'kenney-medium', 'kenney-feminine', 'kenney-large', 'kenney-small'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'player_profiles_skin_check') then
    alter table public.player_profiles
      add constraint player_profiles_skin_check
      check (skin in ('adventurer', 'skater-masculine', 'skater-feminine', 'cyborg-feminine', 'criminal-masculine'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'player_profiles_car_color_check') then
    alter table public.player_profiles
      add constraint player_profiles_car_color_check
      check (car_color ~ '^#[0-9a-fA-F]{6}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'player_profiles_bio_check') then
    alter table public.player_profiles
      add constraint player_profiles_bio_check
      check (char_length(bio) <= 140);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'player_profiles_name_format_check') then
    alter table public.player_profiles
      add constraint player_profiles_name_format_check
      check (
        display_name ~ '^[A-Za-z0-9 _.-]{2,20}$'
        and display_name !~* '^(admin|system|moderator|ssn_official|support|staff)'
      );
  end if;
end $$;

-- 2. Player blocks (persisted, private to blocker)
create table if not exists public.player_blocks (
  blocker_id uuid not null references auth.users (id) on delete cascade,
  blocked_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

alter table public.player_blocks enable row level security;

create policy "Users can view their own blocks"
  on public.player_blocks for select to authenticated
  using ((select auth.uid()) = blocker_id);

create policy "Users can block other users"
  on public.player_blocks for insert to authenticated
  with check ((select auth.uid()) = blocker_id and blocker_id <> blocked_id);

create policy "Users can unblock users"
  on public.player_blocks for delete to authenticated
  using ((select auth.uid()) = blocker_id);

-- 3. Friend requests & friendships
create table if not exists public.friend_requests (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users (id) on delete cascade,
  recipient_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (sender_id <> recipient_id)
);

create unique index if not exists friend_requests_pending_pair_idx
  on public.friend_requests (least(sender_id, recipient_id), greatest(sender_id, recipient_id))
  where status = 'pending';

create index if not exists friend_requests_recipient_idx
  on public.friend_requests (recipient_id, status);

alter table public.friend_requests enable row level security;

create policy "Participants can view their friend requests"
  on public.friend_requests for select to authenticated
  using ((select auth.uid()) in (sender_id, recipient_id));

create policy "Users can send friend requests when not blocked"
  on public.friend_requests for insert to authenticated
  with check (
    (select auth.uid()) = sender_id
    and sender_id <> recipient_id
    and status = 'pending'
    and not exists (
      select 1 from public.player_blocks b
      where (b.blocker_id = recipient_id and b.blocked_id = sender_id)
         or (b.blocker_id = sender_id and b.blocked_id = recipient_id)
    )
  );

create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  user_a uuid not null references auth.users (id) on delete cascade,
  user_b uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  check (user_a < user_b),
  unique (user_a, user_b)
);

create index if not exists friendships_user_a_idx on public.friendships (user_a);
create index if not exists friendships_user_b_idx on public.friendships (user_b);

alter table public.friendships enable row level security;

create policy "Friends can view their friendships"
  on public.friendships for select to authenticated
  using ((select auth.uid()) in (user_a, user_b));

create policy "Friends can remove their friendships"
  on public.friendships for delete to authenticated
  using ((select auth.uid()) in (user_a, user_b));

create or replace function public.respond_friend_request(p_request_id uuid, p_action text)
returns text
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_req public.friend_requests%rowtype;
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;
  if p_action not in ('accepted', 'rejected', 'cancelled') then
    raise exception 'Invalid friend request action';
  end if;

  select * into v_req from public.friend_requests where id = p_request_id for update;
  if not found or v_req.status <> 'pending' then
    raise exception 'Pending friend request not found';
  end if;

  if p_action in ('accepted', 'rejected') and v_req.recipient_id <> v_uid then
    raise exception 'Only the recipient can accept or reject';
  end if;
  if p_action = 'cancelled' and v_req.sender_id <> v_uid then
    raise exception 'Only the sender can cancel';
  end if;

  update public.friend_requests
     set status = p_action, updated_at = now()
   where id = p_request_id;

  if p_action = 'accepted' then
    insert into public.friendships (user_a, user_b)
    values (least(v_req.sender_id, v_req.recipient_id), greatest(v_req.sender_id, v_req.recipient_id))
    on conflict (user_a, user_b) do nothing;
  end if;

  return p_action;
end;
$$;

-- Allow the invoker-security RPC to update friend_requests and insert friendships safely
create policy "Participants can update pending requests via RPC"
  on public.friend_requests for update to authenticated
  using (status = 'pending' and (select auth.uid()) in (sender_id, recipient_id))
  with check (status in ('accepted', 'rejected', 'cancelled'));

create policy "Recipients can create friendship on accept"
  on public.friendships for insert to authenticated
  with check ((select auth.uid()) in (user_a, user_b));

revoke all on function public.respond_friend_request(uuid, text) from public;
grant execute on function public.respond_friend_request(uuid, text) to authenticated;

-- 4. Player reports (write-only for authenticated users; no public read policy)
create table if not exists public.player_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users (id) on delete cascade,
  reported_id uuid not null references auth.users (id) on delete cascade,
  category text not null check (category in ('harassment', 'offensive_username', 'spam', 'inappropriate_messages', 'cheating', 'other')),
  details text not null default '' check (char_length(details) <= 300),
  context jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  check (reporter_id <> reported_id)
);

alter table public.player_reports enable row level security;

create policy "Authenticated users can submit reports"
  on public.player_reports for insert to authenticated
  with check ((select auth.uid()) = reporter_id and reporter_id <> reported_id);

-- 5. Atomic shared vehicle seats (0 = driver, 1 = passenger)
create table if not exists public.vehicle_seats (
  vehicle_id text not null check (char_length(vehicle_id) between 4 and 64),
  seat_index int not null check (seat_index in (0, 1)),
  occupant_id uuid not null references auth.users (id) on delete cascade,
  vehicle_type text not null default 'campus-coupe',
  updated_at timestamptz not null default now(),
  primary key (vehicle_id, seat_index),
  unique (occupant_id)
);

alter table public.vehicle_seats enable row level security;

create policy "Authenticated users can read vehicle seats"
  on public.vehicle_seats for select to authenticated
  using (true);

create or replace function public.claim_vehicle_seat(
  p_vehicle_id text,
  p_seat_index int,
  p_vehicle_type text default 'campus-coupe'
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_existing uuid;
begin
  if v_uid is null then
    return false;
  end if;
  if p_seat_index not in (0, 1) then
    return false;
  end if;

  -- Prune stale reservations (> 45 s without heartbeat)
  delete from public.vehicle_seats where updated_at < now() - interval '45 seconds';

  select occupant_id into v_existing
    from public.vehicle_seats
   where vehicle_id = p_vehicle_id and seat_index = p_seat_index
   for update;

  if v_existing is not null and v_existing <> v_uid then
    return false;
  end if;

  delete from public.vehicle_seats where occupant_id = v_uid;

  insert into public.vehicle_seats (vehicle_id, seat_index, occupant_id, vehicle_type, updated_at)
  values (p_vehicle_id, p_seat_index, v_uid, coalesce(p_vehicle_type, 'campus-coupe'), now());

  return true;
end;
$$;

create or replace function public.release_vehicle_seat(p_vehicle_id text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then return; end if;
  if p_vehicle_id is null then
    delete from public.vehicle_seats where occupant_id = v_uid;
  else
    delete from public.vehicle_seats where occupant_id = v_uid and vehicle_id = p_vehicle_id;
  end if;
end;
$$;

revoke all on function public.claim_vehicle_seat(text, int, text) from public;
grant execute on function public.claim_vehicle_seat(text, int, text) to authenticated;

revoke all on function public.release_vehicle_seat(text) from public;
grant execute on function public.release_vehicle_seat(text) to authenticated;
