-- PLYT v1.3 cloud extensions. 기존 v1.3 설치 후 실행.
begin;
create or replace function public.plyt_extra(task text,p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=pg_catalog,plyt13,pg_temp as $$
declare u uuid:=(p->>'userId')::uuid; r uuid:=(p->>'roomId')::uuid; y uuid:=(p->>'id')::uuid; v jsonb;
begin
 if task='test_cleanup' then
  perform must(exists(select from auth.users where id=u and raw_app_meta_data->>'plyt_run'=p->>'run' and email like 'plyt-test-%@example.com'));
  perform must(not exists(select from members m join auth.users a on a.id=m.actor where m.room=r and a.raw_app_meta_data->>'plyt_run' is distinct from p->>'run'));
  delete from rooms where id=r and owner=u and title='PLYT test '||(p->>'run');
  perform must(found,'TEST_ROOM_ONLY');
 elsif task='retire' then
  perform must(exists(select from users where id=u));
  perform must(not exists(select from streams where actor=u and ended is null),'STOP_STREAM_FIRST');
  perform must(not exists(select from rooms where owner=u and peer is null and deleted is null),'TRANSFER_ROOMS_FIRST');
  delete from shares where clip in(select id from clips where actor=u);
  delete from room_clips where clip in(select id from clips where actor=u);
  update clips set visibility='private' where actor=u;
  delete from edges where src=u or dst=u;
  delete from invites where actor=u or recipient=u;
  delete from members where actor=u;
  delete from tickets where actor=u;
  delete from connections where actor=u;
  update users set name='탈퇴_'||left(replace(u::text,'-',''),16),bio='',avatar=null,effects='{}',seen=null where id=u;
  insert into retired_accounts values(u) on conflict do nothing;
 elsif task='access' then
  perform must(exists(select from connections d join streams s on s.id=d.stream join lives l on l.id=s.live where d.id=y and d.actor=u and s.ended is null and member_of(u,l.room) and not blocked(u,s.actor)));
 elsif task='asset' then
  select jsonb_build_object('key',object_key) into v from assets f where id=y and status='approved' and
  (actor=u or exists(select from users where avatar=y and not blocked(u,id)) or
   exists(select from rooms where image=y and member_of(u,id)) or
   (usage in ('win','lose','cheer') and not blocked(u,actor) and exists(select from members m where m.actor=f.actor and member_of(u,m.room))));
  perform must(found);return v;
 elsif task='readers' then
  perform must(member_of(u,r));return (select jsonb_agg(jsonb_build_object('userId',actor,'lastReadSeq',read_seq)) from members where room=r);
 else raise exception 'UNKNOWN_TASK';end if;
 return '{"done":true}';
end $$;
create table if not exists plyt13.retired_accounts(id uuid primary key references auth.users on delete cascade);
alter table plyt13.retired_accounts enable row level security;
revoke all on function public.plyt_extra(text,jsonb) from public,anon,authenticated;
grant execute on function public.plyt_extra(text,jsonb) to service_role;
do $$
begin
 if to_regprocedure('plyt13.api_base(integer,jsonb)') is null then
  alter function public.plyt_api(integer,jsonb) set schema plyt13;
  alter function plyt13.plyt_api(integer,jsonb) rename to api_base;
 end if;
end $$;
create or replace function public.plyt_api(op integer,p jsonb default '{}') returns jsonb language plpgsql security definer set search_path=pg_catalog,plyt13,pg_temp as $$
declare u uuid:=auth.uid();r uuid:=coalesce(p->>'conversationId',p->>'roomId')::uuid;
begin
 perform must(not exists(select from retired_accounts where id=u),'ACCOUNT_CLOSED');
 if op=105 then perform must(u is not null);return public.plyt_extra('readers',jsonb_build_object('roomId',r,'userId',u));end if;
 if op=106 then perform must(u is not null and (r is null or member_of(u,r)));return jsonb_build_object('after',coalesce((select max(id) from events where recipient=u or (recipient is null and room=r)),0));end if;
 return api_base(op,p);
end $$;
revoke all on function public.plyt_api(integer,jsonb) from public;
grant execute on function public.plyt_api(integer,jsonb) to anon,authenticated;
notify pgrst,'reload schema';
commit;
select public.plyt_api(82,'{"name":"PLYT_test"}') check_rpc;
