"""Build offline v1.3 contract from the immutable v1.2 snapshot."""
from pathlib import Path
import json,re,zipfile,html,copy,yaml,mistune
from jsonschema import Draft7Validator,FormatChecker
from openapi_spec_validator import validate
from openapi_schema_validator import OAS30Validator
from referencing import Registry,Resource
from referencing.jsonschema import DRAFT4
root=Path(__file__).resolve().parents[1]
src=root/'docs/api/v1.2'
out=src.parent/'v1.3'
out.mkdir(exist_ok=True)
read=lambda f:(src/f).read_text('utf8')
js=lambda x:json.dumps(x,ensure_ascii=False,indent=2)
cp=copy.deepcopy
spec=yaml.safe_load(read('openapi.yaml'))
spec['info'].update(version='1.3.0',description='PLYT 와이어프레임 기반 구현 계약 초안. 운영 서버 지원을 의미하지 않음.')
S=spec['components']['schemas']
S["Profile"]["properties"]["totalViews"]=dict(type="integer",minimum=0,description="현재 공개 클립의 누적 조회수 합계")
S["Clip"]["properties"]["viewCount"]=dict(type="integer",minimum=0,description="재생 URL별 첫 MP4 응답을 1회로 집계")
W=json.loads(read('events.schema.json'))
W['title']='PLYT WebSocket 1.3'
D=W['definitions']
E=json.loads(read('events.examples.json'))
F={x['id']:x for x in json.loads(read('features.json'))}
paths=spec['paths']
ops={int(v['operationId'][-3:]):v for p in paths.values() for v in p.values()}
before=cp(ops)
def obj(**p):return dict(type='object',properties=p,required=list(p),additionalProperties=False)
def ref(n):return {'$ref':'#/components/schemas/'+n}
def arr(t):return dict(type='array',items=t)
def string(x,**kw):return dict(type='string',example=x,**kw)
def enum(*a):return string(a[0],enum=list(a))
def num(n=1):return dict(type='integer',minimum=0,example=n)
def example(t):
 if 'oneOf' in t:return example(t['oneOf'][0])
 if '$ref' in t:return example(S[t['$ref'].split('/')[-1]])
 if 'example' in t:return t['example']
 if t['type']=='array':return [example(t['items'])]
 if t['type']=='object':return {k:example(v) for k,v in t['properties'].items() if k in t.get('required',[])}
 return t.get('enum',[True])[0]
def extend(t,required=True,**fields):
 t['properties'].update(fields)
 if required:t.setdefault('required',[]).extend(fields.keys())
def param(name,t,loc='query',required=False):return {'name':name,'schema':t,'in':loc,'required':required}
def media(t):return {'application/json':{'schema':t,'example':example(t)}}
def body(t,required=True):return dict(required=required,content=media(t))
def err(op,status,code):
 a=op['responses']
 k=str(status)
 if k not in a:
  a[k]=cp(ops[34]['responses']['409'])
  a[k]['description']=code
  a[k]['content']['application/json']['example']['error']['code']=code
 elif code not in a[k]['description']:a[k]['description']+=' / '+code
def desc(i,role,text):
 ops[i].update(description=role+' · '+text)
 ops[i]['x-role']=role
