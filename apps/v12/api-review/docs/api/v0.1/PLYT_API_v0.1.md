# PLYT 게임 방송 API 명세서 v0.1
2026.12.17 · 검토용 초안 · 기능정의안 2026.12.16과 back 9d79ecc 기준

**구현됨**은 현재 코드에서 확인한 계약이다. **제안**은 화면 설계와 백엔드 협의를 위한 목업 계약이다. /api/v1은 아직 호출할 수 없다. 실제 방송방과 클립 API는 media/webrtc/README.md를 참고한다.

## 먼저 검토할 사용자 흐름

1. 방장이 방을 만들고 초대 링크를 보낸다. 초대받은 사용자는 토큰을 제출해 멤버가 된다.
2. 송출자가 방송을 열면 streamId가 생성된다. 송출자와 관전자는 각각 단기 미디어 연결권을 받는다. 영상·음성은 WebRTC, 실시간 이벤트는 WebSocket, 기록과 상태는 HTTP로 분리한다.
3. 관전자는 라이브를 유지한 채 자신만 과거 구간을 재생한다. PiP는 클라이언트에서 처리한다. 다른 사람에게 되감은 화면을 동시 송출하거나 게임 위에 오버레이를 띄우는 기능은 제외한다.
4. 편집을 열고 구간을 선택한 뒤 저장한다. 완료 이벤트를 놓치면 클립 상태를 다시 조회한다. 외부 공유는 송출자가 승인한 경우에만 허용하는 안이다.

## 공통 계약

- 로컬 HTTP 주소는 http://127.0.0.1:18082 이다. JSON UTF-8을 사용한다. 공개·링크 소지자 이외에는 Authorization 헤더에 Bearer 액세스 토큰을 넣는다. 송신자와 권한은 서버에서 확인한다.
- 성공은 HTTP 200, 클립 작업 접수는 202로 제안한다. ok, code, data, error, requestId를 사용한다. 구현된 상태 API는 최상위 service도 유지한다. X-Request-Id와 X-Api-Code가 본문과 대응한다.
- 시각은 UTC RFC 3339, 방송 구간은 방송 시작 기준 밀리초이며 시작 포함·끝 제외다. UUID를 기본으로 하며 DB의 64비트 순번은 JS 정밀도 보존을 위해 십진 문자열로 보낸다.
- 목록은 items와 선택적 nextCursor를 반환한다. 다음 페이지가 없으면 nextCursor를 생략한다. cursor와 limit은 선택 사항이다. limit 기본 20, 최대 100을 제안한다. 채팅의 첫 복구 요청에 afterId를 쓰고 다음 요청에는 cursor만 쓴다.
- 400 INVALID_INPUT 또는 INVALID_JSON, 401 UNAUTHORIZED, 403 FORBIDDEN, 404 NOT_FOUND, 409 CONFLICT, 413 PAYLOAD_TOO_LARGE, 429 RATE_LIMITED, 500 INTERNAL_ERROR, 503 DB_UNAVAILABLE 또는 REDIS_UNAVAILABLE. 410 GONE은 만료·철회용 신규 제안이다. 문구 대신 code로 분기한다.
- 재시도 시 생성 요청의 중복을 주의한다. 클립 저장은 clientRequestId를 유지한다. 토큰, 비밀번호, 미디어 URL은 로그에 남기지 않는다.

## 클립 예시 · 방송 180초 시점

- GET /api/v1/streams/{streamId}/replay 로 재생 가능 구간과 gaps를 조회한다. 빈 구간이 있으면 해당 구간은 선택할 수 없다.
- POST /api/v1/streams/{streamId}/edits 로 anchorMs 180000, windowMs 120000을 받으면 선택 가능 범위는 60000~180000이다. 기준 시각은 서버가 고정한다.
- POST /api/v1/edits/{editId}/clips 에 아래 본문을 전송한다. 35초 전부터 15초 전까지 총 20초다.

```json
{"clientRequestId":"dbeb0151-15d9-46a3-81bb-a50984ecdaba","startMs":145000,"endMs":165000}
```

