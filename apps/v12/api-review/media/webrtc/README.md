# PLYT 로컬 WebRTC 방송실

Ubuntu 24.04, Python 3.12 기준이다. 방마다 송출자 1명과 관전자 최대 4개 연결을 받는 개발용 중계기다. C++ HTTP 서버(18082), 채팅 서버(18084)와 별도로 실행한다. 개발 PC의 브라우저와 로컬 프로세스를 신뢰하는 환경에서만 사용한다.

## 준비 및 실행

저장소 루트에서 실행한다. pyOpenSSL은 로컬에서 DTLS 미완료를 재현한 조합을 피하기 위해 검증한 버전으로 고정했다.

```sh
sudo apt-get install python3-venv ffmpeg postgresql redis-server
# PostgreSQL plyt_dev와 Redis를 먼저 실행한다.
python3 -m venv build/rtc
build/rtc/bin/pip install --only-binary=:all: -r media/webrtc/requirements.txt
python3 media/webrtc/install_player.py
build/rtc/bin/python media/webrtc/server.py
```

먼저 C++ 계정 서버를 실행하고 아래 React 개발 서버를 연결한다. 미디어 서버 루트는 안내만 제공한다.
GET /status는 프로세스 상태만 공개한다. 로그인용 API를 제외한 모든 방·영상 요청에는 Authorization: Bearer 헤더가 필요하다.

## 인증 및 권한

| 경로 | 동작 |
| --- | --- |
| POST /api/auth/register | name, email, password로 가입 후 세션 발급 |
| POST /api/auth/login | email, password로 로그인 |
| GET /api/me | 현재 사용자 |
| POST /api/auth/logout | 현재 세션 폐기, 해당 세션의 WebRTC 연결 종료 |
| POST /rooms/{id}/invites | 방장 전용, 빈 JSON으로 10분간 한 번 사용 가능한 token 발급 |
| POST /invites/accept | token을 제출해 시청자 등록. 이미 가입한 회원, 만료, 재사용 및 퇴장 계정은 403 |
| POST /rooms/{id}/kick | 방장이 userId를 지정해 모든 해당 방 연결 해제 및 재입장 차단 |
| POST /rooms/{id}/replay/{stream}/clips/{clipId}/delete | 만든 회원만 논리 삭제 가능. 목록, MP4, JPEG 접근 차단. 디스크 파일은 보존 |