def app(i,text):ops[i]['description']+=' '+text
uid=string('00000000-0000-4000-8000-000000000913',format='uuid')
L=S['Live']['properties']
title=string('오늘의 협동 플레이',minLength=1,maxLength=80,pattern=r'\S')
game=string('게임 이름',minLength=1,maxLength=60,pattern=r'\S')
stream=obj(streamId=uid,liveId=L['liveId'],publisher=ref('User'),state=L['state'],title=title,gameName=game,startedAt=L['startedAt'],drawingEnabled=L['drawingEnabled'])
extend(stream,False,thumbnailUrl=L['thumbnailUrl'])
S['Stream']=stream
extend(S['Live'],streams=arr(ref('Stream')),revision=num(),title=title,gameName=game)
for name in ['Mission','Window','Edit','Connection']:extend(S[name],streamId=uid)
extend(S['Friend'],False,streamId=uid)
extend(S['Clip'],False,streamId=uid)
metadata=obj(title=title,gameName=game)
metadata.pop('required')
ops[34]['requestBody']=body(metadata,False)
desc(34,'멤버','캡처 동의 후 방의 첫 세션과 본인 스트림 생성. 중복 생성은 409 LIVE_EXISTS. 035 조회 후 086 사용. 미입력 시 방 이름과 기타 사용. 최초 미디어 전 알림 금지.')
desc(35,'멤버','활성 스트림 전체와 revision 반환. 종료 후 streams는 빈 배열. publisher는 대표 표시용이며 권한 근거로 쓰지 않는다.')
desc(37,'해당 스트림 송출자','자신의 영상 하나와 선택적 소리 전송. 첫 수신 시 해당 스트림의 녹화 시작.')
desc(38,'멤버','다른 사람의 스트림 구독. 송출 중에도 가능. 자기 영상은 로컬 미리보기 사용. 실연결 후 사용자별 집계.')
desc(41,'단독 송출자','남은 스트림이 본인 것 하나일 때 종료. 복수이면 409 USE_STREAM_END. 반복 호출은 기존 종료 시각. 개별 종료는 087.')
err(ops[41],409,'USE_STREAM_END')
desc(45,'대상 스트림 송출자','accepted 상태와 version 일치 필수. 판정·채팅·effect.play를 한 번 처리. 미션 제안자에게 판정 권한 없음.')
for i,txt in {1:'프로필 입력 완료 시 제출. 082는 예약이 아니므로 저장 시 이름 유일성 재검사.',8:'홈의 기본 화면은 친구 라이브·최근 방·새 클립. 066은 커뮤니티 탭.',9:'친구가 송출 중인 세션을 liveId로 중복 제거하고 streams에서 해당 친구를 찾는다.',18:'본인 스트림은 먼저 087로 종료. 탈퇴자의 모든 구독 해제.',19:'활성 송출이 있으면 삭제 거절. 종료 후 권한과 초대 회수.',24:'같은 방·수신자에 유효한 대기 초대가 있으면 기존 초대 반환.',25:'083 조회와 별개로 수락 시 재검사 후 원자적으로 소비.',39:'여러 스트림을 보더라도 userId 기준 한 번만 집계.',40:'connectionId 하나만 해제. 송출 연결의 유예 만료는 해당 스트림에만 적용.',42:'응답 Mission.streamId로 대상 구분.',44:'지정된 스트림 소유자만 가능.',49:'개별 변경에는 088 사용.',55:'editId로 원본 스트림 고정. 다른 스트림과 혼합 불가.',75:'live가 있으면 친구 본인의 streamId를 함께 반환.',80:'닉네임 변경 전 082 사용 가능.'}.items():app(i,txt)
ops[8]['description']=ops[8]['description'].replace('공개 피드와 병렬 조회. ','')
ops[66]['description']=ops[66]['description'].replace('홈 기본 탭','커뮤니티 탭')
ops[11]['description']=ops[11]['description'].replace('홈 팔로잉 탭','홈 새 클립')
for i in [37,38,43,46,51,52,53]:
 a=ops[i]
 if i in (52,53):a.setdefault('parameters',[]).append(param('streamId',uid))
 else:
  m=a['requestBody']['content']['application/json']
  extend(m['schema'],False,streamId=uid)
  m.setdefault('example',example(m['schema']))['streamId']=uid['example']
 app(i,'streamId 생략은 단일 스트림에서만 허용. 복수 대상은 409 STREAM_REQUIRED.')
 err(a,409,'STREAM_REQUIRED')
 err(a,404,'STREAM_NOT_FOUND')
 err(a,403,'FORBIDDEN')
for i in [43,46,51,53]:app(i,'대상 스트림의 상태와 참여 권한을 요청 시 재검증.')
for i in [44,45]:err(ops[i],403,'FORBIDDEN')
def create(i,verb,path,label,role,details,ids,result,params=None,req=None,errors=None):
 code='201' if i==86 else '200'
 a=ops[i]={'operationId':f'HTTP-{i:03}','tags':[label],'summary':label,'security':[] if i==82 else [{'access':[]}],'x-feature-ids':ids.split(),'responses':{code:dict(description='성공',content=media(obj(requestId=uid,ok=dict(type='boolean',enum=[True],example=True),data=result)))}}
 desc(i,role,details)
 ps=[param(k,enum('cheer','win','lose') if k=='slot' else uid,'path',True) for k in re.findall(r'{(\w+)}',path)]+(params or [])
 if i in [86,87,88]:ps.append(cp(next(x for x in ops[34]['parameters'] if x['name']=='Idempotency-Key')))
 if ps:a['parameters']=ps
 if req:a['requestBody']=body(req)
 for status,reason in {400:'INVALID_INPUT',429:'RATE_LIMITED',500:'INTERNAL_ERROR',503:'UNAVAILABLE',**({401:'UNAUTHORIZED'} if i!=82 else {}),**(errors or {})}.items():err(a,status,reason)
 paths.setdefault(path,{})[verb.lower()]=a
cursor=cp(ops[75]['parameters'])
def page(t):
 p=obj(items=arr(t))
 extend(p,False,nextCursor=string('next-page'))
 return p