```json
{"ok":true,"code":"OK","data":{"clipId":"fb768d02-3d7d-4195-9225-c4cef67536dd","state":"queued"},"error":null,"requestId":"a741ea7d3ccc4b229022b211894639ab"}
```

- GET /api/v1/clips/{clipId} 로 queued → running → ready 또는 failed를 확인한다. 59999ms 시작, 끝이 180000ms 초과, 역순이면 400을 제안한다. 만료된 편집은 410, 녹화 누락은 409다. 저장 접수 후 작업이 끝날 때까지 원본 보호를 유지한다.

## 실시간 통신

**구현됨** · ws://127.0.0.1:18084/ws 에서 별도 plyt-ws 실행이 필요하다. 개발용 방 토큰은 HTTP 액세스 토큰과 다르다. 연결 10초 내 입장한다. 텍스트 최대 2000바이트, 전체 메시지 최대 8192바이트다.

```json
[
  {"type":"join","room":"demo","token":"<room-token>"},
  {"type":"joined","room":"demo","connectionId":"node-1"},
  {"type":"chat","text":"게임 시작할게!"},
  {"type":"chat","room":"demo","sender":"node-1","id":"node-5","text":"게임 시작할게!"},
  {"type":"error","code":"FORBIDDEN"}
]
```

순서대로 입장 요청, 입장 응답, 채팅 송신, 같은 방 수신, 오류 예시다. 각 객체를 독립된 프레임으로 보낸다. JOIN_REQUIRED, FORBIDDEN, INVALID_EVENT, INVALID_TEXT, REDIS_UNAVAILABLE을 구분한다. 현재 연결 ID는 회원 ID가 아니다. 재접속 시 다시 입장해야 하며 누락 메시지는 자동 복구되지 않는다.

**제안** · 아래 이벤트는 아직 구현되지 않았다. 공통 필드는 type, eventId, roomId, sentAt이고 방송 이벤트에는 streamId도 포함한다. 서버가 발신자를 확정한다. 재전송은 eventId로 중복 제거한다.

| 이벤트 | 방향 | 추가 필드 및 규칙 |
|---|---|---|
| chat.send / chat.created | 앱 → 서버 / 서버 → 방 | clientId, text 전송. 저장 후 messageId, senderId, text 수신. 재접속 시 기록 조회 |
| stream.started / stream.ended | 서버 → 방 | hostId, startedAt 또는 endedAt |
| viewer.count | 서버 → 참여자 | viewerCount. 재접속 중복 집계 방지 |
| draw.stroke | 관전자 → 서버 → 허용 대상 | strokeId, seq, points[{x,y}], color, width, expiresAt. 좌표 0~1, 순번·허용 상태 검사 |
| effect.send / effect.displayed | 관전자 → 서버 → 대상 / 대상 → 서버 | interactionId, effect, durationMs, expiresAt. 수신과 실제 표시 구분 |
| mission.changed | 서버 → 방송 참여자 | missionId, state, effect. 판정은 HTTP로 한 번만 처리 |
| cheer.created | 서버 → 방송 참여자 | interactionId, text, imageKey. 검수된 이미지 사용 |
| clip.ready / clip.failed | 서버 → 편집자 | clipId, 실패 시 failureCode. 영상 URL은 권한 재검사 후 HTTP 조회 |
| notification.created | 서버 → 수신자 | notificationId, kind. 재접속 시 알림 목록 조회 |

## 기능명세서 확정 전 결정 목록

| 영역 | 이번 초안의 가정 | 합의할 내용 |
|---|---|---|
| 계정·관계 | 이메일 로그인, 친구는 상호 수락, 팔로우는 단방향 | 소셜 로그인, 토큰 갱신, 차단의 영향 |
| 방 | 지속형 DM과 그룹방, 방장 초대 | 인원 제한, 초대 철회, 방장 이전, 동시 송출 수 |
| 방송 | 무료 최근 120초, 300초는 확장안 | 구독 기준, 편집 권한, 한 편 최대 길이와 원본 보호 시간 |
| 공유 | 방 기본 공개, 송출자 직접 승인 | 승인 요청 흐름, 철회 시 공개 게시물 처리 |
| 미션·그림 | 판정자 미정, 정규화 좌표 | 결과 판정자, 효과 대상, 지속 시간과 쿨타임 |
| 응원 | 결제 없는 메시지와 이미지 키 | 커스텀 이미지 업로드·검수, 실제 결제 도입 여부 |

