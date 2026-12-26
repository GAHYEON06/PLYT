# PLYT 백엔드

**Windows v1.2** · [기능명세서와 흐름도](docs/windows-v12/README.md) · [단계별 검증](docs/windows-v12/CHECKLIST.md) · [실행 방법](docs/windows-v12/SETUP.md)


PLYT는 친구끼리 게임을 실시간 관전하고 최근 120초를 되감아 클립으로 남기는 서비스다. C++17 서버는 계정 인증과 상태 확인을 담당한다. 방송방 권한, WebRTC, HLS와 클립은 [미디어 서버](media/webrtc/README.md)에서 처리한다.

## Windows에서 방송하기

[신규 개발 API 명세서 v1.1 확정본](docs/api/v1.1/PLYT_API_v1.1.md) · [검색용 HTML·OpenAPI·WebSocket](docs/api/README.md) · [기존 시험 서버 v0.3](docs/api/v0.3/PLYT_API_v0.3.md)

1. Windows 10/11에 Python 3.10~3.12, Git, Node.js 24와 npm, FFmpeg와 ffprobe를 설치하고 PATH에 등록한다. Chrome을 권장한다.
2. Git으로 복제한 back 브랜치에서 `PLYT-Windows.cmd`를 더블클릭한다. 첫 실행 시 인터넷으로 의존성과 고정된 프론트 버전을 준비한다. 기존 프론트 작업 폴더는 사용하지 않는다.
3. [방송실](http://127.0.0.1:5189/)에서 회원가입 후 **방 만들기 → 화면 공유 미리보기 → 창 또는 화면 선택 → Windows 송출 및 녹화** 순으로 진행한다. 오디오는 브라우저가 지원하는 공유 대상에서 오디오 공유를 켜야 녹음된다.
4. 같은 PC에서 시크릿 창에 별도 계정으로 로그인하고 초대 링크를 연다. **서버 방송 시청**과 **다시보기와 클립 열기**로 확인한다. 방송을 마칠 때 **서버 송출 종료** 후 녹화 완료를 확인하고 실행 창에서 Ctrl+C를 누른다.

Windows 단독 모드는 WSL 없이 실행한다. React(5189)와 Python 미디어 서버(18185)는 127.0.0.1에서만 수신한다. 초대 링크는 다른 PC에서 사용할 수 없다. 계정과 녹화 데이터는 `%LOCALAPPDATA%\PLYT\studio` 아래 SQLite와 파일로 저장한다. 세션과 시청자 수는 메모리에서 관리하므로 재시작하면 다시 로그인해야 한다. Ubuntu의 C++ 계정·PostgreSQL·Redis 데이터와 동기화되지 않는다. Linux 전용 별도 변환 워커와 데스크톱 오버레이는 포함하지 않는다.

서버를 종료한 상태에서 PowerShell로 `.\PLYT-Windows.cmd --test`를 실행하면 임시 데이터로 Chrome 두 방 송수신을 검사한다. 120초 구간까지 검사하려면 먼저 `$env:LONG_REPLAY="1"`을 설정한다. 테스트는 화면 선택을 합성 영상과 오디오로 대체한다. Windows 단독 모드의 WebRTC는 Wi-Fi나 가상 어댑터를 거치지 않고 같은 PC의 IPv4 루프백으로 연결한다.

두 방에서 각각 6분 이상 방송하며 120초 순환 버퍼, 상태 조회 일시 실패 후 재생 유지, PiP, 클립 저장과 방별 영상 색상, 퇴장 후 접근 차단을 확인하려면 아래 명령을 실행한다. 테스트 데이터는 종료 시 정리된다.

```powershell
$env:LONG_REPLAY = "1"
$env:REPLAY_TARGET_MS = "360000"
.\PLYT-Windows.cmd --test
```

## Ubuntu에서 시작하기

저장소 루트에서 실행한다. CMake 3.20 이상, C++17 컴파일러와 OpenSSL 개발 헤더가 필요하다.

```sh
sudo apt-get install build-essential cmake libssl-dev libpq-dev libhiredis-dev libwebsockets-dev python3-websockets pkg-config redis-server
cmake -S . -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build -j2
PORT=18082 ./build/plyt-server
```

다른 터미널에서 `curl -fsS http://127.0.0.1:18082/api/health`로 확인한다. 기본 바인딩은 127.0.0.1이며 PORT 생략 시 8080이다. 프론트엔드는 별도 관리한다.

## Docker Compose

```sh
docker compose -f infra/compose.yaml up -d --build
curl -fsS http://127.0.0.1:18083/api/health
docker compose -f infra/compose.yaml down
```

Docker 권한이 필요하면 sudo를 사용한다. 포트를 바꾸려면 .env.example을 .env로 복사하고 PLYT_PORT를 지정한 뒤 compose 명령에 --env-file .env를 추가한다. 데이터는 api-data 볼륨에 유지된다.

[API와 테스트](docs/api/README.md) · [데이터 저장](docs/database/README.md)

## 게임 방송 서비스 설계 초안

[PostgreSQL ERD](docs/database/ERD.md) · [설계와 미확정 사항](docs/database/README.md) · [마이그레이션 검증](database/migrations/README.md)

## PostgreSQL 연결

[연결 설정과 트랜잭션 테스트](docs/database/POSTGRES.md) · 상태 확인은 GET /api/health/postgres를 사용한다.

## Redis 개발 환경

[Redis 연결과 테스트](docs/database/REDIS.md) · GET /api/health/redis

## 실시간 통신

[WebSocket 실행과 Redis Pub/Sub 이벤트 규칙](backend/src/websocket/README.md)

## 영상 처리

[FFmpeg 녹화·120초 순환 보관·클립과 썸네일 생성](media/README.md)

## 로컬 WebRTC 방송실

[송출·시청과 FFmpeg 녹화 실행 가이드](media/webrtc/README.md) · build/rtc/bin/python media/webrtc/server.py · http://127.0.0.1:18085
