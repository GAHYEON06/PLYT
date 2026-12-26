-- PLYT v1.3 | Supabase SQL Editor | run entire file once as postgres
-- 기존 public.plyt_* 원본 유지. 새 앱은 public.plyt_api 전용. 기존 API 별도 전환 필요.
-- 호출: supabase.rpc('plyt_api',{op:82,p:{name:'player'}})
-- HTTP 번호를 정수로 전달. 경로, 쿼리, 본문을 p 한 객체에 병합. 응답은 DB 행(snake_case).
-- 서버 전용: plyt_worker. 비밀번호, OAuth 코드, SDP, 서명 URL은 DB에 저장하지 않음.
-- 호출표. 실제 REST 경로와 WebSocket 프레임 변환은 별도 서버 담당.
-- 001~006은 Auth SDK로 직접 실행. 007~089는 plyt_api(op,p) 데이터 계층.
-- p.cursor는 0 기반 offset. idempotencyKey는 UUID. UUID를 문자열로 전달.
-- 080 {name,bio}, 014 {title}, 032 {conversationId,clientEventId,text}
-- 사용자 이름·프로필은 auth 가입 후 080으로 생성. 047은 프로필 생성 후 사용.
-- 기본 가정: 초대 24시간, 편집 10분, 공유 7일, 재접속 60초, 관전자 4계정.
-- pg_cron 미설치 시 별도 스케줄러에서 매분 select public.plyt_worker('cleanup'); 실행.
-- 100 {roomId,after} 이벤트 조회 / 101 획 입력 / 102 획 취소 / 103 전체 삭제 / 104 접속 갱신
-- 30개 이벤트 중 session.*, subscription.*, ack, error는 WebSocket 게이트웨이에서 처리.
-- message.send=032, conversation.read=033. 서버 작업은 service_role 전용.
-- plyt_worker(task,p): ticket, asset, file, connected, recording, thumbnail, claim, ready, failed, resolve, cleanup
-- 001 POST /auth/register  회원가입 [auth.signUp + 080]
-- 002 POST /auth/login  이메일로그인 [auth.signInWithPassword]
-- 003 POST /auth/oauth/{provider}/start  소셜인증시작 [auth.signInWithOAuth]
-- 004 POST /auth/oauth/{provider}/exchange  소셜인증완료 [auth.exchangeCodeForSession + 080]
-- 005 POST /auth/refresh  세션갱신 [auth.refreshSession]
-- 006 POST /auth/logout  로그아웃 [auth.signOut + 연결 종료]
-- 007 GET /me  내정보 [DB]
-- 008 GET /home  홈요약 [DB]
-- 009 GET /home/lives  친구방송 [DB]
-- 010 GET /rooms  최근대화방 [DB]
-- 011 GET /home/clips  팔로잉클립 [DB]
-- 012 GET /notifications  알림목록 [DB]
-- 013 PUT /notifications/{notificationId}/read  알림읽음 [DB]
-- 014 POST /rooms  대화방생성 [DB]
-- 015 GET /rooms/{roomId}  방상세 [DB]
-- 016 PATCH /rooms/{roomId}  방정보수정 [DB]
-- 017 PUT /rooms/{roomId}/owner  방장양도 [DB]
-- 018 POST /rooms/{roomId}/leave  대화방탈퇴 [DB]
-- 019 DELETE /rooms/{roomId}  대화방삭제 [DB]
-- 020 GET /me/deleted-rooms  복구목록 [DB]
-- 021 POST /rooms/{roomId}/restore  대화방복구 [DB]
-- 022 GET /rooms/{roomId}/members  멤버목록 [DB]
-- 023 POST /rooms/{roomId}/invites  링크발급 [서버 연동 필요]
-- 024 POST /rooms/{roomId}/invitations  앱내초대 [DB]
-- 025 POST /invites/accept  링크입장 [DB]
-- 026 POST /invitations/{invitationId}/respond  초대응답 [DB]
-- 027 DELETE /invitations/{invitationId}  초대철회 [DB]
-- 028 DELETE /rooms/{roomId}/members/{userId}  강제퇴장 [DB]
-- 029 GET /dms  DM목록 [DB]
-- 030 POST /dms  DM열기 [DB]
-- 031 GET /conversations/{conversationId}/messages  메시지기록 [서버 연동 필요]
-- 032 POST /conversations/{conversationId}/messages  메시지전송 [DB]
-- 033 PUT /conversations/{conversationId}/read  읽음변경 [DB]
-- 034 POST /rooms/{roomId}/lives  라이브생성 [DB]
-- 035 GET /lives/{liveId}  라이브상태 [DB]
-- 036 GET /lives/{liveId}/ice  ICE설정 [ICE/TURN]
-- 037 POST /lives/{liveId}/publish  화면송출 [WebRTC]
-- 038 POST /lives/{liveId}/view  시청입장 [WebRTC]
-- 039 GET /lives/{liveId}/viewers  시청자목록 [DB]
-- 040 DELETE /connections/{connectionId}  미디어연결해제 [서버 연동 필요]
-- 041 POST /lives/{liveId}/end  방송종료 [DB]
-- 042 GET /lives/{liveId}/missions  미션목록 [DB]
-- 043 POST /lives/{liveId}/missions  미션제안 [DB]
-- 044 POST /missions/{missionId}/decision  수락거절 [DB]
-- 045 POST /missions/{missionId}/result  미션판정 [DB]
-- 046 POST /lives/{liveId}/cheers  가상후원 [DB]
-- 047 POST /assets  이미지업로드 [Storage 업로드·검수]
-- 048 GET /assets/{assetId}  이미지검수조회 [서버 연동 필요]
-- 049 PUT /me/effects  기본효과설정 [DB]
-- 050 GET /me/effects  기본효과조회 [DB]
-- 051 PUT /lives/{liveId}/drawing  그리기허용 [DB]
-- 052 GET /lives/{liveId}/replay  되감기조회 [HLS]
-- 053 POST /lives/{liveId}/edits  편집구간고정 [원본 고정]
-- 054 DELETE /edits/{editId}  편집취소 [서버 연동 필요]
-- 055 POST /edits/{editId}/clips  클립생성 [인코딩]
-- 056 GET /clip-jobs/{jobId}  생성상태 [서버 연동 필요]
-- 057 POST /clip-jobs/{jobId}/retry  인코딩재시도 [서버 연동 필요]
-- 058 GET /me/clips  개인보관함 [DB]
-- 059 PATCH /clips/{clipId}  클립수정 [DB]
-- 060 DELETE /clips/{clipId}  클립삭제 [DB]
-- 061 POST /rooms/{roomId}/clips  방공유 [DB]
-- 062 POST /clips/{clipId}/shares  외부링크발급 [서버 연동 필요]
-- 063 DELETE /clips/{clipId}/shares/{shareId}  공유철회 [DB]
-- 064 POST /shares/resolve  외부뷰어 [서버 연동 필요]
-- 065 GET /me/entitlements  녹화이용권 [DB]
-- 066 GET /feed  공개피드 [DB]
-- 067 GET /clips/{clipId}  클립뷰어 [서버 연동 필요]
-- 068 PUT /clips/{clipId}/like  좋아요설정 [DB]
-- 069 GET /clips/{clipId}/comments  댓글목록 [DB]
-- 070 POST /clips/{clipId}/comments  댓글작성 [DB]
-- 071 DELETE /comments/{commentId}  댓글삭제 [DB]
-- 072 PUT /users/{userId}/follow  팔로우설정 [DB]
-- 073 PUT /users/{userId}/block  차단설정 [DB]
-- 074 GET /me/follows  팔로우목록 [DB]
-- 075 GET /friends  친구목록 [DB]
-- 076 POST /friend-invites  친구초대발급 [서버 연동 필요]
-- 077 POST /friend-invites/accept  친구초대수락 [DB]
-- 078 GET /users/{userId}  사용자프로필 [DB]
-- 079 GET /users/{userId}/clips  프로필클립 [DB]
-- 080 PATCH /me  프로필수정 [DB]
-- 081 POST /realtime/tickets  소켓접속권 [WS 서버]
-- 082 POST /auth/names/check  닉네임 사용 가능 여부 [DB]
-- 083 POST /invites/preview  초대 미리보기 [DB]
-- 084 GET /search  친구·클립 검색 [DB]
-- 085 GET /rooms/{roomId}/invitations  보낸 초대 조회 [DB]
-- 086 POST /lives/{liveId}/streams  추가 송출 등록 [DB]
-- 087 DELETE /lives/{liveId}/streams/{streamId}  내 송출 종료 [DB]
-- 088 PATCH /me/effects/{slot}  효과 개별 변경 [DB]
-- 089 PUT /users/{userId}/report  계정 신고 접수 [DB]
-- WS session.auth
-- WS session.ready
-- WS subscription.add
-- WS subscription.ready
-- WS subscription.remove
-- WS message.send
-- WS message.created
-- WS conversation.read
-- WS notification.created
-- WS presence.changed
-- WS room.member
-- WS room.deleted
-- WS live.changed
-- WS live.viewers
-- WS mission.changed
-- WS effect.play
-- WS cheer.created
-- WS drawing.settings
-- WS drawing.stroke
-- WS drawing.created
-- WS drawing.remove
-- WS drawing.removed
-- WS drawing.clear
-- WS drawing.cleared
-- WS clip.job
-- WS ack
-- WS error
-- WS stream.joined
-- WS stream.updated
-- WS stream.left
begin;
create schema plyt13;
revoke all on schema plyt13 from public,anon,authenticated;
set local search_path=pg_catalog,plyt13,pg_temp;
create table plyt13.users(id uuid primary key references auth.users(id) on delete cascade,
 name text not null check(name=btrim(name) and length(name) between 2 and 20),bio text default '' check(length(bio)<=300),
 avatar uuid,effects jsonb not null default '{}',seen timestamptz,created timestamptz default now());
