# PLYT 백엔드

현재 실행되는 코드는 기존 공간 예약 프로토타입의 C++17 API다. 로그인, 즐겨찾기, 예약 요청과 상태 변경을 회귀 테스트할 수 있다. 방송과 클립 기능의 구현 계획은 [구조 문서](docs/architecture/README.md)에 정리했다.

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
