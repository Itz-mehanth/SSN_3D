-- SSN World: people, chat and safety.
--
-- Run this once in the Supabase SQL editor, after 20261219_realtime_rls.sql. It is safe to run again.
-- It replaces the earlier social_phase2 file, which let anyone add themselves as anyone's friend.
--
-- The idea throughout: the key in the website is public, so a browser is never trusted. Visitors cannot write to any
-- table directly except to end a friendship or lift a block. Everything else goes through the functions below, which
-- work out who is calling from the sign-in token and never from what the caller says.

begin;

create schema if not exists private;                    -- not reachable through the API at all
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;         -- only for the two checks that access rules call

-- ------------------------------------------------------------------ switches
-- Turn these off in the dashboard (Table Editor > site_switches) and it takes effect at once, without a new version of the site.
create table if not exists public.site_switches (
  id boolean primary key default true check (id),
  multiplayer boolean not null default true,
  chat boolean not null default true
);
insert into public.site_switches default values on conflict do nothing;
alter table public.site_switches enable row level security;
revoke all on public.site_switches from anon, authenticated;
grant select on public.site_switches to anon, authenticated;
drop policy if exists "Everyone can read the switches" on public.site_switches;
create policy "Everyone can read the switches" on public.site_switches for select to anon, authenticated using (true);

