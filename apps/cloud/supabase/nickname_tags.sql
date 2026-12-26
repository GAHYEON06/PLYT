-- Run after PLYT_v1.3.sql and cloud.sql, before deploying the new frontend.
begin;
set local search_path = pg_catalog, plyt13, pg_temp;
set local lock_timeout = '5s';
alter table plyt13.users add column if not exists tag text
  check (tag ~ '^[0-9]{4}$');

-- Keep a short-lived lookup index during the initial backfill, then reuse it.
create unique index if not exists users_handle_idx
  on plyt13.users (lower(normalize(name)), tag);

create or replace function plyt13.assign_tag() returns trigger
language plpgsql set search_path = pg_catalog, plyt13, pg_temp as $$
declare
  nick text := lower(normalize(new.name));
  start_at int := floor(random()*10000)::int;
  candidate text;
begin
  if tg_op = 'UPDATE' and old.tag is not null then
    new.tag := old.tag;
    if lower(normalize(old.name)) = nick then return new; end if;
    start_at := old.tag::int;
  end if;
  -- Serialize assignments for this nickname. The unique index is the final guard.
  perform pg_advisory_xact_lock(13078, hashtext(nick));
  for i in 0..9999 loop
    candidate := lpad(((start_at+i)%10000)::text,4,'0');
    if not exists (select 1 from users f
                   where lower(normalize(f.name))=nick and f.tag=candidate) then
      new.tag := candidate;
      return new;
    end if;
  end loop;
  raise exception 'TAG_SPACE_FULL';
end $$;
revoke all on function plyt13.assign_tag() from public,anon,authenticated;
drop trigger if exists assign_user_tag on plyt13.users;
create trigger assign_user_tag before insert or update of name, tag on plyt13.users
for each row execute function plyt13.assign_tag();
update plyt13.users set tag=null where tag is null;
alter table plyt13.users alter column tag set not null;
drop index if exists plyt13.users_lower_idx;

-- Preserve the v1.3 dispatcher and its permission, profile and block checks.
do $$
begin
  if to_regprocedure('plyt13.dispatch_before_tags(integer,jsonb,uuid)') is null then
    alter function plyt13.dispatch(integer,jsonb,uuid) rename to dispatch_before_tags;
  end if;
end $$;

create or replace function plyt13.dispatch(n int,p jsonb,u uuid) returns jsonb
language plpgsql set search_path = pg_catalog, plyt13, pg_temp as $$
declare
  nick text;
  target uuid;
  result jsonb;
begin
  if n=82 then
    nick := lower(normalize(btrim(p->>'name')));
    return jsonb_build_object('available',coalesce(length(nick) between 2 and 20
      and (select count(*) from users f where lower(normalize(f.name))=nick)<10000,false));
  end if;
  if n=78 and p ? 'handle' then
    perform must(u is not null,'LOGIN_REQUIRED');
    perform must(exists(select 1 from users where id=u),'PROFILE_REQUIRED');
    perform must(right(p->>'handle',5) ~ '^#[0-9]{4}$','INVALID_INPUT');
    nick := lower(normalize(left(p->>'handle',-5)));
    select id into target from users f
      where lower(normalize(f.name))=nick and f.tag=right(p->>'handle',4);
    perform must(found,'NOT_FOUND');
    p := jsonb_build_object('userId', target);
  end if;
  result := dispatch_before_tags(n,p,u);
  if n=78 then
    return result || jsonb_build_object('tag',
      (select tag from users where id=(result->>'userId')::uuid));
  elsif n in (74,75) or (n=84 and p->>'type'='friends') then
    select coalesce(jsonb_agg(item || jsonb_build_object('tag',f.tag) order by pos),'[]'::jsonb)
      into result from jsonb_array_elements(result) with ordinality as t(item,pos)
      join users f on f.id=(item->>'id')::uuid;
  end if;
  return result;
end $$;
revoke all on function plyt13.dispatch(integer,jsonb,uuid) from public,anon,authenticated;
revoke all on function plyt13.dispatch_before_tags(integer,jsonb,uuid) from public,anon,authenticated;
notify pgrst,'reload schema';
commit;

select count(*) as accounts, count(tag) as tagged_accounts,
       to_regclass('plyt13.users_lower_idx') is null as duplicate_names_enabled
from plyt13.users;
