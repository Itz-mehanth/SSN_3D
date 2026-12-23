-- SSN World: news and notifications.
--
-- Run this once in the Supabase SQL editor, after 20261223_people_chat_and_safety.sql. It is safe to run again.
-- The part that talks to phones is the Edge Function in supabase/functions/push/index.ts.
--
-- Who may send to everyone is decided here and nowhere else: a person has to be in private.news_senders, and the only
-- way in is a one-time code that you make in the SQL editor. The website never holds a password or a sending key.

begin;

create table if not exists public.news (
  id bigint generated always as identity primary key,
  title text not null check (char_length(title) between 3 and 60),
  body text not null check (char_length(body) between 3 and 180),
  -- Always a page of this website, never another one.
  link text not null default '/' check (link ~ '^/([A-Za-z0-9_?&=%.-][A-Za-z0-9_?&=%./-]{0,180})?$'),
  created_at timestamptz not null default now()
);
create index if not exists news_time_idx on public.news (created_at desc);
alter table public.news enable row level security;
revoke all on public.news from anon, authenticated;
grant select on public.news to anon, authenticated;
drop policy if exists "Everyone can read the news" on public.news;
create policy "Everyone can read the news" on public.news for select to anon, authenticated using (true);

create table if not exists private.news_senders (
  user_id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '',
  added_at timestamptz not null default now()
);
create table if not exists private.sender_codes (
  code_hash bytea primary key,
  name text not null default '',
  expires_at timestamptz not null default now() + interval '30 minutes'
);
create table if not exists private.sender_tries (user_id uuid not null, at timestamptz not null default now());
create index if not exists sender_tries_idx on private.sender_tries (at);
create table if not exists private.news_log (news_id bigint primary key, sender_id uuid, title text not null, body text not null, at timestamptz not null default now());

-- One row for each browser that allowed notifications.
create table if not exists private.push_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- The browser makers' own delivery services only, so our server can't be aimed at anything else.
  endpoint text not null unique check (char_length(endpoint) <= 600 and endpoint ~
    '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)/[!-~]+$'),
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{87}$'),
  auth text not null check (auth ~ '^[A-Za-z0-9_-]{22}$'),
  news boolean not null default true,
  friends boolean not null default true,
  failures int not null default 0,
  last_news bigint not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists push_devices_user_idx on private.push_devices (user_id);
create index if not exists push_devices_news_idx on private.push_devices (last_news) where news;
create table if not exists private.push_keys (id boolean primary key default true check (id), public_key text not null, private_key jsonb not null);
create table if not exists private.friend_alerts (
  user_id uuid not null references auth.users (id) on delete cascade,
  about uuid not null references auth.users (id) on delete cascade,
  at timestamptz not null default now(),
  primary key (user_id, about)
);
alter table private.news_senders enable row level security;
alter table private.sender_codes enable row level security;
alter table private.sender_tries enable row level security;
alter table private.news_log enable row level security;
alter table private.push_devices enable row level security;
alter table private.push_keys enable row level security;
alter table private.friend_alerts enable row level security;

-- ------------------------------------------------------------------ for you, in the SQL editor
/* Lets one person send to everyone:  select private.sender_code('Mehanth');
   They type the code into Menu > News within 30 minutes. It works once.
   See who can send:   select * from private.news_senders;
   Take it away:       delete from private.news_senders where name = 'Mehanth'; */
create or replace function private.sender_code(p_name text) returns text
language plpgsql volatile set search_path = '' as $$
declare
  letters constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  code text := '';
  random bytea := decode(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'hex');
begin
  -- 16 characters taken from the random bytes of two ids, leaving out the two fixed ones in each.
  for i in 0..31 loop
    continue when i % 16 in (6, 8) or char_length(code) = 16;
    code := code || substr(letters, 1 + get_byte(random, i) % 31, 1);
  end loop;
  delete from private.sender_codes c where c.expires_at < now();
  insert into private.sender_codes (code_hash, name) values (sha256(convert_to(code, 'UTF8')), left(p_name, 40));
  return regexp_replace(code, '(.{4})(?=.)', '\1-', 'g');
end $$;

-- ------------------------------------------------------------------ what a browser may call
create or replace function private.is_sender() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.news_senders s where s.user_id = (select auth.uid()))
$$;

create or replace function public.push_me() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('key', (select k.public_key from private.push_keys k), 'sender', private.is_sender(),
    'devices', case when private.is_sender() then (select count(*) from private.push_devices d where d.news) end)
$$;

