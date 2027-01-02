-- Disposable DB only, after the v1.3 migrations. Roll back all fixtures.
begin;
set local search_path=pg_catalog,plyt13,pg_temp;
do $$
declare
 a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid();
 r uuid; l uuid; s uuid; payload jsonb; results jsonb;
begin
 insert into auth.users(id) values(a),(b),(outsider);
 insert into users(id,name) values(a,'진행자'),(b,'관전자'),(outsider,'외부인');
 insert into rooms(owner,title) values(a,'방송 테스트') returning id into r;
 insert into members(room,actor) values(r,a),(r,b);
 insert into lives(room) values(r) returning id into l;
 insert into streams(live,actor,title,game,state) values(l,a,'결승전','테스트 게임','live') returning id into s;
 payload:=jsonb_build_object('streamId',s,'durationMs',1000,'title','비공개 영상','visibility','private','objectKey',b::text||'/studio/'||gen_random_uuid()::text||'.webm');
 perform public.plyt_studio('save',b,payload);
 perform must(jsonb_array_length(public.plyt_studio('list',a,payload)->'items')=0,'PRIVATE_LEAK');
 payload:=payload||jsonb_build_object('visibility','public','objectKey',b::text||'/studio/'||gen_random_uuid()::text||'.mp4');
 perform public.plyt_studio('save',b,payload);
 results:=public.plyt_studio('popular',a,'{"limit":20}');
 perform must(jsonb_array_length(results)=1 and not ((results->0) ? 'object_key'),'POPULAR_FAILED');
 perform must(jsonb_array_length(public.plyt_studio('popular',a,'{"cursor":"1"}'))=0,'PAGE_FAILED');
 perform must((public.plyt_worker('resolve',jsonb_build_object('userId',a,'clipId',results->0->>'id'))->>'objectKey')=payload->>'objectKey','PLAYBACK_FAILED');
 results:=public.plyt_studio('list',a,payload);
 perform must(jsonb_array_length(results->'items')=1 and not ((results->'items'->0) ? 'object_key'),'LIST_FAILED');
 perform must(jsonb_array_length(public.plyt_studio('games',a,'{}'))>0,'GAMES_FAILED');
 begin
   perform public.plyt_studio('list',outsider,payload); raise exception 'UNAUTHORIZED_ACCESS';
 exception when others then if sqlerrm<>'NOT_FOUND' then raise; end if; end;
 begin
   perform public.plyt_studio('save',a,payload); raise exception 'WRONG_OWNER';
 exception when others then if sqlerrm<>'INVALID_INPUT' then raise; end if; end;
 begin
   perform public.plyt_studio('save',b,payload||'{"durationMs":120001}'); raise exception 'BAD_WINDOW';
 exception when others then if sqlerrm<>'INVALID_INPUT' then raise; end if; end;
 perform must(not has_function_privilege('authenticated','public.plyt_studio(text,uuid,jsonb)','execute'));
end $$;
rollback;
