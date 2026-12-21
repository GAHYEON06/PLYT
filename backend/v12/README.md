# PLYT API v1.2 개발판

Python aiohttp·aiortc·FFmpeg 기반 Windows 개발판이다. 한 API 프로세스가 메모리에서 상태를 관리하고 변경된 레코드를 PostgreSQL에 저장한다. postgres.enabled가 없는 별도 개발 폴더는 SQLite를 사용한다.

## Windows PostgreSQL 18

기본 데이터 폴더는 %LOCALAPPDATA%\PLYT\v12이다. 전용 인스턴스는 127.0.0.1 포트 55432를 사용한다. 앱 실행 시 중지된 인스턴스를 시작하며 앱 종료 후에도 DB는 유지된다. 관리자와 앱 계정의 비밀번호는 현재 Windows 계정의 DPAPI로 보호한다. 실행기가 API 프로세스에만 PLYT_PG_PASSWORD를 전달한다. 전용 인스턴스와 계정 파일은 공유하지 않는다.

작업 폴더에서 서버를 종료한 뒤 다음 명령을 사용한다. 이 PC는 초기 설정을 완료했다. 새 PC는 PostgreSQL 18과 requirements.txt 설치 후 init, migrate 순서로 한 번 실행한다. migrate는 dev.sqlite가 있으면 복사본을 검증하고 빈 DB로 가져온다. 원본이 없으면 빈 DB를 활성화한다.

```powershell
$python = ".\PLYT-Windows\.venv\Scripts\python.exe"
$tool = ".\api-review\backend\v12\pg_local.py"
& $python $tool verify
& $python $tool backup
```

복구할 때는 위 변수 설정 후 `& $python $tool restore "백업 파일 전체 경로"`를 사용한다. backups 폴더 안의 신뢰하는 자체 생성 .dump 파일만 사용한다. 새 DB에 복구한 뒤 기존 DB를 백업하고 활성 DB를 전환한다. 기존 DB는 보존한다. 백업은 개인정보가 포함될 수 있어 외부에 공유하지 않는다. 영상과 업로드 파일은 DB와 별도로 보관해야 한다.

23개 테이블은 기존 컬렉션별로 id 기본 키, JSONB 본문, 정렬 순서를 저장한다. 대화 메시지는 conversations 본문에 포함된다. 관계 검사는 API에서 수행한다. 한 번에 한 API 서버만 쓰기 가능하다. test_postgres.py는 임시 DB에서 두 저장 방식의 API 테스트와 이전 및 복구를 검증한다.

## Windows 모듈화 버전

