-- Our Dinners: database setup for Supabase.
-- 1. Put your household password between the quotes on the next line.
-- 2. Paste this whole file into Supabase > SQL Editor > Run.
select set_config('meals.new_password', 'PUT-YOUR-PASSWORD-HERE', false);
select set_config('meals.new_key', '__DATA_KEY__', false);

-- It is safe to run again: your plans are kept. Running it with a different password
-- changes the password, and every phone has to type the new one.
--
-- The tables live in the schema `meals`, which the website's public key cannot reach.
-- The website only calls the two public.meals_* functions at the bottom. One checks the
-- password, the other checks the sign-in token that the first one hands out.

create extension if not exists pgcrypto with schema extensions;

create schema if not exists meals;
revoke all on schema meals from public, anon, authenticated;

create table if not exists meals.home (
  id           int primary key default 1 check (id = 1),
  pass_hash    text not null,               -- bcrypt
  data_key     text not null,               -- unlocks recipes.bin on the website
  ver          bigint not null default 0,   -- goes up by one with every save
  failed       int not null default 0,
  locked_until timestamptz
);
create table if not exists meals.sessions (
  token_hash text primary key,
  created_at timestamptz not null default now(),
  seen_at    timestamptz not null default now()
);
create table if not exists meals.docs (
  k   text primary key,
  v   jsonb,                                -- null: removed
  ver bigint not null
);
create index if not exists docs_ver on meals.docs (ver);

alter table meals.home     enable row level security;
alter table meals.sessions enable row level security;
alter table meals.docs     enable row level security;
revoke all on all tables in schema meals from public, anon, authenticated;

do $setup$
declare
  v_pass text := btrim(current_setting('meals.new_password'));
  v_key  text := current_setting('meals.new_key');
begin
  if v_pass = 'PUT-YOUR-' || 'PASSWORD-HERE' then
    raise exception 'Put your own password in line 4 first, then run it again.';
  end if;
  if length(v_pass) < 8 then
    raise exception 'That password is too short. Use at least 8 characters.';
  end if;
  if v_key !~ '^[A-Za-z0-9+/]{43}=$' then
    raise exception 'This copy has no recipe key. Use the setup file made on your own computer.';
  end if;
  insert into meals.home (id, pass_hash, data_key)
  values (1, extensions.crypt(v_pass, extensions.gen_salt('bf', 10)), v_key)
  on conflict (id) do update
    set pass_hash = excluded.pass_hash, data_key = excluded.data_key, failed = 0, locked_until = null;
  delete from meals.sessions;
end $setup$;
select set_config('meals.new_password', '', false), set_config('meals.new_key', '', false);


-- Checks the password. Right: a sign-in token for this device and the recipe key.
-- Eight wrong tries in a row and nobody new can sign in for ten minutes.
create or replace function public.meals_unlock(p_password text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  h        meals.home;
  v_secret text;
begin
  select * into h from meals.home where id = 1 for update;
  if not found then
    return jsonb_build_object('error', 'setup');
  end if;
  if h.locked_until > now() then
    return jsonb_build_object('error', 'wait', 'minutes', ceil(extract(epoch from h.locked_until - now()) / 60));
  end if;
  if h.pass_hash is distinct from extensions.crypt(left(btrim(coalesce(p_password, '')), 200), h.pass_hash) then
    update meals.home
       set failed = case when failed >= 7 then 0 else failed + 1 end,
           locked_until = case when failed >= 7 then now() + interval '10 minutes' end
     where id = 1;
    return jsonb_build_object('error', 'password');
  end if;
  update meals.home set failed = 0, locked_until = null where id = 1;
  delete from meals.sessions where seen_at < now() - interval '1 year';
  v_secret := encode(extensions.gen_random_bytes(24), 'hex');
  insert into meals.sessions (token_hash) values (encode(extensions.digest(v_secret, 'sha256'), 'hex'));
  return jsonb_build_object('token', v_secret, 'key', h.data_key);
end $$;

-- Saves this device's changes, then returns everything that changed since p_since.
create or replace function public.meals_sync(p_token text, p_since bigint default 0, p_items jsonb default '[]'::jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_hash text := encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex');
  v_ver  bigint;
  v_docs jsonb;
begin
  if not exists (select 1 from meals.sessions s where s.token_hash = v_hash) then
    return jsonb_build_object('error', 'signed-out');
  end if;
  update meals.sessions set seen_at = now() where token_hash = v_hash and seen_at < now() - interval '1 day';

  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) > 500 then
    return jsonb_build_object('error', 'too-much');
  end if;
  if jsonb_array_length(p_items) > 0 then
    if exists (select 1 from jsonb_array_elements(p_items) i
                where coalesce(i->>'k', '') !~ '^[a-z]/[A-Za-z0-9_/-]{1,80}$' or length(coalesce(i->>'v', '')) > 4000)
       or (select count(*) from meals.docs) > 20000 then
      return jsonb_build_object('error', 'bad-item');
    end if;
    update meals.home set ver = ver + 1 where id = 1 returning ver into v_ver;   -- also makes saves take turns
    insert into meals.docs (k, v, ver)
    select distinct on (i.v->>'k') i.v->>'k', nullif(i.v->'v', 'null'::jsonb), v_ver
      from jsonb_array_elements(p_items) with ordinality i(v, n)
     order by i.v->>'k', i.n desc
    on conflict (k) do update set v = excluded.v, ver = excluded.ver;
  end if;

  select h.ver into v_ver from meals.home h where h.id = 1;
  select coalesce(jsonb_object_agg(d.k, d.v), '{}'::jsonb) into v_docs
    from meals.docs d
   where d.ver > coalesce(p_since, 0) and d.ver <= v_ver and (d.v is not null or coalesce(p_since, 0) > 0);
  return jsonb_build_object('ver', v_ver, 'docs', v_docs);
end $$;

revoke all on function public.meals_unlock(text) from public;
revoke all on function public.meals_sync(text, bigint, jsonb) from public;
grant execute on function public.meals_unlock(text) to anon, authenticated;
grant execute on function public.meals_sync(text, bigint, jsonb) to anon, authenticated;
notify pgrst, 'reload schema';

select 'Done. Your password is set and the planner is ready.' as result;