v0.2에서는 화면별 기능 ID를 아래 API 번호에 연결하고 확정한 정책과 변경 이유를 기록한다. 번호는 재사용하지 않는다.

## HTTP 상세 명세

?는 선택 필드다. 괄호 안은 타입 또는 허용값이다. 목록은 items 배열의 항목을 표시한다. 경로의 {변수}는 UUID다.

## 운영 · 구현됨

### API-001 · 서버 상태

`GET /api/health`

- 권한 — 공개
- 쿼리 — 없음
- 200 · data — ok (boolean), service (string)
- 처리 규칙 — HTTP 서버 응답 확인

### API-002 · PostgreSQL 상태

`GET /api/health/postgres`

- 권한 — 공개
- 쿼리 — 없음
- 200 · data — ok (boolean), service (string)
- 처리 규칙 — 503 DB_UNAVAILABLE

### API-003 · Redis 상태

`GET /api/health/redis`

- 권한 — 공개
- 쿼리 — 없음
- 200 · data — ok (boolean), service (string)
- 처리 규칙 — 503 REDIS_UNAVAILABLE

## 계정 · 제안

### API-004 · 회원가입

`POST /api/v1/auth/register`

- 권한 — 공개
- 본문 — email (email), password (password), displayName (string)
- 200 · data — userId (uuid), token (string)
- 처리 규칙 — 409 이메일 중복

### API-005 · 로그인

`POST /api/v1/auth/login`

- 권한 — 공개
- 본문 — email (email), password (password)
- 200 · data — userId (uuid), token (string)
- 처리 규칙 — 401 인증 실패

### API-006 · 로그아웃

`POST /api/v1/auth/logout`

- 권한 — 본인
- 본문 — 없음
- 200 · data — revoked (boolean)
- 처리 규칙 — 현재 토큰 폐기

### API-007 · 내 프로필

`GET /api/v1/me`

- 권한 — 본인
- 쿼리 — 없음
- 200 · data — userId (uuid), displayName (string), bio (string)
- 처리 규칙 — 세션 만료 시 401

### API-008 · 프로필 수정

`PATCH /api/v1/me`

- 권한 — 본인
- 본문 — displayName? (string), bio? (string)
- 200 · data — userId (uuid), displayName (string), bio (string)
- 처리 규칙 — 최소 한 필드 필요

## 관계 · 제안

### API-009 · 사용자 검색

`GET /api/v1/users`

- 권한 — 회원
- 쿼리 — q (string), cursor? (string), limit? (int64)
- 200 · data.items[] — userId (uuid), displayName (string)
- 처리 규칙 — 차단 관계 제외

### API-010 · 친구 신청

`POST /api/v1/friend-requests`

- 권한 — 회원
- 본문 — targetId (uuid)
- 200 · data — requesterId (uuid), targetId (uuid), state (pending)
- 처리 규칙 — 자기 자신 및 중복 거절

### API-011 · 받은 신청

`GET /api/v1/friend-requests`

- 권한 — 본인
- 쿼리 — cursor? (string), limit? (int64)
- 200 · data.items[] — requesterId (uuid), displayName (string)
- 처리 규칙 — 대기 중인 신청만 조회

### API-012 · 친구 신청 응답

`PATCH /api/v1/friend-requests/{requesterId}`

- 권한 — 수신자
- 본문 — decision (accept / decline)
- 200 · data — state (accepted / declined)
- 처리 규칙 — 이미 처리한 요청은 409

### API-013 · 친구 목록

`GET /api/v1/friends`

- 권한 — 본인
- 쿼리 — cursor? (string), limit? (int64)
- 200 · data.items[] — userId (uuid), displayName (string)
- 처리 규칙 — 수락한 관계만 조회

### API-014 · 팔로우

`PUT /api/v1/following/{userId}`

- 권한 — 회원
- 본문 — 없음
- 200 · data — following (boolean)
- 처리 규칙 — 팔로우로 비공개 방 권한을 얻지 않음

