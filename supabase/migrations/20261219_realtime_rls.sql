-- SSN World Phase 1 Multiplayer: Anonymous Auth + Realtime Broadcast & Presence Authorization
-- Project: ssn-world (mitwemsqhjlkpjjmkdwu, ap-south-1 Mumbai)
-- Note: Continuous player movement is NOT stored in PostgreSQL; it flows over Supabase Realtime Broadcast.

-- 1. Optional lightweight player profiles table (for persistent display name / avatar color)
create table if not exists public.player_profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 2 and 24),
  accent_color text not null check (accent_color ~ '^#[0-9a-fA-F]{6}$'),
  updated_at timestamptz not null default now()
);

alter table public.player_profiles enable row level security;

create policy "Authenticated users can read player profiles"
  on public.player_profiles
  for select
  to authenticated
  using (true);

create policy "Users can insert their own profile"
  on public.player_profiles
  for insert
  to authenticated
  with check ((select auth.uid()) = id);

create policy "Users can update their own profile"
  on public.player_profiles
  for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- 2. Supabase Realtime Authorization (realtime.messages) for Broadcast & Presence on ssn-campus-main
-- Allows authenticated (including anonymous auth) sessions to receive and send Broadcast/Presence
-- on campus channels without exposing any database write path for movement.
do $$
begin
  if exists (select 1 from pg_tables where schemaname = 'realtime' and tablename = 'messages') then
    execute 'alter table realtime.messages enable row level security';
    execute $p$
      create policy "Authenticated campus members can receive realtime messages"
        on realtime.messages
        for select
        to authenticated
        using (realtime.topic() like 'ssn-campus-%');
    $p$;
    execute $p$
      create policy "Authenticated campus members can send realtime messages"
        on realtime.messages
        for insert
        to authenticated
        with check (realtime.topic() like 'ssn-campus-%');
    $p$;
  end if;
end $$;