create(82,'POST','/auth/names/check','닉네임 사용 가능 여부','공개','공백 제거·NFC·2~20자. 사용 중이면 200 available=false. 토큰이 있으면 본인 이름 제외. 계정 정보 미반환, 요청 제한 적용.','LOGIN-02 SOCIAL-04',obj(available=dict(type='boolean',example=True)),req=obj(name=cp(S['User']['properties']['name'])))
ops[82]['security']=[{}, {'access':[]}]
create(83,'POST','/invites/preview','초대 미리보기','회원','로그인 후 링크를 소비하지 않고 최소 정보만 조회. 025에서 수락. 멤버와 대화 내역은 제외.','LIVE-03',obj(title=title,memberCount=num(),expiresAt=S['Invite']['properties']['expiresAt']),req=obj(token=string('opaque-invite',minLength=1)),errors={403:'FORBIDDEN',410:'INVITE_EXPIRED'})
create(84,'GET','/search','친구·클립 검색','회원','type별 개별 요청. friends는 맞팔 닉네임, clips는 공개 클립 제목. NFC 정규화 후 대소문자 무시 부분 일치. 차단 제외 후 최신순, 동률은 ID순. 친구는 이름·ID순. 검색어와 유형 변경 시 커서 폐기.','HOME-01 COMM-01 SOCIAL-01',{'oneOf':[dict(page(ref('User')),properties=dict(page(ref('User'))['properties'],type=enum('friends')),required=['items','type']),dict(page(ref('Clip')),properties=dict(page(ref('Clip'))['properties'],type=enum('clips')),required=['items','type'])]},params=[param('q',string('플레이',minLength=1,maxLength=80,pattern=r'\S'),required=True),param('type',enum('friends','clips'),required=True)]+cursor)
create(85,'GET','/rooms/{roomId}/invitations','보낸 초대 조회','방장','만료 전 pending 직접 초대만 최신순 조회. recipientId 기준 보냄 표시. 원본 토큰·링크 미반환.','LIVE-02',page(ref('Invite')),params=cursor,errors={403:'FORBIDDEN',404:'NOT_FOUND'})
create(86,'POST','/lives/{liveId}/streams','추가 송출 등록','멤버','진행 중인 세션에 사용자당 하나. preparing 반환 후 036·037 호출. 제목 생략 시 방 이름, 게임명 생략 시 기타. 60초 내 미송출 시 개별 종료.','LIVE-01 LIVE-04 LIVE-05',ref('Stream'),req=metadata,errors={403:'FORBIDDEN',404:'NOT_FOUND',409:'STREAM_EXISTS / LIVE_ENDED / KEY_REUSED'})
create(87,'DELETE','/lives/{liveId}/streams/{streamId}','내 송출 종료','해당 송출자','본인 스트림만 제거. 다른 송출·수신 유지. 마지막이면 세션 종료. 같은 키 재시도는 최초 응답 재사용.','LIVE-09 LIVE-05',obj(streamId=uid,liveEnded=dict(type='boolean',example=False),revision=num(2)),errors={403:'FORBIDDEN',404:'STREAM_NOT_FOUND',409:'KEY_REUSED'})
create(88,'PATCH','/me/effects/{slot}','효과 개별 변경','회원','cheer·win·lose 중 한 슬롯만 변경. 승인된 본인 이미지의 용도가 일치해야 함. reset=true로 기본값 복원. 나머지 두 슬롯 유지.','INTER-04',ref('Effects'),req={'oneOf':[obj(assetId=uid),obj(reset=dict(type='boolean',enum=[True],example=True))]},errors={403:'FORBIDDEN',404:'NOT_FOUND',409:'KEY_REUSED / ASSET_NOT_READY'})
create(89,'PUT','/users/{userId}/report','계정 신고 접수','회원','본인 외의 계정을 신고. 동일 대상 재접수 시 본인의 직전 신고를 갱신한다. 신고 사유나 상세 내용은 공개되지 않는다.','SOCIAL-01',obj(received=dict(type='boolean',example=True)),req=obj(reason=enum('abuse','image','content','impersonation','other'),detail=string('신고 내용',maxLength=500)),errors={404:'NOT_FOUND'})
create(90,'DELETE','/auth/account','회원 탈퇴','회원','로그인 후 5분 내 본인 확인. 현재 세션 쿠키 필요. 방장 위임 및 송출 종료 후 계정 비활성화. 기존 대화 기록 유지.','LOGIN-02',ref('Ack'),req=obj(confirmUserId=uid),errors={403:'REAUTH_REQUIRED',409:'TRANSFER_ROOMS / LIVE_EXISTS'})
err(ops[19],409,'LIVE_EXISTS')
err(ops[82],401,'UNAUTHORIZED')
F['LIVE-01']['exception']='비멤버 거절. 세션이 이미 있으면 035 확인 후 086으로 참여. 동일 사용자 중복 송출 거절.'
for i in (34,86):
 r=ops[i]['responses']['201']['content']['application/json']['example']['data']
 r.update(state='preparing')
 if i==34:r['viewerCount']=0
for i,tag in enumerate(['계정·인증','초대·멤버','홈·알림','초대·멤버','라이브·미디어','라이브·미디어','인터랙션'],82):
 ops[i]['tags']=[tag]
for i in (19,41,86,87):
 app(i,'세션 상태 검사와 변경은 동일 트랜잭션에서 수행.')
# Match existing payloads to the expanded component models.
def ws(x):
 if isinstance(x,dict):return {k:ws(v) for k,v in x.items() if k!='example'}
 if isinstance(x,list):return [ws(a) for a in x]
 return x.replace('#/components/schemas/','#/definitions/') if isinstance(x,str) else x