create or replace function public.push_save(p_endpoint text, p_p256dh text, p_auth text, p_news boolean, p_friends boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then return jsonb_build_object('ok', false); end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text, 10));
  -- The same browser may come back with a new sign-in. Only it knows the two keys, so nobody can take over somebody's row.
  insert into private.push_devices as d (user_id, endpoint, p256dh, auth, news, friends, last_news)
  values (me, p_endpoint, p_p256dh, p_auth, coalesce(p_news, true), coalesce(p_friends, true), coalesce((select max(n.id) from public.news n), 0))
  on conflict (endpoint) do update set user_id = excluded.user_id, news = excluded.news, friends = excluded.friends, failures = 0
    where d.p256dh = excluded.p256dh and d.auth = excluded.auth;
  if not found then return jsonb_build_object('ok', false); end if;
  delete from private.push_devices d where d.user_id = me and d.id not in (
    select k.id from private.push_devices k where k.user_id = me order by (k.endpoint = p_endpoint) desc, k.created_at desc limit 5);
  return jsonb_build_object('ok', true);
exception when check_violation or not_null_violation then
  return jsonb_build_object('ok', false);
end $$;

create or replace function public.push_forget(p_endpoint text) returns void
language sql security definer set search_path = '' as $$
  delete from private.push_devices d where d.endpoint = p_endpoint and d.user_id = (select auth.uid())
$$;