create unique index on plyt13.users(lower(name));
create table plyt13.edges(src uuid references users on delete cascade,dst uuid references users on delete cascade,
 kind text check(kind in ('follow','block')),created timestamptz default now(),primary key(src,dst,kind),check(src<>dst));
create index on plyt13.edges(dst,kind);
create table plyt13.reports(id uuid primary key default gen_random_uuid(),actor uuid,target uuid,reason text not null check(reason in ('abuse','image','content','impersonation','other')),detail text check(length(detail)<=500),created timestamptz default now());
create table plyt13.assets(id uuid primary key default gen_random_uuid(),actor uuid references users on delete cascade,usage text not null check(usage in ('avatar','room','cheer','win','lose')),status text default 'pending' check(status in ('pending','approved','rejected')),object_key text unique,created timestamptz default now());
create table plyt13.rooms(id uuid primary key default gen_random_uuid(),owner uuid not null references users,title text not null check(length(btrim(title)) between 1 and 80),image uuid,peer uuid references users,deleted timestamptz,activity timestamptz default now(),counter bigint default 0,check(owner<>peer));
create unique index on plyt13.rooms(least(owner,peer),greatest(owner,peer)) where peer is not null;
create table plyt13.members(room uuid references rooms on delete cascade,actor uuid references users on delete cascade,joined timestamptz default now(),read_seq bigint default 0,primary key(room,actor));
create index on plyt13.members(actor);
create table plyt13.invites(id uuid primary key default gen_random_uuid(),room uuid references rooms on delete cascade,actor uuid references users on delete cascade,recipient uuid references users on delete cascade,token_hash bytea unique,status text default 'pending',created timestamptz default now(),expires timestamptz default now()+interval '24 hours');
create table plyt13.notices(id uuid primary key default gen_random_uuid(),recipient uuid references users on delete cascade,actor uuid,kind text,resource uuid,created timestamptz default now(),read_at timestamptz);
create index on plyt13.notices(recipient,created desc);
create table plyt13.messages(id uuid primary key default gen_random_uuid(),room uuid references rooms on delete cascade,seq bigint,actor uuid,kind text not null check(kind in ('text','clip','result','cheer','file')),body text check(length(body)<=2000),ref uuid,live uuid,client uuid,created timestamptz default now(),unique(room,seq),unique(room,actor,client));
create table plyt13.files(id uuid primary key default gen_random_uuid(),room uuid references rooms on delete cascade,actor uuid,filename text,object_key text unique,bytes bigint check(bytes>0));
create table plyt13.lives(id uuid primary key default gen_random_uuid(),room uuid references rooms on delete cascade,revision bigint default 0,started timestamptz default now(),ended timestamptz);
create unique index on plyt13.lives(room) where ended is null;
create table plyt13.streams(id uuid primary key default gen_random_uuid(),live uuid references lives on delete cascade,actor uuid references users,title text check(length(title)<=80),game text check(length(game)<=60),state text not null default 'preparing' check(state in ('live','reconnecting','preparing','ended')),drawing boolean not null default false,lost timestamptz,thumbnail text,started timestamptz default clock_timestamp(),end_ms bigint default 0 check(end_ms>=0),gaps int8multirange not null default '{}',ended timestamptz);
create unique index on plyt13.streams(live,actor) where ended is null;
create table plyt13.connections(id uuid primary key default gen_random_uuid(),stream uuid references streams on delete cascade,actor uuid references users on delete cascade,mode text check(mode in ('publish','view')),active boolean default false,created timestamptz default now());
create index on plyt13.connections(stream,actor);
create table plyt13.missions(id uuid primary key default gen_random_uuid(),stream uuid references streams on delete cascade,actor uuid,body text not null check(length(btrim(body)) between 1 and 100),win uuid,lose uuid,state text default 'pending',version int default 1,created timestamptz default now());
create table plyt13.strokes(id uuid primary key,stream uuid references streams on delete cascade,actor uuid,data jsonb,expires timestamptz default now()+interval '30 seconds');
create table plyt13.edits(id uuid primary key default gen_random_uuid(),actor uuid,stream uuid references streams on delete cascade,start_ms bigint,end_ms bigint,gaps int8multirange,expires timestamptz default now()+interval '10 minutes');
create table plyt13.jobs(id uuid primary key default gen_random_uuid(),actor uuid references users on delete cascade,edit uuid,stream uuid,title text not null check(length(btrim(title)) between 1 and 80),start_ms bigint,end_ms bigint,status text default 'queued',failure text,clip uuid,created timestamptz default now());
create table plyt13.clips(id uuid primary key default gen_random_uuid(),actor uuid references users on delete cascade,title text not null check(length(btrim(title)) between 1 and 80),stream uuid,duration_ms bigint check(duration_ms between 1 and 120000),visibility text not null default 'private' check(visibility in ('private','public')),object_key text unique,thumbnail text,views bigint default 0,created timestamptz default now());
create index on plyt13.clips(visibility,created desc);
create table plyt13.room_clips(room uuid references rooms on delete cascade,clip uuid references clips on delete cascade,primary key(room,clip));
create table plyt13.shares(id uuid primary key default gen_random_uuid(),clip uuid references clips on delete cascade,token_hash bytea unique,expires timestamptz default now()+interval '7 days');
create table plyt13.likes(clip uuid references clips on delete cascade,actor uuid references users on delete cascade,primary key(clip,actor));
create table plyt13.comments(id uuid primary key default gen_random_uuid(),clip uuid references clips on delete cascade,actor uuid references users on delete cascade,body text not null check(length(btrim(body)) between 1 and 1000),created timestamptz default now());
create index on plyt13.comments(clip,created);
create table plyt13.tickets(token_hash bytea primary key,actor uuid references users on delete cascade,session_id uuid not null,expires timestamptz default now()+interval '30 seconds');
create table plyt13.events(id bigint generated always as identity primary key,room uuid references rooms on delete cascade,recipient uuid,kind text,data jsonb,created timestamptz default now());
create index on plyt13.events(room,id);
create index on plyt13.events(recipient,id);
create table plyt13.requests(actor uuid,op int,key uuid,hash bytea,result jsonb,expires timestamptz default now()+interval '24 hours',primary key(actor,op,key));