작업 폴더에서 개발할 때는 기존 Start-PLYT-v12.cmd와 http://localhost:5218/v1 을 사용한다. 별도 배포용 PLYT-v1.2-Windows-modular.zip에는 빌드된 프론트가 들어 있다. 해당 ZIP은 압축을 풀고 Python 3.10 이상과 FFmpeg, ffprobe를 준비한 뒤 압축 해제 폴더에서 아래 명령으로 실행한다. 기존 개발 서버와 다른 데이터 폴더를 사용한다.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\v12\requirements.txt
.\.venv\Scripts\python.exe backend\v12\test_modules.py
.\Start.cmd
```

통합판 주소는 http://localhost:18120/v1 이다. Windows 모듈화 소스 ZIP은 편집용이며 가상환경과 node_modules를 제외했다. 소스 ZIP에서 실행할 때는 Python 환경에 api-review/backend/v12/requirements.txt를 설치하고 PLYT-front/frontend에서 npm ci를 실행한다.

## 기능별 코드 위치

server.py는 aiohttp 앱 생성과 라우트 등록을 담당한다. 요청은 plyt/http_api.py의 인증·검증을 거쳐 plyt/registry.py에 적힌 담당 모듈의 dispatch로 전달된다. RequestContext에는 작업 번호, 사용자, HTTP 요청, 세션 키, 요청 본문, 쿠키와 페이지 조회 함수가 있다.

| 위치 | 담당 기능 |
|---|---|
| config, common, context | 실행 설정과 명세, 오류 및 시간 처리, 요청·페이지 처리 |
| database, pgstore, runtime, lifecycle | PostgreSQL 및 SQLite 저장·복원, 메모리 상태, 기동 및 종료 |
| http_api, registry | HTTP 검증과 인증, 중복 요청 처리, 작업별 연결표 |
| access, auth, users, friends | 권한, 세션·OAuth, 내 프로필, 친구 관계 |
| rooms, chat, home, notifications | 방·초대, 메시지, 홈·목록, 알림 |
| websocket, events, interactions | 실시간 연결, 이벤트 전달, 그림 |
| live, rtc, media_bridge | 방송과 연결 API, WebRTC, 기존 미디어 코드 연결 |
| recording, jobs, clips, media_files | 되감기와 편집, 인코딩, 클립 작업, 파일 접근 |
| missions, cheers, assets, community | 미션, 응원, 이미지, 클립 공유·댓글·좋아요 |

명세를 바꾸면 경로표와 registry.py를 함께 수정한다. test_modules.py는 모듈 간 의존성, 누락된 전역 이름, 작업 번호 중복 및 경로 일치를 검사한다. test_flow.py는 실제 HTTP 요청과 WebSocket·WebRTC 및 클립 생성 흐름을 검사한다.

localhost 링크는 해당 PC를 가리킨다. 다른 사람에게 공유하려면 접근 가능한 HTTPS 주소와 같은 출처의 /api/v1 및 /ws/v1 프록시, WebRTC 네트워크 환경이 필요하다. 기본 바인딩은 127.0.0.1이며 외부에 직접 노출하지 않는다.

## Windows 작업 폴더

최상위 Start-PLYT-v12.cmd를 실행하고 http://localhost:5218/v1 로 접속한다. 기존 PLYT-Windows 가상환경과 PLYT-front/frontend의 node_modules를 활용한다. Vite는 5218, API는 18128 포트를 쓴다. 종료는 실행 창에서 Ctrl+C로 한다. 기존 시험판은 Vite의 / 경로로 유지했다. 통합 ZIP은 /v1만 사용한다.

계정과 영상은 Windows 실행기에서 %LOCALAPPDATA%/PLYT/v12, 단독 서버에서 기본 ~/.plyt-v12에 저장한다. PLYT_DATA로 별도 경로를 지정할 수 있다. 다른 데이터 디렉터리를 사용하는 개발 서버 사이에서 계정과 링크는 공유되지 않는다.

## 확인 절차

1. Chrome 일반 창에서 가입 후 대화방을 만들고 초대 링크를 복사한다. 시크릿 창에서 링크를 열고 별도 계정으로 가입한다.
2. 채팅을 주고받고 방에서 라이브를 시작한다. 화면 선택 창에서 공유할 창을 고른다. 두 번째 계정으로 시청한다.
3. 방송이 충분히 쌓이면 35초 전을 누른다. 클립 만들기에서 방송 기준 ms 구간을 선택해 저장한다. 1초 이상이며 최근 120초 안이어야 한다.
4. 내 클립에서 재생하고 전체 공개 후 외부 공유를 누른다. 링크 폐기와 비공개 전환을 확인한다.
5. 검수 요청 이미지 원본은 데이터 폴더의 자산 ID.pending이다. 운영자가 내용을 검토한 뒤 같은 데이터 경로에서 python review.py 자산ID approve 또는 reject로 처리한다. 클라이언트에서 승인 상태 조회 후 적용한다.

## 설정과 한계

- OAuth는 PLYT_GOOGLE_ID, PLYT_GOOGLE_SECRET 또는 PLYT_KAKAO_ID, PLYT_KAKAO_SECRET을 서버 환경에만 설정한다. 콜백은 PLYT_ORIGIN 뒤에 /auth/callback/google 또는 /auth/callback/kakao를 붙인다. 미설정 시 OAUTH_NOT_CONFIGURED를 반환한다. 인증 공급자의 검증된 이메일이 필요하다. 실제 공급자 검증은 별도다.
- 선택형 TURN은 PLYT_TURN_URLS와 PLYT_TURN_SECRET을 설정한다. 기본은 내부망 직접 연결이다. 미디어 서버는 aiortc에서 수신·재송출한다. SFU 성능을 가정하지 않는다.
- 편집 보호와 클립 작업은 로컬 파일 시스템을 사용한다. 재송출 시 녹화 타임라인은 다시 시작한다. 중단 전후 장면을 이어 붙이는 기능은 없다. 기본 5분 재생 URL이 만료되면 영상을 다시 열어 갱신한다.
- 영상 효과는 웹 플레이어에서만 보인다. Windows 게임 창에 직접 표시하거나 클립에 합성하지 않는다. 무료 120초 이용권만 적용했다.
- test_flow.py는 별도의 임시 폴더에서 실행하며 외부 OAuth 교환은 모의 처리한다. 프론트 소스의 lab/check-v12.mjs는 Windows Chrome 두 세션과 합성 영상을 이용한다.
- 명세 변경 시 api-review에서 python backend/v12/generate.py ../PLYT-front/frontend/src 를 실행해 경로와 요청 스키마를 갱신한다. PyYAML이 필요하다. 핸들러 동작과 테스트도 별도 갱신한다.
