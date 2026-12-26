# PLYT API v1.2 · 클립·소셜 중심 개정안

[Notion 기능명세서](https://app.notion.com/p/42af1c90640a800c932be3a3d8c781d0) 기준 7개 영역, 41개 항목. HTTP 81개와 실시간 메시지 27개. **프론트·백엔드 공통 구현 계약**이며 배포된 서버 목록이 아니다. v0.x의 포트·토큰·방 ID와 호환되지 않는다. 예시 도메인과 값은 가상이다.

**적용 범위** · v1.1의 홈 노출 정책을 갱신한다. HTTP 81개와 WS 27개의 식별자 및 /api/v1 경로를 유지한다. HTTP 리소스와 WS 채널은 동일한 계정·방 권한을 사용한다. 문서 버전 1.2와 URL의 v1은 서로 다른 개념이다.

**출처 구분** · HOME-01은 개정된 노출 규칙을 적용했다. 나머지 Notion의 처리 로직·예외·우선순위는 기능별 연동표와 features.json에 보존했다. 미지정 수치·충돌 해소 방식은 마지막 절의 개발 기본값을 적용한다. 이는 작성자가 정한 구현 기준이며 별도 팀 승인 기록은 아니다. 변경 시 서버와 클라이언트를 같은 계약 버전으로 갱신한다.

**범위** · 39개 항목은 이번 개발 대상이다. CLIP-06의 유료 확장은 후속이며 무료 이용권 조회는 지금 제공한다. INTER-06은 보류하고 엔드포인트와 이벤트를 만들지 않는다.

## 시작하기

### 홈에서 클립을 보고 대화하기

앱을 열면 공개 클립을 먼저 보여준다. 사용자는 클립에서 바로 좋아요를 누르거나 댓글을 남기고, 친구와 대화를 이어갈 수 있다. 라이브는 참여 가능한 방송이 있을 때만 보조 영역에 표시한다. 아래 호출 순서와 최신순 기본값은 팀 방향을 반영한 구현 제안이다.

화면 | 호출 | 표시 및 전환
---|---|---
첫 진입 | GET /api/v1/feed?sort=latest | 공개 클립을 기본 탭에 표시한다. 다음 페이지는 같은 정렬과 nextCursor를 사용한다.
대화·알림 | GET /api/v1/home | 피드와 병렬로 요청한다. recentRooms로 최근 그룹 대화에 바로 진입한다. unreadCount는 알림 수이며 DM 배지에 합산하지 않는다.
팔로잉 | GET /api/v1/home/clips | followingClips는 미리보기다. 탭 진입 시 첫 페이지로 교체한다. 공개 피드와 커서를 섞지 않는다.
클립 선택 | GET /api/v1/clips/{clipId} | 재생 화면에 좋아요·댓글·작성자 프로필을 제공한다. 공개가 철회된 항목은 목록에서 제거한다.
친구와 대화 | POST /api/v1/dms | 친구인 작성자에게 대화 버튼을 제공한다. 선택 시 author.userId로 대화를 열고 conversationId로 이동한다. 단방향 팔로우만으로 DM을 허용하지 않는다.
대화 목록 | GET /api/v1/dms 및 GET /api/v1/rooms | 홈에서 대화 목록을 바로 열 수 있다. DM별 미읽음 수와 그룹 대화를 구분한다.
친구 라이브 | 홈 응답의 liveFriends | 현재 멤버인 방만 표시한다. 비어 있으면 영역을 숨긴다. 방송 시작은 그룹 방 안에서 제공한다.

공개 피드가 비면 새 클립 안내와 대화 진입을 유지한다. 팔로잉이 비면 공개 피드로 이동할 수 있게 한다. 한 요청이 실패해도 성공한 영역은 유지하고 실패한 영역만 재시도한다. 로그인 만료는 공통 인증 규칙을 따른다.

### 계정 생성부터 방 연동까지

프론트는 같은 출처의 `/api/v1`과 `/ws/v1`만 사용한다. 게이트웨이가 인증과 내부 서비스 연결을 담당한다. 모든 HTTP 경로는 아래 기준 경로를 포함한다. TLS 사용, UTF-8 JSON, UUID 문자열, UTC ISO 8601 시각, 기간은 필드명에 Ms 또는 Sec로 표시한다. 예시의 UUID는 형식용이며 실제 연동에는 직전 응답을 사용한다.

순서 | 호출 | 연결 규칙
---|---|---
1 | POST /api/v1/auth/register 또는 login | A와 B는 각자 독립 세션. data.accessToken은 메모리 보관
2 | POST /api/v1/rooms | A가 만든 roomId는 방 관리에, conversationId는 채팅에 사용
3 | POST /api/v1/rooms/{roomId}/invites → POST /api/v1/invites/accept | A가 발급한 링크를 B가 열고 로그인 후 token 교환. 이미 가입한 방은 그대로 열기
4 | POST /api/v1/realtime/tickets → /ws/v1 | 개인 알림과 conversation 구독. 구독 승인 이후 HTTP로 채팅 이력을 동기화
5 | POST /api/v1/rooms/{roomId}/lives | A가 liveId 발급 후 화면 선택. B는 live.changed를 받은 뒤 입장
6 | GET /api/v1/lives/{liveId}/ice → publish 또는 view | 각자 SDP 교환 후 connectionId 보관. 실시간 효과는 live 채널에서 수신
7 | GET /api/v1/lives/{liveId}/replay → edits → clips | B가 편집하고 jobId 조회. ready의 clipId로 재생·공개·공유
8 | POST /api/v1/lives/{liveId}/end | A가 종료. 두 계정은 기존 conversationId에 남아 채팅 계속

## 공통 인증과 실패 처리

- 일반 가입은 이메일, 닉네임, 비밀번호를 받는다. 이메일 앞뒤 공백 제거와 소문자 정규화, 닉네임 NFC 정규화 후 중복 확인을 한다. 비밀번호는 원문 그대로 검증한다. 길이는 Unicode 코드 포인트 기준이며 기존 시험판의 UTF-8 바이트 규칙과 다르다.
- 액세스 토큰은 Bearer 15분, 회전형 리프레시 쿠키는 7일. HttpOnly, Secure, SameSite=Lax, Path=/api/v1/auth. 쿠키 요청은 Origin 검사와 CSRF 방어를 적용한다. 401이면 갱신 한 번 후 원래 요청 재시도, 갱신 실패 시 로그인으로 복귀한다. 로그아웃 시 해당 세션의 티켓과 연결을 폐기한다.
- 카카오·구글은 start로 받은 authorizationUrl로 이동한다. 제공자 콜백은 프론트의 /auth/callback/{provider}로 등록하고 code와 state를 exchange로 보낸다. state는 브라우저에 귀속하고 한 번만 사용한다. 기존 계정과 이메일만 같은 경우 LINK_REQUIRED로 기존 로그인 경로를 안내하고 임의의 계정 병합은 금지한다.
- 성공 본문은 ok=true, requestId, data. 목록은 data.items와 nextCursor를 사용한다. 빈 목록은 []와 null이다. 기본 20건, 최대 50건이며 정렬 동률은 ID로 구분한다. 다음 조회는 같은 사용자·필터에서만 불투명 cursor를 재사용한다. PATCH는 바꿀 필드만 보내며 빈 객체는 거부한다.
- Idempotency-Key가 명시된 요청에는 UUID를 보낸다. 사용자·메서드·경로·키별 24시간 보관한다. 같은 본문은 같은 결과, 다른 본문은 409 KEY_REUSED. 429는 Retry-After 이후 재시도한다. 연결이 끊겼을 때 결괏값이 불명확한 쓰기는 같은 키로만 재시도한다.
- GET과 DELETE에는 본문이 없다. JSON이 아닌 업로드는 multipart/form-data다. 서버는 경로별 권한과 소유권을 매번 확인하고 사용자 ID를 요청 본문에서 신뢰하지 않는다. 로그에는 토큰·SDP·비밀번호·초대 원문을 기록하지 않는다.

~~~json
{"ok":false,"requestId":"00000000-0000-4000-8000-000000000001","error":{"code":"NAME_TAKEN","message":"이미 사용 중인 닉네임입니다.","field":"name"}}
~~~

HTTP | 화면 처리
---|---
400 / 409 | error.field가 있으면 입력창 아래 표시. 상태 충돌이면 현재 리소스 재조회
401 / 403 | 세션 만료와 권한 부족 구분. 강퇴 시 캐시·영상·구독 정리
404 / 410 | 비공개·삭제는 존재 여부 숨김. 만료된 초대·편집은 새로 시작
413 / 415 / 416 | 크기·형식·영상 범위 확인. 서버의 현재 범위로 재선택
429 / 500 / 502 / 503 | 재시도 대기 안내, requestId로 문의. 무한 자동 재시도 금지

## 방과 권한

역할 | 허용 범위 | 거부 조건
---|---|---
비회원 | 로그인·가입, 유효한 외부 공유 링크 재생 | 댓글·좋아요는 로그인 후 복귀
멤버 | 방 채팅·이력, 라이브 시작·시청 | 비회원 방의 라이브와 썸네일은 홈과 친구 상태에서 제외
방장 | 방 설정, 초대·철회, 강퇴·양도, 삭제 | 다른 사람의 클립·댓글 삭제 권한 없음
송출자 | 본인 방송 종료, 미션 수락·거절, 그림 차단·전체 삭제 | 방장과 별개 역할. 라이브당 1명
시청자 | 연결된 방송의 미션·가상 후원·그리기·편집 | 종료·강퇴·정지 시 실시간 권한 회수
친구 | 맞팔로우 관계에서 DM 생성과 전송 | 차단 또는 맞팔 해제 시 새 DM 전송 불가
소유자 | 자기 프로필·이미지·클립·댓글·편집 작업 관리 | 타인의 리소스 ID만으로 접근 불가

방 이름은 필수다. 앱 내 초대는 수신자만 수락하고 초대 링크는 1회·10분 유효하다. 공유 시 fragment로 전달하고 교환 후 주소에서 제거한다. 가입 처리와 정원 확인, 초대 사용 처리를 한 트랜잭션에서 수행한다. 기존 멤버의 중복 수락은 멤버십을 추가하지 않는다.

연결 해제, 방송 종료, 방 탈퇴, 방 삭제는 각각 다른 작업이다. 송출자는 방송 종료 후 탈퇴한다. 방장이 탈퇴하면 후임 지정을 동시에 처리하고 마지막 멤버가 나가면 삭제 대기로 전환한다. 삭제 시점부터 168시간 동안 복구를 허용하고 서버 시각이 restoreUntil 이상이면 복구를 거절한다. 대기 중 방 조회와 방 공유 권한은 차단한다. 기한 후 대화 내역·방 데이터를 파기한다. 독립적인 개인 클립은 보관하고 방 공유 연결만 제거한다. 백업 복원 시 삭제 기록을 재적용해 파기된 방의 일반 접근을 차단한다.

## 방송·영상·클립

- preparing → live → reconnecting → live 또는 ended. 동일 방의 활성 방송은 하나다. 송출 권한 취소 시 준비 세션을 end로 정리한다. 연결 실패는 기존 connectionId를 정리하고 ICE 재조회와 새 offer로 재협상한다. 재연결 유예 30초 후 종료한다. 수신자 재접속은 새 방송을 만들지 않는다.
- 화면 공유는 클라이언트 권한으로 시작한다. 영상 트랙 하나와 선택적 오디오 트랙으로 ICE 수집을 완료한 offer SDP를 전송하고 응답 type과 sdp로 원격 설명을 설정한다. 연결 품질 저하 시 클라이언트가 해상도·비트레이트를 조정한다. 영상 데이터는 채팅 WebSocket에 보내지 않는다.
- 무료 기본 120000ms. 방송 시작 직후에는 누적된 분량까지만 허용한다. offsetMs는 실시간 끝점으로부터의 거리다. HLS 주소는 단기 서명으로 보호한다. 구간은 방송 시작 기준 정수 ms의 반열린 구간이다. gaps와 겹치면 재선택한다.
- 편집 기준은 max(earliestMs, anchorMs − windowMs) ≤ startMs < endMs ≤ anchorMs. 예를 들어 originMs=60000이고 플레이어에서 85~105초를 선택하면 startMs=145000, endMs=165000이다. 클립 미리보기는 고정 HLS를 사용한다.
- 되감기 중 메인은 과거 영상, PiP는 음소거 라이브다. PiP 미지원 시 앱 내부 미니 플레이어로 대체한다. 복귀 시 과거 재생과 임시 편집을 정리한다. 방송 종료 시 미저장 버퍼와 미제출 편집은 폐기하되 접수된 작업에 필요한 구간은 완료까지 보호한다.
- queued → encoding → ready 또는 failed. WebSocket clip.job을 우선 사용하고 누락 시 상태 조회로 복원한다. 같은 요청 재전송과 실패 작업 재시도는 구분한다. 저장한 클립은 비공개가 기본이다. 방 공유는 원본 방 멤버에게만 허용하고 외부 링크는 공개된 클립만 허용한다. 비공개 전환 시 기존 공유를 철회한다.
- 피드·홈·공유에서 같은 전체 화면 뷰어를 연다. 조회 시점마다 권한과 만료를 확인한다. 삭제·차단 이후에는 미디어 조각 요청도 거부한다. 내려받은 사본까지 회수할 수는 없다.

## 실시간 프로토콜

연결 주소는 wss://서비스호스트/ws/v1이다. 개인 알림은 personal과 본인 userId, 채팅은 conversation과 conversationId, 방송 효과는 live와 liveId로 구독한다. 서버가 topic별 권한을 확인한다. 최초 5초 안에 session.auth를 보내고 session.ready 이후 구독한다. URL에 인증 토큰을 넣지 않는다.

- 각 요청에 고유 clientEventId를 보낸다. 인증과 구독은 ready 응답, 기타 명령은 ack 또는 error로 처리한다. 25초마다 서버가 Ping을 보내고 두 번 응답이 없으면 연결을 정리한다. 복구는 새 티켓과 1·2·4·8초 지연으로 최대 30초 간격까지 시도한다.
- 대화별 seq는 1부터 증가한다. 구독 승인 직후 이벤트를 임시 보관하고 마지막 저장 seq 이후를 HTTP로 조회한 뒤 messageId로 중복 제거한다. 이력 복구는 afterSeq와 서버가 돌려준 cursor를 같은 조건으로 사용한다. 실시간 전송 실패 시 같은 clientEventId로 HTTP 대체 전송한다. 서버는 발신자·대화·clientEventId별 한 번만 기록하고 커밋한 뒤 배포한다.
- 소켓 이벤트의 데이터 출처는 서버다. 사용자 이름·권한을 임의 전달할 수 없다. 미션·후원은 HTTP로 생성한 뒤 이벤트로 수신한다. pending → accepted 또는 rejected, accepted → success 또는 failure, 종료 시 미완료는 expired. 미션 제안자가 한 번만 판정한다. version이 오래된 경우 409 후 다시 조회한다.
- 그림 좌표는 영상 여백을 뺀 영역의 좌상단 (0,0)부터 우하단 (1,1)까지다. width는 기준 영상 폭 1920px 기준으로 환산한다. 자기 획만 취소하고 전체 삭제는 송출자만 가능하다. 서버가 보낸 expiresAt으로 삭제하며 재접속 시 과거 획은 재생하지 않는다. 그리기 차단 시 전체 삭제한다. Windows 원본 창 식별이 불확실하면 플레이어에만 표시한다.
- 후원은 금전 거래가 없다. 미션 효과와 후원은 명시한 승인 이미지, 사용자 기본 설정, 서비스 기본값 순서로 선택한다. 도배·금칙어 위반은 서버에서 거절한다. 전송 실패 시 재시도 버튼을 보여 준다.

## 기능별 연동표

Notion의 LIVE-10 두 항목은 문서에서만 LIVE-10A(탈퇴), LIVE-10B(삭제)로 구분한다. HOME-04의 팔로워 신청은 공개 팔로우 알림으로 해석했다. 기능별 세부 동작은 연동 ID로 찾는다. 원본의 물음표나 정책 필요 표시는 출처 기록이며 아래 적용표에서 구현 값을 확인한다.


기능 | 우선 | 화면과 동작 | 연동 ID | 예외와 대체 처리
--- | --- | --- | --- | ---
[LOGIN-01](https://app.notion.com/p/3eff1c90640a83bc8539015029ddbf3c) | 상 | 일반 로그인 · 계정(이메일,비밀번호)으로 로그인 | HTTP-002, HTTP-005, HTTP-006, HTTP-007 | 가입되지 않은 이메일 / 비밀번호 불일치 / 소셜로 가입한 계정이면 해당 소셜 로그인 안내
[LOGIN-02](https://app.notion.com/p/471f1c90640a8258a638815b8df6e594) | 상 | 일반 회원가입 · 이메일,비밀번호로 자체 계정 생성 | HTTP-001 | 이메일 중복 / 비밀번호 규칙 미충족
[LOGIN-03](https://app.notion.com/p/3d0f1c90640a8362bb588114544f32ec) | 상 | 카카오 로그인 · 카카오 계정으로 로그인 (첫 로그인 시 자동 회원가입) | HTTP-003, HTTP-004, HTTP-005 | 카카오 서버 오류 / 중복 계정
[LOGIN-04](https://app.notion.com/p/5b3f1c90640a83248e7001e0d50d5553) | 상 | 구글 로그인 · 구글 계정으로 로그인 (첫 로그인 시 자동 회원가입) | HTTP-003, HTTP-004, HTTP-005 | 구글 서버 오류 / 중복계정
[HOME-01](https://app.notion.com/p/f78f1c90640a82e6869e01bf7435507c) | 상 | 현재 라이브 중인 친구 · 홈 보조 영역에 참여 가능한 친구 방송 표시 | HTTP-008, HTTP-009 | 참여 가능한 방송이 없으면 영역 숨김. 방송 시작은 그룹 방에서 제공
[HOME-02](https://app.notion.com/p/a42f1c90640a8366ad8401e36bccaa68) | 중 | 최근 참여한 방 · 최근에 활동한 그룹 대화방 바로가기 | HTTP-008, HTTP-010, HTTP-015 | 나간 방이나 삭제된 방은 제외
[HOME-03](https://app.notion.com/p/7cef1c90640a8276b0e001e2efa84c32) | 중 | 친구들의 새로운 클립 · 팔로우한 친구가 새로 올린 클립 | HTTP-008, HTTP-011 | 클립이 없으면 빈 화면 안내 / 비공개 클립은 제외
[HOME-04](https://app.notion.com/p/a49f1c90640a82ca9f9381cfa203a0c4) | 상 | 알림 · 앱 안에서 받은 방 초대 확인 (LIVE-02에서 보낸 초대), 라이브 시작 알림, 팔로워 신청 | HTTP-008, HTTP-012, HTTP-013, HTTP-024, HTTP-026, notification.created | 만료된 초대 / 이미 참여한 방
[LIVE-00](https://app.notion.com/p/43af1c90640a8039a446d21d18ac029e) | 상 | 대화방 생성 · 그룹 대화방 생성 | HTTP-014, HTTP-015, HTTP-016, HTTP-022, HTTP-047, HTTP-074, room.member | 방 이름 미설정 시 대화방 생성 불가능
[LIVE-01](https://app.notion.com/p/30af1c90640a827fb414010aa145fa74) | 상 | 라이브 방 생성 · 그룹 대화방에서 라이브 방(채널)을 열기 | HTTP-034, HTTP-035, live.changed | 같은 방에서 이미 라이브 중 / 방 멤버가 아님
[LIVE-02](https://app.notion.com/p/536f1c90640a8372b60a81b67e7045f4) | 상 | 초대 링크 생성·공유 · 구글미트, 줌처럼 링크 하나로 친구를 방에 초대. 앱 안에서 친구에게 직접 초대 보내기도 가능 (HOME-04로 수신) | HTTP-022, HTTP-023, HTTP-024, HTTP-027 | 초대 권한 없음 / 만료 기간 지난 링크 재발급
[LIVE-03](https://app.notion.com/p/277f1c90640a82bb836581ee0143d0b8) | 상 | 초대 링크로 입장 · 받은 초대 링크로 방에 멤버로 참여 | HTTP-025, HTTP-026, HTTP-028 | 만료·유효하지 않은 링크 / 이미 참여한 방이면 바로 이동 / 방 인원 초과
[LIVE-04](https://app.notion.com/p/e38f1c90640a82799f268158de88e176) | 상 | 화면 공유 · 게임 화면을 라이브로 송출 | HTTP-036, HTTP-037, HTTP-040, live.changed | 화면 공유 권한 거부 / 네트워크 불안정 시 화질 자동 조정
[LIVE-05](https://app.notion.com/p/5e7f1c90640a8293864a81628e7d028b) | 상 | 라이브 시청 · 방 멤버가 라이브 채널에 들어가 실시간 시청 | HTTP-035, HTTP-036, HTTP-038, HTTP-039, HTTP-040, live.changed, live.viewers | 이미 종료된 라이브 / 시청 인원 초과 / 재생 오류 시 재연결
[LIVE-06](https://app.notion.com/p/20cf1c90640a82baa206011ca70db0ce) | 상 | 실시간 채팅 · 라이브 화면 옆 채팅창에서 멤버들과 실시간 대화 | HTTP-031, HTTP-032, HTTP-033, HTTP-081, subscription.add, subscription.ready, subscription.remove, message.send, message.created | 빈 메시지 / 도배 제한 / 금칙어 필터 / 연결 끊김 시 재전송
[LIVE-07](https://app.notion.com/p/e8cf1c90640a8290abad8169fe8ecc1a) | 상 | 120초 뒤로가기 · 시청 중 최근 120초 이내 장면을 되감아 다시 보기 | HTTP-052 | 120초 초과 구간 요청 시 제한 안내 / 라이브 시작 직후 버퍼 부족
[LIVE-08](https://app.notion.com/p/c02f1c90640a833c8bc20154c98c83b7) | 중 | PiP 모드 · 뒤로가기로 지난 장면을 볼 때 실시간 라이브를 작은 화면으로 함께 표시 | HTTP-052 | PiP 미지원 기기는 미니 플레이어로 대체
[LIVE-09](https://app.notion.com/p/8def1c90640a82559167816c2c9cf42b) | 중 | 라이브 종료 · 방송을 끄고 다시 대화창 상태로 돌아감 | HTTP-041, live.changed | 비정상 종료 시 일정 시간 재접속 대기 후 종료 처리
[LIVE-10A](https://app.notion.com/p/43af1c90640a804faf5ef843d87a9377) | 상 | 대화방 탈퇴 · 그룹 대화방 탈퇴 | HTTP-017, HTTP-018, room.member | 방장 외 멤버가 아무도 없을 시 대화방 삭제
[LIVE-10B](https://app.notion.com/p/43af1c90640a8016a0a1c85e16f38558) | 하 | 대화방 삭제 · 그룹 대화방 삭제 | HTTP-019, HTTP-020, HTTP-021, room.deleted | 7일안에 복구 가능
[INTER-01](https://app.notion.com/p/a6af1c90640a830a91ce812b21a0351a) | 중 | 미션 · 시청자가 스트리머에게 게임 미션을 보냄 | HTTP-042, HTTP-043, HTTP-044, mission.changed | 미션 전송 실패 → 재시도안내
[INTER-02](https://app.notion.com/p/03bf1c90640a833d9d990140c89c0665) | 중 | 성공,실패 효과 · 미션 성공, 실패에 따라 커스텀 연출 재생 (예: 먹물, 돌 던지기) | HTTP-045, mission.changed, effect.play | 커스텀 연출 미설정 시 기본 연출
[INTER-03](https://app.notion.com/p/e43f1c90640a823db4d98180682cd28e) | 중 | 가상 후원 콘텐츠 · 후원 시 이미지가 라이브 화면에 표시 (기본 이미지 제공) | HTTP-046, cheer.created | 연속 후원 도배 제한 / 메시지 금칙어 필터 ( 정책 필요 )
[INTER-04](https://app.notion.com/p/c41f1c90640a83ecb44b81bf9a2cae85) | 하 | 커스텀 이미지 설정 · 후원 이미지와 성공, 실패 효과 이미지를 직접 업로드해 변경 | HTTP-047, HTTP-048, HTTP-049, HTTP-050 | 지원하지 않는 형식 / 용량 초과 / 부적절 이미지 ( 정책 필요 )
[INTER-05](https://app.notion.com/p/4acf1c90640a82ce86e481cb8ab4088d) | 중 | 그림 그리기 · 시청자가 라이브 화면 위에 그림을 그려 실시간으로 보여줌 | HTTP-051, HTTP-081, drawing.settings, drawing.stroke, drawing.created, drawing.remove, drawing.removed, drawing.clear, drawing.cleared | 스트리머가 그리기 비활성화 / 과도한 입력 시 제한 ( 용량 제한? )
[INTER-06](https://app.notion.com/p/9d6f1c90640a82e2839781bf8fa88b9b) | 하 | 미션 중 방해 (보류) · 미션 진행 중 시청자가 방해 요소를 보낼 수 있는 기능 (방식 조사 후 확정) | 보류 | 추후 확정
[CLIP-01](https://app.notion.com/p/096f1c90640a822faada8187be7d0d8c) | 상 | 소급 녹화 · 라이브하는 동안 최근 120초를 계속 기록 (무료 기본 120초, MVP) | HTTP-052 | 라이브 시작 직후엔 버퍼가 120초보다 짧음
[CLIP-02](https://app.notion.com/p/c41f1c90640a826baa3e01cf84dd43bb) | 상 | 구간 선택 · 클립으로 만들 시작, 끝 지점 지정 | HTTP-053, HTTP-054 | 120초 초과 / 구간이 너무 짧음
[CLIP-03](https://app.notion.com/p/6d4f1c90640a82ceacea81cde5d5d377) | 상 | 클립 생성 · 선택한 구간을 클립 파일로 저장 | HTTP-055, HTTP-056, HTTP-057, HTTP-061, clip.job | 인코딩, 저장 실패 시 재시도
[CLIP-04](https://app.notion.com/p/e6bf1c90640a83f68b2e8176f21c7c5a) | 중 | 클립 보관함 · 내가 만든 클립 모아보기,관리 | HTTP-058, HTTP-059, HTTP-060 | 클립 없음 시 빈 화면 안내 / 삭제 전 확인 팝업
[CLIP-05](https://app.notion.com/p/4c5f1c90640a827b91680195becb0072) | 중 | 외부 링크 공유 · 클립을 링크로 만들어 서비스 밖에서도 볼 수 있게 공유 | HTTP-062, HTTP-063, HTTP-064 | 삭제, 비공개된 클립 접근 시 안내
[CLIP-06](https://app.notion.com/p/a86f1c90640a83e68c4c012841c1dbeb) | 하 | 확장 녹화 (유료) · 유료 사용자는 소급녹화, 뒤로가기 범위를 5분까지 확장 (MVP 이후) | HTTP-065 | 미결제 사용자 접근 시 결제 안내
[COMM-01](https://app.notion.com/p/477f1c90640a836aa51081cf067822e2) | 중 | 클립 피드 · 공개된 클립 목록 피드 | HTTP-066 | 클립 없음 시 빈 화면 안내
[COMM-02](https://app.notion.com/p/8d3f1c90640a831b9b6a8146772d8e67) | 중 | 클립 뷰어 · 클립 풀화면 재생 | HTTP-064, HTTP-067 | 삭제·비공개된 클립 / 재생 실패 시 재시도
[COMM-03](https://app.notion.com/p/391f1c90640a828f9bfa81079e836c2b) | 중 | 좋아요 · 클립에 좋아요 누르기, 취소 | HTTP-068 | 중복 클릭 방지
[COMM-04](https://app.notion.com/p/6a9f1c90640a83ec8612813f64b468d9) | 중 | 댓글 · 클립에 댓글 작성, 삭제 | HTTP-069, HTTP-070, HTTP-071 | 빈 댓글 / 금칙어 / 본인 댓글만 삭제 가능
[COMM-05](https://app.notion.com/p/655f1c90640a82d59a1d01641c2d2827) | 중 | 팔로우 · 다른 사용자 팔로우, 언팔로우 | HTTP-072, HTTP-073, HTTP-074 | 차단한 사용자 / 본인 팔로우 불가
[SOCIAL-01](https://app.notion.com/p/f87f1c90640a8228bf6381e7e6d48af3) | 상 | 친구 목록 · 친구(서로 팔로우한 사용자) 목록과 접속,라이브 상태 표시 | HTTP-075, presence.changed | 친구가 없으면 친구 초대(SOCIAL-02) 안내
[SOCIAL-02](https://app.notion.com/p/c7bf1c90640a835dbaf081144605e3cc) | 하 | 친구 초대 · 아직 가입하지 않은 친구를 서비스로 초대 | HTTP-076, HTTP-077 | 이미 가입된 사용자는 프로필로 이동
[SOCIAL-03](https://app.notion.com/p/9b7f1c90640a8282a5ed810ee568c080) | 상 | DM · 친구와 1:1 대화 | HTTP-029, HTTP-030, HTTP-031, HTTP-032, HTTP-033, HTTP-073, HTTP-081, subscription.add, subscription.ready, subscription.remove, message.send, message.created, conversation.read | 전송 실패 → 재시도
[SOCIAL-04](https://app.notion.com/p/582f1c90640a831e86b981faecc853a1) | 중 | 프로필 · 내 정보와 다른 사람 정보 보기·수정 | HTTP-007, HTTP-047, HTTP-078, HTTP-079, HTTP-080 | 닉네임 중복 / 이미지 형식·용량 초과



## 확정 정책과 인수 기준

### Notion 반영 범위

- LIVE-00~09 · 평소에는 그룹 대화방을 유지한다. 라이브 종료와 방 삭제를 구별한다. 그룹 방의 라이브 시작 알림은 실제 영상이 들어온 뒤 한 번만 발행한다.
- LIVE-10A/B · 방장이 남은 멤버에게 양도하고 탈퇴한다. 마지막 탈퇴와 방장 삭제는 복구 대기로 전환한다. 삭제 직후 접근을 차단하고 7일 경과 후 데이터를 파기해 복구 요구를 충족한다.
- CLIP-01~05 · 최근 120초를 무료로 제공한다. 피드 공개 여부는 클립별로 선택한다. CLIP-06의 300초는 후속 제품에만 해당하며 v1.2는 free 및 120000만 반환한다. 결제 요청은 받지 않는다.
- COMM-05와 SOCIAL-01~03 · 맞팔이면 친구다. 친구 신청 승인 단계는 없다. 방 초대 수락은 친구 관계와 별개다. 미션 도중 방해인 INTER-06은 제외한다.

### 원문에서 지정하지 않은 개발 기본값

아래 수치는 구현과 QA에 적용하는 초기 설정이다. 운영 부하 실측값은 아니다. 모든 제한은 서버가 검사하고 UI는 같은 값을 사용한다.

구분 | 적용 규칙 | 경계 및 예외
---|---|---
계정 | 닉네임 2~20자, 이메일 254자 이하, 비밀번호 8~128자 | NFC 닉네임 중복은 409 NAME_TAKEN. 유효하지 않은 이메일·비밀번호는 400 INVALID_INPUT
세션 | 액세스 15분, 갱신 쿠키 7일, WS 티켓 30초 1회 | 재사용 티켓 거부. 로그아웃 시 연결 종료. 재인증 후 구독 복원
방 | 방장 포함 20명, 제목 1~80자, 초대 후보 19명 이하 | 정원은 수락 시 검사. 초대 대기자는 정원 제외. 동시 수락 시 초과분 409 ROOM_FULL
초대 | 방 링크·앱 초대는 10분, 친구 가입 링크는 7일 | 발급·철회는 방장. 앱 초대는 수신자에게 귀속. 이미 멤버인 동일 사용자의 재수락은 기존 방 반환
송출 | 멤버 누구나 시작 가능. 방당 1명 송출, 최대 4개 동시 시청 연결 | 5번째는 429 VIEWER_LIMIT. 60초 준비 시간, 30초 재접속 유예. 시청자 목록은 계정 중복 제외
채팅 | 1~1000자, 앞뒤 공백 제거 후 빈 값 금지, 사용자·대화별 10초에 10건 | 금칙어 거절. DM은 차단·맞팔 해제 후 새 전송 금지, 본인의 기존 이력만 열람
미션 | 1~100자, 방송별 pending과 accepted 합계 최대 3개 | 송출자가 수락·거절. 미션을 보낸 사람만 결과를 확정. 충돌 시 409 STATE_CONFLICT
가상 후원 | 메시지 생략 가능, 입력 시 1~100자. 시청자별 방송당 5초에 1건 | 연속 전송 429 CHEER_LIMIT. 유료 재화 이동 없음
그림 | 1~1500점, 폭 1~25, 한 획 30초 유지, 시청자별 초당 5획 | 프레임 최대 128 KiB. 차단 시 기존 획 삭제 및 신규 전송 거부. 본인 획만 취소
이미지 | PNG·JPEG·WebP 최대 2 MiB, 실제 디코딩과 검수 승인 필수 | 초과 413, 형식 오류 415, 미승인 409 ASSET_PENDING. 사용처 및 소유자 검증
편집 | 최소 1000ms, 최대 120000ms. 편집 보호 5분 또는 방송 종료 중 빠른 시점 | 999ms는 400 CLIP_TOO_SHORT, 120001ms는 416 OUT_OF_WINDOW. 실패 작업의 원본은 1시간 보호
공유 | 공개 링크 7일, 재생 주소 5분. 방 공유는 현재 멤버만 허용 | 비공개 변경·삭제 즉시 접근 차단. 외부 링크는 404 SHARE_UNAVAILABLE로 통일
친구 | 가입 초대 경유자는 가입 시 동의 후 초대자를 자동 팔로우 | 기존 회원은 프로필 이동. 반대편의 팔로우를 강제로 생성하지 않음
홈 | 공개 피드 우선. 홈 요약 목록은 각각 최대 5개 | 없는 목록은 빈 배열. 멤버가 아닌 방의 방송은 알림에도 노출하지 않음

### 실시간 메시지 라우팅

채널 | 이벤트 | 전달 대상과 순서
---|---|---
제어 | session.auth, session.ready, subscription.add, subscription.ready, subscription.remove, ack, error | 연결 본인. 클라이언트는 eventId로 중복 제거
personal | notification.created, presence.changed, clip.job | 수신자 본인에게만. 접속 상태는 맞팔에게만 전송. 인코딩 결과는 작업 생성자에게 전달
conversation | message.send, message.created, conversation.read, room.member, room.deleted, live.changed | 해당 대화 멤버. 퇴장·삭제 통지 후 접근 차단. DM에는 방 이벤트 미발행
live | live.viewers, mission.changed, effect.play, cheer.created, drawing.* | 해당 방송의 송출자·시청자만. 제목과 권한 변경 시 최신 상태 재조회

실시간 오류는 error.payload.code로 분기한다. 인증 실패 UNAUTHORIZED는 새 티켓으로 재접속하고, FORBIDDEN은 재전송하지 않는다. INVALID_EVENT는 데이터 구조를 확인한다. RATE_LIMITED는 retryAfterSec 후 재시도한다. DRAWING_DISABLED는 입력 도구를 잠근다. 연결 종료 코드는 1000 정상, 1009 크기 초과, 4401 인증 실패, 4403 권한 회수다.

### 인수 테스트

번호 | 사전 조건과 행동 | 통과 조건
---|---|---
QA-01 | A가 이메일 가입 후 갱신, 기존 쿠키 재사용 | 새 토큰으로 본인 조회 성공, 이전 쿠키는 401
QA-02 | B가 로그인 전에 초대 링크를 열고 가입 후 복귀 | 원래 방에 멤버 하나만 생성. 재수락으로 정원이 줄지 않음
QA-03 | 멤버가 아닌 C가 방 ID와 liveId로 조회·구독 | 데이터와 썸네일, 방송 효과 미전달. 강퇴 후 기존 연결도 종료
QA-04 | 같은 방에서 두 계정이 동시에 방송 시작 | 한 요청만 성공, 다른 요청은 409 LIVE_EXISTS. 종료 후 채팅 유지
QA-05 | 메시지 확정 직후 네트워크 단절, 동일 clientEventId로 복구 | 이력 한 건, 기존 messageId와 seq 재사용, 읽음 위치 역행 금지
QA-06 | 수락한 미션의 version으로 성공·실패를 동시 제출 | 한 결과만 커밋하고 채팅과 효과 한 번씩 전송
QA-07 | 그림 차단 후 기존 선 및 신규 입력 검사 | 모든 참여자에게서 선 제거. 다른 프로그램에 잘못 표시하지 않음
QA-08 | 방송 시작 직후 버퍼 조회, 120초·초과 구간 저장 | 실제 누적 시간만 선택 가능. 120초 포함, 초과 거절. 동일 키 요청은 작업 하나
QA-09 | 외부 링크를 연 뒤 클립을 비공개로 변경 | 피드·공유 및 기존 미디어 요청 차단. 소유자는 보관함에서 재생 가능
QA-10 | 삭제 7일 직전과 경계 시각에 각각 복구 시도 | 직전은 복구, 경계부터 거부. 이전 초대 링크와 송출 연결은 복원되지 않음
QA-11 | 같은 사용자 쌍이 DM을 동시에 열고 차단 | conversationId는 하나. 차단 뒤 새 전송은 403
QA-12 | 되감기 중 PiP 지원·미지원 기기에서 실시간 복귀 | 기존 라이브 연결 유지. 미지원 시 미니 화면으로 대체. 소리 중복 없음
QA-13 | 신규 회원, 팔로잉·방·친구 없음 | 공개 클립과 대화 진입을 유지하고 라이브 시작 버튼은 숨김
QA-14 | 홈 요약 지연 또는 실패 | 공개 피드를 즉시 표시하고 홈 요약만 재시도
QA-15 | 친구인 클립 작성자와 대화 선택 | 기존 DM을 재사용하고 차단 상태에서는 전송 거부

## HTTP 상세 계약

### 계정·인증

#### HTTP-001 · 회원가입

`POST /api/v1/auth/register` · 공개 · LOGIN-02

이메일·닉네임 중복 검사 후 가입과 로그인 처리

경로·쿼리·헤더 · 없음

본문 | 구분 | 형식
--- | --- | ---
name | 필수 | string   minLength=2 maxLength=20
email | 필수 | string email  maxLength=254
password | 필수 | string   minLength=8 maxLength=128


~~~http
POST /api/v1/auth/register HTTP/1.1
Host: api.example.test
Content-Type: application/json

{
  "name": "플레이어01",
  "email": "user@example.test",
  "password": "example-only-123"
}
~~~

응답 201

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "me": {
      "user": {
        "userId": "00000000-0000-4000-8000-000000000620",
        "name": "플레이어01",
        "avatarUrl": "https://media.example.test/signed-resource"
      },
      "email": "user@example.test",
      "bio": "함께 플레이해요",
      "providers": [
        "email"
      ]
    },
    "accessToken": "opaque-example-value",
    "expiresIn": 900
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 409 EMAIL_TAKEN / NAME_TAKEN · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-002 · 이메일로그인

`POST /api/v1/auth/login` · 공개 · LOGIN-01

등록 여부를 구분하지 않고 인증 실패 안내. 소셜 계정은 소셜 로그인 선택지를 함께 표시

경로·쿼리·헤더 · 없음

본문 | 구분 | 형식
--- | --- | ---
email | 필수 | string email  maxLength=254
password | 필수 | string   minLength=8 maxLength=128


~~~http
POST /api/v1/auth/login HTTP/1.1
Host: api.example.test
Content-Type: application/json

{
  "email": "user@example.test",
  "password": "example-only-123"
}
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "me": {
      "user": {
        "userId": "00000000-0000-4000-8000-000000000620",
        "name": "플레이어01",
        "avatarUrl": "https://media.example.test/signed-resource"
      },
      "email": "user@example.test",
      "bio": "함께 플레이해요",
      "providers": [
        "email"
      ]
    },
    "accessToken": "opaque-example-value",
    "expiresIn": 900
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 INVALID_CREDENTIALS · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-003 · 소셜인증시작

`POST /api/v1/auth/oauth/{provider}/start` · 공개 · LOGIN-03, LOGIN-04

kakao 또는 google. 허용한 앱 내부 복귀 경로만 저장하고 서버에서 PKCE와 일회용 state 생성

경로·쿼리·헤더 · path provider string  kakao/google (필수)

본문 | 구분 | 형식
--- | --- | ---
returnPath | 선택 | string


~~~http
POST /api/v1/auth/oauth/kakao/start HTTP/1.1
Host: api.example.test
Content-Type: application/json

{}
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "authorizationUrl": "https://provider.example.test/authorize?state=opaque-example-value",
    "state": "opaque-example-value"
  },
  "ok": true
}
~~~

400 INVALID_INPUT / INVALID_RETURN_PATH · 404 NOT_FOUND · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-004 · 소셜인증완료

`POST /api/v1/auth/oauth/{provider}/exchange` · 공개 · LOGIN-03, LOGIN-04

인증 창에서 받은 코드를 교환. provider와 subject 기준 최초 가입. 이메일 일치만으로 자동 연결 금지

경로·쿼리·헤더 · path provider string  kakao/google (필수)

본문 | 구분 | 형식
--- | --- | ---
code | 필수 | string
state | 필수 | string


~~~http
POST /api/v1/auth/oauth/kakao/exchange HTTP/1.1
Host: api.example.test
Content-Type: application/json

{
  "code": "opaque-example-value",
  "state": "opaque-example-value"
}
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "me": {
      "user": {
        "userId": "00000000-0000-4000-8000-000000000620",
        "name": "플레이어01",
        "avatarUrl": "https://media.example.test/signed-resource"
      },
      "email": "user@example.test",
      "bio": "함께 플레이해요",
      "providers": [
        "email"
      ]
    },
    "accessToken": "opaque-example-value",
    "expiresIn": 900
  },
  "ok": true
}
~~~

400 INVALID_INPUT / OAUTH_STATE_INVALID · 404 NOT_FOUND · 409 LINK_REQUIRED · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 502 PROVIDER_UNAVAILABLE · 503 UNAVAILABLE

#### HTTP-005 · 세션갱신

`POST /api/v1/auth/refresh` · 쿠키 · LOGIN-01, LOGIN-03, LOGIN-04

기존 쿠키를 폐기하고 회전. 동시 요청은 클라이언트에서 한 번만 실행

경로·쿼리·헤더 · 없음

~~~http
POST /api/v1/auth/refresh HTTP/1.1
Host: api.example.test
Cookie: plyt_refresh=<refresh>
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "accessToken": "opaque-example-value",
    "expiresIn": 900
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED / REFRESH_EXPIRED · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-006 · 로그아웃

`POST /api/v1/auth/logout` · 쿠키 · LOGIN-01

현재 세션과 WS·미디어 연결 종료, 쿠키 제거. 만료된 세션도 성공 처리

경로·쿼리·헤더 · 없음

~~~http
POST /api/v1/auth/logout HTTP/1.1
Host: api.example.test
Cookie: plyt_refresh=<refresh>
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "done": true
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-007 · 내정보

`GET /api/v1/me` · 회원 · LOGIN-01, SOCIAL-04

새로고침 후 세션 복원 및 계정 확인

경로·쿼리·헤더 · 없음

~~~http
GET /api/v1/me HTTP/1.1
Host: api.example.test
Authorization: Bearer <accessToken>
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "user": {
      "userId": "00000000-0000-4000-8000-000000000620",
      "name": "플레이어01",
      "avatarUrl": "https://media.example.test/signed-resource"
    },
    "email": "user@example.test",
    "bio": "함께 플레이해요",
    "providers": [
      "email"
    ]
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

### 홈·알림

#### HTTP-008 · 홈요약

`GET /api/v1/home` · 회원 · HOME-01, HOME-02, HOME-03, HOME-04

공개 피드와 병렬 조회. 각 목록 최대 5개. recentRooms는 대화 바로가기, followingClips는 공개 클립 미리보기, unreadCount는 알림 수. liveFriends가 비면 숨김. 방송 시작은 그룹 방에서만 노출

경로·쿼리·헤더 · 없음

~~~http
GET /api/v1/home HTTP/1.1
Host: api.example.test
Authorization: Bearer <accessToken>
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "liveFriends": [
      {
        "liveId": "00000000-0000-4000-8000-000000000605",
        "roomId": "00000000-0000-4000-8000-000000000618",
        "publisher": {
          "userId": "00000000-0000-4000-8000-000000000620",
          "name": "플레이어01",
          "avatarUrl": "https://media.example.test/signed-resource"
        },
        "state": "live",
        "startedAt": "2026-12-18T09:00:00Z",
        "viewerCount": 1,
        "drawingEnabled": true
      }
    ],
    "recentRooms": [
      {
        "roomId": "00000000-0000-4000-8000-000000000618",
        "conversationId": "00000000-0000-4000-8000-000000001480",
        "title": "금요일 게임방",
        "ownerId": "00000000-0000-4000-8000-000000000728",
        "memberCount": 1,
        "lastActivityAt": "2026-12-18T09:00:00Z"
      }
    ],
    "followingClips": [
      {
        "clipId": "00000000-0000-4000-8000-000000000597",
        "author": {
          "userId": "00000000-0000-4000-8000-000000000620",
          "name": "플레이어01",
          "avatarUrl": "https://media.example.test/signed-resource"
        },
        "title": "금요일 게임방",
        "thumbnailUrl": "https://media.example.test/signed-resource",
        "durationMs": 20000,
        "visibility": "public",
        "likeCount": 1,
        "commentCount": 1,
        "liked": true,
        "createdAt": "2026-12-18T09:00:00Z"
      }
    ],
    "unreadCount": 1
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-009 · 친구방송

`GET /api/v1/home/lives` · 회원 · HOME-01

맞팔이며 본인이 가입한 방의 진행 중 방송만, 최신 시작순

경로·쿼리·헤더 · query cursor string (선택), query limit integer   minimum=1 maximum=50 (선택)

~~~http
GET /api/v1/home/lives?limit=20 HTTP/1.1
Host: api.example.test
Authorization: Bearer <accessToken>
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "items": [
      {
        "liveId": "00000000-0000-4000-8000-000000000605",
        "roomId": "00000000-0000-4000-8000-000000000618",
        "publisher": {
          "userId": "00000000-0000-4000-8000-000000000620",
          "name": "플레이어01",
          "avatarUrl": "https://media.example.test/signed-resource"
        },
        "state": "live",
        "startedAt": "2026-12-18T09:00:00Z",
        "viewerCount": 1,
        "drawingEnabled": true
      }
    ],
    "nextCursor": null
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-010 · 최근대화방

`GET /api/v1/rooms` · 회원 · HOME-02

최근 활동순. 탈퇴·삭제된 방 제외

경로·쿼리·헤더 · query cursor string (선택), query limit integer   minimum=1 maximum=50 (선택)

~~~http
GET /api/v1/rooms?limit=20 HTTP/1.1
Host: api.example.test
Authorization: Bearer <accessToken>
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "items": [
      {
        "roomId": "00000000-0000-4000-8000-000000000618",
        "conversationId": "00000000-0000-4000-8000-000000001480",
        "title": "금요일 게임방",
        "ownerId": "00000000-0000-4000-8000-000000000728",
        "memberCount": 1,
        "lastActivityAt": "2026-12-18T09:00:00Z"
      }
    ],
    "nextCursor": null
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-011 · 팔로잉클립

`GET /api/v1/home/clips` · 회원 · HOME-03

홈 팔로잉 탭. 팔로우한 계정의 공개 클립만 최신순. 빈 목록은 공개 피드로 안내

경로·쿼리·헤더 · query cursor string (선택), query limit integer   minimum=1 maximum=50 (선택)

~~~http
GET /api/v1/home/clips?limit=20 HTTP/1.1
Host: api.example.test
Authorization: Bearer <accessToken>
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "items": [
      {
        "clipId": "00000000-0000-4000-8000-000000000597",
        "author": {
          "userId": "00000000-0000-4000-8000-000000000620",
          "name": "플레이어01",
          "avatarUrl": "https://media.example.test/signed-resource"
        },
        "title": "금요일 게임방",
        "thumbnailUrl": "https://media.example.test/signed-resource",
        "durationMs": 20000,
        "visibility": "public",
        "likeCount": 1,
        "commentCount": 1,
        "liked": true,
        "createdAt": "2026-12-18T09:00:00Z"
      }
    ],
    "nextCursor": null
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-012 · 알림목록

`GET /api/v1/notifications` · 회원 · HOME-04

초대 resourceId는 invitationId. 라이브 시작·팔로우·댓글은 각각 대상 ID로 이동

경로·쿼리·헤더 · query cursor string (선택), query limit integer   minimum=1 maximum=50 (선택), query unreadOnly boolean (선택)

~~~http
GET /api/v1/notifications?limit=20 HTTP/1.1
Host: api.example.test
Authorization: Bearer <accessToken>
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "items": [
      {
        "notificationId": "00000000-0000-4000-8000-000000001460",
        "kind": "roomInvite",
        "resourceId": "00000000-0000-4000-8000-000000001266",
        "createdAt": "2026-12-18T09:00:00Z"
      }
    ],
    "nextCursor": null
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-013 · 알림읽음

`PUT /api/v1/notifications/{notificationId}/read` · 수신자 · HOME-04

첫 읽음 시각 유지. 초대 수락과 별개

경로·쿼리·헤더 · path notificationId string uuid (필수)

~~~http
PUT /api/v1/notifications/00000000-0000-4000-8000-000000001460/read HTTP/1.1
Host: api.example.test
Authorization: Bearer <accessToken>
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "readAt": "2026-12-18T09:00:00Z"
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 403 FORBIDDEN · 404 NOT_FOUND · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

### 그룹 대화방

#### HTTP-014 · 대화방생성

`POST /api/v1/rooms` · 회원 · LIVE-00

공백 제목 금지. 방장 지정과 대화 생성은 한 트랜잭션. 초대한 팔로워는 수락 후 입장

경로·쿼리·헤더 · header Idempotency-Key string uuid (필수)

본문 | 구분 | 형식
--- | --- | ---
title | 필수 | string   minLength=1 maxLength=80
imageId | 선택 | string uuid
inviteeIds | 선택 | string uuid[]


~~~http
POST /api/v1/rooms HTTP/1.1
Host: api.example.test
Idempotency-Key: 00000000-0000-4000-8000-000000000329
Authorization: Bearer <accessToken>
Content-Type: application/json

{
  "title": "금요일 게임방"
}
~~~

응답 201

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "room": {
      "roomId": "00000000-0000-4000-8000-000000000618",
      "conversationId": "00000000-0000-4000-8000-000000001480",
      "title": "금요일 게임방",
      "ownerId": "00000000-0000-4000-8000-000000000620",
      "memberCount": 1,
      "lastActivityAt": "2026-12-18T09:00:00Z"
    },
    "invitations": []
  },
  "ok": true
}
~~~

400 INVALID_INPUT / INVALID_TITLE · 401 UNAUTHORIZED · 403 NOT_FOLLOWER · 409 KEY_REUSED / ASSET_PENDING · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-015 · 방상세

`GET /api/v1/rooms/{roomId}` · 멤버 · LIVE-00, HOME-02

conversationId로 이전 대화 조회. liveId가 있으면 시청 가능

경로·쿼리·헤더 · path roomId string uuid (필수)

~~~http
GET /api/v1/rooms/00000000-0000-4000-8000-000000000618 HTTP/1.1
Host: api.example.test
Authorization: Bearer <accessToken>
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "roomId": "00000000-0000-4000-8000-000000000618",
    "conversationId": "00000000-0000-4000-8000-000000001480",
    "title": "금요일 게임방",
    "ownerId": "00000000-0000-4000-8000-000000000728",
    "memberCount": 1,
    "lastActivityAt": "2026-12-18T09:00:00Z"
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 403 FORBIDDEN · 404 NOT_FOUND · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-016 · 방정보수정

`PATCH /api/v1/rooms/{roomId}` · 방장 · LIVE-00

이미지 교체와 삭제 동시 지정 금지

경로·쿼리·헤더 · path roomId string uuid (필수)

본문 | 구분 | 형식
--- | --- | ---
title | 선택 | string   minLength=1 maxLength=80
imageId | 선택 | string uuid
removeImage | 선택 | boolean


~~~http
PATCH /api/v1/rooms/00000000-0000-4000-8000-000000000618 HTTP/1.1
Host: api.example.test
Authorization: Bearer <accessToken>
Content-Type: application/json

{
  "title": "금요일 게임방"
}
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "roomId": "00000000-0000-4000-8000-000000000618",
    "conversationId": "00000000-0000-4000-8000-000000001480",
    "title": "금요일 게임방",
    "ownerId": "00000000-0000-4000-8000-000000000620",
    "memberCount": 1,
    "lastActivityAt": "2026-12-18T09:00:00Z"
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 403 FORBIDDEN · 404 NOT_FOUND · 409 ASSET_PENDING · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-017 · 방장양도

`PUT /api/v1/rooms/{roomId}/owner` · 방장 · LIVE-10A

대상의 현재 멤버십을 재검사. 일반 양도 시 기존 방장은 멤버로 유지

경로·쿼리·헤더 · path roomId string uuid (필수)

본문 | 구분 | 형식
--- | --- | ---
userId | 필수 | string uuid


~~~http
PUT /api/v1/rooms/00000000-0000-4000-8000-000000000618/owner HTTP/1.1
Host: api.example.test
Authorization: Bearer <accessToken>
Content-Type: application/json

{
  "userId": "00000000-0000-4000-8000-000000000620"
}
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "roomId": "00000000-0000-4000-8000-000000000618",
    "conversationId": "00000000-0000-4000-8000-000000001480",
    "title": "금요일 게임방",
    "ownerId": "00000000-0000-4000-8000-000000000620",
    "memberCount": 1,
    "lastActivityAt": "2026-12-18T09:00:00Z"
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 403 FORBIDDEN · 404 NOT_FOUND · 409 NOT_MEMBER · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-018 · 대화방탈퇴

`POST /api/v1/rooms/{roomId}/leave` · 멤버 · LIVE-10A

일반 멤버는 즉시 탈퇴. 송출 중인 본인은 먼저 방송 종료. 방장은 후임 지정과 탈퇴를 원자적으로 처리. 마지막 멤버면 삭제 대기

경로·쿼리·헤더 · path roomId string uuid (필수), header Idempotency-Key string uuid (필수)

본문 | 구분 | 형식
--- | --- | ---
successorId | 선택 | string uuid


~~~http
POST /api/v1/rooms/00000000-0000-4000-8000-000000000618/leave HTTP/1.1
Host: api.example.test
Idempotency-Key: 00000000-0000-4000-8000-000000000329
Authorization: Bearer <accessToken>
Content-Type: application/json

{
  "successorId": "00000000-0000-4000-8000-000000001159"
}
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "deleted": false,
    "nextOwnerId": "00000000-0000-4000-8000-000000001159"
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 403 FORBIDDEN · 404 NOT_FOUND · 409 KEY_REUSED / SUCCESSOR_REQUIRED / LIVE_ACTIVE · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-019 · 대화방삭제

`DELETE /api/v1/rooms/{roomId}` · 방장 · LIVE-10B

삭제 확인 후 목록·대화·초대 접근 차단. 반복 요청으로 기한 연장 금지

경로·쿼리·헤더 · path roomId string uuid (필수)

~~~http
DELETE /api/v1/rooms/00000000-0000-4000-8000-000000000618 HTTP/1.1
Host: api.example.test
Authorization: Bearer <accessToken>
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "roomId": "00000000-0000-4000-8000-000000000618",
    "deletedAt": "2026-12-18T09:00:00Z",
    "restoreUntil": "2026-12-25T09:00:00Z"
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 403 FORBIDDEN · 404 NOT_FOUND · 409 LIVE_ACTIVE · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-020 · 복구목록

`GET /api/v1/me/deleted-rooms` · 전방장 · LIVE-10B

본인이 삭제한 방 및 마지막 탈퇴로 삭제된 방을 복구 기한 안에만 노출

경로·쿼리·헤더 · query cursor string (선택), query limit integer   minimum=1 maximum=50 (선택)

~~~http
GET /api/v1/me/deleted-rooms?limit=20 HTTP/1.1
Host: api.example.test
Authorization: Bearer <accessToken>
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "items": [
      {
        "roomId": "00000000-0000-4000-8000-000000000618",
        "title": "금요일 게임방",
        "restoreUntil": "2026-12-25T09:00:00Z"
      }
    ],
    "nextCursor": null
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 403 FORBIDDEN · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-021 · 대화방복구

`POST /api/v1/rooms/{roomId}/restore` · 전방장 · LIVE-10B

삭제 당시 멤버와 메시지를 복구. 마지막 탈퇴자는 방장으로 복귀. 초대 링크와 방송은 복구하지 않음

경로·쿼리·헤더 · path roomId string uuid (필수), header Idempotency-Key string uuid (필수)

~~~http
POST /api/v1/rooms/00000000-0000-4000-8000-000000000618/restore HTTP/1.1
Host: api.example.test
Idempotency-Key: 00000000-0000-4000-8000-000000000329
Authorization: Bearer <accessToken>
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "roomId": "00000000-0000-4000-8000-000000000618",
    "conversationId": "00000000-0000-4000-8000-000000001480",
    "title": "금요일 게임방",
    "ownerId": "00000000-0000-4000-8000-000000000728",
    "memberCount": 1,
    "lastActivityAt": "2026-12-18T09:00:00Z"
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 403 FORBIDDEN · 404 NOT_FOUND · 409 KEY_REUSED / ALREADY_ACTIVE · 410 RESTORE_EXPIRED · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

### 초대·멤버

#### HTTP-022 · 멤버목록

`GET /api/v1/rooms/{roomId}/members` · 멤버 · LIVE-00, LIVE-02

방장 양도 후보 및 초대 중복 확인

경로·쿼리·헤더 · path roomId string uuid (필수), query cursor string (선택), query limit integer   minimum=1 maximum=50 (선택)

~~~http
GET /api/v1/rooms/00000000-0000-4000-8000-000000000618/members?limit=20 HTTP/1.1
Host: api.example.test
Authorization: Bearer <accessToken>
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "items": [
      {
        "user": {
          "userId": "00000000-0000-4000-8000-000000000620",
          "name": "플레이어01",
          "avatarUrl": "https://media.example.test/signed-resource"
        },
        "role": "owner",
        "joinedAt": "2026-12-18T09:00:00Z",
        "online": true
      }
    ],
    "nextCursor": null
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 403 FORBIDDEN · 404 NOT_FOUND · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-023 · 링크발급

`POST /api/v1/rooms/{roomId}/invites` · 방장 · LIVE-02

응답 url의 fragment에 1회용 토큰 포함. 만료 후 재발급

경로·쿼리·헤더 · path roomId string uuid (필수), header Idempotency-Key string uuid (필수)

~~~http
POST /api/v1/rooms/00000000-0000-4000-8000-000000000618/invites HTTP/1.1
Host: api.example.test
Idempotency-Key: 00000000-0000-4000-8000-000000000329
Authorization: Bearer <accessToken>
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "invitationId": "00000000-0000-4000-8000-000000001266",
    "roomId": "00000000-0000-4000-8000-000000000618",
    "expiresAt": "2026-12-18T09:05:00Z",
    "status": "pending",
    "url": "https://app.example.test/invite#opaque-example-value"
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 403 FORBIDDEN · 404 NOT_FOUND · 409 KEY_REUSED · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-024 · 앱내초대

`POST /api/v1/rooms/{roomId}/invitations` · 방장 · LIVE-02, HOME-04

수신자에게만 알림. 대기 중인 중복 초대는 기존 초대 반환

경로·쿼리·헤더 · path roomId string uuid (필수), header Idempotency-Key string uuid (필수)

본문 | 구분 | 형식
--- | --- | ---
recipientId | 필수 | string uuid


~~~http
POST /api/v1/rooms/00000000-0000-4000-8000-000000000618/invitations HTTP/1.1
Host: api.example.test
Idempotency-Key: 00000000-0000-4000-8000-000000000329
Authorization: Bearer <accessToken>
Content-Type: application/json

{
  "recipientId": "00000000-0000-4000-8000-000000001136"
}
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "invitationId": "00000000-0000-4000-8000-000000001266",
    "roomId": "00000000-0000-4000-8000-000000000618",
    "expiresAt": "2026-12-18T09:05:00Z",
    "status": "pending",
    "recipientId": "00000000-0000-4000-8000-000000001136"
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 403 FORBIDDEN / NOT_FOLLOWER · 404 NOT_FOUND · 409 KEY_REUSED / ALREADY_MEMBER · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-025 · 링크입장

`POST /api/v1/invites/accept` · 회원 · LIVE-03

로그인 후 복귀. 유효한 초대로 기존 멤버가 접근하면 바로 방 반환

경로·쿼리·헤더 · header Idempotency-Key string uuid (필수)

본문 | 구분 | 형식
--- | --- | ---
token | 필수 | string


~~~http
POST /api/v1/invites/accept HTTP/1.1
Host: api.example.test
Idempotency-Key: 00000000-0000-4000-8000-000000000329
Authorization: Bearer <accessToken>
Content-Type: application/json

{
  "token": "opaque-example-value"
}
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "roomId": "00000000-0000-4000-8000-000000000618",
    "conversationId": "00000000-0000-4000-8000-000000001480",
    "title": "금요일 게임방",
    "ownerId": "00000000-0000-4000-8000-000000000728",
    "memberCount": 1,
    "lastActivityAt": "2026-12-18T09:00:00Z"
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 404 INVALID_INVITE · 409 KEY_REUSED / ROOM_FULL · 410 INVITE_EXPIRED · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-026 · 초대응답

`POST /api/v1/invitations/{invitationId}/respond` · 수신자 · LIVE-03, HOME-04

거절 시 대기 목록에서 제거. 수락 시 room 필수

경로·쿼리·헤더 · path invitationId string uuid (필수), header Idempotency-Key string uuid (필수)

본문 | 구분 | 형식
--- | --- | ---
decision | 필수 | string  accept/decline


~~~http
POST /api/v1/invitations/00000000-0000-4000-8000-000000001266/respond HTTP/1.1
Host: api.example.test
Idempotency-Key: 00000000-0000-4000-8000-000000000329
Authorization: Bearer <accessToken>
Content-Type: application/json

{
  "decision": "accept"
}
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "status": "accepted",
    "room": {
      "roomId": "00000000-0000-4000-8000-000000000618",
      "conversationId": "00000000-0000-4000-8000-000000001480",
      "title": "금요일 게임방",
      "ownerId": "00000000-0000-4000-8000-000000000728",
      "memberCount": 1,
      "lastActivityAt": "2026-12-18T09:00:00Z"
    }
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 403 FORBIDDEN · 404 NOT_FOUND · 409 KEY_REUSED / ROOM_FULL · 410 INVITE_EXPIRED · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-027 · 초대철회

`DELETE /api/v1/invitations/{invitationId}` · 방장 · LIVE-02

대기 중인 링크 및 앱 내 초대 사용 중지

경로·쿼리·헤더 · path invitationId string uuid (필수)

~~~http
DELETE /api/v1/invitations/00000000-0000-4000-8000-000000001266 HTTP/1.1
Host: api.example.test
Authorization: Bearer <accessToken>
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "done": true
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 403 FORBIDDEN · 404 NOT_FOUND · 409 ALREADY_ACCEPTED · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-028 · 강제퇴장

`DELETE /api/v1/rooms/{roomId}/members/{userId}` · 방장 · LIVE-03

자신 제외. 기존 미디어 연결, 재생 권한, 소켓 구독 즉시 회수

경로·쿼리·헤더 · path roomId string uuid (필수), path userId string uuid (필수)

~~~http
DELETE /api/v1/rooms/00000000-0000-4000-8000-000000000618/members/00000000-0000-4000-8000-000000000620 HTTP/1.1
Host: api.example.test
Authorization: Bearer <accessToken>
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "done": true
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 403 FORBIDDEN · 404 NOT_FOUND · 409 OWNER_PROTECTED · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

### 채팅·DM

#### HTTP-029 · DM목록

`GET /api/v1/dms` · 회원 · SOCIAL-03

최근 활동순. 미접속 중 수신한 메시지도 unreadCount 반영

경로·쿼리·헤더 · query cursor string (선택), query limit integer   minimum=1 maximum=50 (선택)

~~~http
GET /api/v1/dms?limit=20 HTTP/1.1
Host: api.example.test
Authorization: Bearer <accessToken>
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "items": [
      {
        "conversationId": "00000000-0000-4000-8000-000000001480",
        "peer": {
          "userId": "00000000-0000-4000-8000-000000000620",
          "name": "플레이어01",
          "avatarUrl": "https://media.example.test/signed-resource"
        },
        "unreadCount": 1,
        "lastActivityAt": "2026-12-18T09:00:00Z"
      }
    ],
    "nextCursor": null
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-030 · DM열기

`POST /api/v1/dms` · 친구 · SOCIAL-03

클립 작성자와 친구일 때 대화 선택 시 호출. 정렬한 두 사용자 ID로 유일성 보장. 기존 대화 반환 또는 생성

경로·쿼리·헤더 · header Idempotency-Key string uuid (필수)

본문 | 구분 | 형식
--- | --- | ---
userId | 필수 | string uuid


~~~http
POST /api/v1/dms HTTP/1.1
Host: api.example.test
Idempotency-Key: 00000000-0000-4000-8000-000000000329
Authorization: Bearer <accessToken>
Content-Type: application/json

{
  "userId": "00000000-0000-4000-8000-000000000620"
}
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "conversationId": "00000000-0000-4000-8000-000000001480",
    "peer": {
      "userId": "00000000-0000-4000-8000-000000000620",
      "name": "플레이어01",
      "avatarUrl": "https://media.example.test/signed-resource"
    },
    "unreadCount": 1,
    "lastActivityAt": "2026-12-18T09:00:00Z"
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 403 FORBIDDEN / NOT_FRIEND / BLOCKED · 409 KEY_REUSED · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-031 · 메시지기록

`GET /api/v1/conversations/{conversationId}/messages` · 대화멤버 · SOCIAL-03, LIVE-06

최초 최신 묶음, cursor로 과거 조회. 복구 시 afterSeq 초과분을 오름차순으로 조회

경로·쿼리·헤더 · path conversationId string uuid (필수), query cursor string (선택), query limit integer   minimum=1 maximum=50 (선택), query afterSeq integer   minimum=0 (선택)

~~~http
GET /api/v1/conversations/00000000-0000-4000-8000-000000001480/messages?limit=20 HTTP/1.1
Host: api.example.test
Authorization: Bearer <accessToken>
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "items": [
      {
        "messageId": "00000000-0000-4000-8000-000000000914",
        "conversationId": "00000000-0000-4000-8000-000000001480",
        "seq": 1,
        "author": {
          "userId": "00000000-0000-4000-8000-000000000620",
          "name": "플레이어01",
          "avatarUrl": "https://media.example.test/signed-resource"
        },
        "kind": "text",
        "text": "좋은 경기!",
        "createdAt": "2026-12-18T09:00:00Z"
      }
    ],
    "nextCursor": null
  },
  "ok": true
}
~~~

400 INVALID_INPUT / INVALID_CURSOR · 401 UNAUTHORIZED · 403 FORBIDDEN · 404 NOT_FOUND · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-032 · 메시지전송

`POST /api/v1/conversations/{conversationId}/messages` · 대화멤버 · SOCIAL-03, LIVE-06

WS 연결 실패 시 같은 clientEventId 사용. 저장 후 WS로 배포

경로·쿼리·헤더 · path conversationId string uuid (필수), header Idempotency-Key string uuid (필수)

본문 | 구분 | 형식
--- | --- | ---
clientEventId | 필수 | string uuid
text | 필수 | string   minLength=1 maxLength=1000
liveId | 선택 | string uuid


~~~http
POST /api/v1/conversations/00000000-0000-4000-8000-000000001480/messages HTTP/1.1
Host: api.example.test
Idempotency-Key: 00000000-0000-4000-8000-000000000329
Authorization: Bearer <accessToken>
Content-Type: application/json

{
  "clientEventId": "00000000-0000-4000-8000-000000001326",
  "text": "좋은 경기!"
}
~~~

응답 201

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "messageId": "00000000-0000-4000-8000-000000000914",
    "conversationId": "00000000-0000-4000-8000-000000001480",
    "seq": 1,
    "author": {
      "userId": "00000000-0000-4000-8000-000000000620",
      "name": "플레이어01",
      "avatarUrl": "https://media.example.test/signed-resource"
    },
    "kind": "text",
    "text": "좋은 경기!",
    "createdAt": "2026-12-18T09:00:00Z"
  },
  "ok": true
}
~~~

400 INVALID_INPUT / TEXT_REJECTED · 401 UNAUTHORIZED · 403 FORBIDDEN / BLOCKED · 404 NOT_FOUND · 409 KEY_REUSED · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-033 · 읽음변경

`PUT /api/v1/conversations/{conversationId}/read` · 대화멤버 · SOCIAL-03, LIVE-06

저장된 최대 seq 초과 거부, 기존 읽음 위치보다 이전 값 무시

경로·쿼리·헤더 · path conversationId string uuid (필수)

본문 | 구분 | 형식
--- | --- | ---
lastReadSeq | 필수 | integer   minimum=0


~~~http
PUT /api/v1/conversations/00000000-0000-4000-8000-000000001480/read HTTP/1.1
Host: api.example.test
Authorization: Bearer <accessToken>
Content-Type: application/json

{
  "lastReadSeq": 1
}
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "lastReadSeq": 1,
    "unreadCount": 1
  },
  "ok": true
}
~~~

400 INVALID_INPUT / INVALID_SEQUENCE · 401 UNAUTHORIZED · 403 FORBIDDEN · 404 NOT_FOUND · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

### 라이브·미디어

#### HTTP-034 · 라이브생성

`POST /api/v1/rooms/{roomId}/lives` · 멤버 · LIVE-01

방당 활성 방송 하나. 60초 내 송출하지 않으면 종료. 최초 preparing, 생성자가 송출자. 송출 연결 전 알림 금지

경로·쿼리·헤더 · path roomId string uuid (필수), header Idempotency-Key string uuid (필수)

~~~http
POST /api/v1/rooms/00000000-0000-4000-8000-000000000618/lives HTTP/1.1
Host: api.example.test
Idempotency-Key: 00000000-0000-4000-8000-000000000329
Authorization: Bearer <accessToken>
~~~

응답 201

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "liveId": "00000000-0000-4000-8000-000000000605",
    "roomId": "00000000-0000-4000-8000-000000000618",
    "publisher": {
      "userId": "00000000-0000-4000-8000-000000000620",
      "name": "플레이어01",
      "avatarUrl": "https://media.example.test/signed-resource"
    },
    "state": "preparing",
    "startedAt": "2026-12-18T09:00:00Z",
    "viewerCount": 0,
    "drawingEnabled": true
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 403 FORBIDDEN · 404 NOT_FOUND · 409 KEY_REUSED / LIVE_EXISTS · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-035 · 라이브상태

`GET /api/v1/lives/{liveId}` · 멤버 · LIVE-01, LIVE-05

종료 상태도 반환. 준비 중이면 재생 버튼 비활성

경로·쿼리·헤더 · path liveId string uuid (필수)

~~~http
GET /api/v1/lives/00000000-0000-4000-8000-000000000605 HTTP/1.1
Host: api.example.test
Authorization: Bearer <accessToken>
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "liveId": "00000000-0000-4000-8000-000000000605",
    "roomId": "00000000-0000-4000-8000-000000000618",
    "publisher": {
      "userId": "00000000-0000-4000-8000-000000000620",
      "name": "플레이어01",
      "avatarUrl": "https://media.example.test/signed-resource"
    },
    "state": "live",
    "startedAt": "2026-12-18T09:00:00Z",
    "viewerCount": 1,
    "drawingEnabled": true
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 403 FORBIDDEN · 404 NOT_FOUND · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-036 · ICE설정

`GET /api/v1/lives/{liveId}/ice` · 멤버 · LIVE-04, LIVE-05

송출·시청 전 단기 TURN 자격 발급

경로·쿼리·헤더 · path liveId string uuid (필수)

~~~http
GET /api/v1/lives/00000000-0000-4000-8000-000000000605/ice HTTP/1.1
Host: api.example.test
Authorization: Bearer <accessToken>
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "iceServers": [
      {
        "urls": [
          "stun:stun.example.test:3478"
        ]
      }
    ],
    "expiresAt": "2026-12-18T09:05:00Z"
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 403 FORBIDDEN · 404 NOT_FOUND · 410 LIVE_ENDED · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-037 · 화면송출

`POST /api/v1/lives/{liveId}/publish` · 송출자 · LIVE-04

영상 하나, 오디오 선택. 최초 미디어 수신 후 live 전환과 녹화 시작

경로·쿼리·헤더 · path liveId string uuid (필수), header Idempotency-Key string uuid (필수)

본문 | 구분 | 형식
--- | --- | ---
sdp | 필수 | string


~~~http
POST /api/v1/lives/00000000-0000-4000-8000-000000000605/publish HTTP/1.1
Host: api.example.test
Idempotency-Key: 00000000-0000-4000-8000-000000000329
Authorization: Bearer <accessToken>
Content-Type: application/json

{
  "sdp": "v=0\r\n…"
}
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "connectionId": "00000000-0000-4000-8000-000000001245",
    "type": "answer",
    "sdp": "v=0\r\n…"
  },
  "ok": true
}
~~~

400 INVALID_INPUT / INVALID_SDP · 401 UNAUTHORIZED · 403 FORBIDDEN · 404 NOT_FOUND · 409 KEY_REUSED / ALREADY_PUBLISHING · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-038 · 시청입장

`POST /api/v1/lives/{liveId}/view` · 멤버 · LIVE-05

실제 연결 후 명단과 인원 갱신

경로·쿼리·헤더 · path liveId string uuid (필수), header Idempotency-Key string uuid (필수)

본문 | 구분 | 형식
--- | --- | ---
sdp | 필수 | string


~~~http
POST /api/v1/lives/00000000-0000-4000-8000-000000000605/view HTTP/1.1
Host: api.example.test
Idempotency-Key: 00000000-0000-4000-8000-000000000329
Authorization: Bearer <accessToken>
Content-Type: application/json

{
  "sdp": "v=0\r\n…"
}
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "connectionId": "00000000-0000-4000-8000-000000001245",
    "type": "answer",
    "sdp": "v=0\r\n…"
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 403 FORBIDDEN · 404 NOT_FOUND · 409 KEY_REUSED / NOT_LIVE · 410 LIVE_ENDED / LIVE_ENDED · 429 RATE_LIMITED / VIEWER_LIMIT · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-039 · 시청자목록

`GET /api/v1/lives/{liveId}/viewers` · 참여자 · LIVE-05

계정 기준 중복 제외, 연결 종료 후 명단 갱신

경로·쿼리·헤더 · path liveId string uuid (필수), query cursor string (선택), query limit integer   minimum=1 maximum=50 (선택)

~~~http
GET /api/v1/lives/00000000-0000-4000-8000-000000000605/viewers?limit=20 HTTP/1.1
Host: api.example.test
Authorization: Bearer <accessToken>
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "items": [
      {
        "userId": "00000000-0000-4000-8000-000000000620",
        "name": "플레이어01",
        "avatarUrl": "https://media.example.test/signed-resource"
      }
    ],
    "nextCursor": null
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 403 FORBIDDEN · 404 NOT_FOUND · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-040 · 미디어연결해제

`DELETE /api/v1/connections/{connectionId}` · 연결본인 · LIVE-04, LIVE-05

시청 중단 또는 재협상 전 정리. 그룹 멤버십은 유지

경로·쿼리·헤더 · path connectionId string uuid (필수)

~~~http
DELETE /api/v1/connections/00000000-0000-4000-8000-000000001245 HTTP/1.1
Host: api.example.test
Authorization: Bearer <accessToken>
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "done": true
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 403 FORBIDDEN · 404 NOT_FOUND · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-041 · 방송종료

`POST /api/v1/lives/{liveId}/end` · 송출자 · LIVE-09

모든 시청 연결 해제, 미저장 버퍼 폐기, 대화방 복귀. 반복 호출은 기존 종료 시각

경로·쿼리·헤더 · path liveId string uuid (필수), header Idempotency-Key string uuid (필수)

~~~http
POST /api/v1/lives/00000000-0000-4000-8000-000000000605/end HTTP/1.1
Host: api.example.test
Idempotency-Key: 00000000-0000-4000-8000-000000000329
Authorization: Bearer <accessToken>
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "endedAt": "2026-12-18T09:00:00Z"
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 403 FORBIDDEN · 404 NOT_FOUND · 409 KEY_REUSED / NOT_PUBLISHER · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

### 인터랙션

#### HTTP-042 · 미션목록

`GET /api/v1/lives/{liveId}/missions` · 참여자 · INTER-01

재접속 시 활성 미션 복원

경로·쿼리·헤더 · path liveId string uuid (필수), query cursor string (선택), query limit integer   minimum=1 maximum=50 (선택)

~~~http
GET /api/v1/lives/00000000-0000-4000-8000-000000000605/missions?limit=20 HTTP/1.1
Host: api.example.test
Authorization: Bearer <accessToken>
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "items": [
      {
        "missionId": "00000000-0000-4000-8000-000000000943",
        "liveId": "00000000-0000-4000-8000-000000000605",
        "author": {
          "userId": "00000000-0000-4000-8000-000000000620",
          "name": "플레이어01",
          "avatarUrl": "https://media.example.test/signed-resource"
        },
        "text": "좋은 경기!",
        "state": "pending",
        "version": 1
      }
    ],
    "nextCursor": null
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 403 FORBIDDEN · 404 NOT_FOUND · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-043 · 미션제안

`POST /api/v1/lives/{liveId}/missions` · 시청자 · INTER-01

전송 실패 시 동일 멱등 키로 재시도. 승인된 이미지 또는 기본 효과 사용

경로·쿼리·헤더 · path liveId string uuid (필수), header Idempotency-Key string uuid (필수)

본문 | 구분 | 형식
--- | --- | ---
text | 필수 | string   minLength=1 maxLength=100
winAssetId | 선택 | string uuid
loseAssetId | 선택 | string uuid


~~~http
POST /api/v1/lives/00000000-0000-4000-8000-000000000605/missions HTTP/1.1
Host: api.example.test
Idempotency-Key: 00000000-0000-4000-8000-000000000329
Authorization: Bearer <accessToken>
Content-Type: application/json

{
  "text": "좋은 경기!"
}
~~~

응답 201

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "missionId": "00000000-0000-4000-8000-000000000943",
    "liveId": "00000000-0000-4000-8000-000000000605",
    "author": {
      "userId": "00000000-0000-4000-8000-000000000620",
      "name": "플레이어01",
      "avatarUrl": "https://media.example.test/signed-resource"
    },
    "text": "좋은 경기!",
    "state": "pending",
    "version": 1
  },
  "ok": true
}
~~~

400 INVALID_INPUT / TEXT_REJECTED · 401 UNAUTHORIZED · 403 FORBIDDEN · 404 NOT_FOUND · 409 KEY_REUSED / ASSET_PENDING / MISSION_LIMIT · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-044 · 수락거절

`POST /api/v1/missions/{missionId}/decision` · 송출자 · INTER-01

pending에서만 처리. 수락하면 accepted, 거절하면 rejected

경로·쿼리·헤더 · path missionId string uuid (필수), header Idempotency-Key string uuid (필수)

본문 | 구분 | 형식
--- | --- | ---
decision | 필수 | string  accept/reject
version | 필수 | integer   minimum=0


~~~http
POST /api/v1/missions/00000000-0000-4000-8000-000000000943/decision HTTP/1.1
Host: api.example.test
Idempotency-Key: 00000000-0000-4000-8000-000000000329
Authorization: Bearer <accessToken>
Content-Type: application/json

{
  "decision": "accept",
  "version": 1
}
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "missionId": "00000000-0000-4000-8000-000000000943",
    "liveId": "00000000-0000-4000-8000-000000000605",
    "author": {
      "userId": "00000000-0000-4000-8000-000000000620",
      "name": "플레이어01",
      "avatarUrl": "https://media.example.test/signed-resource"
    },
    "text": "좋은 경기!",
    "state": "accepted",
    "version": 2
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 403 FORBIDDEN · 404 NOT_FOUND · 409 KEY_REUSED / STATE_CONFLICT · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-045 · 미션판정

`POST /api/v1/missions/{missionId}/result` · 제안자 · INTER-02

accepted에서만 처리. 성공·실패 효과와 결과 메시지를 한 번 발행

경로·쿼리·헤더 · path missionId string uuid (필수), header Idempotency-Key string uuid (필수)

본문 | 구분 | 형식
--- | --- | ---
result | 필수 | string  success/failure
version | 필수 | integer   minimum=0


~~~http
POST /api/v1/missions/00000000-0000-4000-8000-000000000943/result HTTP/1.1
Host: api.example.test
Idempotency-Key: 00000000-0000-4000-8000-000000000329
Authorization: Bearer <accessToken>
Content-Type: application/json

{
  "result": "success",
  "version": 2
}
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "missionId": "00000000-0000-4000-8000-000000000943",
    "liveId": "00000000-0000-4000-8000-000000000605",
    "author": {
      "userId": "00000000-0000-4000-8000-000000000620",
      "name": "플레이어01",
      "avatarUrl": "https://media.example.test/signed-resource"
    },
    "text": "좋은 경기!",
    "state": "success",
    "version": 3
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 403 FORBIDDEN · 404 NOT_FOUND · 409 KEY_REUSED / STATE_CONFLICT · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-046 · 가상후원

`POST /api/v1/lives/{liveId}/cheers` · 시청자 · INTER-03

기본 이미지 지원. 결제·잔액 변경 없음. 화면과 채팅에 표시

경로·쿼리·헤더 · path liveId string uuid (필수), header Idempotency-Key string uuid (필수)

본문 | 구분 | 형식
--- | --- | ---
message | 선택 | string   minLength=1 maxLength=100
assetId | 선택 | string uuid


~~~http
POST /api/v1/lives/00000000-0000-4000-8000-000000000605/cheers HTTP/1.1
Host: api.example.test
Idempotency-Key: 00000000-0000-4000-8000-000000000329
Authorization: Bearer <accessToken>
Content-Type: application/json

{}
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "cheerId": "00000000-0000-4000-8000-000000000692",
    "assetUrl": "https://media.example.test/signed-resource"
  },
  "ok": true
}
~~~

400 INVALID_INPUT / TEXT_REJECTED · 401 UNAUTHORIZED · 403 FORBIDDEN · 404 NOT_FOUND · 409 KEY_REUSED / ASSET_PENDING · 429 RATE_LIMITED / CHEER_LIMIT · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-047 · 이미지업로드

`POST /api/v1/assets` · 회원 · INTER-04, SOCIAL-04, LIVE-00

파일 실제 형식과 용량 검사. 검수 승인 전 사용 불가

경로·쿼리·헤더 · header Idempotency-Key string uuid (필수)

본문 | 구분 | 형식
--- | --- | ---
usage | 필수 | string  avatar/room/cheer/win/lose
file | 필수 | string binary


~~~http
POST /api/v1/assets HTTP/1.1
Host: api.example.test
Idempotency-Key: 00000000-0000-4000-8000-000000000329
Authorization: Bearer <accessToken>
Content-Type: multipart/form-data; boundary=<boundary>

usage=avatar, file=@profile.png
~~~

응답 202

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "assetId": "00000000-0000-4000-8000-000000000717",
    "usage": "avatar",
    "status": "pending"
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 409 KEY_REUSED · 413 FILE_TOO_LARGE · 415 INVALID_IMAGE · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-048 · 이미지검수조회

`GET /api/v1/assets/{assetId}` · 소유자 · INTER-04

approved에서만 url 발급. rejected일 때 기본 이미지 유지

경로·쿼리·헤더 · path assetId string uuid (필수)

~~~http
GET /api/v1/assets/00000000-0000-4000-8000-000000000717 HTTP/1.1
Host: api.example.test
Authorization: Bearer <accessToken>
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "assetId": "00000000-0000-4000-8000-000000000717",
    "usage": "avatar",
    "status": "pending",
    "url": "https://media.example.test/signed-resource"
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 403 FORBIDDEN · 404 NOT_FOUND · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-049 · 기본효과설정

`PUT /api/v1/me/effects` · 회원 · INTER-04

용도·소유자 검사. 전체 교체, 생략한 슬롯은 기본값

경로·쿼리·헤더 · 없음

본문 | 구분 | 형식
--- | --- | ---
cheerAssetId | 선택 | string uuid
winAssetId | 선택 | string uuid
loseAssetId | 선택 | string uuid


~~~http
PUT /api/v1/me/effects HTTP/1.1
Host: api.example.test
Authorization: Bearer <accessToken>
Content-Type: application/json

{}
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "cheerUrl": "https://media.example.test/signed-resource",
    "winUrl": "https://media.example.test/signed-resource",
    "loseUrl": "https://media.example.test/signed-resource"
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 409 CONFLICT / ASSET_PENDING / ASSET_PENDING · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-050 · 기본효과조회

`GET /api/v1/me/effects` · 회원 · INTER-04

업로드 이미지 미설정 시 기본 이미지 URL 반환

경로·쿼리·헤더 · 없음

~~~http
GET /api/v1/me/effects HTTP/1.1
Host: api.example.test
Authorization: Bearer <accessToken>
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "cheerUrl": "https://media.example.test/signed-resource",
    "winUrl": "https://media.example.test/signed-resource",
    "loseUrl": "https://media.example.test/signed-resource"
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-051 · 그리기허용

`PUT /api/v1/lives/{liveId}/drawing` · 송출자 · INTER-05

차단 시 모든 획 제거 및 새 입력 거부

경로·쿼리·헤더 · path liveId string uuid (필수)

본문 | 구분 | 형식
--- | --- | ---
enabled | 필수 | boolean


~~~http
PUT /api/v1/lives/00000000-0000-4000-8000-000000000605/drawing HTTP/1.1
Host: api.example.test
Authorization: Bearer <accessToken>
Content-Type: application/json

{
  "enabled": true
}
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "enabled": true,
    "ttlSec": 30
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 403 FORBIDDEN · 404 NOT_FOUND · 410 LIVE_ENDED · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

### 다시보기·클립

#### HTTP-052 · 되감기조회

`GET /api/v1/lives/{liveId}/replay` · 참여자 · CLIP-01, LIVE-07, LIVE-08

현재 끝점 기준 과거 거리. 생략 시 유효 범위 조회. 미니 화면은 기존 WebRTC 유지

경로·쿼리·헤더 · path liveId string uuid (필수), query offsetMs integer   minimum=0 maximum=120000 (선택)

~~~http
GET /api/v1/lives/00000000-0000-4000-8000-000000000605/replay HTTP/1.1
Host: api.example.test
Authorization: Bearer <accessToken>
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "earliestMs": 10000,
    "latestMs": 30000,
    "windowMs": 120000,
    "gaps": [],
    "playlistUrl": "https://media.example.test/signed-resource",
    "expiresAt": "2026-12-18T09:05:00Z"
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 403 FORBIDDEN · 404 NOT_FOUND · 409 BUFFER_EMPTY · 410 LIVE_ENDED · 416 OUT_OF_WINDOW · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-053 · 편집구간고정

`POST /api/v1/lives/{liveId}/edits` · 참여자 · CLIP-02

고정 HLS 미리보기. 반환한 만료 시각 또는 라이브 종료 중 이른 시점까지 유효

경로·쿼리·헤더 · path liveId string uuid (필수), header Idempotency-Key string uuid (필수)

~~~http
POST /api/v1/lives/00000000-0000-4000-8000-000000000605/edits HTTP/1.1
Host: api.example.test
Idempotency-Key: 00000000-0000-4000-8000-000000000329
Authorization: Bearer <accessToken>
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "editId": "00000000-0000-4000-8000-000000000595",
    "liveId": "00000000-0000-4000-8000-000000000605",
    "originMs": 10000,
    "anchorMs": 30000,
    "earliestMs": 10000,
    "windowMs": 120000,
    "playlistUrl": "https://media.example.test/signed-resource",
    "expiresAt": "2026-12-18T09:05:00Z"
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 403 FORBIDDEN · 404 NOT_FOUND · 409 KEY_REUSED / BUFFER_EMPTY · 410 LIVE_ENDED · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-054 · 편집취소

`DELETE /api/v1/edits/{editId}` · 편집자 · CLIP-02

보호 중인 구간 해제. 이미 생성된 클립은 유지

경로·쿼리·헤더 · path editId string uuid (필수)

~~~http
DELETE /api/v1/edits/00000000-0000-4000-8000-000000000595 HTTP/1.1
Host: api.example.test
Authorization: Bearer <accessToken>
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "done": true
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 403 FORBIDDEN · 404 NOT_FOUND · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-055 · 클립생성

`POST /api/v1/edits/{editId}/clips` · 편집자 · CLIP-03

작업 접수 시 원본 구간 확보. 기본 비공개. 준비 완료 후 공개 또는 방 공유

경로·쿼리·헤더 · path editId string uuid (필수), header Idempotency-Key string uuid (필수)

본문 | 구분 | 형식
--- | --- | ---
title | 필수 | string   minLength=1 maxLength=80
startMs | 필수 | integer   minimum=0
endMs | 필수 | integer   minimum=0


~~~http
POST /api/v1/edits/00000000-0000-4000-8000-000000000595/clips HTTP/1.1
Host: api.example.test
Idempotency-Key: 00000000-0000-4000-8000-000000000329
Authorization: Bearer <accessToken>
Content-Type: application/json

{
  "title": "역전 장면",
  "startMs": 10000,
  "endMs": 30000
}
~~~

응답 202

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "jobId": "00000000-0000-4000-8000-000000000488",
    "status": "queued"
  },
  "ok": true
}
~~~

400 INVALID_INPUT / CLIP_TOO_SHORT · 401 UNAUTHORIZED · 403 FORBIDDEN · 404 NOT_FOUND · 409 KEY_REUSED / MEDIA_GAP · 410 EDIT_EXPIRED · 416 OUT_OF_WINDOW · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-056 · 생성상태

`GET /api/v1/clip-jobs/{jobId}` · 생성자 · CLIP-03

ready이면 clipId, failed이면 failureCode 필수. 결과 유실 시 새 작업 대신 상태 조회

경로·쿼리·헤더 · path jobId string uuid (필수)

~~~http
GET /api/v1/clip-jobs/00000000-0000-4000-8000-000000000488 HTTP/1.1
Host: api.example.test
Authorization: Bearer <accessToken>
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "jobId": "00000000-0000-4000-8000-000000000488",
    "status": "queued"
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 403 FORBIDDEN · 404 NOT_FOUND · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-057 · 인코딩재시도

`POST /api/v1/clip-jobs/{jobId}/retry` · 생성자 · CLIP-03

실패한 작업만 새 jobId로 재시도. 원본 폐기 시 재시도 불가

경로·쿼리·헤더 · path jobId string uuid (필수), header Idempotency-Key string uuid (필수)

~~~http
POST /api/v1/clip-jobs/00000000-0000-4000-8000-000000000488/retry HTTP/1.1
Host: api.example.test
Idempotency-Key: 00000000-0000-4000-8000-000000000329
Authorization: Bearer <accessToken>
~~~

응답 202

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "jobId": "00000000-0000-4000-8000-000000000488",
    "status": "queued"
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 403 FORBIDDEN · 404 NOT_FOUND · 409 KEY_REUSED / NOT_FAILED · 410 SOURCE_EXPIRED · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-058 · 개인보관함

`GET /api/v1/me/clips` · 회원 · CLIP-04

비공개 포함 본인 소유만 최신순

경로·쿼리·헤더 · query cursor string (선택), query limit integer   minimum=1 maximum=50 (선택)

~~~http
GET /api/v1/me/clips?limit=20 HTTP/1.1
Host: api.example.test
Authorization: Bearer <accessToken>
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "items": [
      {
        "clipId": "00000000-0000-4000-8000-000000000597",
        "author": {
          "userId": "00000000-0000-4000-8000-000000000620",
          "name": "플레이어01",
          "avatarUrl": "https://media.example.test/signed-resource"
        },
        "title": "금요일 게임방",
        "thumbnailUrl": "https://media.example.test/signed-resource",
        "durationMs": 20000,
        "visibility": "private",
        "likeCount": 1,
        "commentCount": 1,
        "liked": true,
        "createdAt": "2026-12-18T09:00:00Z"
      }
    ],
    "nextCursor": null
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-059 · 클립수정

`PATCH /api/v1/clips/{clipId}` · 소유자 · CLIP-04

비공개 변경 시 피드, 외부 공유 링크 및 기존 재생 권한 철회

경로·쿼리·헤더 · path clipId string uuid (필수)

본문 | 구분 | 형식
--- | --- | ---
title | 선택 | string   minLength=1 maxLength=80
visibility | 선택 | string  private/public


~~~http
PATCH /api/v1/clips/00000000-0000-4000-8000-000000000597 HTTP/1.1
Host: api.example.test
Authorization: Bearer <accessToken>
Content-Type: application/json

{
  "title": "금요일 게임방"
}
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "clipId": "00000000-0000-4000-8000-000000000597",
    "author": {
      "userId": "00000000-0000-4000-8000-000000000620",
      "name": "플레이어01",
      "avatarUrl": "https://media.example.test/signed-resource"
    },
    "title": "금요일 게임방",
    "thumbnailUrl": "https://media.example.test/signed-resource",
    "durationMs": 20000,
    "visibility": "private",
    "likeCount": 1,
    "commentCount": 1,
    "liked": true,
    "createdAt": "2026-12-18T09:00:00Z"
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 403 FORBIDDEN · 404 NOT_FOUND · 409 NOT_READY · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-060 · 클립삭제

`DELETE /api/v1/clips/{clipId}` · 소유자 · CLIP-04

사용자 확인 후 요청. 공유·피드·재생 접근 즉시 차단

경로·쿼리·헤더 · path clipId string uuid (필수)

~~~http
DELETE /api/v1/clips/00000000-0000-4000-8000-000000000597 HTTP/1.1
Host: api.example.test
Authorization: Bearer <accessToken>
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "done": true
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 403 FORBIDDEN · 404 NOT_FOUND · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-061 · 방공유

`POST /api/v1/rooms/{roomId}/clips` · 소유자 · CLIP-03

원본 방 멤버인 생성자만 가능. 비공개 클립은 해당 방에만 명시적 시청 권한 부여

경로·쿼리·헤더 · path roomId string uuid (필수), header Idempotency-Key string uuid (필수)

본문 | 구분 | 형식
--- | --- | ---
clipId | 필수 | string uuid


~~~http
POST /api/v1/rooms/00000000-0000-4000-8000-000000000618/clips HTTP/1.1
Host: api.example.test
Idempotency-Key: 00000000-0000-4000-8000-000000000329
Authorization: Bearer <accessToken>
Content-Type: application/json

{
  "clipId": "00000000-0000-4000-8000-000000000597"
}
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "messageId": "00000000-0000-4000-8000-000000000914",
    "conversationId": "00000000-0000-4000-8000-000000001480",
    "seq": 1,
    "author": {
      "userId": "00000000-0000-4000-8000-000000000620",
      "name": "플레이어01",
      "avatarUrl": "https://media.example.test/signed-resource"
    },
    "kind": "clip",
    "createdAt": "2026-12-18T09:00:00Z",
    "clipId": "00000000-0000-4000-8000-000000000597"
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 403 FORBIDDEN / NOT_MEMBER · 404 NOT_FOUND · 409 KEY_REUSED · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-062 · 외부링크발급

`POST /api/v1/clips/{clipId}/shares` · 소유자 · CLIP-05

공개 클립만 무작위 토큰을 발급. 링크의 fragment로 전달

경로·쿼리·헤더 · path clipId string uuid (필수), header Idempotency-Key string uuid (필수)

~~~http
POST /api/v1/clips/00000000-0000-4000-8000-000000000597/shares HTTP/1.1
Host: api.example.test
Idempotency-Key: 00000000-0000-4000-8000-000000000329
Authorization: Bearer <accessToken>
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "shareId": "00000000-0000-4000-8000-000000000704",
    "url": "https://app.example.test/clip#opaque-example-value",
    "expiresAt": "2026-12-25T09:00:00Z"
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 403 FORBIDDEN · 404 NOT_FOUND · 409 KEY_REUSED / PRIVATE_CLIP · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-063 · 공유철회

`DELETE /api/v1/clips/{clipId}/shares/{shareId}` · 소유자 · CLIP-05

철회된 링크 재사용 차단

경로·쿼리·헤더 · path clipId string uuid (필수), path shareId string uuid (필수)

~~~http
DELETE /api/v1/clips/00000000-0000-4000-8000-000000000597/shares/00000000-0000-4000-8000-000000000704 HTTP/1.1
Host: api.example.test
Authorization: Bearer <accessToken>
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "done": true
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 403 FORBIDDEN · 404 NOT_FOUND · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-064 · 외부뷰어

`POST /api/v1/shares/resolve` · 공개 · CLIP-05, COMM-02

만료·삭제·철회·비공개를 동일하게 처리. 비회원은 읽기 전용

경로·쿼리·헤더 · 없음

본문 | 구분 | 형식
--- | --- | ---
token | 필수 | string


~~~http
POST /api/v1/shares/resolve HTTP/1.1
Host: api.example.test
Content-Type: application/json

{
  "token": "opaque-example-value"
}
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "clip": {
      "clipId": "00000000-0000-4000-8000-000000000597",
      "author": {
        "userId": "00000000-0000-4000-8000-000000000620",
        "name": "플레이어01",
        "avatarUrl": "https://media.example.test/signed-resource"
      },
      "title": "금요일 게임방",
      "thumbnailUrl": "https://media.example.test/signed-resource",
      "durationMs": 20000,
      "visibility": "public",
      "likeCount": 1,
      "commentCount": 1,
      "liked": false,
      "createdAt": "2026-12-18T09:00:00Z"
    },
    "playbackUrl": "https://media.example.test/signed-resource",
    "expiresAt": "2026-12-18T09:05:00Z"
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 404 SHARE_UNAVAILABLE · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-065 · 녹화이용권

`GET /api/v1/me/entitlements` · 회원 · CLIP-06

MVP는 free만. plus 300초는 후속이며 결제 API 미포함

경로·쿼리·헤더 · 없음

~~~http
GET /api/v1/me/entitlements HTTP/1.1
Host: api.example.test
Authorization: Bearer <accessToken>
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "plan": "free",
    "replayWindowMs": 120000,
    "expiresAt": "2026-12-18T09:05:00Z"
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

### 커뮤니티

#### HTTP-066 · 공개피드

`GET /api/v1/feed` · 회원 · COMM-01

홈 기본 탭. 팔로우 관계 없이 공개 클립 조회. 기본 최신순. 인기순은 좋아요 수, 생성시각, clipId 내림차순. 비공개·차단 제외

경로·쿼리·헤더 · query cursor string (선택), query limit integer   minimum=1 maximum=50 (선택), query sort string  latest/popular (선택)

~~~http
GET /api/v1/feed?limit=20&sort=latest HTTP/1.1
Host: api.example.test
Authorization: Bearer <accessToken>
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "items": [
      {
        "clipId": "00000000-0000-4000-8000-000000000597",
        "author": {
          "userId": "00000000-0000-4000-8000-000000000620",
          "name": "플레이어01",
          "avatarUrl": "https://media.example.test/signed-resource"
        },
        "title": "금요일 게임방",
        "thumbnailUrl": "https://media.example.test/signed-resource",
        "durationMs": 20000,
        "visibility": "public",
        "likeCount": 1,
        "commentCount": 1,
        "liked": true,
        "createdAt": "2026-12-18T09:00:00Z"
      }
    ],
    "nextCursor": null
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-067 · 클립뷰어

`GET /api/v1/clips/{clipId}` · 회원 · COMM-02

공개 또는 소유자. 방 공유는 해당 roomId의 현 멤버 여부 확인

경로·쿼리·헤더 · path clipId string uuid (필수), query roomId string uuid (선택)

~~~http
GET /api/v1/clips/00000000-0000-4000-8000-000000000597 HTTP/1.1
Host: api.example.test
Authorization: Bearer <accessToken>
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "clip": {
      "clipId": "00000000-0000-4000-8000-000000000597",
      "author": {
        "userId": "00000000-0000-4000-8000-000000000620",
        "name": "플레이어01",
        "avatarUrl": "https://media.example.test/signed-resource"
      },
      "title": "금요일 게임방",
      "thumbnailUrl": "https://media.example.test/signed-resource",
      "durationMs": 20000,
      "visibility": "public",
      "likeCount": 1,
      "commentCount": 1,
      "liked": true,
      "createdAt": "2026-12-18T09:00:00Z"
    },
    "playbackUrl": "https://media.example.test/signed-resource",
    "expiresAt": "2026-12-18T09:05:00Z"
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 404 NOT_FOUND / CLIP_UNAVAILABLE · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-068 · 좋아요설정

`PUT /api/v1/clips/{clipId}/like` · 회원 · COMM-03

토글 대신 목표 값 지정. 사용자와 클립당 한 건

경로·쿼리·헤더 · path clipId string uuid (필수)

본문 | 구분 | 형식
--- | --- | ---
liked | 필수 | boolean


~~~http
PUT /api/v1/clips/00000000-0000-4000-8000-000000000597/like HTTP/1.1
Host: api.example.test
Authorization: Bearer <accessToken>
Content-Type: application/json

{
  "liked": true
}
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "liked": true,
    "likeCount": 1
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 404 NOT_FOUND / CLIP_UNAVAILABLE · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-069 · 댓글목록

`GET /api/v1/clips/{clipId}/comments` · 회원 · COMM-04

공개 클립의 미삭제 댓글만 조회

경로·쿼리·헤더 · path clipId string uuid (필수), query cursor string (선택), query limit integer   minimum=1 maximum=50 (선택)

~~~http
GET /api/v1/clips/00000000-0000-4000-8000-000000000597/comments?limit=20 HTTP/1.1
Host: api.example.test
Authorization: Bearer <accessToken>
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "items": [
      {
        "commentId": "00000000-0000-4000-8000-000000000928",
        "author": {
          "userId": "00000000-0000-4000-8000-000000000620",
          "name": "플레이어01",
          "avatarUrl": "https://media.example.test/signed-resource"
        },
        "text": "좋은 경기!",
        "createdAt": "2026-12-18T09:00:00Z"
      }
    ],
    "nextCursor": null
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 404 NOT_FOUND / CLIP_UNAVAILABLE · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-070 · 댓글작성

`POST /api/v1/clips/{clipId}/comments` · 회원 · COMM-04

공백·금칙어 거부. 본인이 아닌 작성자에게 한 번 알림

경로·쿼리·헤더 · path clipId string uuid (필수), header Idempotency-Key string uuid (필수)

본문 | 구분 | 형식
--- | --- | ---
text | 필수 | string   minLength=1 maxLength=1000


~~~http
POST /api/v1/clips/00000000-0000-4000-8000-000000000597/comments HTTP/1.1
Host: api.example.test
Idempotency-Key: 00000000-0000-4000-8000-000000000329
Authorization: Bearer <accessToken>
Content-Type: application/json

{
  "text": "좋은 경기!"
}
~~~

응답 201

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "commentId": "00000000-0000-4000-8000-000000000928",
    "author": {
      "userId": "00000000-0000-4000-8000-000000000620",
      "name": "플레이어01",
      "avatarUrl": "https://media.example.test/signed-resource"
    },
    "text": "좋은 경기!",
    "createdAt": "2026-12-18T09:00:00Z"
  },
  "ok": true
}
~~~

400 INVALID_INPUT / TEXT_REJECTED · 401 UNAUTHORIZED · 404 NOT_FOUND / CLIP_UNAVAILABLE · 409 KEY_REUSED · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-071 · 댓글삭제

`DELETE /api/v1/comments/{commentId}` · 작성자 · COMM-04

자신의 댓글만 삭제

경로·쿼리·헤더 · path commentId string uuid (필수)

~~~http
DELETE /api/v1/comments/00000000-0000-4000-8000-000000000928 HTTP/1.1
Host: api.example.test
Authorization: Bearer <accessToken>
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "done": true
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 403 FORBIDDEN · 404 NOT_FOUND · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

### 친구·프로필

#### HTTP-072 · 팔로우설정

`PUT /api/v1/users/{userId}/follow` · 회원 · COMM-05

신규 팔로우만 알림. 양방향이면 친구로 등록, 해제 시 DM 전송 중단

경로·쿼리·헤더 · path userId string uuid (필수)

본문 | 구분 | 형식
--- | --- | ---
following | 필수 | boolean


~~~http
PUT /api/v1/users/00000000-0000-4000-8000-000000000620/follow HTTP/1.1
Host: api.example.test
Authorization: Bearer <accessToken>
Content-Type: application/json

{
  "following": true
}
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "following": true,
    "mutual": true
  },
  "ok": true
}
~~~

400 INVALID_INPUT / SELF_FOLLOW · 401 UNAUTHORIZED · 403 BLOCKED · 404 NOT_FOUND · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-073 · 차단설정

`PUT /api/v1/users/{userId}/block` · 회원 · COMM-05, SOCIAL-03

차단 시 양쪽 팔로우 해제, DM·초대 차단. 해제 시 관계 자동 복원 없음

경로·쿼리·헤더 · path userId string uuid (필수)

본문 | 구분 | 형식
--- | --- | ---
blocked | 필수 | boolean


~~~http
PUT /api/v1/users/00000000-0000-4000-8000-000000000620/block HTTP/1.1
Host: api.example.test
Authorization: Bearer <accessToken>
Content-Type: application/json

{
  "blocked": true
}
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "blocked": true
  },
  "ok": true
}
~~~

400 INVALID_INPUT / SELF_BLOCK · 401 UNAUTHORIZED · 404 NOT_FOUND · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-074 · 팔로우목록

`GET /api/v1/me/follows` · 회원 · LIVE-00, COMM-05

그룹 초대 후보는 followers 사용

경로·쿼리·헤더 · query cursor string (선택), query limit integer   minimum=1 maximum=50 (선택), query direction string  followers/following (필수)

~~~http
GET /api/v1/me/follows?limit=20&direction=followers HTTP/1.1
Host: api.example.test
Authorization: Bearer <accessToken>
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "items": [
      {
        "userId": "00000000-0000-4000-8000-000000000620",
        "name": "플레이어01",
        "avatarUrl": "https://media.example.test/signed-resource"
      }
    ],
    "nextCursor": null
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-075 · 친구목록

`GET /api/v1/friends` · 회원 · SOCIAL-01

맞팔로우만. 접근할 수 없는 방의 라이브 정보는 생략

경로·쿼리·헤더 · query cursor string (선택), query limit integer   minimum=1 maximum=50 (선택)

~~~http
GET /api/v1/friends?limit=20 HTTP/1.1
Host: api.example.test
Authorization: Bearer <accessToken>
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "items": [
      {
        "user": {
          "userId": "00000000-0000-4000-8000-000000000620",
          "name": "플레이어01",
          "avatarUrl": "https://media.example.test/signed-resource"
        },
        "online": true
      }
    ],
    "nextCursor": null
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-076 · 친구초대발급

`POST /api/v1/friend-invites` · 회원 · SOCIAL-02

가입 복귀 경로에 일회용 토큰을 유지하고 초대한 계정은 서버에서 결정

경로·쿼리·헤더 · header Idempotency-Key string uuid (필수)

~~~http
POST /api/v1/friend-invites HTTP/1.1
Host: api.example.test
Idempotency-Key: 00000000-0000-4000-8000-000000000329
Authorization: Bearer <accessToken>
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "url": "https://app.example.test/friend#opaque-example-value",
    "expiresAt": "2026-12-25T09:00:00Z"
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 409 KEY_REUSED · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-077 · 친구초대수락

`POST /api/v1/friend-invites/accept` · 회원 · SOCIAL-02

초대 경유 신규 가입자는 동의 후 초대자를 팔로우. 기존 계정은 프로필 이동만

경로·쿼리·헤더 · header Idempotency-Key string uuid (필수)

본문 | 구분 | 형식
--- | --- | ---
token | 필수 | string


~~~http
POST /api/v1/friend-invites/accept HTTP/1.1
Host: api.example.test
Idempotency-Key: 00000000-0000-4000-8000-000000000329
Authorization: Bearer <accessToken>
Content-Type: application/json

{
  "token": "opaque-example-value"
}
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "inviterId": "00000000-0000-4000-8000-000000000942",
    "following": true
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 403 BLOCKED · 409 KEY_REUSED · 410 INVITE_EXPIRED · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-078 · 사용자프로필

`GET /api/v1/users/{userId}` · 회원 · SOCIAL-04

이메일은 본인 정보에서만 반환

경로·쿼리·헤더 · path userId string uuid (필수)

~~~http
GET /api/v1/users/00000000-0000-4000-8000-000000000620 HTTP/1.1
Host: api.example.test
Authorization: Bearer <accessToken>
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "user": {
      "userId": "00000000-0000-4000-8000-000000000620",
      "name": "플레이어01",
      "avatarUrl": "https://media.example.test/signed-resource"
    },
    "bio": "함께 플레이해요",
    "followerCount": 1,
    "followingCount": 1,
    "following": true,
    "mutual": true,
    "blocked": true
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 404 NOT_FOUND / PROFILE_UNAVAILABLE · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-079 · 프로필클립

`GET /api/v1/users/{userId}/clips` · 회원 · SOCIAL-04

공개 클립만 최신순

경로·쿼리·헤더 · path userId string uuid (필수), query cursor string (선택), query limit integer   minimum=1 maximum=50 (선택)

~~~http
GET /api/v1/users/00000000-0000-4000-8000-000000000620/clips?limit=20 HTTP/1.1
Host: api.example.test
Authorization: Bearer <accessToken>
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "items": [
      {
        "clipId": "00000000-0000-4000-8000-000000000597",
        "author": {
          "userId": "00000000-0000-4000-8000-000000000620",
          "name": "플레이어01",
          "avatarUrl": "https://media.example.test/signed-resource"
        },
        "title": "금요일 게임방",
        "thumbnailUrl": "https://media.example.test/signed-resource",
        "durationMs": 20000,
        "visibility": "public",
        "likeCount": 1,
        "commentCount": 1,
        "liked": true,
        "createdAt": "2026-12-18T09:00:00Z"
      }
    ],
    "nextCursor": null
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 404 NOT_FOUND / PROFILE_UNAVAILABLE · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

#### HTTP-080 · 프로필수정

`PATCH /api/v1/me` · 회원 · SOCIAL-04

이름 중복과 이미지 소유권 검사. 이미지 교체와 삭제 동시 지정 금지

경로·쿼리·헤더 · 없음

본문 | 구분 | 형식
--- | --- | ---
name | 선택 | string   minLength=2 maxLength=20
avatarId | 선택 | string uuid
bio | 선택 | string   maxLength=300
removeAvatar | 선택 | boolean


~~~http
PATCH /api/v1/me HTTP/1.1
Host: api.example.test
Authorization: Bearer <accessToken>
Content-Type: application/json

{
  "name": "플레이어01",
  "bio": "함께 플레이해요"
}
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "user": {
      "userId": "00000000-0000-4000-8000-000000000620",
      "name": "플레이어01",
      "avatarUrl": "https://media.example.test/signed-resource"
    },
    "email": "user@example.test",
    "bio": "함께 플레이해요",
    "providers": [
      "email"
    ]
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 409 NAME_TAKEN / ASSET_PENDING · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

### 공통

#### HTTP-081 · 소켓접속권

`POST /api/v1/realtime/tickets` · 회원 · LIVE-06, INTER-05, SOCIAL-03

30초 이내 1회용. 발급 세션에 귀속. WebSocket 최초 프레임으로 전달

경로·쿼리·헤더 · 없음

~~~http
POST /api/v1/realtime/tickets HTTP/1.1
Host: api.example.test
Authorization: Bearer <accessToken>
~~~

응답 200

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "ticket": "opaque-example-value",
    "expiresInSec": 30
  },
  "ok": true
}
~~~

400 INVALID_INPUT · 401 UNAUTHORIZED · 429 RATE_LIMITED · 500 INTERNAL_ERROR · 503 UNAVAILABLE

## WebSocket 메시지 전체

### session.auth · 최초연결

클라이언트 → 서버 · 공통

~~~json
{
  "clientEventId": "00000000-0000-4000-8000-000000001326",
  "type": "session.auth",
  "payload": {
    "ticket": "opaque-example-value"
  }
}
~~~

### session.ready · 인증완료

서버 → 클라이언트 · 공통

~~~json
{
  "eventId": "00000000-0000-4000-8000-000000000719",
  "createdAt": "2026-12-18T09:00:00Z",
  "type": "session.ready",
  "payload": {
    "connectionId": "00000000-0000-4000-8000-000000001245",
    "heartbeatSec": 25
  }
}
~~~

### subscription.add · 구독요청

클라이언트 → 서버 · LIVE-06, SOCIAL-03

~~~json
{
  "clientEventId": "00000000-0000-4000-8000-000000001326",
  "type": "subscription.add",
  "payload": {
    "topic": "conversation",
    "resourceId": "00000000-0000-4000-8000-000000001045"
  }
}
~~~

### subscription.ready · 구독승인

서버 → 클라이언트 · LIVE-06, SOCIAL-03

~~~json
{
  "eventId": "00000000-0000-4000-8000-000000000719",
  "createdAt": "2026-12-18T09:00:00Z",
  "type": "subscription.ready",
  "payload": {
    "topic": "conversation",
    "resourceId": "00000000-0000-4000-8000-000000001045"
  }
}
~~~

### subscription.remove · 구독해제

클라이언트 → 서버 · LIVE-06, SOCIAL-03

~~~json
{
  "clientEventId": "00000000-0000-4000-8000-000000001326",
  "type": "subscription.remove",
  "payload": {
    "topic": "conversation",
    "resourceId": "00000000-0000-4000-8000-000000001045"
  }
}
~~~

### message.send · 메시지전송

클라이언트 → 서버 · LIVE-06, SOCIAL-03

~~~json
{
  "clientEventId": "00000000-0000-4000-8000-000000001326",
  "type": "message.send",
  "payload": {
    "conversationId": "00000000-0000-4000-8000-000000001480",
    "text": "좋은 경기!"
  }
}
~~~

### message.created · 메시지확정

서버 → 클라이언트 · LIVE-06, SOCIAL-03

~~~json
{
  "eventId": "00000000-0000-4000-8000-000000000719",
  "createdAt": "2026-12-18T09:00:00Z",
  "type": "message.created",
  "payload": {
    "messageId": "00000000-0000-4000-8000-000000000914",
    "conversationId": "00000000-0000-4000-8000-000000001480",
    "seq": 1,
    "author": {
      "userId": "00000000-0000-4000-8000-000000000620",
      "name": "플레이어01",
      "avatarUrl": "https://media.example.test/signed-resource"
    },
    "kind": "text",
    "text": "좋은 경기!",
    "createdAt": "2026-12-18T09:00:00Z"
  }
}
~~~

### conversation.read · 읽음변경

서버 → 클라이언트 · SOCIAL-03

~~~json
{
  "eventId": "00000000-0000-4000-8000-000000000719",
  "createdAt": "2026-12-18T09:00:00Z",
  "type": "conversation.read",
  "payload": {
    "conversationId": "00000000-0000-4000-8000-000000001480",
    "userId": "00000000-0000-4000-8000-000000000620",
    "lastReadSeq": 1
  }
}
~~~

### notification.created · 개인알림

서버 → 클라이언트 · HOME-04

~~~json
{
  "eventId": "00000000-0000-4000-8000-000000000719",
  "createdAt": "2026-12-18T09:00:00Z",
  "type": "notification.created",
  "payload": {
    "notificationId": "00000000-0000-4000-8000-000000001460",
    "kind": "roomInvite",
    "resourceId": "00000000-0000-4000-8000-000000001045",
    "createdAt": "2026-12-18T09:00:00Z"
  }
}
~~~

### presence.changed · 친구상태

서버 → 클라이언트 · SOCIAL-01

~~~json
{
  "eventId": "00000000-0000-4000-8000-000000000719",
  "createdAt": "2026-12-18T09:00:00Z",
  "type": "presence.changed",
  "payload": {
    "userId": "00000000-0000-4000-8000-000000000620",
    "online": true
  }
}
~~~

### room.member · 멤버변경

서버 → 클라이언트 · LIVE-00, LIVE-10A

~~~json
{
  "eventId": "00000000-0000-4000-8000-000000000719",
  "createdAt": "2026-12-18T09:00:00Z",
  "type": "room.member",
  "payload": {
    "roomId": "00000000-0000-4000-8000-000000000618",
    "userId": "00000000-0000-4000-8000-000000000620",
    "action": "join"
  }
}
~~~

### room.deleted · 방삭제

서버 → 클라이언트 · LIVE-10B

~~~json
{
  "eventId": "00000000-0000-4000-8000-000000000719",
  "createdAt": "2026-12-18T09:00:00Z",
  "type": "room.deleted",
  "payload": {
    "roomId": "00000000-0000-4000-8000-000000000618",
    "restoreUntil": "2026-12-25T09:00:00Z"
  }
}
~~~

### live.changed · 방송상태

서버 → 클라이언트 · LIVE-01, LIVE-04, LIVE-05, LIVE-09

~~~json
{
  "eventId": "00000000-0000-4000-8000-000000000719",
  "createdAt": "2026-12-18T09:00:00Z",
  "type": "live.changed",
  "payload": {
    "liveId": "00000000-0000-4000-8000-000000000605",
    "roomId": "00000000-0000-4000-8000-000000000618",
    "publisher": {
      "userId": "00000000-0000-4000-8000-000000000620",
      "name": "플레이어01",
      "avatarUrl": "https://media.example.test/signed-resource"
    },
    "state": "live",
    "startedAt": "2026-12-18T09:00:00Z",
    "viewerCount": 1,
    "drawingEnabled": true
  }
}
~~~

### live.viewers · 시청자수

서버 → 클라이언트 · LIVE-05

~~~json
{
  "eventId": "00000000-0000-4000-8000-000000000719",
  "createdAt": "2026-12-18T09:00:00Z",
  "type": "live.viewers",
  "payload": {
    "liveId": "00000000-0000-4000-8000-000000000605",
    "viewerCount": 1
  }
}
~~~

### mission.changed · 미션상태

서버 → 클라이언트 · INTER-01, INTER-02

~~~json
{
  "eventId": "00000000-0000-4000-8000-000000000719",
  "createdAt": "2026-12-18T09:00:00Z",
  "type": "mission.changed",
  "payload": {
    "missionId": "00000000-0000-4000-8000-000000000943",
    "liveId": "00000000-0000-4000-8000-000000000605",
    "author": {
      "userId": "00000000-0000-4000-8000-000000000620",
      "name": "플레이어01",
      "avatarUrl": "https://media.example.test/signed-resource"
    },
    "text": "좋은 경기!",
    "state": "pending",
    "version": 1
  }
}
~~~

### effect.play · 결과효과

서버 → 클라이언트 · INTER-02

~~~json
{
  "eventId": "00000000-0000-4000-8000-000000000719",
  "createdAt": "2026-12-18T09:00:00Z",
  "type": "effect.play",
  "payload": {
    "liveId": "00000000-0000-4000-8000-000000000605",
    "missionId": "00000000-0000-4000-8000-000000000943",
    "result": "success",
    "effect": "ink",
    "expiresAt": "2026-12-18T09:05:00Z"
  }
}
~~~

### cheer.created · 가상후원

서버 → 클라이언트 · INTER-03

~~~json
{
  "eventId": "00000000-0000-4000-8000-000000000719",
  "createdAt": "2026-12-18T09:00:00Z",
  "type": "cheer.created",
  "payload": {
    "liveId": "00000000-0000-4000-8000-000000000605",
    "cheerId": "00000000-0000-4000-8000-000000000692",
    "sender": {
      "userId": "00000000-0000-4000-8000-000000000620",
      "name": "플레이어01",
      "avatarUrl": "https://media.example.test/signed-resource"
    },
    "assetUrl": "https://media.example.test/signed-resource"
  }
}
~~~

### drawing.settings · 그리기권한

서버 → 클라이언트 · INTER-05

~~~json
{
  "eventId": "00000000-0000-4000-8000-000000000719",
  "createdAt": "2026-12-18T09:00:00Z",
  "type": "drawing.settings",
  "payload": {
    "liveId": "00000000-0000-4000-8000-000000000605",
    "enabled": true,
    "ttlSec": 30
  }
}
~~~

### drawing.stroke · 획전송

클라이언트 → 서버 · INTER-05

~~~json
{
  "clientEventId": "00000000-0000-4000-8000-000000001326",
  "type": "drawing.stroke",
  "payload": {
    "liveId": "00000000-0000-4000-8000-000000000605",
    "strokeId": "00000000-0000-4000-8000-000000000837",
    "points": [
      {
        "x": 0.4,
        "y": 0.4
      }
    ],
    "color": "#52f4d0",
    "width": 5
  }
}
~~~

### drawing.created · 획표시

서버 → 클라이언트 · INTER-05

~~~json
{
  "eventId": "00000000-0000-4000-8000-000000000719",
  "createdAt": "2026-12-18T09:00:00Z",
  "type": "drawing.created",
  "payload": {
    "liveId": "00000000-0000-4000-8000-000000000605",
    "strokeId": "00000000-0000-4000-8000-000000000837",
    "authorId": "00000000-0000-4000-8000-000000000832",
    "points": [
      {
        "x": 0.4,
        "y": 0.4
      }
    ],
    "color": "#52f4d0",
    "width": 5,
    "expiresAt": "2026-12-18T09:00:30Z"
  }
}
~~~

### drawing.remove · 자기획취소

클라이언트 → 서버 · INTER-05

~~~json
{
  "clientEventId": "00000000-0000-4000-8000-000000001326",
  "type": "drawing.remove",
  "payload": {
    "liveId": "00000000-0000-4000-8000-000000000605",
    "strokeId": "00000000-0000-4000-8000-000000000837"
  }
}
~~~

### drawing.removed · 획삭제

서버 → 클라이언트 · INTER-05

~~~json
{
  "eventId": "00000000-0000-4000-8000-000000000719",
  "createdAt": "2026-12-18T09:00:00Z",
  "type": "drawing.removed",
  "payload": {
    "liveId": "00000000-0000-4000-8000-000000000605",
    "strokeId": "00000000-0000-4000-8000-000000000837"
  }
}
~~~

### drawing.clear · 전체지우기

클라이언트 → 서버 · INTER-05

~~~json
{
  "clientEventId": "00000000-0000-4000-8000-000000001326",
  "type": "drawing.clear",
  "payload": {
    "liveId": "00000000-0000-4000-8000-000000000605"
  }
}
~~~

### drawing.cleared · 전체초기화

서버 → 클라이언트 · INTER-05

~~~json
{
  "eventId": "00000000-0000-4000-8000-000000000719",
  "createdAt": "2026-12-18T09:00:00Z",
  "type": "drawing.cleared",
  "payload": {
    "liveId": "00000000-0000-4000-8000-000000000605"
  }
}
~~~

### clip.job · 클립처리

서버 → 클라이언트 · CLIP-03

~~~json
{
  "eventId": "00000000-0000-4000-8000-000000000719",
  "createdAt": "2026-12-18T09:00:00Z",
  "type": "clip.job",
  "payload": {
    "jobId": "00000000-0000-4000-8000-000000000488",
    "status": "queued"
  }
}
~~~

### ack · 요청승인

서버 → 클라이언트 · 공통

~~~json
{
  "eventId": "00000000-0000-4000-8000-000000000719",
  "createdAt": "2026-12-18T09:00:00Z",
  "type": "ack",
  "payload": {
    "clientEventId": "00000000-0000-4000-8000-000000001326"
  }
}
~~~

### error · 요청거부

서버 → 클라이언트 · 공통

~~~json
{
  "eventId": "00000000-0000-4000-8000-000000000719",
  "createdAt": "2026-12-18T09:00:00Z",
  "type": "error",
  "payload": {
    "code": "FORBIDDEN",
    "message": "연결을 확인해 주세요."
  }
}
~~~

## 공통 데이터 모델

### User

속성 | 구분 | 형식
--- | --- | ---
userId | 필수 | string uuid
name | 필수 | string   minLength=2 maxLength=20
avatarUrl | 선택 | string uri


### Me

속성 | 구분 | 형식
--- | --- | ---
user | 필수 | User
email | 필수 | string email  maxLength=254
bio | 필수 | string   maxLength=300
providers | 필수 | string  email/kakao/google[]


### Session

속성 | 구분 | 형식
--- | --- | ---
me | 필수 | Me
accessToken | 필수 | string
expiresIn | 필수 | integer   minimum=0


### Profile

속성 | 구분 | 형식
--- | --- | ---
user | 필수 | User
bio | 필수 | string   maxLength=300
followerCount | 필수 | integer   minimum=0
followingCount | 필수 | integer   minimum=0
following | 필수 | boolean
mutual | 필수 | boolean
blocked | 필수 | boolean


### Room

속성 | 구분 | 형식
--- | --- | ---
roomId | 필수 | string uuid
conversationId | 필수 | string uuid
title | 필수 | string   minLength=1 maxLength=80
ownerId | 필수 | string uuid
imageUrl | 선택 | string uri
memberCount | 필수 | integer   minimum=0
lastActivityAt | 필수 | string date-time
liveId | 선택 | string uuid


### Member

속성 | 구분 | 형식
--- | --- | ---
user | 필수 | User
role | 필수 | string  owner/member
joinedAt | 필수 | string date-time
online | 필수 | boolean


### Invite

속성 | 구분 | 형식
--- | --- | ---
invitationId | 필수 | string uuid
roomId | 필수 | string uuid
expiresAt | 필수 | string date-time
status | 필수 | string  pending/accepted/declined/revoked/expired
recipientId | 선택 | string uuid
url | 선택 | string uri


### Live

속성 | 구분 | 형식
--- | --- | ---
liveId | 필수 | string uuid
roomId | 필수 | string uuid
publisher | 필수 | User
state | 필수 | string  live/preparing/reconnecting/ended
startedAt | 필수 | string date-time
viewerCount | 필수 | integer   minimum=0
thumbnailUrl | 선택 | string uri
drawingEnabled | 필수 | boolean


### Friend

속성 | 구분 | 형식
--- | --- | ---
user | 필수 | User
online | 필수 | boolean
live | 선택 | Live


### Notice

속성 | 구분 | 형식
--- | --- | ---
notificationId | 필수 | string uuid
kind | 필수 | string  roomInvite/liveStarted/follow/comment/clipReady
actor | 선택 | User
resourceId | 필수 | string uuid
createdAt | 필수 | string date-time
readAt | 선택 | string date-time


### Clip

속성 | 구분 | 형식
--- | --- | ---
clipId | 필수 | string uuid
author | 필수 | User
title | 필수 | string   minLength=1 maxLength=80
thumbnailUrl | 필수 | string uri
durationMs | 필수 | integer   minimum=0
visibility | 필수 | string  private/public
likeCount | 필수 | integer   minimum=0
commentCount | 필수 | integer   minimum=0
liked | 필수 | boolean
createdAt | 필수 | string date-time


### Playback

속성 | 구분 | 형식
--- | --- | ---
clip | 필수 | Clip
playbackUrl | 필수 | string uri
expiresAt | 필수 | string date-time


### DM

속성 | 구분 | 형식
--- | --- | ---
conversationId | 필수 | string uuid
peer | 필수 | User
unreadCount | 필수 | integer   minimum=0
lastActivityAt | 필수 | string date-time


### Message

속성 | 구분 | 형식
--- | --- | ---
messageId | 필수 | string uuid
conversationId | 필수 | string uuid
seq | 필수 | integer   minimum=0
author | 필수 | User
kind | 필수 | string  text/clip/result/cheer
text | 선택 | string   minLength=1 maxLength=1000
clipId | 선택 | string uuid
liveId | 선택 | string uuid
clientEventId | 선택 | string uuid
createdAt | 필수 | string date-time


### Comment

속성 | 구분 | 형식
--- | --- | ---
commentId | 필수 | string uuid
author | 필수 | User
text | 필수 | string   minLength=1 maxLength=1000
createdAt | 필수 | string date-time


### Range

속성 | 구분 | 형식
--- | --- | ---
startMs | 필수 | integer   minimum=0
endMs | 필수 | integer   minimum=0


### Window

속성 | 구분 | 형식
--- | --- | ---
earliestMs | 필수 | integer   minimum=0
latestMs | 필수 | integer   minimum=0
windowMs | 필수 | integer  120000 minimum=0
gaps | 필수 | Range[]
playlistUrl | 필수 | string uri
expiresAt | 필수 | string date-time


### Edit

속성 | 구분 | 형식
--- | --- | ---
editId | 필수 | string uuid
liveId | 필수 | string uuid
originMs | 필수 | integer   minimum=0
anchorMs | 필수 | integer   minimum=0
earliestMs | 필수 | integer   minimum=0
windowMs | 필수 | integer  120000/300000 minimum=0
playlistUrl | 필수 | string uri
expiresAt | 필수 | string date-time


### Job

속성 | 구분 | 형식
--- | --- | ---
jobId | 필수 | string uuid
status | 필수 | string  queued/encoding/ready/failed
clipId | 선택 | string uuid
failureCode | 선택 | string


### Mission

속성 | 구분 | 형식
--- | --- | ---
missionId | 필수 | string uuid
liveId | 필수 | string uuid
author | 필수 | User
text | 필수 | string   minLength=1 maxLength=100
state | 필수 | string  pending/accepted/rejected/success/failure/expired
winAssetId | 선택 | string uuid
loseAssetId | 선택 | string uuid
version | 필수 | integer   minimum=0


### Asset

속성 | 구분 | 형식
--- | --- | ---
assetId | 필수 | string uuid
usage | 필수 | string  avatar/room/cheer/win/lose
status | 필수 | string  pending/approved/rejected
url | 선택 | string uri


### Point

속성 | 구분 | 형식
--- | --- | ---
x | 필수 | number   minimum=0 maximum=1
y | 필수 | number   minimum=0 maximum=1


### Ack

속성 | 구분 | 형식
--- | --- | ---
done | 필수 | boolean


### Ice

속성 | 구분 | 형식
--- | --- | ---
urls | 필수 | string[]
username | 선택 | string
credential | 선택 | string


### Connection

속성 | 구분 | 형식
--- | --- | ---
connectionId | 필수 | string uuid
type | 필수 | string  answer
sdp | 필수 | string


### Error

속성 | 구분 | 형식
--- | --- | ---
code | 필수 | string
message | 필수 | string
field | 선택 | string
retryAfterSec | 선택 | integer   minimum=0


### DeletedRoom

속성 | 구분 | 형식
--- | --- | ---
roomId | 필수 | string uuid
title | 필수 | string   minLength=1 maxLength=80
restoreUntil | 필수 | string date-time


### Effects

속성 | 구분 | 형식
--- | --- | ---
cheerUrl | 필수 | string uri
winUrl | 필수 | string uri
loseUrl | 필수 | string uri


### Failure

속성 | 구분 | 형식
--- | --- | ---
requestId | 필수 | string uuid
error | 필수 | Error
ok | 필수 | boolean  False