-- 1차 설치본이 있으면 스냅샷 복사
do $$
begin
 if to_regclass('public.plyt_profiles') is not null then
 insert into users(id,name,bio,created) select id,nickname,bio,created_at from public.plyt_profiles;
 insert into rooms(id,owner,title,peer,activity) select id,owner_id,title,dm_peer,created_at from public.plyt_rooms;
 insert into messages(id,room,seq,actor,kind,body,created) select id,room_id,row_number() over(partition by room_id order by created_at,id),sender_id,'text',body,created_at from public.plyt_messages;
 update rooms r set counter=x.n,activity=x.t from (select room,count(*) n,max(created) t from messages group by room)x where r.id=x.room;
 insert into members select room_id,user_id,joined_at,coalesce((select max(seq) from messages where room=room_id and created<=last_read_at),0) from public.plyt_members;
 insert into invites(room,actor,recipient,created) select room_id,owner,recipient,created_at from public.plyt_invites join rooms on id=room_id;
 end if;
end $$;

create function plyt13.must(ok boolean,msg text default 'FORBIDDEN') returns void language plpgsql as $$
begin if ok is not true then raise exception '%',msg; end if; end $$;
create function plyt13.blocked(a uuid,b uuid) returns boolean language sql stable as $$
select exists(select from edges where kind='block' and ((src=a and dst=b) or (src=b and dst=a))) $$;
create function plyt13.follows(a uuid,b uuid) returns boolean language sql stable as $$
select exists(select from edges where src=a and dst=b and kind='follow') $$;
create function plyt13.friend(a uuid,b uuid) returns boolean language sql stable as $$
select follows(a,b) and follows(b,a) and not blocked(a,b) $$;
create function plyt13.member_of(a uuid,r uuid) returns boolean language sql stable as $$
select exists(select from members m join rooms z on z.id=m.room where m.actor=a and m.room=r and z.deleted is null and (z.peer is null or friend(z.owner,z.peer))) $$;
create function plyt13.asset_ok(a uuid,x uuid,k text) returns boolean language sql stable as $$
select x is null or exists(select from assets where actor=a and id=x and usage=k and status='approved') $$;
create function plyt13.emit(r uuid,u uuid,k text,d jsonb) returns void language sql as $$
insert into events(room,recipient,kind,data) values(r,u,k,d) $$;
create function plyt13.notice() returns trigger language plpgsql as $$
begin perform emit(null,new.recipient,'notification.created',to_jsonb(new));return new;end $$;
create trigger send_notice after insert on plyt13.notices for each row execute function plyt13.notice();
create function plyt13.post(r uuid,u uuid,k text,b text,x uuid default null,l uuid default null,c uuid default null) returns jsonb language plpgsql as $$
declare m messages;
begin
 perform must(member_of(u,r));
 perform 1 from rooms where id=r for update;
 if c is not null then select * into m from messages where actor=u and room=r and client=c;
 if found then perform must(m.body is not distinct from b and m.kind=k and m.live is not distinct from l,'KEY_REUSED');return to_jsonb(m);end if;end if;
 update rooms set counter=counter+1,activity=now() where id=r and deleted is null returning counter into m.seq;
 perform must(found);
 insert into messages(room,actor,seq,kind,body,ref,live,client) values(r,u,m.seq,k,b,x,l,c) returning * into m;
 perform emit(r,null,'message.created',to_jsonb(m));return to_jsonb(m);
end $$;
create view plyt13.snap as select l.*,case when l.ended is not null then 'ended' when exists(select from streams where live=l.id and state='live') then 'live' when exists(select from streams where live=l.id and state='reconnecting') then 'reconnecting' else 'preparing' end state,
(select count(distinct c.actor) from connections c join streams s on c.stream=s.id where s.live=l.id and c.mode='view' and c.active) viewers,
coalesce((select jsonb_agg(to_jsonb(s) order by s.started,s.id) from streams s where s.live=l.id and s.ended is null),'[]') streams,
(select to_jsonb(s) from streams s where s.live=l.id order by s.ended desc nulls first,s.started,s.id limit 1) representative from lives l;
create function plyt13.changed() returns trigger language plpgsql as $$
declare z lives;
begin
 update lives set revision=revision+1,ended=case when not exists(select from streams where live=new.live and ended is null) then now() end where id=new.live returning * into z;
 perform emit(z.room,null,case when tg_op='INSERT' then 'stream.joined' when new.ended is not null then 'stream.left' else 'stream.updated' end,to_jsonb(new)||jsonb_build_object('revision',z.revision));
 perform emit(z.room,null,'live.changed',(select to_jsonb(v) from snap v where id=z.id));return new;