def upgrade(t,v):
 if '$ref' in t:
  key=t['$ref'].split('/')[-1]
  if key in ('Mission','Window','Edit','Connection','Clip'):v['streamId']=uid['example']
  if key=='Friend' and 'live' in v:v['streamId']=uid['example']
  if key=='Live':
   x=example(stream)
   x.update({k:v[k] for k in x if k in v})
   v.update(streams=[] if v['state']=='ended' else [x],revision=1,title=x['title'],gameName=x['gameName'])
  t=S[key]
 if isinstance(v,list):
  for a in v:upgrade(t.get('items',{}),a)
 elif isinstance(v,dict):
  for k,a in v.items():upgrade(t.get('properties',{}).get(k,{}),a)
for i,a in ops.items():
 for status,b in a['responses'].items():
  if status.startswith('2'):
   m=b['content']['application/json']
   upgrade(m['schema'],m['example'])
for key in ['Live','Stream','Mission','Window','Edit','Connection','Clip','Friend']:D[key]=ws(S[key])
# Detailed wireframe: room previews and member-only conversation attachments.
S['Room']['properties'].update(lastMessage=string('메시지'),unreadCount=num())
S['Message']['properties']['kind']['enum'].append('file')
S['Message']['properties'].update(fileId=uid,size=num(123))
D['Message']=ws(S['Message'])
ops[31]['parameters'] += [param('search',string('대화',maxLength=100)),param('author',uid),param('files',enum('0','1')),param('fileId',uid)]
data=ops[31]['responses']['200']['content']['application/json']['schema']['properties']
extend(data['data'],False,readers=arr(obj(userId=uid,lastReadSeq=num())))
home=ops[8]['responses']['200']['content']['application/json']['schema']['properties']['data']
ops[8].setdefault('parameters',[]).append(param('layout',enum('desktop')))
extend(home,False,trendingClips=arr(string('인기 클립')),creatorLinks=dict(type='object',additionalProperties=dict(type='string')),liveRooms=dict(type='object',additionalProperties=dict(type='string')))
data['data']={'oneOf':[data['data'],obj(content=dict(type='string',format='byte'))]}
ops[32]['requestBody']['content']['multipart/form-data']=dict(schema=obj(clientEventId=uid,file=dict(type='string',format='binary')))
app(31,'search 지정 시 메시지와 파일명 검색. author는 보낸 사람, files=1은 첨부 및 링크 필터. fileId 지정 시 대화 참여 권한을 재검사하고 해당 대화의 파일만 Base64 content로 반환.')
app(32,'multipart/form-data로 파일 1개와 clientEventId 전송 가능. 최대 2,000,000바이트. file 메시지의 text는 파일명, size는 바이트 단위. PNG, JPEG, WebP, MP4, WebM, PDF, TXT, CSV, DOCX, PPTX, XLSX 허용.')
app(8,'최근 대화방에 lastMessage와 unreadCount 포함.')
events={x['type']:x for x in E}
for n,a in events.items():
 if n.startswith('drawing.') or n in ['effect.play','cheer.created']:
  extend(D[n]['properties']['payload'],True,streamId=ws(uid))
  a['payload']['streamId']=uid['example']
 if n in ('live.changed','mission.changed','clip.job'):upgrade(D[n]['properties']['payload'],a['payload'])
for idx,n in enumerate(['stream.joined','stream.updated','stream.left']):
 payload=obj(liveId=L['liveId'],revision=num(idx+2),**({'streamId':uid} if idx==2 else {'stream':ref('Stream')}))
 d=cp(D['live.changed'])
 d['properties']['type']['enum']=[n]
 d['properties']['payload']=ws(payload)
 D[n]=d
 W['oneOf'].append({'$ref':'#/definitions/'+n})
 a=cp(events['live.changed'])
 a.update(type=n,payload=example(payload),eventId=f'00000000-0000-4000-8000-0000000009{20+idx}')
 E.append(a)
for i,a in ops.items():
 for f in a['x-feature-ids']:
  if a['operationId'] not in F[f]['contracts']:F[f]['contracts'].append(a['operationId'])
for f in ['LIVE-01','LIVE-04','LIVE-05','LIVE-09']:F[f]['contracts']+=['stream.joined','stream.updated','stream.left']
for f,v in {'HOME-01':'홈에서 방 멤버인 맞팔 친구의 진행 중 송출 표시','HOME-02':'최근 활동순 대화방 → 그룹 대화방','LIVE-01':'최초 세션 생성 또는 기존 세션에 내 스트림 추가','LIVE-05':'활성 스트림별 구독·모아 보기·크게 보기','LIVE-09':'내 송출 종료 후 관전 유지. 마지막 송출 종료 시 대화방 복귀','INTER-01':'활성 스트림 선택 → 제안 → 대상 송출자 수락 또는 거절','INTER-02':'대상 송출자 판정 → 결과 이벤트와 채팅 한 번 발행','INTER-04':'전체 교체 또는 슬롯별 설정·초기화','LOGIN-02':'프로필 설정 후 최종 가입 요청. 이름 중복 검사 후 저장'}.items():F[f]['flow']=v
F['HOME-01']['trigger']='홈 진입 및 라이브 상태 변경'
for k in F:
 f=F[k]
 for c in f['contracts']:
  if c.startswith('HTTP-'):
   op=ops[int(c[-3:])]
   if k not in op['x-feature-ids']:op['x-feature-ids'].append(k)
  else:assert c in D
