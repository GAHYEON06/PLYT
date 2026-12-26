# PLYT 기능명세서 · Windows v1.2

방송을 켜지 않아도 유지되는 친구 대화방에서 화면을 공유하고, 관전자 각자가 최근 120초를 돌려 보며 클립을 만든다.

[클릭형 명세서 내려받기](https://raw.githubusercontent.com/GAHYEON06/PLYT/back/docs/windows-v12/features.html) · [개발 체크리스트](CHECKLIST.md) · [서버 보안 설정](SECURITY.md) · [실기기 검사와 배포 준비](FIELD.md) · [Windows 실행 방법](SETUP.md) · [OpenAPI](../../backend/v12/spec.json)

![방송과 클립의 이용 흐름](flow.svg)

흐름도는 대표 이용 순서다. 미션과 다시보기는 선택 기능이며 라이브에서도 바로 클립을 만들 수 있다. 단계 수는 개발 체크리스트 기준이다.

## 01 · 계정과 인증

**회원** — 이메일과 비밀번호로 가입하거나 소셜 인증을 시작한다. 프로필에서 인증 수단을 관리한다.

- 기존 이메일과 겹치면 자동 가입을 중단한다. 마지막 로그인 수단은 해제할 수 없다.
- 소셜 인증은 모의 제공자로 검증했다. 실제 앱 키와 동의 설정이 필요하다.

| ID | 기능 | 요청 경로 | 성공 | 중복 방지 키 |
|---|---|---|---|---|
| 001 | 회원가입 | `POST /auth/register` | 201 | — |
| 002 | 이메일로그인 | `POST /auth/login` | 200 | — |
| 003 | 소셜인증시작 | `POST /auth/oauth/{provider}/start` | 200 | — |
| 004 | 소셜인증완료 | `POST /auth/oauth/{provider}/exchange` | 200 | — |
| 005 | 세션갱신 | `POST /auth/refresh` | 200 | — |
| 006 | 로그아웃 | `POST /auth/logout` | 200 | — |
| 007 | 내정보 | `GET /me` | 200 | — |
| 065 | 녹화이용권 | `GET /me/entitlements` | 200 | — |
| 080 | 프로필수정 | `PATCH /me` | 200 | — |
| 081 | 소켓접속권 | `POST /realtime/tickets` | 200 | — |

## 02 · 홈과 친구

**회원** — 최근 대화방과 친구 방송을 확인하고 프로필에서 팔로우, 차단 또는 친구 초대를 선택한다.

- 친구 방송 목록에는 참여한 방에서 방송 중인 맞팔로우 사용자가 표시된다.
- 공개와 비공개 클립, 친구 관계에 따른 노출 범위를 구분한다.

| ID | 기능 | 요청 경로 | 성공 | 중복 방지 키 |
|---|---|---|---|---|
| 008 | 홈요약 | `GET /home` | 200 | — |
| 009 | 친구방송 | `GET /home/lives` | 200 | — |
| 010 | 최근대화방 | `GET /rooms` | 200 | — |
| 011 | 팔로잉클립 | `GET /home/clips` | 200 | — |
| 012 | 알림목록 | `GET /notifications` | 200 | — |
| 013 | 알림읽음 | `PUT /notifications/{notificationId}/read` | 200 | — |
| 072 | 팔로우설정 | `PUT /users/{userId}/follow` | 200 | — |
| 073 | 차단설정 | `PUT /users/{userId}/block` | 200 | — |
| 074 | 팔로우목록 | `GET /me/follows` | 200 | — |
| 075 | 친구목록 | `GET /friends` | 200 | — |
| 076 | 친구초대발급 | `POST /friend-invites` | 200 | 필수 |
| 077 | 친구초대수락 | `POST /friend-invites/accept` | 200 | 필수 |
| 078 | 사용자프로필 | `GET /users/{userId}` | 200 | — |

## 03 · 방과 대화

**방장 · 참여자** — 방을 생성하고 초대 링크나 개별 초대로 참여한다. 방송이 끝난 뒤에도 같은 방에서 대화한다.

- 방당 최대 20명이다. 초대는 10분간 유효하며 DM 생성은 맞팔로우가 필요하다.
- 방장은 삭제한 방을 7일 이내에 복구할 수 있다.

| ID | 기능 | 요청 경로 | 성공 | 중복 방지 키 |
|---|---|---|---|---|
| 014 | 대화방생성 | `POST /rooms` | 201 | 필수 |
| 015 | 방상세 | `GET /rooms/{roomId}` | 200 | — |
| 016 | 방정보수정 | `PATCH /rooms/{roomId}` | 200 | — |
| 017 | 방장양도 | `PUT /rooms/{roomId}/owner` | 200 | — |
| 018 | 대화방탈퇴 | `POST /rooms/{roomId}/leave` | 200 | 필수 |
| 019 | 대화방삭제 | `DELETE /rooms/{roomId}` | 200 | — |
| 020 | 복구목록 | `GET /me/deleted-rooms` | 200 | — |
| 021 | 대화방복구 | `POST /rooms/{roomId}/restore` | 200 | 필수 |
| 022 | 멤버목록 | `GET /rooms/{roomId}/members` | 200 | — |
| 023 | 링크발급 | `POST /rooms/{roomId}/invites` | 200 | 필수 |
| 024 | 앱내초대 | `POST /rooms/{roomId}/invitations` | 200 | 필수 |
| 025 | 링크입장 | `POST /invites/accept` | 200 | 필수 |
| 026 | 초대응답 | `POST /invitations/{invitationId}/respond` | 200 | 필수 |
| 027 | 초대철회 | `DELETE /invitations/{invitationId}` | 200 | — |
| 028 | 강제퇴장 | `DELETE /rooms/{roomId}/members/{userId}` | 200 | — |
| 029 | DM목록 | `GET /dms` | 200 | — |
| 030 | DM열기 | `POST /dms` | 200 | 필수 |
| 031 | 메시지기록 | `GET /conversations/{conversationId}/messages` | 200 | — |
| 032 | 메시지전송 | `POST /conversations/{conversationId}/messages` | 201 | 필수 |
| 033 | 읽음변경 | `PUT /conversations/{conversationId}/read` | 200 | — |

## 04 · 라이브 송출

[기기 연결 및 이벤트 규약](../../backend/v12/WINDOWS_DESKTOP.md)

**송출자 · 관전자** — 화면과 오디오를 선택해 송출하고 방 참여자는 관전을 시작한다. 송출자의 재접속을 기다리는 동안 방은 유지된다.

- 방송당 관전 연결은 최대 4개다. 30초 내 재접속하면 새 녹화 구간을 시작한다.
- Windows 기기는 2분 일회용 코드로 연결한다. 앱에서 수신을 허용하며 웹과 앱에서 긴급 중지할 수 있다. 전용 HTTP 6종과 WebSocket 1종은 기존 81개와 별도다. 상용 게임 및 여러 물리 기기의 부하 검증이 남았다.

| ID | 기능 | 요청 경로 | 성공 | 중복 방지 키 |
|---|---|---|---|---|
| 034 | 라이브생성 | `POST /rooms/{roomId}/lives` | 201 | 필수 |
| 035 | 라이브상태 | `GET /lives/{liveId}` | 200 | — |
| 036 | ICE설정 | `GET /lives/{liveId}/ice` | 200 | — |
| 037 | 화면송출 | `POST /lives/{liveId}/publish` | 200 | 필수 |
| 038 | 시청입장 | `POST /lives/{liveId}/view` | 200 | 필수 |
| 039 | 시청자목록 | `GET /lives/{liveId}/viewers` | 200 | — |
| 040 | 미디어연결해제 | `DELETE /connections/{connectionId}` | 200 | — |
| 041 | 방송종료 | `POST /lives/{liveId}/end` | 200 | 필수 |

## 05 · 관전 참여

**관전자 · 송출자** — 관전자가 미션을 제안하고 송출자가 수락하거나 거절한다. 수락한 미션은 제안자가 성공 또는 실패를 결정한다.

- 송출자가 그림 허용 여부를 설정한다. 응원은 사용자별로 방송당 5초에 한 번 가능하다.
- 웹 플레이어와 송출자가 허용한 Windows 게임 창에 효과를 표시한다. 클립에 효과를 포함할 수 있다. 실결제는 미지원이다.

| ID | 기능 | 요청 경로 | 성공 | 중복 방지 키 |
|---|---|---|---|---|
| 042 | 미션목록 | `GET /lives/{liveId}/missions` | 200 | — |
| 043 | 미션제안 | `POST /lives/{liveId}/missions` | 201 | 필수 |
| 044 | 수락거절 | `POST /missions/{missionId}/decision` | 200 | 필수 |
| 045 | 미션판정 | `POST /missions/{missionId}/result` | 200 | 필수 |
| 046 | 가상후원 | `POST /lives/{liveId}/cheers` | 200 | 필수 |
| 047 | 이미지업로드 | `POST /assets` | 202 | 필수 |
| 048 | 이미지검수조회 | `GET /assets/{assetId}` | 200 | — |
| 049 | 기본효과설정 | `PUT /me/effects` | 200 | — |
| 050 | 기본효과조회 | `GET /me/effects` | 200 | — |
| 051 | 그리기허용 | `PUT /lives/{liveId}/drawing` | 200 | — |

## 06 · 다시보기

**관전자** — 기본 30초 전부터 재생한다. 10·30·60·120초 버튼이나 1초 단위 탐색을 사용하며 실시간 영상은 작은 창으로 유지한다.

- 저장된 구간만 제공한다. 120초를 넘기면 416, 아직 저장되지 않았으면 409를 반환한다.
- 30분 합성 방송에서 구간이 채워진 뒤 110회 모두 120초를 유지했다.

| ID | 기능 | 요청 경로 | 성공 | 중복 방지 키 |
|---|---|---|---|---|
| 052 | 되감기조회 | `GET /lives/{liveId}/replay` | 200 | — |

## 07 · 클립 편집

**방 참여자** — 편집 시점의 영상을 고정하고 0.1초 단위로 구간을 선택한다. 제목을 입력해 저장하면 비공개 클립을 만든다.

- 웹에서는 효과 포함이 기본이다. 미리보기는 원본이며 055번 요청의 includeEffects가 true일 때만 저장 영상에 효과를 합성한다. 편집은 5분간 가능하다. 접수한 작업은 방송이 끝나도 처리한다. 사용자당 4개, 전체 32개까지 대기·처리한다.
- 같은 요청을 중복 처리하지 않는다. 실패하면 원본을 1시간 보호한다. 68회 제출로 고유 클립 34개를 검증했다.

| ID | 기능 | 요청 경로 | 성공 | 중복 방지 키 |
|---|---|---|---|---|
| 053 | 편집구간고정 | `POST /lives/{liveId}/edits` | 200 | 필수 |
| 054 | 편집취소 | `DELETE /edits/{editId}` | 200 | — |
| 055 | 클립생성 | `POST /edits/{editId}/clips` | 202 | 필수 |
| 056 | 생성상태 | `GET /clip-jobs/{jobId}` | 200 | — |
| 057 | 인코딩재시도 | `POST /clip-jobs/{jobId}/retry` | 202 | 필수 |
| 058 | 개인보관함 | `GET /me/clips` | 200 | — |

## 08 · 공유와 커뮤니티

**작성자 · 시청자** — 내 클립의 공개 범위를 바꾸고 방이나 외부 링크로 공유한다. 열람 가능한 클립에 좋아요나 댓글을 남긴다.

- 외부 공유는 공개 클립에만 허용된다. 공유를 해제하거나 비공개로 전환하면 기존 링크 접근을 차단한다.
- 공유 토큰과 영상 재생 URL은 구분된다. 외부 인터넷에 배포하려면 별도 서비스 주소가 필요하다.

| ID | 기능 | 요청 경로 | 성공 | 중복 방지 키 |
|---|---|---|---|---|
| 059 | 클립수정 | `PATCH /clips/{clipId}` | 200 | — |
| 060 | 클립삭제 | `DELETE /clips/{clipId}` | 200 | — |
| 061 | 방공유 | `POST /rooms/{roomId}/clips` | 200 | 필수 |
| 062 | 외부링크발급 | `POST /clips/{clipId}/shares` | 200 | 필수 |
| 063 | 공유철회 | `DELETE /clips/{clipId}/shares/{shareId}` | 200 | — |
| 064 | 외부뷰어 | `POST /shares/resolve` | 200 | — |
| 066 | 공개피드 | `GET /feed` | 200 | — |
| 067 | 클립뷰어 | `GET /clips/{clipId}` | 200 | — |
| 068 | 좋아요설정 | `PUT /clips/{clipId}/like` | 200 | — |
| 069 | 댓글목록 | `GET /clips/{clipId}/comments` | 200 | — |
| 070 | 댓글작성 | `POST /clips/{clipId}/comments` | 201 | 필수 |
| 071 | 댓글삭제 | `DELETE /comments/{commentId}` | 200 | — |
| 079 | 프로필클립 | `GET /users/{userId}/clips` | 200 | — |

## 연동 규칙과 검증 범위

모든 HTTP 경로 앞에 /api/v1을 붙인다. 중복 방지 키는 Idempotency-Key 헤더에 UUID를 보낸다. 003번의 X-PLYT-OAuth-Intent 선택 헤더는 login, link, unlink를 지원한다. 실시간 통신은 081번에서 티켓을 발급받아 /ws/v1에 연결한다.

| 검증 | 결과 | 한계 |
|---|---|---|
| [30분 다시보기](results/PLYT-replay-30min.json) | 118회 측정, 종료 후 임시 폴더 정리 | 합성 WebRTC 송출 |
| [추가 검증](results/PLYT-replay-final-150s.json) | 120초 제한 및 만료 조각 검사 | 로컬 임시 DB |
| [반복 클립 생성](results/PLYT-clips-5min.json) | 306.5초간 34개 저장 및 다운로드 | 관전자 2계정 |
| [소셜 로그인](../../backend/v12/WINDOWS_OAUTH.md) | 모의 인증과 연결·해제 검증 | 실제 키 미등록 |

[게임 창 효과와 긴급 중지](../../backend/v12/WINDOWS_DESKTOP.md)를 참고한다. 유료 300초 보관은 추후 개발 예정이다. [남은 단계 전체 보기](CHECKLIST.md)