end $$;
create trigger stream_change after insert or update of state,drawing,thumbnail,title,game on plyt13.streams for each row execute function plyt13.changed();
create view plyt13.cards as select c.*,(select count(*) from likes where clip=c.id) like_count,(select count(*) from comments where clip=c.id) comment_count from clips c;
create function plyt13.dispatch(n int,p jsonb,u uuid) returns jsonb language plpgsql as $$
declare
 r uuid:=coalesce(p->>'roomId',p->>'conversationId')::uuid; a uuid:=coalesce(p->>'userId',p->>'recipientId',p->>'successorId')::uuid;
 l uuid:=(p->>'liveId')::uuid;s uuid:=(p->>'streamId')::uuid;c uuid:=(p->>'clipId')::uuid;
 x uuid:=(p->>'assetId')::uuid;y uuid; z uuid; t text:=p->>'title';k text:=p->>'slot';b text:=p->>'text';
 tok text:=gen_random_uuid()::text||gen_random_uuid()::text; h bytea:=sha256(convert_to(tok,'UTF8'));th bytea:=sha256(convert_to(p->>'token','UTF8'));
 lim int:=greatest(1,least(50,coalesce((p->>'limit')::int,20))); offn int:=greatest(0,(p->>'cursor')::int);
 rr rooms;iv invites;st streams;ms missions;ed edits;j jobs;cl clips;v jsonb;w jsonb;lowms bigint;highms bigint;