assert len(F)==41 and len(E)==30 and set(ops)==set(range(1,91))
print('schema validation',flush=True)
validate(spec)
Draft7Validator.check_schema(W)
validator=Draft7Validator(W,format_checker=FormatChecker())
for a in E:validator.validate(a)
count=0
for i,a in ops.items():
 for b in [a.get('requestBody',{})]+list(a['responses'].values()):
  for m in b.get('content',{}).values():
   if 'example' not in m:continue
   schema=dict(m['schema'],components=spec['components'])
   try:OAS30Validator(schema).validate(m['example'])
   except Exception as ex:raise ValueError((i,str(ex)[:460])) from None
   count+=1
print('HTTP examples',count,flush=True)
screens=[]
for line in (root/'tools/wireframe_v13.tsv').read_text('utf-8-sig').splitlines():
 g,n,t,f,a=line.split('\t')
 screens.append(dict(section=int(g),step=n,screen=t,features=f.split(),http=[f'HTTP-{int(k):03}' for k in a.split() if k!='—']))
assert [int(x['step']) for x in screens if x['step'].isdigit()]==list(range(1,58))
assert set(sum([x['http'] for x in screens],[]))=={x['operationId'] for x in ops.values()}
def table(cols,rows):return '\n'+cols+'\n'+'|'.join(['---']*(cols.count('|')+1))+'\n'+''.join(' | '.join(str(v).replace('|','／').replace('\n',' ') for v in r)+'\n' for r in rows)+'\n'
def code(a):return '\n~~~json\n'+js(a)+'\n~~~\n'
intro="""# PLYT API v1.3

와이어프레임 기반 구현 계약 개정안 · HTTP 90개 · 실시간 메시지 30개 · 기능 41개 · 화면 전환 57개와 공통 항목 8개

[피그마 원본](https://www.figma.com/design/7E7bkMh0LtwVJaVkSPp8em/?node-id=0-1) · [기획 원본](https://app.notion.com/p/42af1c90640a800c932be3a3d8c781d0)

서버 적용 전 검토본이다. 경로는 /api/v1과 /ws/v1을 유지한다. 기능 ID는 기존 41개를 사용하며 신규 경로는 082~089이다. 이전 문서의 화면 설명과 충돌할 때는 이 문서의 v1.3 변경 규칙을 적용한다. 각 예시는 독립적인 형식 예시다.

## 핵심 변경과 호환성

- 로그인 화면 1~9. 닉네임 가용 여부는 082에서 표시하고 최종 시작 시 001에서 유일성을 다시 보장한다. 소셜 최초 설정은 004 이후 이름·사진 설정에 080을 쓴다. 이메일 가입 폼의 비밀번호 확인은 클라이언트가 검사한다.
- 홈 10~21. 008의 친구 방송·최근 방·새 클립을 먼저 표시한다. 066은 커뮤니티 전용 진입점이다. 검색 084는 유형별로 호출한다. 초대는 083 조회 후 025로 소비하며 방장만 085를 읽는다.
- 방 22~26. 방과 conversationId는 방송이 끝나도 유지한다. 송출 중 탈퇴는 087 후 018 순이다. 방 삭제 전 모든 송출 종료가 필요하다.
- 시청 27~34. 각 스트림의 녹화 시간축은 독립적이다. 052와 053은 같은 streamId를 사용하고 editId로 원본을 고정한다. 054~057에는 다른 원본을 덮어쓸 수 없다. 무료 120초 유지, 300초 확장은 후속이다.
- 송출 35~40. 캡처 허용 뒤 034로 첫 세션을 만든다. 승인된 미션의 결과 045는 대상 스트리머만 판정한다. 제안자 전용이던 구버전 클라이언트는 반드시 수정한다. 수락 버튼은 044로 유지한다.
- 다중 송출 41~47. 방당 활성 세션 하나, 사용자당 해당 세션에서 활성 스트림 하나다. 첫 송출자도 streams에서 본인 userId를 찾아 037을 호출한다. 다른 멤버는 086 → 036 → 037로 추가 송출하고 다른 사람의 영상은 038을 별도로 호출한다. 각 연결은 독립된 connectionId를 갖는다. 모아 보기·크게 보기와 주 음원 선택은 화면 상태다.
- 클립 48~51. 생성 직후 비공개다. 소유자가 공개 전환에 동의한 뒤 059 → 062 순으로 공유한다. 링크 전용 공개와 타인의 링크 발급은 미확정이며 이번 계약에서 허용하지 않는다.
- 친구 52~55. 새 가입자의 초대자 팔로우는 단방향이고 친구 및 DM은 맞팔 기준이다. 075의 streamId로 친구 영상을 선택한다. 방 비멤버에게 시청 권한을 부여하지 않는다.
- 프로필 56~57. 049 전체 교체를 보존하고 088은 지정한 슬롯만 변경한다. 이미지 변경과 초기화는 동시에 요청할 수 없다.

### 세션과 이벤트 규칙

1. 세션은 준비 중인 스트림만 있으면 preparing, 하나라도 송출 중이면 live, 송출 중인 영상 없이 재연결 대기 스트림이 있으면 reconnecting이다. 마지막 스트림 제거는 세션 종료와 방 참조 제거를 한 번에 처리한다. 041은 마지막 단독 송출 전용이다.
2. Live.publisher, title, gameName, drawingEnabled, thumbnailUrl은 가장 먼저 등록된 활성 스트림의 대표 표시값이다. 동률은 streamId 순이다. 종료 후 마지막 값은 표시용으로만 유지한다. 권한은 인증 사용자와 개별 Stream.publisher로 판정한다. 송출자 한 명의 재연결 실패로 다른 사람의 녹화를 지우지 않는다.
3. stream.joined는 등록, stream.updated는 상태·정보 변경, stream.left는 제거 시 conversation 채널로 전송한다. 변경마다 세션 revision을 1 증가시키고 live.changed 스냅샷과 같은 값을 쓴다. 구독 후 035로 초기화한다. 이전·동일 버전은 중복 처리하지 않고 번호가 건너뛰면 035를 다시 읽는다. 시청자 수 증감은 live.viewers로 별도 처리한다.
4. HTTP 대상 생략은 활성 스트림이 하나일 때만 허용한다. WebSocket 그림 명령에는 streamId가 필수다. 대상이 다른 방이거나 해당 세션에 속하지 않으면 404, 권한 부족은 403으로 처리한다. 강퇴·탈퇴 시 모든 구독·미디어 접근권을 회수한다.
5. 미션·그림·후원은 지정 스트림에 귀속한다. 그림 좌표는 영상 콘텐츠 영역 기준이다. 미션 제안자 이미지 설정과 결과 판정 권한은 별개다. 기본 성공 효과는 호환 키 stone을 유지하고 왕관 표시로 매핑할지 디자인 합의가 필요하다. 실패 ink와 사용자 이미지 custom을 구분한다.
6. 화면에서 확인되지 않은 정책은 개발 기본안이다. 최대 송출 인원은 3명으로 고정하지 않는다. 세션별 동시 관전은 기존 4인 제한을 사용자 단위로 적용하는 안이다. 한 계정의 복수 구독은 한 명이다. 과금, 링크 전용 공개, 비친구 DM, 미션 중 방해는 이번 변경에서 제외한다.

### 적용 순서

1. 기존 데이터를 세션별 스트림 한 건으로 이관하고 기존 클립 식별자는 보존한다. 세션·사용자 조합의 활성 스트림 유일성과 마지막 종료 트랜잭션을 검증한다.
2. 서버 스키마·권한·WebRTC·녹화 경로와 이벤트를 먼저 준비한다. 기존 코드의 81개 고정 라우트 생성기와 단일 publisher 가정을 함께 교체한다.
3. 새 클라이언트가 필수 필드와 신규 이벤트를 처리한 뒤 다중 송출을 활성화한다. 구버전의 엄격한 응답 검증, 그림 요청, 045 권한 변경은 자동 호환되지 않는다. 혼용 기간에는 기능 플래그 또는 별도 배포 환경으로 격리한다.
4. 롤백 시 신규 송출 등록을 먼저 차단하고 복수 스트림을 정리한 후 단일 모드로 복귀한다. 기존 방송 데이터와 클립은 삭제하지 않는다.

"""
old=read('PLYT_API_v1.2.md')
common=old[old.index('## 공통 인증'):old.index('## 기능별 연동표')]
qa=old[old.index('## 확정 정책'):old.index('## HTTP 상세 계약')]
rules={'라이브당 1명':'스트림당 1명','미션 제안자가 한 번만 판정한다':'대상 스트리머가 한 번만 판정한다','방당 1명 송출, 최대 4개 동시 시청 연결':'동시 송출 지원, 세션당 시청 계정 최대 4명','방송별 pending':'스트림별 pending','미션을 보낸 사람만':'대상 송출자만','공개 피드 우선':'친구 중심 홈 우선','공개 피드를 즉시 표시하고 홈 요약만 재시도':'홈 오류와 재시도 버튼을 표시하고 커뮤니티 탭 이동 허용','live.changed | 해당':'live.changed, stream.joined, stream.updated, stream.left | 해당','방송 시작 기준 정수':'개별 스트림 시작 기준 정수','v1.2':'v1.3','확정 정책':'기본 정책','재연결 유예 30초 후 종료':'재연결 유예 30초 후 해당 스트림만 종료','송출 권한 취소 시 준비 세션을 end로 정리':'송출 권한 취소 시 해당 준비 스트림을 087로 정리'}
for a,b in rules.items():common=common.replace(a,b);qa=qa.replace(a,b)
qa=qa.rstrip()+"""
QA-16 | 082에서 같은 이름 확인 후 두 계정이 동시 가입 | 001은 한 건만 성공, 나머지 409 NAME_TAKEN
QA-17 | 083 두 번 조회 후 025 수락 | 조회는 토큰을 소비하지 않으며 만료 후 410
QA-18 | 084에서 차단 사용자 및 비공개 클립 검색 | 모든 페이지에서 제외, 빈 목록도 type 유지
QA-19 | 직접 초대 반복 발급 후 수락 | 085에서 대기 1건만 노출되고 수락 후 제외
QA-20 | A 시작 후 B·C가 086 등록, B가 A 관전 | 세 스트림 표시 및 계정 중복 제외. 자기 영상 구독 거절
QA-21 | 두 스트림에서 대상 누락 또는 다른 방 ID 대입 | 409 STREAM_REQUIRED 또는 404. 다른 영상으로 대체 금지
QA-22 | B 대상 미션을 제안자와 C가 판정 | 둘 다 403, 수락한 B만 045 성공. 이전 version 재시도는 409
QA-23 | A 종료 후 B 재접속, 마지막 두 명 동시 종료 | A 퇴장 후 B·C 유지. 마지막 종료 알림 한 번, 채팅 유지
QA-24 | 서로 다른 두 스트림에서 같은 시간대 클립 편집 | 원본별 독립 재생. 한쪽 종료 후 이미 접수한 작업 유지
QA-25 | 그림·후원을 A에게 전송하고 B에서 관찰 | B 영상에 오표시 없음. 강퇴 후 전송과 재구독 차단
QA-26 | 088에서 win만 초기화, 잘못된 용도·타인 이미지 전송 | 다른 슬롯 보존, 잘못된 요청 거절. assetId와 reset 동시 요청은 400
QA-27 | stream.updated 누락 뒤 높은 revision 수신 | 035 재조회 후 중복·과거 이벤트 무시
"""
qa=qa.replace('QA-15 | 친구인 클립 작성자와 대화 선택 | 기존 DM을 재사용하고 차단 상태에서는 전송 거부\n\n','QA-15 | 친구인 클립 작성자와 대화 선택 | 기존 DM을 재사용하고 차단 상태에서는 전송 거부\n')
md=mistune.create_markdown(plugins=['table'])
routes={int(a['operationId'][-3:]):(m.upper(),p) for p,b in paths.items() for m,a in b.items()}
blocks=[]
def add(key,title,txt,group='안내'):
 blocks.append((key,title,txt,group))
