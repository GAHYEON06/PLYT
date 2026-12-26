# PLYT API 명세서 v0.3

2026-12-18 · [Notion 기능명세서](https://app.notion.com/p/42af1c90640a800c932be3a3d8c781d0) · [back 57b5737](https://github.com/GAHYEON06/PLYT/tree/57b5737) · 로컬 개발 기준

**먼저 호출할 서버를 고른다.** 방송을 테스트할 때는 18085에서 로그인하고 같은 서버에 방을 만든다. 기존 계정만 확인할 때는 18082를 사용한다. 이 문서는 서버에 요청을 보내지 않는다.

## 1. 연결 주소와 로그인

대상 | 기본 주소 | 인증과 용도
---|---|---
M01–28 | `http://127.0.0.1:18085` | 미디어 게이트웨이. Redis 세션 기본 86,400초. 방·초대·WebRTC·클립
A01–07 | `http://127.0.0.1:18082` | C++ 계정 서버. SQLite 세션 604,800초. 계정 및 상태 확인
WS | `ws://127.0.0.1:18084/ws` | 개발용 채팅. 별도 방 토큰 필요

두 서버 모두 `POST /api/auth/login`을 받지만 발급한 토큰은 서로 바꿔 쓸 수 없다. 보호된 HTTP 요청에 `Authorization: Bearer <token>`을 보낸다. M03과 A03은 각 서버의 `GET /api/me`다. 로그아웃은 발급 서버의 M04 또는 A04를 호출한다. 미디어 세션 로그아웃은 해당 세션의 방송 연결도 닫는다.

**화면 입력 검증** · JSON 문자열의 UTF-8 바이트 기준으로 name 1~80, email 1~254, password 가입 8~128, 로그인 1~128이다. 한글 ‘가나다’는 9바이트다. 닉네임은 name으로 전송한다. 이메일은 소문자로 변환한다. 비밀번호를 임의로 공백 제거하지 않는다. 회원가입 성공 시 바로 로그인한다. 계정 서버의 400은 입력 필드, 409는 이메일 중복, 401은 인증 실패, 429는 시도 제한으로 안내한다.

**오류 파싱** · 계정 서버는 ok, code, data, error, requestId를 사용한다. 성공 시 data를 읽는다. 미디어 서버의 방과 클립 응답은 JSON 객체 또는 배열 자체이며 오류는 일반 텍스트일 수도 있다. HTTP 상태와 Content-Type을 먼저 확인한다. 세션이 만료되면 토큰을 지우고 로그인 후 원래 방으로 복귀한다. 로그에 비밀번호·토큰·SDP를 저장하지 않는다.

~~~json
{"ok":false,"code":"UNAUTHORIZED","data":null,"error":"로그인이 필요해요.","requestId":"0123456789abcdef0123456789abcdef"}
~~~

**프론트 연동 주의** · 표의 주소는 로컬 서버 직접 호출용이다. 브라우저는 동일 출처 프록시를 사용한다. GitHub front 8c7aa8f의 /lab-room, /rtc/*, /replay/*는 Vite 개발 경로다. /api가 18082를 가리키는 경우 별도 미디어 로그인이 필요하다. 게이트웨이가 직접 브라우저 요청의 Origin을 제한하므로 개발 서버를 인터넷에 공개하지 않는다.

## 2. Notion 기능 대응표

Notion에서 탈퇴와 삭제가 모두 LIVE-10이므로 문서 안에서만 A와 B를 붙였다. 기존 SOCIAL-05 프로필은 SOCIAL-04로 변경됐다. 그룹 대화방은 LIVE-00 및 LIVE-10A/B에서 다룬다.

7개 영역 41개 항목. 우선순위는 Notion 기준이다. **구현**은 서버의 핵심 경로 존재, **부분**은 요구사항 차이, **개발용**은 로컬 시연 기능이다. **제안·후속·보류**는 현재 연동 대상에서 제외한다. P와 E는 각각 신규 HTTP와 실시간 이벤트 설계안이다.



Notion | 기능 | 우선 | 상태 | 연동 지점과 차이
--- | --- | --- | --- | ---
[LOGIN-01](https://app.notion.com/p/3eff1c90640a83bc8539015029ddbf3c) | 일반 로그인 | 상 | 부분 | M02, A02 · 소셜 전용 계정 안내 미정
[LOGIN-02](https://app.notion.com/p/471f1c90640a8258a638815b8df6e594) | 일반 회원가입 | 상 | 구현 | M01, A01 · 닉네임은 name
[LOGIN-03](https://app.notion.com/p/3d0f1c90640a8362bb588114544f32ec) | 카카오 로그인 | 상 | 제안 | P01 · kakao
[LOGIN-04](https://app.notion.com/p/5b3f1c90640a83248e7001e0d50d5553) | 구글 로그인 | 상 | 제안 | P01 · google
[HOME-01](https://app.notion.com/p/f78f1c90640a82e6869e01bf7435507c) | 현재 라이브 중인 친구 | 상 | 제안 | P02 · 친구 및 멤버십 교집합만
[HOME-02](https://app.notion.com/p/a42f1c90640a8366ad8401e36bccaa68) | 최근 참여한 방 | 중 | 제안 | P02 · 최근 활동순, 탈퇴·삭제 제외
[HOME-03](https://app.notion.com/p/7cef1c90640a8276b0e001e2efa84c32) | 친구들의 새로운 클립 | 중 | 제안 | P02 · 팔로잉 공개 클립만
[HOME-04](https://app.notion.com/p/a49f1c90640a82ca9f9381cfa203a0c4) | 알림 | 상 | 제안 | P03–05 · 초대와 활동 알림
[LIVE-00](https://app.notion.com/p/43af1c90640a8039a446d21d18ac029e) | 대화방 생성 | 상 | 부분 | M06 · 제목만 지원, 이미지·일괄 초대는 P06
[LIVE-01](https://app.notion.com/p/30af1c90640a827fb414010aa145fa74) | 라이브 방 생성 | 상 | 부분 | M13 · 그룹 채널과 시작 알림은 P07
[LIVE-02](https://app.notion.com/p/536f1c90640a8372b60a81b67e7045f4) | 초대 링크 생성·공유 | 상 | 부분 | M10 · 앱 내부 수신자는 P08
[LIVE-03](https://app.notion.com/p/277f1c90640a82bb836581ee0143d0b8) | 초대 링크로 입장 | 상 | 부분 | M11 · 기존 멤버 재진입 분기 필요
[LIVE-04](https://app.notion.com/p/e38f1c90640a82799f268158de88e176) | 화면 공유 | 상 | 구현 | M13 · 브라우저 권한 및 화질 적응은 클라이언트
[LIVE-05](https://app.notion.com/p/5e7f1c90640a8293864a81628e7d028b) | 라이브 시청 | 상 | 부분 | M14, M08 · 인원수 제공, 명단은 P09
[LIVE-06](https://app.notion.com/p/20cf1c90640a82baa206011ca70db0ce) | 실시간 채팅 | 상 | 부분 | WS 개발 채팅 · 영속 이력은 P10, E01
[LIVE-07](https://app.notion.com/p/e8cf1c90640a8290abad8169fe8ecc1a) | 120초 뒤로가기 | 상 | 구현 | M17–19 · 재생 범위 기준 적용
[LIVE-08](https://app.notion.com/p/c02f1c90640a833c8bc20154c98c83b7) | PiP 모드 | 중 | 부분 | 클라이언트 · HLS 미니 화면과 OS PiP 구분
[LIVE-09](https://app.notion.com/p/8def1c90640a82559167816c2c9cf42b) | 라이브 종료 | 중 | 부분 | M15 · 송출 중지와 M09 방 종료 구별
[LIVE-10A](https://app.notion.com/p/43af1c90640a804faf5ef843d87a9377) | 대화방 탈퇴 | 상 | 제안 | P29 · 멤버 탈퇴, 방장 양도, 마지막 멤버 퇴장
[LIVE-10B](https://app.notion.com/p/43af1c90640a8016a0a1c85e16f38558) | 대화방 삭제 | 하 | 제안 | P32, P33 · 방장 삭제와 7일 이내 복구
[INTER-01](https://app.notion.com/p/a6af1c90640a830a91ce812b21a0351a) | 미션 | 중 | 개발용 | E02 · 제안, 수락, 거절 및 전송 재시도
[INTER-02](https://app.notion.com/p/03bf1c90640a833d9d990140c89c0665) | 성공,실패 효과 | 중 | 개발용 | E03 · 제안자 판정, 중복 방지
[INTER-03](https://app.notion.com/p/e43f1c90640a823db4d98180682cd28e) | 가상 후원 콘텐츠 | 중 | 개발용 | E04 · 가상 응원, 결제 없음
[INTER-04](https://app.notion.com/p/c41f1c90640a83ecb44b81bf9a2cae85) | 커스텀 이미지 설정 | 하 | 제안 | P11 · 검증 후 assetId만 공유
[INTER-05](https://app.notion.com/p/4acf1c90640a82ce86e481cb8ab4088d) | 그림 그리기 | 중 | 개발용 | E05 · 좌표 전송, 자동 삭제 30초는 검토안
[INTER-06](https://app.notion.com/p/9d6f1c90640a82e2839781bf8fa88b9b) | 미션 중 방해 (보류) | 하 | 보류 | 정책 결정 전 이벤트 발행 금지
[CLIP-01](https://app.notion.com/p/096f1c90640a822faada8187be7d0d8c) | 소급 녹화 | 상 | 부분 | M16–18 · 종료 시 폐기 정책 미적용
[CLIP-02](https://app.notion.com/p/c41f1c90640a826baa3e01cf84dd43bb) | 구간 선택 | 상 | 구현 | M22, M20–21, M24 · 편집 보호
[CLIP-03](https://app.notion.com/p/6d4f1c90640a82ceacea81cde5d5d377) | 클립 생성 | 상 | 구현 | M23 · 파일 생성, 피드 공개는 P13
[CLIP-04](https://app.notion.com/p/e6bf1c90640a83f68b2e8176f21c7c5a) | 클립 보관함 | 중 | 부분 | M25–28 · 개인 목록·수정은 P12–13
[CLIP-05](https://app.notion.com/p/4c5f1c90640a827b91680195becb0072) | 외부 링크 공유 | 중 | 제안 | P14–15 · 공유 철회 포함
[CLIP-06](https://app.notion.com/p/a86f1c90640a83e68c4c012841c1dbeb) | 확장 녹화 (유료) | 하 | 후속 | P16 · 유료 300초, MVP 제외
[COMM-01](https://app.notion.com/p/477f1c90640a836aa51081cf067822e2) | 클립 피드 | 중 | 제안 | P17 · 최신·인기
[COMM-02](https://app.notion.com/p/8d3f1c90640a831b9b6a8146772d8e67) | 클립 뷰어 | 중 | 제안 | P15, P18 · 홈·피드·외부 링크에서 전체 화면 재생
[COMM-03](https://app.notion.com/p/391f1c90640a828f9bfa81079e836c2b) | 좋아요 | 중 | 제안 | P19 · 목표 상태 설정
[COMM-04](https://app.notion.com/p/6a9f1c90640a83ec8612813f64b468d9) | 댓글 | 중 | 제안 | P20–22 · 작성자 알림 포함
[COMM-05](https://app.notion.com/p/655f1c90640a82d59a1d01641c2d2827) | 팔로우 | 중 | 제안 | P23 · 맞팔로우 시 친구
[SOCIAL-01](https://app.notion.com/p/f87f1c90640a8228bf6381e7e6d48af3) | 친구 목록 | 상 | 제안 | P24 · 접속·방송 상태
[SOCIAL-02](https://app.notion.com/p/c7bf1c90640a835dbaf081144605e3cc) | 친구 초대 | 하 | 제안 | P25–26 · 신규 가입 연결
[SOCIAL-03](https://app.notion.com/p/9b7f1c90640a8282a5ed810ee568c080) | DM | 상 | 제안 | P27–28, P10, E01 · 기존 대화 재사용 및 실패 재시도
[SOCIAL-04](https://app.notion.com/p/582f1c90640a831e86b981faecc853a1) | 프로필 | 중 | 제안 | P30–31 · 본인만 수정


## 3. 두 계정으로 연동하는 순서

단계 | 호출 | 성공 시 저장 또는 동작 | 예외와 복구
---|---|---|---
1 | 각자 M01 또는 M02 | 각 브라우저에 별도 data.token 확보, M03으로 본인 확인 | 401이면 발급 서버와 만료 확인
2 | 방장 M06 → M10 | roomId 저장 후 초대 token 발급 | 유효기간 600초, 1회용. 외부 링크는 토큰을 fragment로 전달하고 교환 뒤 제거
3 | 관전자 M11 → M08 | role=viewer와 roomId 확인 | 이미 참여해도 403 가능. M07에 해당 방이 있으면 재입장, 없으면 새 초대 요청
4 | 방장 M13 | 화면 선택 후 영상 1개와 선택 오디오 1개로 offer 전송 | 권한 거부 시 송출 요청 생략. 이미 송출 중이거나 녹화 마무리 중이면 409
5 | 관전자 M08 → M14 | live 확인 후 answer 적용, 연결별 key 보관 | 송출 전 409, 방별 관전 연결 4개 초과 429. 기존 연결 정리 후 재협상
6 | 멤버 M16 → M17 → M22 | streamId와 실제 재생 구간 확인 후 editId 보관 | 첫 조각 전 404, 방송 변경 409면 상태 재조회
7 | 편집자 M23 → M25 → M26 | clipId로 재생, M27로 썸네일 표시 | 응답 유실 시 같은 requestId와 동일 범위로 재시도. 취소는 M24
8 | 본인 M15 | 자신의 연결 key 제출. 송출자는 방송을 멈추고 관전자는 수신만 종료 | 다른 세션의 key는 거부. 방 자체 종료는 방장 M09만 사용

### WebRTC와 녹화 시간

ICE 수집 후 localDescription.sdp를 보낸다. 서버 응답의 type과 sdp를 setRemoteDescription에 사용하고 key는 퇴장용으로 분리한다. 영상은 WebRTC로 전달한다. 앱 채팅 소켓에 SDP나 영상 파일을 보내지 않는다.

- roomId는 방, streamId는 방송 회차, editId는 고정된 편집 세션, clipId는 결과물이다. 경로 ID와 저장 요청 requestId는 소문자 UUID다. 계정 ID는 /api/me 응답값을 그대로 쓴다.
- 방송 시작 기준 밀리초로 `max(earliestMs, anchorMs - windowMs) ≤ startMs < endMs ≤ anchorMs`를 검사한다. 무료 windowMs는 120000이다. gaps와 겹친 구간은 선택하지 않는다. expiresAt은 Unix 초다.
- 예시로 originMs=60000, anchorMs=180000이면 플레이어 85~105초가 서버 145000~165000ms다. 저장 길이는 20초다. 시작 직후에는 실제 누적 분량까지만 되감을 수 있다.
- HLS 조각은 2초 단위다. 편집 중 라이브는 음소거 미니 플레이어로 유지한다. 운영체제 PiP 지원 여부는 별도로 확인한다. 실시간 복귀 시 편집 재생을 멈추고 라이브 위치로 이동한다.
- M28은 만든 회원만 가능하며 논리 삭제다. 파일의 즉시 물리 삭제를 보장하지 않는다. 방 전체 클립 목록 M25와 개인 보관함 P12는 구분한다.

## 4. 실시간 통신과 상태 전이

### 현재 개발용 WebSocket

연결 후 10초 안에 서버 설정 PLYT_WS_ROOMS에 등록된 방 토큰으로 join한다. joined 이후에만 chat을 보낸다. 아래는 방향 순서대로 요청, 응답, 요청, 브로드캐스트다. connectionId는 재접속할 때 바뀌므로 계정 ID로 저장하지 않는다.

~~~json
[
 {"type":"join","room":"demo","token":"<room-token>"},
 {"type":"joined","room":"demo","connectionId":"c1"},
 {"type":"chat","text":"같이 볼래요?"},
 {"type":"chat","room":"demo","sender":"c1","id":"node-1","text":"같이 볼래요?"}
]
~~~

C++ 서버의 chat.text는 1~2000바이트, 전체 입력은 최대 8192바이트다. 바이너리는 허용하지 않는다. 상태를 표시할 때 개발용 방 토큰과 계정 로그인 토큰을 구분한다.

FORBIDDEN은 입장 자격을 확인하고 JOIN_REQUIRED는 다시 입장한다. REDIS_UNAVAILABLE이면 전달 여부를 확정할 수 없어 자동 재전송을 보류한다. 영구 저장과 재전송 중복 제거는 다음 설계가 필요하다.

### 제안 이벤트 · 기존 /ws에 전송하지 않음

클라이언트 요청에는 type, conversationId, clientEventId, payload를 넣는다. 방송 전용 요청은 liveId도 필수다. 서버가 멤버십을 검사하고 senderId, eventId, createdAt을 붙인다. 영속 이벤트는 대화별 seq를 부여한다.

ID | type | 송신자와 payload | 서버 처리
---|---|---|---
E01 | message.send | 대화 멤버 · text 또는 clipId | 공백·금칙어·도배 검사, DB 커밋 후 message.created 전달. DM은 맞팔과 차단 재확인
E02 | mission.create / mission.decide | 관전자 · text, winAssetId?, loseAssetId? / 송출자 · missionId, decision | pending → accepted 또는 rejected. 진행 수 제한값 협의
E03 | mission.resolve | 제안자 · missionId, result=success 또는 failure | accepted에서 한 번만 전이. 결과 채팅과 효과 동시 발행. 기본 효과는 먹물·돌
E04 | cheer.send | 참여자 · message?, assetId? | 가상 응원만 허용. 이미지 없으면 기본값. 금칙어·빈도 검사 후 화면과 채팅에 전달
E05 | drawing.stroke / drawing.clear | 참여자 · strokeId, points, width, color / 송출자 · 전체 삭제 | 영상 안쪽 좌표 0~1. 권한 해제 시 전송 차단 및 제거. 만료시간 후 폐기, 재접속 시 재생하지 않음

~~~json
{"type":"drawing.stroke","conversationId":"g1","liveId":"l1","clientEventId":"evt-27","payload":{"strokeId":"s1","points":[{"x":0.25,"y":0.4},{"x":0.55,"y":0.4}],"width":5,"color":"#52f4d0"}}
~~~

좌표는 검은 여백을 뺀 실제 영상 영역 기준이다. 원본 창 식별이 불확실하면 PLYT 플레이어에만 표시한다. 화면 제어 입력은 전송하지 않는다. 재접속 시 P10으로 누락된 메시지부터 복원하고 같은 발신자·대화·clientEventId는 한 번만 저장한다. 성공 응답은 기존 eventId와 seq를 돌려준다.

### 전송 실패와 효과 정책 · 제안

- SOCIAL-03 및 INTER-01에서 전송 확인이 없으면 실패 표시와 재시도 버튼을 제공한다. 같은 내용은 기존 clientEventId를 재사용한다. 서버는 이미 처리한 미션이면 기존 missionId를 반환한다. 권한 상실 또는 방송 종료 후 미션을 자동 재전송하지 않는다.
- INTER-03 연속 후원 횟수와 금칙어 기준, INTER-04 업로드 형식·크기·검수 기준은 운영 정책 확정 전이다. 제한 시 429와 재시도 가능 시각을 안내한다.
- INTER-05의 30초는 검토값이다. 서버가 보낸 expiresAt에 맞춰 각 획을 지운다. 획별 좌표 수·전송 바이트 한도는 미정이다. 그림 차단 시 남은 효과를 지우고 새 입력을 거부한다.

## 5. 신규 HTTP 설계안 · 미구현

아래 33개 작업은 모두 **제안**이다. 상대 경로 앞에 `/api/v1`을 붙인다. 기존 서버에 호출하지 않는다. 공개 외 요청에는 Bearer 인증이 필요하다. GET 입력은 쿼리, 나머지는 JSON 본문이며 파일만 multipart다. ?는 선택 필드다. 성공 시 200과 공통 data를 제안한다. 목록은 기본 20건, 최대 50건, nextCursor=null이면 마지막이다. 시각은 UTC ISO 8601을 기본으로 하고 Ms 필드는 밀리초다.

P01의 provider는 kakao 또는 google이다. 인증 시작 시 생성한 state는 콜백에서 한 번만 검증하고 로그인 후 복귀 경로는 허용한 앱 내부 주소로 제한한다. P05의 초대 id는 P08의 응답 id와 같으며 P03의 resourceId로 전달한다.

그룹은 groupId를 유지하고 매 방송마다 liveId를 새로 발급한다. 그룹과 DM은 각자의 conversationId로 채팅한다. P07의 roomId는 내부 중계 방 식별자다. 기존 M13은 방장 전용이므로 멤버 송출을 허용하려면 별도 송출 권한 위임이 필요하다.



ID | 메서드 및 상대 경로 | 권한 | 입력 | 성공 data | 검사 및 예외
--- | --- | --- | --- | --- | ---
P01 | `POST /auth/oauth/{provider}` | 공개 | code, state, redirectUri, codeVerifier | user, token, expiresIn, isNew | state·PKCE 검증, 이메일 일치만으로 자동 병합 금지. 409 연결 확인
P02 | `GET /home` | 회원 | — | liveFriends[], recentRooms[], followingClips[], unreadCount | 방 접근권한 확인 후 썸네일 노출. 빈 배열은 정상
P03 | `GET /notifications` | 회원 | cursor, limit | items[{id,type,actorId,resourceId,readAt}], nextCursor | roomInvite, liveStarted, follow, comment 구분
P04 | `PUT /notifications/{id}/read` | 수신자 | {} | readAt | 이미 읽은 시각 유지
P05 | `POST /invitations/{id}/respond` | 수신자 | decision=accept 또는 decline | status, roomId? | 만료 410, 수락 시 멤버 등록, 거절 시 대기 목록에서 제외
P06 | `POST /groups` | 회원 | title, imageId?, inviteeIds[] | groupId, conversationId, ownerId, invitations[] | 공백 제목 400, 팔로워 검증, 수락 전 멤버 권한 없음
P07 | `POST /groups/{groupId}/lives` | 멤버 | {} | liveId, roomId, publisherId | 그룹별 활성 1개, 중복 409, 송출 연결 후 알림
P08 | `POST /groups/{groupId}/invitations` | 방장 | recipientId | id, expiresAt | 차단 403, 이미 멤버 409, P03 연동
P09 | `GET /lives/{liveId}/viewers` | 참여자 | cursor, limit | items[{userId,name}], nextCursor | 종료 410, 재연결 중 사용자 중복 제외
P10 | `GET /conversations/{id}/messages` | 대화 멤버 | afterSeq, limit | items[{id,seq,senderId,text,createdAt}], hasMore | seq 오름차순, 탈퇴 후 접근 403
P11 | `POST /assets` | 회원 | multipart file, usage | assetId, status | 용도 profile·room·cheer·win·lose, 실제 이미지 형식 검사, 413·415, 승인 전 사용 불가
P12 | `GET /me/clips` | 회원 | cursor, limit | items[{clipId,title,visibility}], nextCursor | 본인 클립만, 삭제 제외
P13 | `PATCH /clips/{clipId}` | 소유자 | title?, visibility=private 또는 public | clipId, title, visibility | 기본 private, 비공개 전환 시 링크·피드 철회
P14 | `POST /clips/{clipId}/shares` | 소유자 | {} | shareId, url, expiresAt | 공개 클립만, 임의 토큰, 삭제 시 무효화
P15 | `POST /shares/resolve` | 공개 | token | clipId, title, playbackUrl, expiresAt | 매번 공개 여부 확인, 만료·삭제·비공개 404
P16 | `GET /me/entitlements` | 회원 | — | plan, replayWindowMs, expiresAt? | 무료 120000, 유료 300000. 서버에서 버퍼 한도 재검사
P17 | `GET /feed` | 회원 | sort=latest 또는 popular, cursor, limit | items[{clipId,authorId,title,thumbnailUrl}], nextCursor | 공개만, 차단 제외, 동률 시 clipId 정렬
P18 | `GET /clips/{clipId}` | 회원 | — | clipId, authorId, playbackUrl, liked, likeCount, commentCount | 공개 또는 소유자만, 접근 불가 404
P19 | `PUT /clips/{clipId}/like` | 회원 | liked:boolean | liked, likeCount | 같은 값 반복 요청 시 카운트 유지
P20 | `GET /clips/{clipId}/comments` | 회원 | cursor, limit | items[{id,authorId,text,createdAt}], nextCursor | 삭제된 댓글 제외, 조회 권한 재검사
P21 | `POST /clips/{clipId}/comments` | 회원 | text, clientRequestId | id, authorId, text, createdAt | 공백·금칙어 400, 본인 외 작성자에게 한 번 알림
P22 | `DELETE /comments/{id}` | 댓글 작성자 | — | deleted | 타인 삭제 403
P23 | `PUT /following/{userId}` | 회원 | following:boolean | following, mutual | 본인 400, 차단 403, 맞팔 해제 시 친구 목록 갱신
P24 | `GET /friends` | 회원 | cursor, limit | items[{userId,name,online,liveId?}], nextCursor | 맞팔만, 비회원 방 방송 숨김
P25 | `POST /friend-invites` | 회원 | {} | url, expiresAt | 초대자는 세션에서 결정
P26 | `POST /friend-invites/accept` | 회원 | token | inviterId, following, profileUrl | 신규만 동의 후 팔로우, 기존 회원은 프로필로 이동
P27 | `POST /dms` | 친구 | userId | conversationId, unreadCount | 사용자 쌍별 1개, 차단·맞팔 해제 403
P28 | `PUT /conversations/{id}/read` | 대화 멤버 | lastReadSeq | lastReadSeq, unreadCount | 읽음 위치 역행 금지
P29 | `DELETE /groups/{groupId}/members/me` | 멤버 | — | nextOwnerId?, deleted | 방장 양도 후 탈퇴, 마지막 멤버면 삭제. 승계 기준 협의
P30 | `GET /users/{userId}` | 회원 | — | name, avatarUrl, bio, followerCount, followingCount, publicClips[] | 차단 시 404, 이메일 제외
P31 | `PATCH /me` | 회원 | name?, avatarId?, bio? | id, name, avatarUrl, bio | 닉네임 중복 409, 본인 소유 이미지 확인
P32 | `DELETE /groups/{groupId}` | 방장 | — | groupId, state, deletedAt, restoreUntil | 다른 멤버 403, 방송 중 409
P33 | `POST /groups/{groupId}/restore` | 삭제한 방장 | {} | groupId, state | 권한 없음 403, 이미 활성 409, 기한 만료 410


### 대화방 탈퇴와 삭제 · 제안

**탈퇴**는 본인의 멤버십만 종료한다. 방장이고 남은 멤버가 있으면 후임 지정과 탈퇴를 한 번에 처리한다. 양도 실패 시 기존 멤버십을 유지한다. 마지막 멤버 퇴장으로 삭제될 때도 아래 복구 규칙을 적용할지는 미정이다.

**삭제**는 방장이 확인 안내를 거친 뒤 요청한다. Notion의 데이터 파기와 7일 이내 복구를 함께 지원하기 위해 다음 처리를 제안한다. 현재 M09 방 영구 종료는 이 복구 절차를 지원하지 않는다.

1. P32 성공 즉시 목록에서 숨기고 기존 초대, 채팅 및 영상 접근을 차단한다. 삭제 시각부터 168시간 동안 복구를 허용한다. 반복 요청은 최초 기한을 연장하지 않는다.
2. 삭제한 방장이 P33을 요청하면 서버 시각이 restoreUntil보다 이른 경우에만 방과 채팅 내역을 복원한다. 기존 초대 링크와 방송 연결은 재활성화하지 않는다.
3. 기한 이후 복구를 거부하고 대화방 내역과 데이터를 파기한다. 별도 보관함에 게시된 클립과 백업의 삭제 범위는 합의가 필요하다.

P32 요청 예시 · `DELETE /api/v1/groups/{groupId}` · 본문 없음

~~~json
{"ok":true,"data":{"groupId":"g1","state":"pending_deletion","deletedAt":"2026-12-18T09:00:00Z","restoreUntil":"2026-12-25T09:00:00Z"}}
~~~

P33 요청 예시 · `POST /api/v1/groups/{groupId}/restore` · 본문 `{}`

~~~json
{"ok":true,"data":{"groupId":"g1","state":"active"}}
~~~

## 6. 구현 HTTP 상세

본문이 없는 GET은 경로만 표시한다. 꺾쇠 자리표시자는 실제 발급값으로 바꾼다. 예시는 대표 필드이며 모든 속성의 존재를 보장하지 않는다.

## 18085 · 방송 게이트웨이

### M01 · 회원가입

`POST /api/auth/register` · 공개

이름 1~80바이트, 이메일 최대 254바이트, 비밀번호 8~128바이트. 가입과 동시에 로그인합니다. data.token을 방송용 Bearer 값으로 사용합니다. 기본 만료는 86,400초입니다.

요청 본문

~~~json
{
  "email": "player@example.test",
  "password": "example-only-123",
  "name": "가현"
}
~~~

성공 응답

~~~json
{
  "ok": true,
  "data": {
    "user": {
      "id": "<userId>",
      "name": "가현",
      "email": "player@example.test",
      "role": "member"
    },
    "token": "<token>",
    "expiresIn": 86400
  }
}
~~~

오류 · 400 입력 오류 / 409 이메일 중복 / 429 시도 제한

### M02 · 로그인

`POST /api/auth/login` · 공개

data.token을 방송용 Bearer 값으로 사용합니다. 기본 만료는 86,400초입니다.

요청 본문

~~~json
{
  "email": "player@example.test",
  "password": "example-only-123"
}
~~~

성공 응답

~~~json
{
  "ok": true,
  "data": {
    "user": {
      "id": "<userId>",
      "name": "가현",
      "email": "player@example.test",
      "role": "member"
    },
    "token": "<token>",
    "expiresIn": 86400
  }
}
~~~

오류 · 401 인증 실패 / 429 시도 제한 / 400 요청 본문 확인

### M03 · 내 정보 조회

`GET /api/me` · 회원

계정 역할 member와 방별 역할 owner·viewer는 별개입니다.

성공 응답

~~~json
{
  "ok": true,
  "data": {
    "id": "<userId>",
    "name": "가현",
    "email": "player@example.test",
    "role": "member"
  }
}
~~~

오류 · 401 세션 만료

### M04 · 로그아웃

`POST /api/auth/logout` · 회원

현재 Redis 세션을 삭제하고 해당 세션의 WebRTC 연결을 닫습니다.

요청 본문

~~~json
{}
~~~

성공 응답

~~~json
{
  "ok": true,
  "data": {}
}
~~~

오류 · 401 유효하지 않은 세션 / 400 요청 본문 확인

### M05 · 미디어 서버 상태

`GET /status` · 공개

프로세스 응답 확인용입니다. 방송 상태는 방별 status를 사용하세요.

성공 응답

~~~json
{
  "ok": true
}
~~~

### M06 · 방 만들기

`POST /rooms` · 회원

title은 선택 항목으로 기본값은 PLYT입니다. 앞뒤 공백 제거 후 1~80자입니다. 생성자는 방장이 됩니다.

요청 본문

~~~json
{
  "title": "금요일 게임방"
}
~~~

성공 응답

~~~json
{
  "roomId": "<roomId>",
  "title": "금요일 게임방"
}
~~~

오류 · 400 잘못된 방 이름 / 409 방 생성 충돌 / 401 세션 확인

### M07 · 내 방송방 목록

`GET /rooms` · 회원

방장이거나 참여 중인 열린 방만 반환합니다. 결과가 없으면 빈 배열입니다.

성공 응답

~~~json
[
  {
    "roomId": "<roomId>",
    "title": "금요일 게임방",
    "live": true,
    "viewers": 2,
    "recording": "recording",
    "streamId": "<streamId>",
    "audio": true,
    "segments": 46
  }
]
~~~

오류 · 401 세션 확인

### M08 · 방송 상태와 내 권한

`GET /rooms/{roomId}/status` · 참여자

role은 owner 또는 viewer입니다. viewers는 WebRTC 시청 연결 수입니다. 녹화 전 streamId는 null입니다. segments는 쓰는 중인 파일을 포함할 수 있습니다.

성공 응답

~~~json
{
  "roomId": "<roomId>",
  "title": "금요일 게임방",
  "live": true,
  "viewers": 2,
  "recording": "recording",
  "streamId": "<streamId>",
  "audio": true,
  "segments": 46,
  "role": "viewer"
}
~~~

오류 · 401 세션 확인 / 403 권한 확인

### M09 · 방 영구 종료

`POST /rooms/{roomId}/close` · 방장

모든 연결을 닫고 해당 방 API 접근을 종료합니다. DB와 파일은 보존합니다. 송출만 끝낼 때는 leave를 사용하세요.

요청 본문

~~~json
{}
~~~

성공 응답

~~~json
{
  "ok": true
}
~~~

오류 · 404 이미 닫힌 방 / 401 세션 확인 / 403 권한 확인 / 400 요청 본문 확인

### M10 · 초대 발급

`POST /rooms/{roomId}/invites` · 방장

10분간 한 번 유효합니다. React에서는 #invite_{token} 형식의 링크로 공유합니다.

요청 본문

~~~json
{}
~~~

성공 응답

~~~json
{
  "token": "<inviteToken>",
  "expiresIn": 600
}
~~~

오류 · 401 세션 확인 / 403 권한 확인 / 400 요청 본문 확인

### M11 · 초대 수락

`POST /invites/accept` · 회원

초대 응답의 43자 token을 본문에 넣습니다. 로그인 토큰은 별도로 헤더에 보냅니다.

요청 본문

~~~json
{
  "token": "<inviteToken>"
}
~~~

성공 응답

~~~json
{
  "roomId": "<roomId>",
  "role": "viewer"
}
~~~

오류 · 400 형식 오류 / 403 만료, 사용 완료, 기존 참여자 또는 퇴장 계정 / 401 세션 확인

### M12 · 강제 퇴장

`POST /rooms/{roomId}/kick` · 방장

해당 계정의 방 내 연결을 종료하고 재입장을 차단합니다. userId는 계정 ID입니다.

요청 본문

~~~json
{
  "userId": "<userId>"
}
~~~

성공 응답

~~~json
{
  "ok": true
}
~~~

오류 · 400 자기 자신 / 404 대상 멤버 없음 / 401 세션 확인 / 403 권한 확인

### M13 · 방송 송출 시작

`POST /rooms/{roomId}/offer/publish` · 방장

영상 1개가 필수이고 오디오 1개는 선택입니다. ICE 수집 후 localDescription.sdp를 보내고 받은 type과 sdp로 setRemoteDescription을 호출합니다. key는 연결 종료용으로 보관합니다.

요청 본문

~~~json
{
  "sdp": "<offer SDP>"
}
~~~

성공 응답

~~~json
{
  "type": "answer",
  "sdp": "<answer SDP>",
  "key": "<peerKey>"
}
~~~

오류 · 400 SDP 입력 오류 / 409 송출 상태 충돌 / 429 연결 한도 / 401 세션 확인 / 403 권한 확인

### M14 · 방송 시청 시작

`POST /rooms/{roomId}/offer/view` · 참여자

영상과 오디오를 recvonly로 설정합니다. ICE 수집 후 localDescription.sdp를 보내고 받은 type과 sdp로 setRemoteDescription을 호출합니다. key는 연결 종료용으로 보관합니다.

요청 본문

~~~json
{
  "sdp": "<offer SDP>"
}
~~~

성공 응답

~~~json
{
  "type": "answer",
  "sdp": "<answer SDP>",
  "key": "<peerKey>"
}
~~~

오류 · 400 SDP 입력 오류 / 409 송출 상태 충돌 / 429 연결 한도 / 401 세션 확인 / 403 권한 확인

### M15 · 연결 종료

`POST /rooms/{roomId}/leave` · 참여자

본인의 현재 세션과 연결 키가 일치해야 합니다. 송출자가 나가면 시청 연결도 종료됩니다. 방 멤버십은 유지됩니다.

요청 본문

~~~json
{
  "key": "<peerKey>"
}
~~~

성공 응답

~~~json
{
  "ok": true
}
~~~

오류 · 403 연결 키 불일치 / 401 세션 확인 / 400 요청 본문 확인

### M16 · 녹화 상태 조회

`GET /rooms/{roomId}/replay/status` · 참여자

플레이어가 사용하는 방송 상태 조회 경로입니다.

성공 응답

~~~json
{
  "roomId": "<roomId>",
  "title": "금요일 게임방",
  "live": true,
  "viewers": 2,
  "recording": "recording",
  "streamId": "<streamId>",
  "audio": true,
  "segments": 46,
  "role": "viewer"
}
~~~

오류 · 401 세션 확인 / 403 권한 확인

### M17 · 되감기 범위

`GET /rooms/{roomId}/replay/{streamId}/window` · 참여자

방송 시작 기준 밀리초입니다. gaps는 누락 구간의 [시작, 종료] 배열입니다.

성공 응답

~~~json
{
  "earliestMs": 60000,
  "latestMs": 180000,
  "gaps": [
    [
      70000,
      72000
    ]
  ],
  "manifest": "live/index.m3u8"
}
~~~

오류 · 404 첫 녹화 구간 준비 전 / 401 세션 확인 / 403 권한 확인

### M18 · 실시간 재생목록

`GET /rooms/{roomId}/replay/{streamId}/live/index.m3u8` · 참여자

약 2초씩 갱신되는 목록입니다. 예시는 일부만 표시합니다.

응답 형식 · application/vnd.apple.mpegurl

오류 · 404 파일 없음 / 410 또는 404 / 401 세션 확인 / 403 권한 확인

### M19 · 실시간 영상 조각

`GET /rooms/{roomId}/replay/{streamId}/live/{segment}.ts` · 참여자

segment는 재생목록에 나온 8자리 숫자입니다. 예시 00000030.ts. 각 요청에 인증이 필요합니다.

응답 형식 · video/mp2t

오류 · 404 목록에 없는 조각 / 401 세션 확인 / 403 권한 확인

### M20 · 편집용 재생목록

`GET /rooms/{roomId}/replay/{streamId}/{editId}/index.m3u8` · 참여자

begin으로 발급받은 editId의 고정 재생목록입니다.

응답 형식 · application/vnd.apple.mpegurl

오류 · 404 파일 없음 / 410 또는 404 / 401 세션 확인 / 403 권한 확인

### M21 · 편집용 영상 조각

`GET /rooms/{roomId}/replay/{streamId}/{editId}/{segment}.ts` · 참여자

segment는 재생목록에 나온 8자리 숫자입니다. 예시 00000030.ts. 각 요청에 인증이 필요합니다.

응답 형식 · video/mp2t

오류 · 404 목록에 없는 조각 / 401 세션 확인 / 403 권한 확인

### M22 · 편집 시작

`POST /rooms/{roomId}/replay/{streamId}/begin` · 참여자

최근 최대 120초를 5분간 보호합니다. expiresAt은 Unix 초입니다. 플레이어 위치(초) = (방송 시각 ms − originMs) / 1000.

요청 본문

~~~json
{}
~~~

성공 응답

~~~json
{
  "editId": "<editId>",
  "originMs": 60000,
  "earliestMs": 60000,
  "anchorMs": 180000,
  "windowMs": 120000,
  "expiresAt": 1800000300
}
~~~

오류 · 409 CHANGED / 404 녹화 파일 없음 / 401 세션 확인 / 403 권한 확인 / 400 요청 본문 확인

### M23 · 클립 저장

`POST /rooms/{roomId}/replay/{streamId}/save` · 편집자

earliestMs ≤ startMs < endMs ≤ anchorMs. 방송 기준 정수 ms로 입력합니다. 같은 편집 구간 재시도에는 동일한 requestId를 사용합니다.

요청 본문

~~~json
{
  "editId": "<editId>",
  "requestId": "<uuid>",
  "startMs": 145000,
  "endMs": 165000
}
~~~

성공 응답

~~~json
{
  "clipId": "<clipId>",
  "editId": "<editId>",
  "clientRequestId": "<uuid>",
  "state": "ready",
  "startMs": 145000,
  "endMs": 165000,
  "durationMs": 20000,
  "video": "clip.mp4",
  "thumbnail": "thumbnail.jpg"
}
~~~

오류 · 400 범위 오류 / 403 편집 권한 없음 / 409 BUSY / 410 만료 / 401 세션 확인

### M24 · 편집 종료

`POST /rooms/{roomId}/replay/{streamId}/cancel` · 편집자

임시 보호를 해제합니다. 저장한 클립은 유지합니다.

요청 본문

~~~json
{
  "editId": "<editId>"
}
~~~

성공 응답

~~~json
{
  "ok": true
}
~~~

오류 · 403 편집 권한 없음 / 409 처리 중 / 401 세션 확인 / 400 요청 본문 확인

### M25 · 클립 목록

`GET /rooms/{roomId}/replay/clips` · 참여자

같은 방의 모든 방송에서 삭제되지 않은 클립을 최신순으로 반환합니다. createdMs는 Unix 밀리초입니다.

성공 응답

~~~json
[
  {
    "streamId": "<streamId>",
    "clipId": "<clipId>",
    "durationMs": 20000,
    "createdMs": 1800000000000,
    "ownerId": "<userId>",
    "mine": true
  }
]
~~~

오류 · 401 세션 확인 / 403 권한 확인

### M26 · 저장 영상 재생

`GET /rooms/{roomId}/replay/{streamId}/clips/{clipId}/clip.mp4` · 참여자

Range: bytes=0-99 헤더를 추가하면 206 Partial Content로 100바이트를 반환합니다.

응답 형식 · video/mp4

오류 · 404 삭제 또는 누락 / 401 세션 확인 / 403 권한 확인

### M27 · 썸네일 조회

`GET /rooms/{roomId}/replay/{streamId}/clips/{clipId}/thumbnail.jpg` · 참여자

클립 대표 이미지를 가져옵니다.

응답 형식 · image/jpeg

오류 · 404 삭제 또는 누락 / 401 세션 확인 / 403 권한 확인

### M28 · 내 클립 삭제

`POST /rooms/{roomId}/replay/{streamId}/clips/{clipId}/delete` · 소유자

생성자만 삭제할 수 있습니다. 목록과 파일 접근을 차단하고 실제 파일은 디스크에 보존합니다.

요청 본문

~~~json
{}
~~~

성공 응답

~~~json
{
  "ok": true
}
~~~

오류 · 403 타인 클립 또는 이미 삭제됨 / 401 세션 확인 / 400 요청 본문 확인

## 18082 · 계정 및 상태

### A01 · 회원가입

`POST /api/auth/register` · 공개

이름 1~80바이트, 이메일 최대 254바이트, 비밀번호 8~128바이트. 가입과 동시에 로그인합니다. C++ 전용 토큰은 7일간 유효합니다. 방송 API에는 쓸 수 없습니다.

요청 본문

~~~json
{
  "email": "player@example.test",
  "password": "example-only-123",
  "name": "가현"
}
~~~

성공 응답

~~~json
{
  "user": {
    "id": "<userId>",
    "name": "가현",
    "email": "player@example.test",
    "role": "member"
  },
  "token": "<token>",
  "ok": true,
  "code": "OK",
  "data": {
    "user": {
      "id": "<userId>",
      "name": "가현",
      "email": "player@example.test",
      "role": "member"
    },
    "token": "<accountToken>"
  },
  "error": null,
  "requestId": "<requestId>"
}
~~~

오류 · 400 입력 오류 / 409 이메일 중복 / 429 시도 제한

### A02 · 로그인

`POST /api/auth/login` · 공개

C++ 전용 토큰은 7일간 유효합니다. 방송 API에는 쓸 수 없습니다.

요청 본문

~~~json
{
  "email": "player@example.test",
  "password": "example-only-123"
}
~~~

성공 응답

~~~json
{
  "user": {
    "id": "<userId>",
    "name": "가현",
    "email": "player@example.test",
    "role": "member"
  },
  "token": "<token>",
  "ok": true,
  "code": "OK",
  "data": {
    "user": {
      "id": "<userId>",
      "name": "가현",
      "email": "player@example.test",
      "role": "member"
    },
    "token": "<accountToken>"
  },
  "error": null,
  "requestId": "<requestId>"
}
~~~

오류 · 401 인증 실패 / 429 시도 제한 / 400 요청 본문 확인

### A03 · 내 정보 조회

`GET /api/me` · 회원

계정 역할 member와 방별 역할 owner·viewer는 별개입니다.

성공 응답

~~~json
{
  "id": "<userId>",
  "name": "가현",
  "email": "player@example.test",
  "role": "member",
  "ok": true,
  "code": "OK",
  "data": {
    "id": "<userId>",
    "name": "가현",
    "email": "player@example.test",
    "role": "member"
  },
  "error": null,
  "requestId": "<requestId>"
}
~~~

오류 · 401 세션 만료

### A04 · 로그아웃

`POST /api/auth/logout` · 회원

현재 C++ 세션을 삭제합니다.

요청 본문

~~~json
{}
~~~

성공 응답

~~~json
{
  "ok": true,
  "code": "OK",
  "data": {
    "ok": true
  },
  "error": null,
  "requestId": "<requestId>"
}
~~~

오류 · 401 유효하지 않은 세션 / 400 요청 본문 확인

### A05 · PLYT C++ 상태 확인

`GET /api/health` · 공개

C++ 프로세스 응답을 확인합니다.

성공 응답

~~~json
{
  "ok": true,
  "service": "PLYT C++",
  "code": "OK",
  "data": {
    "ok": true,
    "service": "PLYT C++"
  },
  "error": null,
  "requestId": "<requestId>"
}
~~~

### A06 · postgresql 상태 확인

`GET /api/health/postgres` · 공개

저장소 연결 상태를 확인합니다.

성공 응답

~~~json
{
  "ok": true,
  "service": "postgresql",
  "code": "OK",
  "data": {
    "ok": true,
    "service": "postgresql"
  },
  "error": null,
  "requestId": "<requestId>"
}
~~~

오류 · 503 DB_UNAVAILABLE

### A07 · redis 상태 확인

`GET /api/health/redis` · 공개

저장소 연결 상태를 확인합니다.

성공 응답

~~~json
{
  "ok": true,
  "service": "redis",
  "code": "OK",
  "data": {
    "ok": true,
    "service": "redis"
  },
  "error": null,
  "requestId": "<requestId>"
}
~~~

오류 · 503 REDIS_UNAVAILABLE

## 7. 합의할 정책과 인수 테스트

항목 | 현재 동작 | 목표와 검증 조건
---|---|---
초대 | 이미 가입한 멤버도 교환 거부 | 두 번 클릭해도 멤버는 1명, 기존 멤버는 해당 방으로 복귀
접근 제어 | 방장만 초대·강퇴·방 종료 | 제3의 계정으로 타 방의 영상·클립 접근 거부 확인. 강퇴 직후 연결과 재입장 차단
종료 | 편집용 파일이 디스크에 남을 수 있음 | LIVE-09에서 미저장 버퍼 폐기 시점과 진행 중 편집 유예 합의. 저장한 클립과 대화 기록은 유지
재시도 | 저장 요청 ID 지원 | 동일 구간과 ID를 두 번 보내 결과물 한 개 확인. 만료 시 새 편집 세션 발급
공유 | 현재는 방 단위 접근 | P13 비공개 전환 직후 피드와 공유 링크 접근 차단. 기존 재생 URL 만료 방식 확정
관계 | Notion은 맞팔을 친구로 정의 | 별도 친구 수락 절차는 제외. HOME-04 팔로워 신청의 승인제 여부는 미정
상호작용 | 미션 중 방해는 보류 | 중복 판정은 409, 차단 이후 그리기는 403으로 거부하는 안. 획 수·이미지 용량·보존 시간은 합의 필요
유료 | 120초 편집만 구현 | 향후 300초는 버퍼 보존과 서버 권한을 함께 확장. 요금·결제·만료 중 편집 정책 미정

## 8. 검토 근거

- [계정 라우트](https://github.com/GAHYEON06/PLYT/blob/57b5737/backend/src/controllers/http.cpp) · [입력 검증](https://github.com/GAHYEON06/PLYT/blob/57b5737/backend/src/services/validation.cpp) · [채팅](https://github.com/GAHYEON06/PLYT/blob/57b5737/backend/src/websocket/main.cpp)
- [미디어 권한](https://github.com/GAHYEON06/PLYT/blob/57b5737/media/webrtc/access.py) · [방](https://github.com/GAHYEON06/PLYT/blob/57b5737/media/webrtc/rooms.py) · [중계](https://github.com/GAHYEON06/PLYT/blob/57b5737/media/webrtc/server.py) · [편집](https://github.com/GAHYEON06/PLYT/blob/57b5737/media/webrtc/replay.py)
- [개발용 인터랙션](https://github.com/GAHYEON06/PLYT/blob/8c7aa8f/frontend/lab/rooms.mjs) · Notion 기능별 링크는 2절 참고. 세부 HTTP 예시는 v0.2에서 이어받았다. 정적 플레이어 파일과 기존 예약 앱은 방송 API 집계에서 제외했다.