begin
 if n between 1 and 6 then raise exception 'USE_SUPABASE_AUTH';end if;
 if n=82 then return jsonb_build_object('available',length(btrim(p->>'name')) between 2 and 20 and not exists(select from users where lower(name)=lower(btrim(p->>'name'))));end if;
 if n=64 then
 select to_jsonb(f)-'object_key' into v from cards f join shares q on q.clip=f.id where q.token_hash=th and q.expires>now() and f.visibility='public' and not blocked(u,f.actor);
 perform must(found,'NOT_FOUND');return v;end if;
 perform must(u is not null,'LOGIN_REQUIRED');
 if n=80 then
 x:=(p->>'avatarId')::uuid;
 perform must(asset_ok(u,x,'avatar') and not (x is not null and coalesce((p->>'removeAvatar')::boolean,false)));
 if not exists(select from users where id=u) then insert into users(id,name) values(u,btrim(p->>'name'));end if;
 update users set name=coalesce(btrim(p->>'name'),name),bio=coalesce(p->>'bio',bio),avatar=case when (p->>'removeAvatar')::boolean then null else coalesce(x,avatar) end where id=u returning to_jsonb(users) into v;return v;
 end if;
 perform must(exists(select from users where id=u),'PROFILE_REQUIRED');
 if n=7 then return (select to_jsonb(f)||jsonb_build_object('email',au.email,'providers',au.raw_app_meta_data->'providers') from users f join auth.users au on au.id=f.id where f.id=u);
 elsif n=8 then return jsonb_build_object('lives',dispatch(9,p,u),'rooms',dispatch(10,p,u),'clips',dispatch(11,p,u));
 elsif n=9 then select jsonb_agg(q) into v from(select * from snap f where ended is null and member_of(u,f.room) and exists(select from streams where live=f.id and ended is null and friend(u,actor)) order by started desc limit lim offset offn)q;
 elsif n in(10,29,15) then
 select jsonb_agg(q) into v from(select f.*,f.id conversation_id,case when f.peer is not null then case when f.owner=u then f.peer else f.owner end end other_user,
 (select count(*) from members where room=f.id) member_count,(select id from lives where room=f.id and ended is null) live_id,
 (select to_jsonb(d) from messages d where room=f.id order by seq desc limit 1) last_message,
 (select count(*) from messages where room=f.id and seq>m.read_seq and actor<>u) unread_count
 from rooms f join members m on m.room=f.id where m.actor=u and member_of(u,f.id) and
 ((n=15 and f.id=r) or (n=10 and f.peer is null) or(n=29 and f.peer is not null)) order by activity desc,f.id limit lim offset offn)q;
 if n=15 then perform must(v is not null,'NOT_FOUND');return v->0;end if;
 elsif n=12 then select jsonb_agg(q) into v from(select * from notices where recipient=u and (not coalesce((p->>'unreadOnly')::boolean,false) or read_at is null) order by created desc,id limit lim offset offn)q;
 elsif n=13 then update notices set read_at=coalesce(read_at,now()) where recipient=u and id=(p->>'notificationId')::uuid;perform must(found);return '{"done":true}';
 elsif n in(14,30) then
 if n=30 then perform must(friend(u,a),'MUTUAL_REQUIRED');t:='DM';else a:=null;x:=(p->>'imageId')::uuid;perform must(asset_ok(u,x,'room'));end if;
 insert into rooms(owner,title,peer,image) values(u,t,a,case when n=14 then x end) on conflict do nothing returning id into r;
 if found then insert into members(room,actor) values(r,u);
 if n=30 then insert into members(room,actor) values(r,a);
 else for y in select distinct value::uuid from jsonb_array_elements_text(p->'inviteeIds') loop perform dispatch(24,jsonb_build_object('roomId',r,'recipientId',y),u);end loop;end if;
 else select id into strict r from rooms where (owner=u and peer=a) or (owner=a and peer=u);end if;
 return dispatch(15,jsonb_build_object('roomId',r),u);
 elsif n=20 then select jsonb_agg(q) into v from(select id,title,deleted+interval '168 hours' restore_until from rooms where owner=u and deleted>now()-interval '168 hours' order by deleted desc limit lim offset offn)q;
 elsif n=21 then update rooms set deleted=null where id=r and owner=u and deleted>now()-interval '168 hours';perform must(found);insert into members(room,actor) values(r,u) on conflict do nothing;return dispatch(15,jsonb_build_object('roomId',r),u);
 elsif n in(25,26,27,83) then
 select * into iv from invites where room is not null and status='pending' and expires>now() and
 ((n in(25,83) and token_hash=th and recipient is null) or(n in(26,27) and id=(p->>'invitationId')::uuid)) for update;
 perform must(found,'INVALID_INVITE');r:=iv.room;
 select * into rr from rooms where id=r and deleted is null for update;perform must(found and not blocked(u,rr.owner) and not blocked(u,iv.actor));
 if n=83 then return jsonb_build_object('roomId',r,'title',rr.title,'expiresAt',iv.expires);end if;
 if n=27 then perform must(rr.owner=u);update invites set status='revoked' where id=iv.id;
 else
 if n=26 then perform must(iv.recipient=u and p->>'decision' in ('accept','decline'));end if;
 if n=26 and p->>'decision'='decline' then update invites set status='declined' where id=iv.id;
 else update invites set status='accepted' where id=iv.id;insert into members(room,actor) values(r,u) on conflict do nothing;
 perform emit(r,null,'room.member',jsonb_build_object('joined',u));return dispatch(15,jsonb_build_object('roomId',r),u);end if;end if;return '{"done":true}';
 elsif n in(16,17,18,19,22,23,24,28,85,31,32,33,34,61) then
 select * into rr from rooms where id=r and deleted is null for update;
 perform must(found and member_of(u,r) and (rr.peer is null or n in(31,32,33)));
 if n in(16,17,19,23,24,28,85) then perform must(rr.owner=u);end if;
 if n=16 then x:=(p->>'imageId')::uuid;perform must(asset_ok(u,x,'room') and not(x is not null and coalesce((p->>'removeImage')::boolean,false)));
 update rooms set title=coalesce(t,title),image=case when (p->>'removeImage')::boolean then null else coalesce(x,image) end where id=r;
 elsif n=17 then perform must(member_of(a,r));update rooms set owner=a where id=r;
 elsif n in(18,28) then
 if n=18 then
 if rr.owner=u and exists(select from members where room=r and actor<>u) then perform must(a<>u and member_of(a,r));update rooms set owner=a where id=r;end if;a:=u;
 else perform must(a<>u and member_of(a,r));end if;
 perform must(not exists(select from streams f join lives g on g.id=f.live where g.room=r and f.ended is null and f.actor=a),'STOP_STREAM_FIRST');
 delete from connections where actor=a and stream in(select f.id from streams f join lives g on g.id=f.live where g.room=r);
 delete from members where room=r and actor=a;
 update invites set status='revoked' where room=r and status='pending' and (recipient=a or actor=a);
 if not exists(select from members where room=r) then update rooms set deleted=now() where id=r;end if;
 perform emit(r,null,'room.member',jsonb_build_object('left',a));perform emit(null,a,'room.member',jsonb_build_object('room',r,'left',a));
 elsif n=19 then perform must(not exists(select from lives where room=r and ended is null),'STOP_STREAM_FIRST');
 update rooms set deleted=now() where id=r;update invites set status='revoked' where room=r and status='pending';
 insert into events(recipient,kind,data) select actor,'room.deleted',jsonb_build_object('room',r) from members where room=r;
 elsif n=22 then return coalesce((select jsonb_agg(q) from(select m.*,f.name,f.avatar,f.seen>now()-interval '90 seconds' online,case when m.actor=rr.owner then 'owner' else 'member' end role from members m join users f on f.id=m.actor where room=r order by joined,actor limit lim offset offn)q),'[]');
 elsif n in(23,24) then
 if n=24 then perform must(a is not null and not blocked(u,a) and not member_of(a,r));
 select * into iv from invites where room=r and recipient=a and status='pending' and expires>now() limit 1;
 if found then return to_jsonb(iv)-'token_hash';end if;else a:=null;end if;
 insert into invites(room,actor,recipient,token_hash) values(r,u,a,case when n=23 then h end) returning * into iv;
 if n=24 then insert into notices(recipient,actor,kind,resource) values(a,u,'roomInvite',iv.id);end if;
 return (to_jsonb(iv)-'token_hash')||jsonb_build_object('token',case when n=23 then tok end);
 elsif n=85 then return coalesce((select jsonb_agg(q) from(select id,recipient,expires,status,created from invites where room=r and recipient is not null and status='pending' and expires>now() order by created desc limit lim offset offn)q),'[]');
 elsif n=31 then
 if p->>'fileId' is not null then return (select to_jsonb(f)-'object_key' from files f where room=r and id=(p->>'fileId')::uuid);end if;
 return coalesce((select jsonb_agg(q order by q.seq) from(select * from messages where room=r and seq>coalesce((p->>'afterSeq')::bigint,0) and (not(p?'author') or actor=(p->>'author')::uuid) and (not(p?'search') or body ilike '%'||(p->>'search')||'%') and (coalesce(p->>'files','0')<>'1' or kind in('clip','file') or body~'https?://') order by case when p?'afterSeq' then seq else -seq end limit lim offset offn)q),'[]');
 elsif n=32 then perform must(length(btrim(b)) between 1 and 1000 and (l is null or exists(select from lives where id=l and room=r and ended is null)) and p->>'clientEventId' is not null,'INVALID_MESSAGE');
 return post(r,u,'text',b,null,l,(p->>'clientEventId')::uuid);
 elsif n=33 then perform must((p->>'lastReadSeq')::bigint between 0 and rr.counter,'INVALID_SEQUENCE');update members set read_seq=greatest(read_seq,least(rr.counter,(p->>'lastReadSeq')::bigint)) where room=r and actor=u returning read_seq into lowms;
 perform emit(r,null,'conversation.read',jsonb_build_object('userId',u,'lastReadSeq',lowms));
 elsif n=34 then perform must(not exists(select from lives where room=r and ended is null),'LIVE_EXISTS');insert into lives(room) values(r) returning id into l;return dispatch(86,p||jsonb_build_object('liveId',l),u);
 elsif n=61 then perform must(exists(select from clips where id=c and actor=u));insert into room_clips values(r,c) on conflict do nothing;return post(r,u,'clip',null,c);
 end if;return '{"done":true}';
 elsif n=40 then
 delete from connections where id=(p->>'connectionId')::uuid and actor=u returning stream,mode into s,k;
 if k='publish' and not exists(select from connections where stream=s and active and mode='publish') then update streams set state='reconnecting',lost=now() where id=s and state='live';end if;
 return '{"done":true}';
 elsif n between 35 and 46 or n in(51,52,53,86,87,101,102,103) then
 if n in(44,45) then select * into ms from missions where id=(p->>'missionId')::uuid;perform must(found);s:=ms.stream;select live into l from streams where id=s;end if;
 select room into r from lives where id=l for update;perform must(found and member_of(u,r));
 if n=35 then return (select to_jsonb(f) from snap f where id=l);end if;
 if n=41 and exists(select from lives where id=l and ended is not null) then perform must(exists(select from streams where live=l and actor=u));return dispatch(35,p,u);end if;
 perform must(exists(select from lives where id=l and ended is null),'LIVE_ENDED');
 if n=86 then
 insert into streams(live,actor,title,game) values(l,u,coalesce(nullif(t,''),(select title from rooms where id=r)),coalesce(nullif(p->>'gameName',''),'기타')) returning * into st;
 return to_jsonb(st);
 elsif n=36 then return '{"requires":"ICE_PROVIDER"}';
 elsif n=39 then return coalesce((select jsonb_agg(q) from(select distinct f.id,f.name,f.avatar from users f join connections d on d.actor=f.id join streams g on g.id=d.stream where g.live=l and d.mode='view' and d.active order by f.id limit lim offset offn)q),'[]');
 elsif n=42 then return coalesce((select jsonb_agg(q) from(select m.* from missions m join streams g on g.id=m.stream where g.live=l and m.state in('pending','accepted') order by m.created desc limit lim offset offn)q),'[]');end if;
 if n=41 then perform must((select count(*) from streams where live=l and ended is null)=1,'USE_STREAM_END');end if;
 if s is null then perform must(n not in(87,101,102,103) and (select count(*) from streams where live=l and ended is null)=1,'STREAM_REQUIRED');select id into s from streams where live=l and ended is null;end if;
 select * into st from streams where id=s and live=l and ended is null for update;perform must(found,'STREAM_NOT_FOUND');
 if n in(37,41,44,45,51,87) then perform must(st.actor=u);end if;
 if n in(41,87) then
 delete from connections where stream=s;delete from strokes where stream=s;
 update missions set state='expired',version=version+1 where stream=s and state in('accepted','pending');
 update streams set state='ended',ended=clock_timestamp() where id=s;
 return (select to_jsonb(f) from snap f where id=l);
 elsif n in(37,38) then
 if n=38 then perform must(st.state='live' and st.actor<>u and not blocked(u,st.actor));
 perform must((select count(distinct d.actor) from connections d join streams g on g.id=d.stream where g.live=l and d.mode='view' and d.actor<>u)<4,'VIEWER_LIMIT');end if;
 insert into connections(stream,actor,mode) values(s,u,case when n=37 then 'publish' else 'view' end) returning id into y;
 return jsonb_build_object('connectionId',y,'streamId',s,'requires','WEBRTC_ANSWER');
 end if;
 perform must(st.state='live' and not blocked(u,st.actor),'NOT_LIVE');
 if n in(43,46,101) then perform must(exists(select from connections where actor=u and stream=s and mode='view' and active),'VIEWER_REQUIRED');end if;
 if n in(43,44,45) then
 if n=43 then y:=(p->>'winAssetId')::uuid;z:=(p->>'loseAssetId')::uuid;
 perform must(asset_ok(u,y,'win') and asset_ok(u,z,'lose'));
 insert into missions(stream,actor,body,win,lose) values(s,u,b,y,z) returning * into ms;
 else
 update missions set version=version+1,state=case when n=45 then p->>'result' when p->>'decision'='accept' then 'accepted' else 'rejected' end
 where id=ms.id and version=(p->>'version')::int and ((n=44 and state='pending' and p->>'decision' in('accept','reject')) or (n=45 and state='accepted' and p->>'result' in('success','failure'))) returning * into ms;
 perform must(found,'VERSION_OR_STATE');
 if n=45 then perform post(r,u,'result',ms.state,ms.id,l);
 y:=case when ms.state='success' then ms.win else ms.lose end;
 perform emit(r,null,'effect.play',jsonb_build_object('streamId',s,'missionId',ms.id,'assetId',y,'effect',case when y is not null then 'custom' when ms.state='success' then 'stone' else 'ink' end));end if;
 end if;perform emit(r,null,'mission.changed',to_jsonb(ms));return to_jsonb(ms);
 elsif n=46 then perform must(asset_ok(u,x,'cheer') and length(coalesce(p->>'message',''))<=100);
 v:=post(r,u,'cheer',p->>'message',x,l);perform emit(r,null,'cheer.created',v||jsonb_build_object('streamId',s));return v;
 elsif n=51 then update streams set drawing=(p->>'enabled')::boolean where id=s;
 if not (p->>'enabled')::boolean then delete from strokes where stream=s;perform emit(r,null,'drawing.cleared',jsonb_build_object('streamId',s));end if;
 perform emit(r,null,'drawing.settings',jsonb_build_object('streamId',s,'enabled',p->'enabled','ttlSec',30));return '{"done":true}';
 elsif n in(101,102,103) then
 perform must(st.drawing);y:=(p->>'strokeId')::uuid;
 if n=101 then perform must(jsonb_array_length(p->'points') between 1 and 256 and (p->>'width')::numeric between 1 and 30 and p->>'color'~'^#[0-9A-Fa-f]{6}$' and not exists(select from jsonb_array_elements(p->'points') f where ((f->>'x')::numeric between 0 and 1 and (f->>'y')::numeric between 0 and 1) is not true));
 v:=jsonb_build_object('streamId',s,'strokeId',y,'actor',u,'points',p->'points','width',p->'width','color',p->'color');
 insert into strokes(id,stream,actor,data) values(y,s,u,v);perform emit(r,null,'drawing.created',v);
 elsif n=102 then delete from strokes where id=y and stream=s and (actor=u or st.actor=u);perform must(found);perform emit(r,null,'drawing.removed',jsonb_build_object('streamId',s,'strokeId',y));
 else perform must(st.actor=u);delete from strokes where stream=s;perform emit(r,null,'drawing.cleared',jsonb_build_object('streamId',s));end if;return '{"done":true}';
 else lowms:=greatest(0,st.end_ms-120000);highms:=st.end_ms;
 if n=52 then perform must(coalesce((p->>'offsetMs')::bigint,0) between 0 and highms-lowms,'OUT_OF_WINDOW');
 return jsonb_build_object('streamId',s,'startMs',lowms,'endMs',highms,'gaps',st.gaps,'requires','SIGNED_HLS');end if;
 perform must(highms>0,'NO_RECORDING');insert into edits(actor,stream,start_ms,end_ms,gaps) values(u,s,lowms,highms,st.gaps) returning * into ed;return to_jsonb(ed);end if;
 elsif n in(47,48) then
 if n=47 then insert into assets(actor,usage) values(u,p->>'usage') returning id into x;end if;
 select to_jsonb(f)-'object_key' into v from assets f where id=x and actor=u;perform must(found);return v;
 elsif n in(49,50,88) then
 select effects into v from users where id=u for update;
 if n=49 then v:='{}';foreach k in array array['cheer','win','lose'] loop x:=(p->>(k||'AssetId'))::uuid;perform must(asset_ok(u,x,k));if x is not null then v:=v||jsonb_build_object(k,x);end if;end loop;
 elsif n=88 then perform must(k in('cheer','win','lose') and asset_ok(u,x,k) and ((x is null)=coalesce((p->>'reset')::boolean,false)));
 v:=v-k;if x is not null then v:=v||jsonb_build_object(k,x);end if;end if;
 if n<>50 then update users set effects=v where id=u;end if;return v;
 elsif n in(54,55) then select f.* into ed from edits f join streams g on g.id=f.stream join lives d on d.id=g.live where f.id=(p->>'editId')::uuid and f.actor=u and f.expires>now() and g.ended is null and member_of(u,d.room) for update;
 perform must(found and (s is null or s=ed.stream),'EDIT_EXPIRED');if n=54 then return to_jsonb(ed);end if;
 lowms:=(p->>'startMs')::bigint;highms:=(p->>'endMs')::bigint;
 perform must(lowms>=ed.start_ms and highms<=ed.end_ms and lowms<highms and not(ed.gaps && int8range(lowms,highms)),'INVALID_RANGE');
 insert into jobs(actor,edit,stream,title,start_ms,end_ms) values(u,ed.id,ed.stream,t,lowms,highms) returning * into j;
 perform emit(null,u,'clip.job',to_jsonb(j));return to_jsonb(j);
 elsif n in(56,57) then select * into j from jobs where id=(p->>'jobId')::uuid and actor=u for update;perform must(found);
 if n=57 then perform must(j.status='failed');update jobs set status='queued',failure=null where id=j.id returning * into j;perform emit(null,u,'clip.job',to_jsonb(j));end if;return to_jsonb(j);
 elsif n in(11,58,66,79) or (n=84 and p->>'type'='clips') then
 select jsonb_agg(q) into v from(select to_jsonb(f)-'object_key'||jsonb_build_object('liked',exists(select from likes where actor=u and clip=f.id)) item from cards f where
 ((n=58 and f.actor=u) or (visibility='public' and not blocked(u,f.actor) and ((n=11 and follows(u,f.actor)) or n=66 or (n=79 and f.actor=a) or(n=84 and strpos(lower(normalize(title)),lower(normalize(p->>'q')))>0))))
 order by case when n=66 and p->>'sort'='popular' then like_count end desc,created desc,id desc limit lim offset offn)q;
 return coalesce((select jsonb_agg(f->'item') from jsonb_array_elements(v) f),'[]');
 elsif n in(59,60,62,63,67,68,69,70,71) then
 if n=71 then delete from comments where id=(p->>'commentId')::uuid and actor=u;perform must(found);return '{"done":true}';end if;
 select * into cl from clips where id=c for update;perform must(found and not blocked(u,cl.actor),'NOT_FOUND');
 if n in(59,60,62,63) then perform must(cl.actor=u);
 if n=59 then update clips set title=coalesce(t,title),visibility=coalesce(p->>'visibility',visibility) where id=c returning * into cl;
 if p->>'visibility'='private' then delete from shares where clip=c;delete from room_clips where clip=c;end if;return to_jsonb(cl)-'object_key';
 elsif n=60 then delete from clips where id=c;
 elsif n=62 then perform must(cl.visibility='public');insert into shares(clip,token_hash) values(c,h) returning id into y;return jsonb_build_object('shareId',y,'token',tok);
 else delete from shares where clip=c and id=(p->>'shareId')::uuid;perform must(found);end if;
 elsif n=67 then perform must(cl.actor=u or cl.visibility='public' or (member_of(u,r) and exists(select from room_clips where room=r and clip=c)),'NOT_FOUND');
 update clips set views=views+1 where id=c returning * into cl;return to_jsonb(cl)-'object_key';
 else perform must(cl.visibility='public','NOT_FOUND');
 if n=68 then if (p->>'liked')::boolean then insert into likes values(c,u) on conflict do nothing;else delete from likes where actor=u and clip=c;end if;
 elsif n=69 then return coalesce((select jsonb_agg(q) from(select * from comments where clip=c and not blocked(u,actor) order by created,id limit lim offset offn)q),'[]');
 else insert into comments(actor,clip,body) values(u,c,b) returning to_jsonb(comments) into v;
 if cl.actor<>u then insert into notices(recipient,actor,kind,resource) values(cl.actor,u,'comment',c);end if;return v;end if;end if;return '{"done":true}';
 elsif n in(72,73,77,78,89) then
 if n=77 then select actor into a from invites where token_hash=th and room is null and expires>now() and status='pending';perform must(found and not blocked(u,a),'INVALID_INVITE');if exists(select from auth.users au join invites i on i.token_hash=th where au.id=u and au.created_at<=i.created) then return jsonb_build_object('userId',a,'profileOnly',true);end if;update invites set status='accepted',recipient=u where room is null and token_hash=th and expires>now() and status='pending' returning actor into a;perform must(found,'INVALID_INVITE');end if;
 perform must(exists(select from users where id=a),'NOT_FOUND');
 if n=78 then perform must(not blocked(u,a),'NOT_FOUND');return (select jsonb_build_object('userId',id,'name',name,'avatar',avatar,'bio',bio,'following',follows(u,a),'mutual',friend(u,a),'blocked',blocked(u,a),'followerCount',(select count(*) from edges where dst=a and kind='follow'),'followingCount',(select count(*) from edges where src=a and kind='follow'),'totalViews',(select coalesce(sum(views),0) from clips where actor=a and visibility='public')) from users where id=a);end if;
 perform must(u<>a);perform pg_advisory_xact_lock(hashtextextended(least(u,a)::text||greatest(u,a)::text,0));
 if n=89 then insert into reports(actor,target,reason,detail) values(u,a,p->>'reason',p->>'detail');
 elsif n=73 then if (p->>'blocked')::boolean then insert into edges(src,dst,kind) values(u,a,'block') on conflict do nothing;
 delete from edges where kind='follow' and ((src=a and dst=u) or(src=u and dst=a));
 delete from connections d using streams f where d.stream=f.id and ((d.actor=u and f.actor=a) or(d.actor=a and f.actor=u));
 else delete from edges where src=u and dst=a and kind='block';end if;
 elsif n=77 or (p->>'following')::boolean then perform must(not blocked(u,a));insert into edges(src,dst,kind) values(u,a,'follow') on conflict do nothing;
 if found then insert into notices(recipient,actor,kind,resource) values(a,u,'follow',u);end if;
 else delete from edges where src=u and dst=a and kind='follow';end if;return '{"done":true}';
 elsif n in(74,75,84) then
 select jsonb_agg(q) into v from(select f.id,f.name,f.avatar,coalesce(f.seen>now()-interval '90 seconds',false) online,
 (select g.id from streams g join lives d on d.id=g.live where g.actor=f.id and g.state='live' and member_of(u,d.room) order by g.started desc limit 1) stream_id
 from users f where not blocked(u,f.id) and ((n=74 and case when p->>'direction'='followers' then follows(f.id,u) else follows(u,f.id) end) or (n=75 and friend(u,f.id)) or(n=84 and friend(u,f.id) and strpos(lower(normalize(f.name)),lower(normalize(p->>'q')))>0)) order by f.name,f.id limit lim offset offn)q;
 elsif n=76 then insert into invites(actor,token_hash) values(u,h);return jsonb_build_object('token',tok);
 elsif n=65 then return '{"replayMs":120000,"paid":false}';
 elsif n=81 then insert into tickets(token_hash,actor,session_id) values(h,u,(auth.jwt()->>'session_id')::uuid);return jsonb_build_object('ticket',tok,'expiresIn',30);
 elsif n=100 then
 select jsonb_agg(q) into v from(select * from events where id>coalesce((p->>'after')::bigint,0) and (recipient=u or (recipient is null and room=r and member_of(u,r))) and (kind not like 'drawing.%' or created>now()-interval '30 seconds') order by id limit lim)q;
 elsif n=104 then update users set seen=now() where id=u and (seen is null or seen<now()-interval '30 seconds');
 if found then insert into events(recipient,kind,data) select dst,'presence.changed',jsonb_build_object('userId',u,'online',true) from edges where src=u and kind='follow' and friend(u,dst);end if;return '{"done":true}';
 else raise exception 'UNKNOWN_OPERATION';end if;
 return coalesce(v,'[]');