def fmt(t):
 if '$ref' in t:return t['$ref'].split('/')[-1]
 if 'oneOf' in t:return ' 또는 '.join(fmt(x) for x in t['oneOf'])
 if t.get('type')=='array':return fmt(t['items'])+'[]'
 if isinstance(t.get('additionalProperties'),dict):return 'Record<string, '+fmt(t['additionalProperties'])+'>'
 if t.get('type')=='object':return '{ '+', '.join(k+('' if k in t.get('required',[]) else '?')+' '+fmt(v) for k,v in t['properties'].items())+' }'
 return ' '.join(str(y) for y in [t.get('type',''),t.get('format',''),'/'.join(map(str,t.get('enum',[]))) if 'enum' in t else '',*(str(k)+'='+str(t[k]) for k in ('minimum','maximum','minLength','maxLength','default','pattern') if k in t)] if y)
add('start','개정 요약',intro.split('\n',1)[1])
add('common','공통 규칙',common)
add('qa','인수 기준',qa)
add('map','화면별 매칭',table('영역 | 이동 | 화면 | 기능 | HTTP',[(x['section'],x['step'],x['screen'],', '.join(x['features']),', '.join(x['http']) or '없음') for x in screens]))
add('features','기능별 연동표',table('기능 | 이름 | 동작 | 연동 ID',[(k,v['title'],v['flow'],', '.join(v['contracts']) or '보류') for k,v in F.items()]))
changes=[]
for i in sorted(ops):
 a=ops[i];m,p=routes[i];key=a['operationId']
 tag='신규' if i>81 else '변경' if a!=before[i] else '유지'
 if tag!='유지':changes.append([key,tag,a['summary'],a['description']])
 text=f"**{tag}**　`{m} /api/v1{p}`\n\n"+a['description']+'\n\n관련 기능　'+', '.join(a['x-feature-ids'])+'\n\n'
 ps=a.get('parameters',[])
 if ps:text+=table('위치 | 이름 | 필수 | 형식',[(x['in'],x['name'],'필수' if x['required'] else '선택',fmt(x['schema'])) for x in ps])
 if 'requestBody' in a:
  b=a['requestBody']
  for mime,r in b['content'].items():
   text+='\n**요청 본문**　'+mime+(' 필수' if b['required'] else ' 선택')+'\n\n필드명 뒤 ?는 선택 입력이다.\n\n`'+fmt(r['schema'])+'`\n'
   if 'example' in r:text+=code(r['example'])
   if i==88:text+=code({'reset':True})
 for status,b in a['responses'].items():
  if status.startswith('2'):
   r=b['content']['application/json']
   text+='\n**성공 '+status+'**　`'+fmt(r['schema']['properties']['data'])+'`\n'+code(r['example'])
 text+=table('오류 | 코드',[(k,v['description']) for k,v in a['responses'].items() if not k.startswith('2')])
 add(key,key+' · '+a['summary'],text,'HTTP')