### API-015 · 팔로우 취소

`DELETE /api/v1/following/{userId}`

- 권한 — 회원
- 본문 — 없음
- 200 · data — following (boolean)
- 처리 규칙 — 반복 호출 허용

### API-016 · 차단

`PUT /api/v1/blocks/{userId}`

- 권한 — 회원
- 본문 — 없음
- 200 · data — blocked (boolean)
- 처리 규칙 — 자기 자신은 차단 불가

### API-017 · 차단 해제

`DELETE /api/v1/blocks/{userId}`

- 권한 — 본인
- 본문 — 없음
- 200 · data — blocked (boolean)
- 처리 규칙 — 친구 관계 자동 복원 여부 미정

## 대화방 · 제안

### API-018 · 방 생성

`POST /api/v1/rooms`

- 권한 — 회원
- 본문 — kind (dm / group), title? (string), peerId? (uuid)
- 200 · data — roomId (uuid), kind (dm / group)
- 처리 규칙 — DM은 peerId 필요. 방장도 멤버로 등록

### API-019 · 내 방 목록

`GET /api/v1/rooms`

- 권한 — 본인
- 쿼리 — cursor? (string), limit? (int64)
- 200 · data.items[] — roomId (uuid), title (string), kind (dm / group)
- 처리 규칙 — 탈퇴한 방 제외

### API-020 · 참여자 목록

`GET /api/v1/rooms/{roomId}/members`

- 권한 — 방 멤버
- 쿼리 — cursor? (string), limit? (int64)
- 200 · data.items[] — userId (uuid), displayName (string), role (owner / member)
- 처리 규칙 — 강퇴와 탈퇴 상태 재검사

### API-021 · 초대 링크 생성

`POST /api/v1/rooms/{roomId}/invites`

- 권한 — 방장
- 본문 — expiresAt (date-time), useLimit (int64)
- 200 · data — inviteUrl (uri), expiresAt (date-time)
- 처리 규칙 — 사용 횟수와 만료 시간은 정책 미정

### API-022 · 초대 수락

`POST /api/v1/invites/accept`

- 권한 — 회원
- 본문 — inviteToken (string)
- 200 · data — roomId (uuid), joinedAt (date-time)
- 처리 규칙 — 만료·철회·소진 410. 중복 가입 시 횟수 추가 차감 금지

### API-023 · 퇴장 또는 강퇴

`DELETE /api/v1/rooms/{roomId}/members/{userId}`

- 권한 — 본인 또는 방장
- 본문 — 없음
- 200 · data — removed (boolean)
- 처리 규칙 — 방장 퇴장 시 소유권 처리 미정

### API-024 · 채팅 기록과 재접속 복구

`GET /api/v1/rooms/{roomId}/messages`

- 권한 — 방 멤버
- 쿼리 — afterId? (string), cursor? (string), limit? (int64)
- 200 · data.items[] — messageId (string), senderId (uuid), text (string), sentAt (date-time)
- 처리 규칙 — afterId 이후 오름차순. 실시간 전송은 WS

### API-025 · 읽음 위치 저장

`PUT /api/v1/rooms/{roomId}/read`

- 권한 — 방 멤버
- 본문 — messageId (string)
- 200 · data — messageId (string)
- 처리 규칙 — 같은 방의 메시지만 허용. 뒤로 이동 금지

## 라이브 · 제안

### API-026 · 방송 시작

`POST /api/v1/rooms/{roomId}/streams`

- 권한 — 송출 가능 멤버
- 본문 — allowEffects (boolean)
- 200 · data — streamId (uuid), startedAt (date-time), retentionMs (int64)
- 처리 규칙 — 방과 방송 회차를 분리. 동시 송출 수 미정

### API-027 · 방송 상태

`GET /api/v1/streams/{streamId}`

- 권한 — 방 멤버
- 쿼리 — 없음
- 200 · data — streamId (uuid), hostId (uuid), live (boolean), recording (off / on / failed / stopped), viewerCount (int64), allowEffects (boolean)
- 처리 규칙 — 녹화 실패와 방송 종료 구분

### API-028 · 미디어 연결권 발급

`POST /api/v1/streams/{streamId}/tickets`