end $$;

create function public.plyt_api(op int,p jsonb default '{}') returns jsonb language plpgsql security definer set search_path=pg_catalog,plyt13,pg_temp as $$
declare u uuid:=auth.uid();k uuid:=(p->>'idempotencyKey')::uuid;d bytea;v jsonb;q requests;
begin
 perform must(jsonb_typeof(p)='object' and octet_length(p::text)<=65536,'INVALID_INPUT');
 if k is null or u is null or op not in(14,23,24,25,26,30,32,34,37,38,41,43,44,45,46,47,53,55,57,61,62,70,76,77,86,87,89) then return dispatch(op,p,u);end if;
 d:=sha256(convert_to(p::text,'UTF8'));perform pg_advisory_xact_lock(hashtextextended(u::text||k::text,0));
 select * into q from requests where actor=u and requests.op=$1 and key=k and expires>now();
 if found then perform must(d=q.hash,'KEY_REUSED');return q.result;end if;
 v:=dispatch(op,p,u);delete from requests where actor=u and requests.op=$1 and key=k;
 insert into requests(actor,op,key,hash,result) values(u,op,k,d,v);return v;
end $$;
revoke all on function public.plyt_api(int,jsonb) from public,anon,authenticated;
grant execute on function public.plyt_api(int,jsonb) to authenticated,anon;