for a in E:
 n=a['type']
 text='클라이언트 → 서버' if 'clientEventId' in a else '서버 → 클라이언트'
 text+='\n\n`'+fmt(D[n])+'`\n'+code(a)
 add(n,n,text,'WS')
for k,t in S.items():
 add('model-'+k,k,table('필드 | 필수 | 형식 | 설명',[(name,'필수' if name in t.get('required',[]) else '선택',fmt(v),v.get('description','')) for name,v in t['properties'].items()]),'모델')
blocks.insert(1,('diff','변경 목록','직접 변경한 경로 기준이다. 유지로 표시된 경로도 Live·Stream·Connection·Mission·Friend·Window·Edit·Clip 등 참조 모델이 변경될 수 있다.\n'+table('번호 | 구분 | 기능 | 적용 규칙',changes),'안내'))
prefix='PLYT_API_v1.3'
doc='# PLYT API v1.3\n\n'+'\n\n'.join('## '+title+'\n\n'+text for key,title,text,g in blocks)
page="""<!doctype html><html lang=ko><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>PLYT API v1.3</title><style>*{box-sizing:border-box}body{font:15px/1.72 system-ui,sans-serif;color:#202944;background:#f1f4f8;margin:0}header{background:#141828;color:white;padding:26px 5%}header b{font-size:27px;color:#efff76}main,nav{max-width:1150px;margin:auto;padding:12px}nav{position:sticky;top:0;background:#f1f4f8;display:flex;gap:8px;flex-wrap:wrap}input,select,button{padding:10px;border:1px solid #ccd3df;border-radius:8px;background:white;font:inherit}input{flex:1}details{background:white;margin:8px 0;padding:12px 18px;border-radius:10px;scroll-margin-top:135px}summary,button{cursor:pointer;font-weight:bold}summary span{font:13px monospace;color:#385ea0;margin-right:12px}section{overflow:auto}pre{padding:16px;background:#171f33;color:#bbf0e0;border-radius:8px;overflow:auto}code{overflow-wrap:anywhere}table{border-collapse:collapse;width:100%;font-size:14px}td,th{padding:9px;border-bottom:1px solid #ddd;vertical-align:top;text-align:left}th{background:#eef2fb}td:first-child{white-space:nowrap;color:#355aac}h2{font-size:20px}a{color:#315ca8} @media print{nav{display:none}}</style><header><b>PLYT　/　API v1.3</b>　구현 계약 개정안<br>HTTP 90　·　WebSocket 30　·　기능 41　·　화면 전환 57</header><nav><input id=q placeholder="번호, 경로, 이벤트, 필드 검색"><select id=g><option value="">전체</option><option>안내</option><option>HTTP</option><option>WS</option><option>모델</option></select><button id=expand>결과 펼치기</button><button id=fold>접기</button></nav><main>"""
for key,title,text,g in blocks:
 page+=f'<details id="{key}" data-g="{g}"'+(' open' if key=='start' else '')+'><summary><span>'+g+'</span>'+html.escape(title)+'</summary><section>'+md(text)+'</section></details>'
