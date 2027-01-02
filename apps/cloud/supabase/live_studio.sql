-- Apply after room_files.sql. Only the authenticated gateway supplies the actor.
begin;
create index if not exists clips_stream_recent on plyt13.clips(stream,created desc);
create or replace function public.plyt_studio(task text,actor_id uuid,p jsonb)
returns jsonb language plpgsql security definer
set search_path=pg_catalog,plyt13,pg_temp as $$
declare
  sid uuid := (p->>'streamId')::uuid;
  target uuid;
  owner_id uuid;
  out_id uuid;
  recent jsonb;
  duration integer;
begin
  perform must(exists(select from users where id=actor_id),'PROFILE_REQUIRED');
  if task='popular' then
    -- Keep the back branch's like ordering; use comments and views to break ties.
    select jsonb_agg(to_jsonb(q)-'object_key') into recent from (
      select c.*,exists(select from likes where actor=actor_id and clip=c.id) as liked
      from cards c where c.visibility='public' and not blocked(actor_id,c.actor)
      order by c.like_count desc,c.comment_count desc,c.views desc,c.created desc,c.id desc
      limit least(50,greatest(1,coalesce((p->>'limit')::int,20)))
      offset greatest(0,coalesce((p->>'cursor')::int,0))
    ) q;
    return coalesce(recent,'[]'::jsonb);
  end if;
  if task='games' then
    select jsonb_agg(q) into recent from (
      select btrim(s.game) as name,count(*) as count
      from streams s join lives l on l.id=s.live
      where s.ended is null and s.state='live' and l.ended is null
        and nullif(btrim(s.game),'') is not null and not blocked(actor_id,s.actor)
      group by btrim(s.game) order by count(*) desc,1 limit 5
    ) q;
    return coalesce(recent,'[]'::jsonb);
  end if;
  select l.room,s.actor into target,owner_id from streams s join lives l on l.id=s.live
    where s.id=sid;
  perform must(found and member_of(actor_id,target) and not blocked(actor_id,owner_id),'NOT_FOUND');
  if task='list' then
    select jsonb_agg(to_jsonb(q)-'object_key') into recent from (
      select c.*,exists(select from likes where actor=actor_id and clip=c.id) as liked from cards c where c.stream=sid and c.visibility='public'
        and not blocked(actor_id,c.actor) order by c.created desc limit 30
    ) q;
    return jsonb_build_object('items',coalesce(recent,'[]'::jsonb),'publisher',owner_id);
  end if;
  perform must(task='save','INVALID_INPUT');
  duration := (p->>'durationMs')::integer;
  perform must(duration between 1000 and 120000 and p->>'visibility' in ('private','public')
    and length(btrim(p->>'title')) between 1 and 80,'INVALID_INPUT');
  perform must((p->>'objectKey') ~ ('^'||actor_id::text||'/studio/[a-f0-9-]{36}[.](webm|mp4)$'),'INVALID_INPUT');
  perform must(exists(select from streams where id=sid and (ended is null or ended>now()-interval '5 minutes')),'EDIT_EXPIRED');
  perform 1 from users where id=actor_id for update;
  perform must((select count(*) from clips where actor=actor_id and object_key like actor_id::text||'/studio/%')<30,'CLIP_LIMIT');
  insert into clips(actor,title,stream,duration_ms,visibility,object_key)
    values(actor_id,btrim(p->>'title'),sid,duration,p->>'visibility',p->>'objectKey')
    returning id into out_id;
  return jsonb_build_object('clipId',out_id);
end $$;
revoke all on function public.plyt_studio(text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.plyt_studio(text,uuid,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