-- ------------------------------------------------------------------ private tables
create table if not exists private.player_bans (
  player_id uuid primary key references auth.users (id) on delete cascade,
  until timestamptz not null default now() + interval '100 years',
  reason text not null default ''
);
create table if not exists private.chat_log (
  id bigint generated always as identity primary key,
  sender_id uuid not null references auth.users (id) on delete cascade,
  sender_name text not null,
  body text not null,
  room int not null,
  created_at timestamptz not null default now()
);
create index if not exists chat_log_sender_idx on private.chat_log (sender_id, created_at desc);
create index if not exists chat_log_time_idx on private.chat_log (created_at);
create table if not exists private.player_reports (
  id bigint generated always as identity primary key,
  reporter_id uuid references auth.users (id) on delete set null,
  reported_id uuid references auth.users (id) on delete set null,
  reported_name text not null default '',
  category text not null check (category in ('harassment', 'offensive_username', 'spam', 'inappropriate_messages', 'cheating', 'other')),
  details text not null default '' check (char_length(details) <= 300),
  last_messages jsonb not null default '[]'::jsonb,
  handled boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists player_reports_reporter_idx on private.player_reports (reporter_id, created_at desc);
create table if not exists private.blocked_words (word_hash text primary key);
alter table private.player_bans enable row level security;
alter table private.chat_log enable row level security;
alter table private.player_reports enable row level security;
alter table private.blocked_words enable row level security;
revoke all on all tables in schema private from public, anon, authenticated;

-- ------------------------------------------------------------------ what may be written
create or replace function private.tidy(t text, longest int) returns text
language sql immutable set search_path = '' as $$
  -- Drops control, zero-width and direction-changing characters, then squeezes the spaces.
  select left(btrim(regexp_replace(
    regexp_replace(coalesce(t, ''), '[\u0001-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u00AD\u200B\u200E\u200F\u202A-\u202E\u2060-\u206F\uFEFF]', '', 'g'),
    '\s+', ' ', 'g')), longest)
$$;

create or replace function private.unkind(t text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  plain text := translate(lower(normalize(coalesce(t, ''), NFKC)), '0134578@$!|', 'oieastbasii');
  joined text;
  form text;
begin
  -- Letters spelled out one by one are read as one word.
  joined := regexp_replace(plain, '(?<![[:alpha:]])([[:alpha:]])[^[:alpha:]]+(?=[[:alpha:]](?![[:alpha:]]))', '\1', 'g');
  foreach form in array array[plain, joined] loop
    if exists (
      select 1
      from regexp_split_to_table(regexp_replace(form, '(.)\1{2,}', '\1\1', 'g') || ' ' || regexp_replace(form, '(.)\1+', '\1', 'g'),
                                 '[^a-z\u0900-\u097F\u0B80-\u0BFF]+') as word
      join private.blocked_words b on b.word_hash = md5(word)
    ) then return true; end if;
  end loop;
  return false;
end $$;

create or replace function private.contact_details(t text) returns boolean
language sql immutable set search_path = '' as $$
  -- Links, email addresses and phone numbers: no phishing, and nobody's number on a public wall.
  select t ~* '(https?:|www\.|[a-z0-9-]+\.(com|in|org|net|io|co|me|gg|ly|be|link|xyz|app|dev|site|online|info)(/|\M))'
      or t ~* '[a-z0-9._%+-]+\s*@\s*[a-z0-9.-]+'
      or regexp_replace(t, '[\s().+-]', '', 'g') ~ '\d{10}'
$$;

/* Add a word to the filter:  select private.block_word('example'); */
create or replace function private.block_word(word text) returns void
language sql set search_path = '' as $$
  insert into private.blocked_words
  select md5(regexp_replace(lower(btrim(word)), '(.)\1{2,}', '\1\1', 'g')) union select md5(regexp_replace(lower(btrim(word)), '(.)\1+', '\1', 'g'))
  on conflict do nothing
$$;
-- The first list, stored as fingerprints so this public file does not spell the words out.
insert into private.blocked_words (word_hash)
select v.h from (values
    ('00abd98be8f1e55ad1d73feb9aa6378e'), ('02293edfe0af940538e6d46f00ffc48e'), ('070bff8a9e240b11ee6b41e7d92b41ba'),
    ('0b28572ad58a2662c77825de2b39c00d'), ('0b9a54438fba2dc0d39be8f7c6c71a58'), ('0e40a767e28918891824e918e887eddb'),
    ('0fa5b7fe00f626a5498f1714b600e84a'), ('0fa9d94de8921144b76e47749b4a168b'), ('0fafe0242e13e2ad17e1e653ed89b0dc'),
    ('1310458671c371fbd88968fd3f632e5e'), ('17038e455fab3053ba5ea2b04a69a6e7'), ('1961ae749d853643ffb1093ae0130438'),
    ('19876fc50e51ba427418f884ba64c288'), ('19b171677358a3ab4839b0a704971adb'), ('1d123b3c5603b87fd84e1a48ba0bed6c'),
    ('1ec9e05676290daa49e7f0b29700f9dd'), ('269b42acb3a371b818d716e017509c10'), ('26da6a692505a764694a548f3ab62493'),
    ('280ec96ed23f6651af557dfe6c84b668'), ('2b522a9188981ab0f8be485c469958b7'), ('2c3643c46438538d218757a7a0fb4a98'),
    ('2c3d50fe3594e31f8838993d27ebafb3'), ('2ce57325ded47d982428d1f7c00c86bd'), ('2f59f73a872b4967ee29e5e2a306c571'),
    ('2f8d4aea377fd1fe59f1a9e84a0eb081'), ('316928e0d260556eaccb6627f2ed657b'), ('32b1b6b90608cc6ebcdef12e2bec9282'),
    ('32d402af2f86d87d33eeac0829bd324a'), ('395caa8a759a99ba797aab58f78d4c15'), ('3b9cdac32c16ad7e3a368db9985f202c'),
    ('3d3817de53ed48d3339093ac676bf54e'), ('3e12ec4d994fefe424c88687d738a874'), ('402b5d70ae11bf5e9df899ed156420ce'),
    ('417a03c28ab52b3ad6c63ac3ac4296b6'), ('441e9f45c70e71045a4624552ad38f2a'), ('46d0cb1bff872c6b47284a3de08cf04f'),
    ('46fb5e5a290af210bd4697070b0f58a6'), ('4f3c00fe982564ba8d799b568081da78'), ('4f41d2b97bc946b326b2eb1f68890cce'),
    ('5187942d399d4ed244068db70a11319e'), ('52fb9dccfeae3a4f88b5f9399de183e6'), ('54adc7b9f243d0ec25757f30ff43909f'),
    ('56e9856a3d87d13ce92bd3c7435f6a44'), ('5808d9b95d7c1f097d6d190e5f45882f'), ('594a2cf93c2c97928a077044ffbce60c'),
    ('5b880fb36fe4ca2275d86930e95e4725'), ('607e186f018a7f6e5f785ed6bf5d2e1a'), ('61d91d44a0379c4c619b00f62e0420fc'),
    ('6408ddb691f9fdaf6eb417bb47b4205c'), ('664d8c818cf5ea6c2161423400113942'), ('672ba1c58a3534cefd97a4b67334b348'),
    ('68a9fa7181133da3bcd1dc485ebc8ba8'), ('69b4d5ce9d769080675275b66a82fdb7'), ('6a25ff102c71d1fbac0d42b240dfbcd7'),
    ('6b8d5830b15be18f8b3f8c70a7d9f02b'), ('6bd87bb52a6919433bb597c691fce797'), ('6d49ffce56cf40873f64924a69b21476'),
    ('706ff2ada4d7e3d32b7962f52fa2fce8'), ('7229e6bf22ad4538741f5d2442e7be70'), ('7243603c2d7491b050877299c6893cdd'),
    ('7a6e3e7dd30eb1e3b61716af0e54d4a2'), ('7fc3b22c7a321faef813457e58bf25e5'), ('8001012b15babf62b92140c52aa32b64'),
    ('8147cef727ece9ea38c84dbb9342a044'), ('823299e0dbcad6c1e15131c322905248'), ('8332189037ebe7b280743783345c6f5c'),
    ('83671855f629fe8deb43fdbf6647e97d'), ('8478ed6c7592fbac08301b73c7aa2bcd'), ('8561b0da13f41d736812e2f12b078a40'),
    ('86735522ddf4ed87b636ac84a8d539a7'), ('86afa1da3bb59ce45d101bd86120d208'), ('86f37b9f93bc7852cd8a8da2aa7adebc'),
    ('89e55d4f580dd044088b9a003110b37a'), ('8d70e0d1acb06b4648c7aa8927509660'), ('8e7a00f1daf1c2b7015459dd686856c2'),
    ('8f417880f0fefc4daa56e679b99cbf51'), ('8fde00143740768e9509168abaf70846'), ('9268d0b2d17670598c70045b0c7abf38'),
    ('9271d6eecedd55fcfa6143a33029d496'), ('92a3f81f6a1b03b5dc11304f7a1f011d'), ('92f2609f2f42ebb9e956056262bceff5'),
    ('92fdd1d209207342e74ddcdb9b108802'), ('942438bf9cd51cf0d0077b3eddddacf1'), ('94d140dc5d3c3b77c0d683d397364533'),
    ('9542d7c604af64ad62ad0116dbc22ed3'), ('9584caa02bf005913eccbc9362077f32'), ('96326ff1d7999f7dd6a19d524fd776da'),
    ('964d72e72d053d501f2949969849b96c'), ('983946e78bf478851c98a71ed2954ea3'), ('99754106633f94d350db34d548d6091a'),
    ('9caca7f2d136593e6f5a7e505dbe62b9'), ('a11c1e7006223a2a80bd295e96566d6e'), ('a3911fb0c6cb6cc857e2aed25f17e168'),
    ('a6ab927538c392303c3d88287ac0d099'), ('a7894bf1bbb0db0ff1e401a8c38d8b84'), ('a9603eec66f6f55210693b0ef1f315ad'),
    ('a9bae04b9331b572bc9e2f2bebb387c6'), ('aabc6da1392b193bab01b0c7abe979ed'), ('aac0a9daa4185875786c9ed154f0dece'),
    ('acc6f2779b808637d04c71e3d8360eeb'), ('ad0e9d5ed077db5266ff315985114a4f'), ('adbf67b0c537a89e68b347a574c0b809'),
    ('aecb0425676c467eb5b66909347888a4'), ('b0d7afc8ffd4ec4150ce9bba29f20969'), ('b187f5e6c83d64d9bd7c6fc602e9b132'),
    ('b52b073595ccb35eaebb87178227b779'), ('bafda5e5b344e0667b6a0d88e54ff424'), ('bbf4cf5c9c38f3b3c0ff13f0216cd275'),
    ('bd4191c6fefeab64f3c5bdd6b8302e31'), ('bdd4021f9a108d5320b90f478586006a'), ('bf4b3ba0692b4378406f3df1df1e326a'),
    ('bf4b7336538de8c86aa71732ab9db5ac'), ('c02b7d24a066adb747fdeb12deb21bfa'), ('c29b0f2822df70edc474f6f47d3c0dc3'),
    ('c2fc2f64438b1eb36b7e244bdb7bd535'), ('c35312fb3a7e05b7a44db2326bd29040'), ('c3cddc06b76cb9c26222b0cf119083c7'),
    ('c592eff5625d551b0c5be656377ff871'), ('c7cbbf3de4782a8e8fb3db96993f3c3a'), ('c8e2ecd09a56ff137ea204e648e6cadc'),
    ('ca878d73e9d86a56f68a453a72ba87da'), ('cb205edee16b24366c871cf55e781346'), ('cd4e05e7d2043b56b4dc38a64b03af7d'),
    ('cdabd06fcbf5e962dbacab6cdc42d706'), ('cf2a663b67ea93740c80cb12d685b135'), ('cf9a879316551295f08c3b7a94d45598'),
    ('d06f7015a1c906d5d739328c2952bcc5'), ('d091fccc62e2d24ab101dbe01ce844f6'), ('d15b0ff178b085c809d334f5c5850eab'),
    ('d24a98fdc3760325314cc68823406dfd'), ('d5fb9550484f77bfebbb2656084d0e82'), ('db1901f608db62c3dc2caf3be8bfbec1'),
    ('dd5079cc300c7a5400935c5c0f5a2203'), ('df4e1407f458f8d90accec35a56139db'), ('e62a73b624eabdc6b7be5aa724b48400'),
    ('e81741dd2548f2ae5370eba53670f753'), ('e97b03344e086fb3e73a2864596d422b'), ('eb79afe1d40d517cb2b2243b4686615a'),
    ('ec1a08ca25857e260784856b3556804d'), ('ee2a23af409b352d8f1819405bc770b2'), ('efde81f569ccb7211e56a522b8b55e5b'),
    ('f204805aa069c3b959e2a884b9bc0bd8'), ('f490156fa5a1a6e1fe67192326924748'), ('f4bf2c510a1d8cd852a707fd4a7a967d'),
    ('f5d1d7139dcb987ac4dae533d3487fd6'), ('f8348c51969a23e642a39d958a0d1d17'), ('fa08ce1a44a09285de6abca0b8923b29'),
    ('fe15f6eb726e4e1c250635dd36583c96'), ('fe325cf304ee9155d513be1044bf064b'), ('fea321ba42e9f3c587f652f07c7f19d4'),
    ('fec9e062a824e7c442575794f942165d')
) as v(h)
on conflict do nothing;

-- ------------------------------------------------------------------ who may take part
create or replace function private.may_play() returns boolean
language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null
     and coalesce((select s.multiplayer from public.site_switches s where s.id), false)
     and not exists (select 1 from private.player_bans b where b.player_id = (select auth.uid()) and b.until > now())
$$;

-- ------------------------------------------------------------------ players
alter table public.player_profiles
  add column if not exists avatar text not null default 'kenney-medium',
  add column if not exists skin text not null default 'skater-masculine',
  add column if not exists car_color text not null default '#b3221d',
  add column if not exists bio text not null default '',
  add column if not exists signing_key text,
  add column if not exists created_at timestamptz not null default now();
alter table public.player_profiles drop constraint if exists player_profiles_shape_check;
alter table public.player_profiles add constraint player_profiles_shape_check check (
  avatar in ('casual-hoodie', 'kenney-medium', 'kenney-feminine', 'kenney-large', 'kenney-small')
  and skin in ('adventurer', 'skater-masculine', 'skater-feminine', 'cyborg-feminine', 'criminal-masculine')
  and car_color ~ '^#[0-9a-fA-F]{6}$'
  and char_length(bio) <= 140
  and (signing_key is null or signing_key ~ '^[A-Za-z0-9_-]{87}$')
) not valid;
alter table public.player_profiles enable row level security;
-- Nobody reads or writes this table directly, so nobody can download the list of players.
drop policy if exists "Authenticated users can read player profiles" on public.player_profiles;
drop policy if exists "Users can insert their own profile" on public.player_profiles;
drop policy if exists "Users can update their own profile" on public.player_profiles;
revoke all on public.player_profiles from anon, authenticated;

/* Saves the caller's own card. `p_key` is the public half of the key their browser signs movement with. */
create or replace function public.enter_campus(
  p_name text, p_shirt text, p_car text, p_avatar text, p_skin text, p_bio text, p_key text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  nice_name text := private.tidy(p_name, 20);
  nice_bio text := private.tidy(p_bio, 140);
begin
  if not private.may_play() then return jsonb_build_object('ok', false, 'error', 'Multiplayer is closed right now.'); end if;
  if nice_name !~ '^[A-Za-z0-9 _.-]{2,20}$' then
    return jsonb_build_object('ok', false, 'field', 'name', 'error', 'Use 2 to 20 letters, numbers, spaces, _, - or .');
  end if;
  if regexp_replace(lower(nice_name), '[^a-z]', '', 'g') ~ '(admin|moderator|official|principal|security|^(system|support|staff|ssn|mod|hod|dean|police)$)' or private.unkind(nice_name) or private.contact_details(nice_name) then
    return jsonb_build_object('ok', false, 'field', 'name', 'error', 'Please choose a different name.');
  end if;
  if private.unkind(nice_bio) or private.contact_details(nice_bio) then nice_bio := ''; end if;
  if exists (select 1 from public.player_profiles p where p.id = me and p.updated_at > now() - interval '700 milliseconds') then
    return jsonb_build_object('ok', false, 'error', 'Wait a second and save again.');
  end if;
  insert into public.player_profiles as p (id, display_name, accent_color, car_color, avatar, skin, bio, signing_key, updated_at)
  values (me, nice_name, p_shirt, p_car, p_avatar, p_skin, nice_bio, p_key, now())
  on conflict (id) do update set display_name = excluded.display_name, accent_color = excluded.accent_color, car_color = excluded.car_color,
    avatar = excluded.avatar, skin = excluded.skin, bio = excluded.bio, signing_key = excluded.signing_key, updated_at = now();
  return jsonb_build_object('ok', true, 'name', nice_name, 'bio', nice_bio, 'rev', (extract(epoch from now()) * 1000)::bigint);
exception when check_violation then
  return jsonb_build_object('ok', false, 'error', 'That outfit could not be saved.');
end $$;

/* Cards for people the caller has already met, by id. There is no way to list everyone. */
create or replace function public.who_is(p_ids uuid[]) returns table (
  id uuid, display_name text, accent_color text, car_color text, avatar text, skin text, bio text, signing_key text, rev bigint
)
language sql stable security definer set search_path = '' as $$
  select p.id, p.display_name, p.accent_color, p.car_color, p.avatar, p.skin, p.bio, p.signing_key, (extract(epoch from p.updated_at) * 1000)::bigint
  from public.player_profiles p
  where private.may_play() and p.id = any (p_ids[1:50])
    and not exists (select 1 from private.player_bans b where b.player_id = p.id and b.until > now())
$$;

-- ------------------------------------------------------------------ chat
/* The only way to say something. The name comes from the caller's own card, so nobody can speak as somebody else. */
create or replace function public.say(p_room int, p_text text, p_x real, p_z real) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  words text := private.tidy(p_text, 161);
  who text;
  spoken record;
  line bigint;
begin
  if not private.may_play() then return jsonb_build_object('ok', false, 'error', 'Multiplayer is closed right now.'); end if;
  if not coalesce((select s.chat from public.site_switches s where s.id), false) then
    return jsonb_build_object('ok', false, 'error', 'Chat is closed right now.');
  end if;
  if words = '' then return jsonb_build_object('ok', false, 'error', 'Enter a message.'); end if;
  if char_length(words) > 160 then return jsonb_build_object('ok', false, 'error', 'Keep it under 160 characters.'); end if;
  if p_room is null or p_room not between 1 and 20 or not (coalesce(p_x, 'NaN') between -1500 and 1500) or not (coalesce(p_z, 'NaN') between -1500 and 1500) then
    return jsonb_build_object('ok', false, 'error', 'That did not send. Try again.');
  end if;
  if private.contact_details(words) then return jsonb_build_object('ok', false, 'error', 'Links, emails and phone numbers can’t be shared here.'); end if;
  if private.unkind(words) then return jsonb_build_object('ok', false, 'error', 'Keep it friendly. That message was not sent.'); end if;

  -- One at a time per person, or parallel requests would slip past the limits below.
  perform pg_advisory_xact_lock(hashtextextended(me::text, 7));
  select max(c.created_at) as latest, count(*) filter (where c.created_at > now() - interval '10 seconds') as burst, count(*) as minute,
         bool_or(c.body = words and c.created_at > now() - interval '20 seconds') as repeated
    into spoken from private.chat_log c where c.sender_id = me and c.created_at > now() - interval '1 minute';
  if spoken.latest > now() - interval '900 milliseconds' or spoken.burst >= 5 or spoken.minute >= 15 then
    return jsonb_build_object('ok', false, 'error', 'Slow down a little.');
  end if;
  if spoken.repeated then return jsonb_build_object('ok', false, 'error', 'You just said that.'); end if;

  select p.display_name into who from public.player_profiles p where p.id = me;
  if who is null then return jsonb_build_object('ok', false, 'error', 'Pick a name first.'); end if;
  insert into private.chat_log (sender_id, sender_name, body, room) values (me, who, words, p_room) returning id into line;
  -- Kept for three days so reports can be checked, then gone.
  if line % 20 = 0 then delete from private.chat_log c where c.created_at < now() - interval '3 days'; end if;
  perform realtime.send(
    jsonb_build_object('id', 'line-' || line, 'senderId', me, 'senderName', who, 'text', words, 'x', p_x, 'z', p_z, 'ts', (extract(epoch from now()) * 1000)::bigint),
    'chat', 'ssn-campus-chat-' || p_room, true);
  return jsonb_build_object('ok', true, 'id', 'line-' || line, 'text', words);
end $$;

-- ------------------------------------------------------------------ live channels
-- Rooms carry signed movement. Chat channels can be heard but never written to by a browser: only say() speaks there.
do $$
declare p record;
begin
  for p in select policyname from pg_policies where schemaname = 'realtime' and tablename = 'messages' and policyname ilike '%campus%' loop
    execute format('drop policy %I on realtime.messages', p.policyname);
  end loop;
end $$;
create policy "campus: hear rooms and chat" on realtime.messages for select to authenticated
  using (realtime.topic() ~ '^ssn-campus-(room|chat)-([1-9]|1[0-9]|20)$' and (select private.may_play()));
create policy "campus: move in rooms" on realtime.messages for insert to authenticated
  with check (realtime.topic() ~ '^ssn-campus-room-([1-9]|1[0-9]|20)$' and (select private.may_play()));

-- ------------------------------------------------------------------ blocks and friends
create table if not exists public.player_blocks (
  blocker_id uuid not null references auth.users (id) on delete cascade,
  blocked_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create table if not exists public.friend_requests (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users (id) on delete cascade,
  recipient_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (sender_id <> recipient_id)
);
create unique index if not exists friend_requests_pending_pair_idx on public.friend_requests (least(sender_id, recipient_id), greatest(sender_id, recipient_id)) where status = 'pending';
create index if not exists friend_requests_recipient_idx on public.friend_requests (recipient_id, status);
create index if not exists friend_requests_sender_idx on public.friend_requests (sender_id, created_at desc);
create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  user_a uuid not null references auth.users (id) on delete cascade,
  user_b uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  check (user_a < user_b),
  unique (user_a, user_b)
);
create index if not exists friendships_user_b_idx on public.friendships (user_b);
alter table public.player_blocks enable row level security;
alter table public.friend_requests enable row level security;
alter table public.friendships enable row level security;
do $$
declare p record;
begin
  -- Clears every older rule on these three tables, including the one that let anyone create a friendship.
  for p in select tablename, policyname from pg_policies where schemaname = 'public' and tablename in ('player_blocks', 'friend_requests', 'friendships') loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;
revoke all on public.player_blocks, public.friend_requests, public.friendships from anon, authenticated;
grant select, delete on public.player_blocks, public.friendships to authenticated;
grant select on public.friend_requests to authenticated;
create policy "See your own blocks" on public.player_blocks for select to authenticated using ((select auth.uid()) = blocker_id);
create policy "Lift your own blocks" on public.player_blocks for delete to authenticated using ((select auth.uid()) = blocker_id);
create policy "See requests you are part of" on public.friend_requests for select to authenticated using ((select auth.uid()) in (sender_id, recipient_id));
create policy "See your own friendships" on public.friendships for select to authenticated using ((select auth.uid()) in (user_a, user_b));
create policy "End your own friendships" on public.friendships for delete to authenticated using ((select auth.uid()) in (user_a, user_b));

create or replace function public.block_player(p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null or p_id is null or p_id = me or not exists (select 1 from public.player_profiles p where p.id = p_id) then return false; end if;
  insert into public.player_blocks (blocker_id, blocked_id) values (me, p_id) on conflict do nothing;
  delete from public.friendships f where f.user_a = least(me, p_id) and f.user_b = greatest(me, p_id);
  update public.friend_requests r set status = 'cancelled', updated_at = now()
   where r.status = 'pending' and ((r.sender_id = me and r.recipient_id = p_id) or (r.sender_id = p_id and r.recipient_id = me));
  return true;
end $$;

create or replace function public.send_friend_request(p_to uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if not private.may_play() then return jsonb_build_object('ok', false, 'error', 'Multiplayer is closed right now.'); end if;
  if p_to is null or p_to = me or not exists (select 1 from public.player_profiles p where p.id = p_to)
     or exists (select 1 from public.player_blocks b where (b.blocker_id = p_to and b.blocked_id = me) or (b.blocker_id = me and b.blocked_id = p_to)) then
    return jsonb_build_object('ok', false, 'error', 'That request could not be sent.');
  end if;
  if exists (select 1 from public.friendships f where f.user_a = least(me, p_to) and f.user_b = greatest(me, p_to)) then
    return jsonb_build_object('ok', false, 'error', 'You are already friends.');
  end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text, 8));
  if (select count(*) from public.friend_requests r where r.sender_id = me and r.created_at > now() - interval '1 hour') >= 20
     -- Someone who said no is not asked again for a day.
     or exists (select 1 from public.friend_requests r where r.sender_id = me and r.recipient_id = p_to and r.status = 'rejected' and r.updated_at > now() - interval '1 day') then
    return jsonb_build_object('ok', false, 'error', 'That is enough requests for now.');
  end if;
  insert into public.friend_requests (sender_id, recipient_id) values (me, p_to);
  return jsonb_build_object('ok', true);
exception when unique_violation then
  return jsonb_build_object('ok', false, 'error', 'There is already a request between you two.');
end $$;

drop function if exists public.respond_friend_request(uuid, text);
create function public.respond_friend_request(p_request_id uuid, p_action text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  asked public.friend_requests%rowtype;
begin
  if me is null then return jsonb_build_object('ok', false, 'error', 'Sign in first.'); end if;
  select * into asked from public.friend_requests r where r.id = p_request_id and r.status = 'pending' for update;
  -- Only the person who was asked can accept or refuse, and only the person who asked can cancel.
  if not found or not ((p_action in ('accepted', 'rejected') and asked.recipient_id = me) or (p_action = 'cancelled' and asked.sender_id = me)) then
    return jsonb_build_object('ok', false, 'error', 'That request is no longer open.');
  end if;
  update public.friend_requests r set status = p_action, updated_at = now() where r.id = asked.id;
  if p_action = 'accepted' then
    insert into public.friendships (user_a, user_b) values (least(asked.sender_id, asked.recipient_id), greatest(asked.sender_id, asked.recipient_id)) on conflict do nothing;
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- ------------------------------------------------------------------ reports
/* Keeps what the person last said, taken from the log and not from whoever reports them. */
create or replace function public.report_player(p_id uuid, p_category text, p_details text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  who text;
begin
  if me is null then return jsonb_build_object('ok', false, 'error', 'Sign in first.'); end if;
  select p.display_name into who from public.player_profiles p where p.id = p_id;
  if who is null or p_id = me then return jsonb_build_object('ok', false, 'error', 'That person could not be found.'); end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text, 9));
  if (select count(*) from private.player_reports r where r.reporter_id = me and r.created_at > now() - interval '1 hour') >= 10
     or exists (select 1 from private.player_reports r where r.reporter_id = me and r.reported_id = p_id and r.created_at > now() - interval '10 minutes') then
    return jsonb_build_object('ok', false, 'error', 'You already reported this. Thank you.');
  end if;
  insert into private.player_reports (reporter_id, reported_id, reported_name, category, details, last_messages)
  values (me, p_id, who, p_category, private.tidy(p_details, 300), coalesce((
    select jsonb_agg(jsonb_build_object('at', l.created_at, 'text', l.body) order by l.created_at)
    from (select c.created_at, c.body from private.chat_log c where c.sender_id = p_id order by c.created_at desc limit 10) l), '[]'::jsonb));
  return jsonb_build_object('ok', true);
exception when check_violation then
  return jsonb_build_object('ok', false, 'error', 'Choose a reason.');
end $$;

/* For you, in the SQL editor:  select private.ban('player id', 'reason', 7);  leaves them out for seven days. */
create or replace function private.ban(p_id uuid, p_reason text default '', p_days int default 36500) returns text
language plpgsql set search_path = '' as $$
begin
  insert into private.player_bans (player_id, until, reason) values (p_id, now() + make_interval(days => p_days), p_reason)
  on conflict (player_id) do update set until = excluded.until, reason = excluded.reason;
  update private.player_reports set handled = true where reported_id = p_id;
  -- Ends their session, so the ban holds as soon as their current token runs out.
  begin delete from auth.sessions s where s.user_id = p_id; exception when others then null; end;
  return 'Banned.';
end $$;

-- ------------------------------------------------------------------ leftovers and permissions
drop function if exists public.claim_vehicle_seat(text, int, text);
drop function if exists public.release_vehicle_seat(text);
drop table if exists public.vehicle_seats;
drop table if exists public.player_reports;

revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function private.may_play() to authenticated;
revoke all on function
  public.enter_campus(text, text, text, text, text, text, text), public.who_is(uuid[]), public.say(int, text, real, real), public.block_player(uuid),
  public.send_friend_request(uuid), public.respond_friend_request(uuid, text), public.report_player(uuid, text, text)
from public, anon;
grant execute on function
  public.enter_campus(text, text, text, text, text, text, text), public.who_is(uuid[]), public.say(int, text, real, real), public.block_player(uuid),
  public.send_friend_request(uuid), public.respond_friend_request(uuid, text), public.report_player(uuid, text, text)
to authenticated;

commit;

-- Every line should say true.
select 'Outsiders cannot read players' as check, not has_table_privilege('anon', 'public.player_profiles', 'select') as ok
union all select 'Visitors cannot download the player list', not has_table_privilege('authenticated', 'public.player_profiles', 'select')
union all select 'Nobody can add themselves as a friend', not has_table_privilege('authenticated', 'public.friendships', 'insert')
union all select 'Chat log and reports are private', not has_table_privilege('authenticated', 'private.chat_log', 'select') and not has_table_privilege('authenticated', 'private.player_reports', 'select')
union all select 'Browsers cannot write to chat directly', not exists (select 1 from pg_policies where schemaname = 'realtime' and tablename = 'messages' and cmd in ('INSERT', 'ALL') and with_check ilike '%chat%')
union all select 'Every public table has its access rules on', not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity);