- React의 가입·로그인 요청은 Vite를 통해 미디어 게이트웨이로 간다. PLYT_ACCOUNT_URL(기본 http://127.0.0.1:18082)의 C++ 계정 서버가 기존 SQLite 비밀번호를 검증한다. 게이트웨이는 이때 생성된 임시 C++ 세션을 폐기하고 계정 ID, 이름, 이메일을 PostgreSQL plyt_media.users에 동기화한다. 비밀번호는 복제하지 않는다.
- Redis plyt:session:{SHA-256 digest}에 계정 ID를 보관한다. 기본 PLYT_SESSION_TTL은 86400초다. 계정 서버가 직접 발급한 기존 토큰은 방송 인증에 사용할 수 없다. 업데이트 전에 로그인한 탭은 다시 로그인한다.
- Redis 인증 실패 시 미디어 접근을 허용하지 않는다. 명시적 로그아웃 및 강제 퇴장 시 서버가 WebRTC 연결을 닫는다. 만료는 약 5초마다 검사한다. 이미 다운로드되었거나 버퍼링된 데이터는 회수되지 않는다.
- 방장만 송출, 초대, 강제 퇴장 및 방 종료가 가능하다. 회원은 해당 방의 클립을 조회하고 저장할 수 있다. 편집·취소는 편집 세션 생성자만 가능하다. 소유자를 알 수 없는 이전 방과 파일은 보존하되 자동 공개하지 않는다.
- 방장이 초대 링크 복사를 누르면 URL fragment에 포함된 일회용 초대가 발급된다. 수신자가 로그인한 뒤 WebSocket이 초대를 교환한다. Vite는 방별 티켓과 재생용 HttpOnly 쿠키를 검사하며 미디어 서버는 요청별 세션과 멤버십을 검사한다.
- 로컬 개발 환경만 지원한다. 운영 HTTPS, TURN, 분산 게이트웨이, 삭제 파일의 영구 파기, 퇴장 해제 UI는 포함하지 않는다.

## HLS 다시보기와 클립

React 방송방에서 다시보기와 클립 열기를 선택한다. 설치 스크립트는 SHA-512를 확인한 hls.js 1.6.13과 라이선스를 build/player에 설치한다. HLS는 2초 조각을 읽으므로 WebRTC보다 수 초 늦다. 되감기를 누르면 최근 10초부터 재생한다. 재생 위치, 시작, 종료는 편집 시작 시점 기준 상대 초다. 작은 화면은 페이지 안의 음소거된 HLS 방송이며 실시간 복귀는 HLS 라이브 위치로 이동한다. 저장된 영상은 방송과 별개로 다시 열 수 있다.

경로는 /rooms/{id}/replay/ 기준이고 ID는 소문자 UUID다. POST에는 application/json을 사용한다.

| 요청 | 설명 |
| --- | --- |
| GET status, GET {stream}/window | 방송 상태, earliestMs와 latestMs로 표시한 유효 범위 |
| GET {stream}/live/index.m3u8 | 변하는 재생목록과 같은 경로의 8자리 ts 파일 |
| POST {stream}/begin | 빈 객체를 보내면 editId, originMs, earliestMs, anchorMs, windowMs, expiresAt(Unix 초)를 반환 |
| GET {stream}/{editId}/index.m3u8 | 고정된 편집 영상. 재생 초는 (방송 시각 ms − originMs) / 1000 |
| POST {stream}/save | editId, requestId, startMs, endMs. 방송 시작 기준 정수 ms. 같은 요청 ID로 재시도 가능 |
| POST {stream}/cancel | editId로 보호 해제. 저장한 클립은 유지 |
| GET clips | 이 방의 모든 방송에서 저장한 클립을 최신순으로 반환 |
| GET {stream}/clips/{clipId}/clip.mp4 또는 thumbnail.jpg | 범위 요청 가능한 MP4와 JPEG |

잘못된 구간은 400, 누락 파일은 404, 방송 변경이나 추출 중 충돌은 409다. 편집 보호는 5분이며 만료 시 410 또는 정리 후 404다. 클립 목록에는 ownerId 및 현재 사용자 소유 여부인 mine이 포함된다.

### React 개발 서버

front 8c7aa8f 기준이다. 원본 프론트 저장소 루트에서 아래 명령을 실행한다. 이미 연결한 개발 PC에서는 다시 적용하지 않는다.

```sh
cp "$BACK/media/webrtc/media-rooms.mjs" frontend/lab/
git apply "$BACK/media/webrtc/front.patch"
cd frontend
npm ci
npm run dev
```

BACK은 back 체크아웃의 절대 경로다. C++ 인증 서버(기본 18082)와 미디어 서버(18085)가 필요하다.
가입 또는 로그인 → 방 만들기 → 화면 공유 미리보기 → Linux 송출 및 녹화 순서로 진행한다.
별도 브라우저에서 로그인한 후 초대 주소로 들어가 서버 방송 시청을 누른다.
다른 방에서는 같은 순서로 두 번째 방송을 시작할 수 있다. 기존 개발용 계정 인증은 C++ 서버가 처리한다.

## 방 API와 저장 정책

루프백 전용 내부 API다. React 개발 서버는 /api/rooms 생성 및 초대 요청을 /rooms 경로로 전달한다. 미디어와 시그널링 모두 동일한 계정의 Redis 세션과 PostgreSQL 방 권한을 검사한다.

| 요청 | 동작 |
|---|---|
| POST /rooms | JSON 객체에 선택적으로 title을 전달한다. 서버가 방 ID와 방장을 지정한다. |
| GET /rooms | 본인이 참여한 열린 방 목록과 방송 상태, 시청자 연결 수 |
| GET /rooms/{id}/status | 개별 방 상태 |
| POST /rooms/{id}/offer/publish 또는 /offer/view | 해당 방에 송출 또는 시청 연결. 방마다 송출자 1명, WebRTC 시청자 4명 |
| POST /rooms/{id}/leave | key에 해당하는 연결을 종료. 송출자 퇴장 시 해당 방의 시청 연결도 종료 |
| POST /rooms/{id}/close | 빈 JSON 객체로 영구 종료. 파일과 DB 기록은 보존하고 해당 방 API 접근 종료 |
| /rooms/{id}/replay/ 이하 | 위 HLS 및 클립 API를 해당 방에 한정 |

송출 종료 후에도 방은 재사용할 수 있다. 같은 방에서 다시 송출하면 새로운 방송 ID와 버퍼가 생긴다.
서버 재기동 시 열린 방과 클립 목록을 복구한다. 진행 중이던 방송은 실패로 기록한다.


- PLYT_MEDIA_DSN 기본값은 dbname=plyt_dev다. schema.sql로 전용 plyt_media 스키마를 준비한다. DB 계정에 초기 생성 권한이 필요하다.
- rooms → broadcasts → clips 외래 키로 연결한다. MP4와 JPEG는 data/media/rooms/{roomId}/{streamId}/clips/{clipId}에 저장한다. 파일과 DB는 함께 백업한다.
- PLYT_MEDIA_REDIS 기본값은 redis://127.0.0.1:6379/0이다. plyt:media:room:{roomId}:viewers는 연결된 WebRTC 시청자 수다. 송출자와 HLS 전용 접속은 제외한다.
- 연결 변화 즉시 갱신하고 5초마다 다시 집계한다. 키 TTL은 15초이며 Redis 응답이 없으면 프로세스의 연결 수를 사용한다. 기동 시 두 저장소가 필요하다.
- PostgreSQL advisory lock으로 DB당 게이트웨이 한 개만 허용한다. 다중 서버 분산 구성과 자동 보존 기한은 포함하지 않는다.

### 격리 테스트

C++ 계정 서버 실행 파일(build/plyt-server 또는 PLYT_AUTH_BIN 경로)을 빌드하고 Redis를 실행한 후 아래 명령을 사용한다. 개발 서버와 별도의 PostgreSQL 클러스터에서 실행한다.

```sh
PLYT_MEDIA_DSN=dbname=postgres PLYT_MEDIA_REDIS=redis://127.0.0.1:6379/14 pg_virtualenv -v 16 build/rtc/bin/python media/webrtc/test_e2e.py
PLYT_MEDIA_DSN=dbname=postgres PLYT_MEDIA_REDIS=redis://127.0.0.1:6379/14 pg_virtualenv -v 16 build/rtc/bin/python media/webrtc/test_access.py
LONG_REPLAY=1 PLYT_MEDIA_DSN=dbname=postgres PLYT_MEDIA_REDIS=redis://127.0.0.1:6379/14 pg_virtualenv -v 16 build/rtc/bin/python media/webrtc/test_rooms.py
```

CI에서는 별도 PostgreSQL과 Redis, C++ 계정 서버, Vite를 시작한다. Chrome 네 페이지에서 서로 다른 계정으로 두 방송을 동시에 송출 및 시청하고 각 방에서 120초 되감기와 저장을 검사한다.