- 권한 — 방 멤버
- 본문 — role (publisher / viewer)
- 200 · data — endpoint (uri), mediaToken (string), expiresAt (date-time)
- 처리 규칙 — publisher는 송출자만. WebRTC 공급자 미정

### API-029 · 효과 허용 설정

`PATCH /api/v1/streams/{streamId}`

- 권한 — 송출자
- 본문 — allowEffects (boolean)
- 200 · data — allowEffects (boolean)
- 처리 규칙 — 기존 접속자에게 변경 통지

### API-030 · 방송 종료

`POST /api/v1/streams/{streamId}/end`

- 권한 — 송출자
- 본문 — 없음
- 200 · data — endedAt (date-time)
- 처리 규칙 — 종료 재요청은 동일 결과. 방과 완성 클립 유지

## 되감기 · 제안

### API-031 · 최근 재생 가능 구간

`GET /api/v1/streams/{streamId}/replay`

- 권한 — 방송 참여자
- 쿼리 — 없음
- 200 · data — earliestMs (int64), latestMs (int64), manifestUrl (uri), gaps (array), expiresAt (date-time)
- 처리 규칙 — 무료 최근 120초. 누락은 gaps에 표시. 라이브 연결은 유지

### API-032 · 편집 시작

`POST /api/v1/streams/{streamId}/edits`

- 권한 — 방송 참여자
- 본문 — 없음
- 200 · data — editId (uuid), anchorMs (int64), windowMs (int64), expiresAt (date-time)
- 처리 규칙 — 서버 시각 고정 후 원본 보호. 5분 확장 대상 미정

### API-033 · 편집 취소

`DELETE /api/v1/edits/{editId}`

- 권한 — 편집자
- 본문 — 없음
- 200 · data — cancelled (boolean)
- 처리 규칙 — 작업 중인 영상 조각 보호 유지

## 클립 · 제안

### API-034 · 클립 저장 요청

`POST /api/v1/edits/{editId}/clips`

- 권한 — 편집자
- 본문 — clientRequestId (uuid), startMs (int64), endMs (int64)
- 202 · data — clipId (uuid), state (queued / running / ready / failed)
- 처리 규칙 — 202 비동기. 같은 편집과 요청 ID는 같은 클립 반환. 다른 구간 재사용은 409

### API-035 · 처리 상태와 재생

`GET /api/v1/clips/{clipId}`

- 권한 — 방 멤버
- 쿼리 — 없음
- 200 · data — clipId (uuid), state (queued / running / ready / failed), videoUrl? (uri), thumbnailUrl? (uri), expiresAt? (date-time), failureCode? (string)
- 처리 규칙 — ready일 때만 임시 URL 발급. 실패 시 failureCode

### API-036 · 방 클립 목록

`GET /api/v1/rooms/{roomId}/clips`

- 권한 — 방 멤버
- 쿼리 — cursor? (string), limit? (int64)
- 200 · data.items[] — clipId (uuid), thumbnailUrl (uri), createdAt (date-time)
- 처리 규칙 — 완성된 클립만 노출

### API-037 · 클립 삭제

`DELETE /api/v1/clips/{clipId}`

- 권한 — 송출자 제안
- 본문 — 없음
- 200 · data — deleted (boolean)
- 처리 규칙 — 공유 링크와 게시물 접근 차단. 편집자 권한 미정

## 공유 · 제안

### API-038 · 외부 링크 승인 및 생성

`POST /api/v1/clips/{clipId}/shares`

- 권한 — 송출자
- 본문 — expiresAt (date-time)
- 200 · data — shareUrl (uri), expiresAt (date-time)
- 처리 규칙 — 송출자가 직접 발급하는 흐름 제안

### API-039 · 외부 링크 재생

`POST /api/v1/shares/resolve`

- 권한 — 링크 소지자
- 본문 — shareToken (string)
- 200 · data — videoUrl (uri), expiresAt (date-time)
- 처리 규칙 — 만료·철회·원본 삭제 시 410. 토큰 로그 금지

### API-040 · 전체 외부 링크 철회

`DELETE /api/v1/clips/{clipId}/shares`