create or replace function public.become_sender(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  used private.sender_codes%rowtype;
begin
  if me is null then return jsonb_build_object('ok', false, 'error', 'Try again in a moment.'); end if;
  perform pg_advisory_xact_lock(11);
  delete from private.sender_tries t where t.at < now() - interval '1 hour';
  -- Guessing sixteen random characters is hopeless anyway. The limit is per person only, so nobody can lock you out by trying a lot.
  if (select count(*) from private.sender_tries t where t.user_id = me) >= 5 then
    return jsonb_build_object('ok', false, 'error', 'Too many tries. Wait an hour.');
  end if;
  delete from private.sender_codes c
   where c.code_hash = sha256(convert_to(regexp_replace(upper(coalesce(p_code, '')), '[^A-Z0-9]', '', 'g'), 'UTF8')) and c.expires_at > now()
  returning * into used;
  if used.code_hash is null then
    insert into private.sender_tries (user_id) values (me);
    return jsonb_build_object('ok', false, 'error', 'That code is wrong or has run out.');
  end if;
  insert into private.news_senders (user_id, name) values (me, used.name) on conflict (user_id) do update set name = excluded.name;
  return jsonb_build_object('ok', true);
end $$;

/* Puts something on the news list. The Edge Function then delivers it. */
create or replace function public.publish_news(p_title text, p_body text, p_link text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  made bigint;
begin
  if not private.is_sender() then return jsonb_build_object('ok', false, 'error', 'You can’t send to everyone from here.'); end if;
  perform pg_advisory_xact_lock(12);
  if exists (select 1 from private.news_log l where l.at > now() - interval '1 minute') then
    return jsonb_build_object('ok', false, 'error', 'Something was sent less than a minute ago. Wait a little.');
  end if;
  if (select count(*) from private.news_log l where l.at > now() - interval '1 day') >= 8 then
    return jsonb_build_object('ok', false, 'error', 'Eight in a day is the limit. People turn off notifications that come too often.');
  end if;
  insert into public.news (title, body, link) values (private.tidy(p_title, 61), private.tidy(p_body, 181), coalesce(nullif(btrim(p_link), ''), '/')) returning id into made;
  insert into private.news_log (news_id, sender_id, title, body) select n.id, me, n.title, n.body from public.news n where n.id = made;
  return jsonb_build_object('ok', true, 'id', made);
exception when check_violation then
  return jsonb_build_object('ok', false, 'error', 'Use 3 to 60 characters for the title and 3 to 180 for the message.');
end $$;

create or replace function public.withdraw_news(p_id bigint) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_sender() then return false; end if;
  delete from public.news n where n.id = p_id;
  return found;
end $$;

-- ------------------------------------------------------------------ what only the Edge Function may call
create or replace function public.push_keys_get(p_public text default null, p_private jsonb default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  -- The first pair offered is kept for good: changing it would cut off everyone who signed up.
  if p_public is not null then insert into private.push_keys (public_key, private_key) values (p_public, p_private) on conflict do nothing; end if;
  return (select jsonb_build_object('public', k.public_key, 'private', k.private_key) from private.push_keys k);
end $$;

/* The next devices that should hear this news. Each is handed out once, so sending again after a break never doubles up. */
create or replace function public.push_next(p_sender uuid, p_news bigint, p_limit int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  item public.news%rowtype;
  found_devices jsonb;
begin
  if not exists (select 1 from private.news_senders s where s.user_id = p_sender) then return null; end if;
  select * into item from public.news n where n.id = p_news and n.created_at > now() - interval '1 hour';
  if not found then return null; end if;
  with picked as (
    select d.id from private.push_devices d where d.news and d.last_news < p_news order by d.last_news limit least(greatest(p_limit, 1), 500) for update skip locked
  ), marked as (
    update private.push_devices d set last_news = p_news from picked where d.id = picked.id returning d.id, d.endpoint, d.p256dh, d.auth
  )
  select jsonb_agg(to_jsonb(marked)) into found_devices from marked;
  return jsonb_build_object('title', item.title, 'body', item.body, 'link', item.link, 'devices', coalesce(found_devices, '[]'::jsonb),
    'left', (select count(*) from private.push_devices d where d.news and d.last_news < p_news));
end $$;

/* Friends who asked to hear when this person arrives, at most once in three hours for each of them. */
create or replace function public.push_friends(p_user uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  who text;
  devices jsonb;
begin
  select p.display_name into who from public.player_profiles p where p.id = p_user;
  if who is null or exists (select 1 from private.player_bans b where b.player_id = p_user and b.until > now()) then return null; end if;
  with friends as (
    select case when f.user_a = p_user then f.user_b else f.user_a end as id from public.friendships f where p_user in (f.user_a, f.user_b) limit 200
  ), due as (
    insert into private.friend_alerts as a (user_id, about)
    select fr.id, p_user from friends fr where exists (select 1 from private.push_devices d where d.user_id = fr.id and d.friends)
    on conflict (user_id, about) do update set at = now() where a.at < now() - interval '3 hours'
    returning a.user_id
  )
  select jsonb_agg(jsonb_build_object('id', d.id, 'endpoint', d.endpoint, 'p256dh', d.p256dh, 'auth', d.auth)) into devices
  from private.push_devices d join due on due.user_id = d.user_id where d.friends;
  return jsonb_build_object('name', who, 'devices', coalesce(devices, '[]'::jsonb));
end $$;

create or replace function public.push_done(p_gone uuid[], p_failed uuid[]) returns void
language sql security definer set search_path = '' as $$
  delete from private.push_devices d where d.id = any (p_gone);
  update private.push_devices d set failures = d.failures + 1 where d.id = any (p_failed);
  delete from private.push_devices d where d.failures >= 5;
$$;

-- ------------------------------------------------------------------ permissions
revoke all on all tables in schema private from public, anon, authenticated;
revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function private.may_play() to authenticated;
revoke all on function
  public.push_me(), public.push_save(text, text, text, boolean, boolean), public.push_forget(text), public.become_sender(text),
  public.publish_news(text, text, text), public.withdraw_news(bigint),
  public.push_keys_get(text, jsonb), public.push_next(uuid, bigint, int), public.push_friends(uuid), public.push_done(uuid[], uuid[])
from public, anon, authenticated;
grant execute on function
  public.push_me(), public.push_save(text, text, text, boolean, boolean), public.push_forget(text), public.become_sender(text),
  public.publish_news(text, text, text), public.withdraw_news(bigint)
to authenticated;
grant execute on function
  public.push_keys_get(text, jsonb), public.push_next(uuid, bigint, int), public.push_friends(uuid), public.push_done(uuid[], uuid[])
to service_role;

commit;

-- Every line should say true.
select 'Everyone can read the news' as check, has_table_privilege('anon', 'public.news', 'select') as ok
union all select 'Nobody can write news directly', not has_table_privilege('authenticated', 'public.news', 'insert') and not has_table_privilege('authenticated', 'public.news', 'update')
union all select 'The list of phones is private', not has_table_privilege('authenticated', 'private.push_devices', 'select')
union all select 'The sending key is private', not has_table_privilege('authenticated', 'private.push_keys', 'select') and not has_function_privilege('authenticated', 'public.push_keys_get(text, jsonb)', 'execute')
union all select 'Only the server can fetch phones to send to', not has_function_privilege('authenticated', 'public.push_next(uuid, bigint, int)', 'execute') and not has_function_privilege('anon', 'public.push_friends(uuid)', 'execute')
union all select 'Only you can make sender codes', not has_function_privilege('authenticated', 'private.sender_code(text)', 'execute');