-- 신뢰된 백엔드 전용. 미디어 처리 결과, 업로드 검수, 티켓 소비, 정리
create function public.plyt_worker(task text,p jsonb default '{}') returns jsonb language plpgsql security definer set search_path=pg_catalog,plyt13,pg_temp as $$
declare y uuid:=(p->>'id')::uuid;u uuid;r uuid;d connections;st streams;j jobs;v jsonb;z uuid;
begin
 if task='ticket' then delete from tickets where token_hash=sha256(convert_to(p->>'ticket','UTF8')) and expires>now() returning actor,session_id into u,z;perform must(found and exists(select from auth.sessions where id=z and user_id=u));return jsonb_build_object('userId',u,'sessionId',z);
 elsif task='asset' then update assets set status=p->>'status',object_key=p->>'objectKey' where id=y and status='pending';perform must(found);
 elsif task='file' then u:=(p->>'userId')::uuid;r:=(p->>'roomId')::uuid;perform must(member_of(u,r));
 insert into files(room,actor,filename,object_key,bytes) values(r,u,p->>'filename',p->>'objectKey',(p->>'bytes')::bigint) returning id into y;return post(r,u,'file',p->>'filename',y);
 elsif task='connected' then
 update connections set active=true where id=y returning * into d;perform must(found);
 select * into st from streams where id=d.stream and ended is null for update;perform must(found);
 select room into r from lives where id=st.live;perform must(member_of(d.actor,r));
 if d.mode='publish' then
 if st.state='preparing' then insert into notices(recipient,actor,kind,resource) select actor,d.actor,'liveStarted',st.live from members where room=r and actor<>d.actor and not blocked(actor,d.actor);end if;
 update streams set state='live',lost=null where id=st.id;
 else perform must(st.state='live' and not blocked(st.actor,d.actor));end if;
 elsif task='recording' then update streams set end_ms=(p->>'endMs')::bigint,gaps=coalesce((p->>'gaps')::int8multirange,gaps) where id=y and state='live' and end_ms<=(p->>'endMs')::bigint;perform must(found);
 elsif task='thumbnail' then update streams set thumbnail=p->>'thumbnail' where id=y and ended is null;perform must(found);
 elsif task='claim' then
 select * into j from jobs where status='queued' order by created limit 1 for update skip locked;if not found then return null;end if;
 update jobs set status='encoding' where id=j.id returning * into j;perform emit(null,j.actor,'clip.job',to_jsonb(j));return to_jsonb(j);
 elsif task in('ready','failed') then
 select * into j from jobs where id=y and status='encoding' for update;perform must(found);
 if task='ready' then perform must(length(p->>'objectKey')>0);insert into clips(actor,title,stream,duration_ms,object_key,thumbnail) values(j.actor,j.title,j.stream,j.end_ms-j.start_ms,p->>'objectKey',p->>'thumbnail') returning id into z;
 insert into notices(recipient,actor,kind,resource) values(j.actor,j.actor,'clipReady',z);end if;
 update jobs set status=task,clip=z,failure=p->>'failureCode' where id=y returning * into j;perform emit(null,j.actor,'clip.job',to_jsonb(j));return to_jsonb(j);
 elsif task='resolve' then
 -- userId는 서버가 검증한 JWT에서만 추출. 서명 직전에 권한 재검사
 u:=(p->>'userId')::uuid;
 if p?'token' then v:=dispatch(64,jsonb_build_object('token',p->>'token'),u);y:=(v->>'id')::uuid;
 elsif p?'fileId' then
 select object_key into task from files where id=(p->>'fileId')::uuid and room=(p->>'roomId')::uuid and member_of(u,room);
 perform must(found);return jsonb_build_object('objectKey',task);
 else
 perform must(u is not null);select id into y from clips where id=(p->>'clipId')::uuid and not blocked(u,actor) and
 (visibility='public' or actor=u or exists(select from room_clips where clip=clips.id and room=(p->>'roomId')::uuid and member_of(u,room)));
 perform must(found,'NOT_FOUND');end if;
 return (select jsonb_build_object('objectKey',object_key) from clips where id=y);
 elsif task='cleanup' then
 for st in select * from streams where (state='preparing' and started<now()-interval '60 seconds') or (state='reconnecting' and lost<now()-interval '60 seconds') for update loop
 perform dispatch(87,jsonb_build_object('liveId',st.live,'streamId',st.id),st.actor);end loop;
 delete from connections where not active and created<now()-interval '60 seconds';
 delete from rooms where deleted<=now()-interval '168 hours';
 delete from tickets where expires<=now();delete from requests where expires<=now();delete from strokes where expires<=now();delete from edits where expires<=now();delete from shares where expires<=now();delete from invites where expires<=now();
 delete from events where created<now()-interval '24 hours' or (kind like 'drawing.%' and created<now()-interval '30 seconds');
 else raise exception 'UNKNOWN_TASK';end if;return '{"done":true}';