page+="""</main><script>const rows=[...document.querySelectorAll('details')],q=document.querySelector('#q'),g=document.querySelector('#g');function filter(){for(const r of rows)r.hidden=(g.value&&r.dataset.g!==g.value)||!r.textContent.toLowerCase().includes(q.value.toLowerCase().trim())}q.oninput=g.onchange=filter;document.querySelector('#expand').onclick=()=>rows.filter(r=>!r.hidden).forEach(r=>r.open=true);document.querySelector('#fold').onclick=()=>rows.forEach(r=>r.open=false);function jump(){const r=document.getElementById(location.hash.slice(1));if(r&&r.tagName==='DETAILS'){r.open=true;r.scrollIntoView()}}window.onhashchange=jump;jump()</script></html>"""
class Dump(yaml.SafeDumper):
 def ignore_aliases(self,data):return True
files={prefix+'.md':doc,prefix+'.html':page,'openapi.yaml':yaml.dump(spec,Dumper=Dump,sort_keys=False,allow_unicode=True,width=140),'features.json':js(list(F.values())),'events.schema.json':js(W),'events.examples.json':js(E),'wireframe.json':js(screens)}
assert yaml.safe_load(files['openapi.yaml'])==spec
for idx in [82,83,84,85,86,87,88]:
 assert ops[idx]['operationId'] in doc
v=OAS30Validator(ops[88]['requestBody']['content']['application/json']['schema'])
assert v.is_valid({'reset':True}) and not any(v.is_valid(q) for q in [{},{'reset':False},{'assetId':uid['example'],'reset':True}])
for item in E:
 if item['type'].startswith('drawing.') or item['type']=='stream.left':
  bad=cp(item)
  del bad['payload']['streamId']
  assert not validator.is_valid(bad)
print('negative tests OK')
for name,t in files.items():(out/name).write_text(t,encoding='utf8')
with zipfile.ZipFile(out/(prefix+'.zip'),'w',zipfile.ZIP_DEFLATED) as z:
 for name in files:z.write(out/name,name)
with zipfile.ZipFile(out/(prefix+'.zip')) as z:assert z.testzip() is None
print('OK',len(blocks),len(changes),len(files))