- 권한 — 송출자
- 본문 — 없음
- 200 · data — revoked (boolean)
- 처리 규칙 — 이미 발급된 미디어 URL도 만료 또는 차단 필요

## 참여 · 제안

### API-041 · 미션 제안

`POST /api/v1/streams/{streamId}/missions`

- 권한 — 관전자
- 본문 — description (string), successEffect (string), failureEffect (string)
- 200 · data — missionId (uuid), state (proposed)
- 처리 규칙 — 효과 종류와 방해 범위 미정

### API-042 · 미션 상태 변경

`PATCH /api/v1/missions/{missionId}`

- 권한 — 행동별 권한
- 본문 — action (accept / decline / cancel / win / lose)
- 200 · data — missionId (uuid), state (accepted / declined / cancelled / won / lost)
- 처리 규칙 — 수락·거절은 송출자, 취소는 제안자, 판정자는 미정. 중복 판정 409

### API-043 · 무료 응원 전송

`POST /api/v1/streams/{streamId}/cheers`

- 권한 — 관전자
- 본문 — text (string), imageKey (string)
- 200 · data — interactionId (uuid)
- 처리 규칙 — 검수된 기본 또는 커스텀 이미지 키만 허용. 결제 제외

## 커뮤니티 · 제안

### API-044 · 클립 게시

`POST /api/v1/clips/{clipId}/posts`

- 권한 — 클립 접근 가능 참여자
- 본문 — caption (string), visibility (room / public)
- 200 · data — postId (uuid), visibility (room / public)
- 처리 규칙 — 기본 방 공개 제안. public은 송출자 승인 확인 필요

### API-045 · 피드 조회

`GET /api/v1/posts`

- 권한 — 회원
- 쿼리 — roomId? (uuid), cursor? (string), limit? (int64)
- 200 · data.items[] — postId (uuid), clipId (uuid), authorId (uuid), caption (string), createdAt (date-time)
- 처리 규칙 — 공개 범위 및 차단 확인. roomId 생략 시 공개 피드

### API-046 · 댓글 목록

`GET /api/v1/posts/{postId}/comments`

- 권한 — 게시물 열람자
- 쿼리 — cursor? (string), limit? (int64)
- 200 · data.items[] — commentId (uuid), authorId (uuid), text (string), createdAt (date-time)
- 처리 규칙 — 열람 권한 재확인

### API-047 · 댓글 작성

`POST /api/v1/posts/{postId}/comments`

- 권한 — 게시물 열람자
- 본문 — text (string)
- 200 · data — commentId (uuid), createdAt (date-time)
- 처리 규칙 — 빈 댓글 거절

### API-048 · 좋아요

`PUT /api/v1/posts/{postId}/like`

- 권한 — 게시물 열람자
- 본문 — 없음
- 200 · data — liked (boolean)
- 처리 규칙 — 중복 증가 금지

### API-049 · 좋아요 취소

`DELETE /api/v1/posts/{postId}/like`

- 권한 — 본인
- 본문 — 없음
- 200 · data — liked (boolean)
- 처리 규칙 — 반복 호출 허용

### API-050 · 게시물 삭제

`DELETE /api/v1/posts/{postId}`

- 권한 — 작성자
- 본문 — 없음
- 200 · data — deleted (boolean)
- 처리 규칙 — 원본 클립 보존

### API-051 · 신고

`POST /api/v1/reports`

- 권한 — 회원
- 본문 — postId? (uuid), commentId? (uuid), reason (string)
- 200 · data — reportId (uuid)
- 처리 규칙 — 게시물과 댓글 중 정확히 하나 지정

## 알림 · 제안

### API-052 · 알림 조회

`GET /api/v1/notifications`

- 권한 — 본인
- 쿼리 — cursor? (string), limit? (int64)
- 200 · data.items[] — notificationId (string), kind (string), readAt? (date-time), createdAt (date-time)
- 처리 규칙 — 신규 알림은 WS 통지 제안

### API-053 · 알림 읽음

`PUT /api/v1/notifications/{notificationId}/read`

- 권한 — 본인
- 본문 — 없음
- 200 · data — readAt (date-time)
- 처리 규칙 — 다른 사용자의 알림 변경 금지