end $$;
revoke all on function public.plyt_worker(text,jsonb) from public,anon,authenticated;
grant execute on function public.plyt_worker(text,jsonb) to service_role;

create function plyt13.viewers_changed() returns trigger language plpgsql as $$
declare f snap;
begin
 if coalesce(new.mode,old.mode)='view' then
 select a.* into f from snap a join streams g on g.live=a.id where g.id=coalesce(new.stream,old.stream);
 if found and exists(select from rooms where id=f.room) then perform emit(f.room,null,'live.viewers',jsonb_build_object('liveId',f.id,'count',f.viewers));end if;end if;return null;
end $$;
create trigger viewer_change after update of active or delete on plyt13.connections for each row execute function plyt13.viewers_changed();
do $$
declare a text;
begin
 for a in select tablename from pg_tables where schemaname='plyt13' loop execute format('alter table plyt13.%I enable row level security',a);end loop;
end $$;
revoke all on all tables in schema plyt13 from public,anon,authenticated;
revoke all on all functions in schema plyt13 from public,anon,authenticated;
-- Storage와 Cron이 설치된 프로젝트에서만 적용. 버킷은 서버 전용 비공개.
do $$
begin
 if to_regclass('storage.buckets') is not null then
 insert into storage.buckets(id,name,public) values('plyt13-private','plyt13-private',false) on conflict(id) do nothing;
 perform plyt13.must(exists(select from storage.buckets where id='plyt13-private' and public=false),'BUCKET_IS_PUBLIC');
 end if;
 if exists(select from pg_extension where extname='pg_cron') then
 perform cron.schedule('plyt13-expiration','* * * * *','select public.plyt_worker(''cleanup'');');
 end if;
end $$;
notify pgrst,'reload schema';
commit;
select exists(select from pg_extension where extname='pg_cron') cron_enabled,
 count(*) tables,count(*) filter(where rowsecurity) rls_enabled,
 has_function_privilege('authenticated','public.plyt_api(integer,jsonb)','execute') api_enabled,
 has_function_privilege('authenticated','public.plyt_worker(text,jsonb)','execute') worker_exposed,
 public.plyt_api(82,'{"name":"PLYT_test"}') smoke_test
from pg_tables where schemaname='plyt13';
