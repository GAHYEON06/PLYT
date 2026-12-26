# PLYT WebSocket 개발 서버

C++17 실행 파일 plyt-ws는 HTTP API와 별도 프로세스다. 기본 주소는 ws://127.0.0.1:18084/ws이며 PLYT_WS_PORT로 포트만 변경한다. 로컬 개발 전용이다. HTTP 서버를 시작해도 자동 실행되지 않는다.

## 실행

루트 README의 빌드 후 로컬 Redis가 실행 중인 환경에서 다음 명령을 사용한다. 두 서버를 연결할 때는 같은 방 설정과 같은 전용 Redis를 사용한다. 방 토큰을 Git이나 URL에 남기지 않는다.

```bash
read -rs -p "demo 방 토큰 (무작위 32바이트 이상): " TOKEN
export PLYT_WS_ROOMS=$(printf %s "$TOKEN" | python3 -c 'import json,sys; print(json.dumps({"demo":sys.stdin.read()}))')
unset TOKEN
./build/plyt-ws
```

설정은 방 이름을 키로 하는 JSON 객체다. 이름은 1~64바이트이고 토큰은 최소 16바이트다. [Redis 설정](../../../docs/database/REDIS.md)을 공유한다.

## 클라이언트 계약

1. 연결 후 10초 안에 다음 형식으로 입장한다. token은 실제 개발용 비밀값으로 교체한다.

```json
{"type":"join","room":"demo","token":"<room-token>"}
```

2. joined 응답의 connectionId는 현재 연결에서만 유효하다. 방 변경이나 재접속 시 새 연결을 만들고 다시 입장한다. 서버는 인증 전 채팅을 거부한다.
3. 다음 형식으로 전송한다. UTF-8 텍스트는 1~2000바이트, 전체 입력 메시지는 최대 8192바이트다.

```json
{"type":"chat","text":"같이 게임할래?"}
```

4. 송신자 포함 같은 방의 연결에 아래 형식으로 전달한다. 서버가 sender, room, id를 결정한다.

```json
{"type":"chat","id":"node-5","sender":"node-1","room":"demo","text":"같이 게임할래?"}
```

오류 이벤트는 {"type":"error","code":"FORBIDDEN"} 형식이다. JOIN_REQUIRED, FORBIDDEN, INVALID_EVENT, INVALID_TEXT, REDIS_UNAVAILABLE을 구분한다. 장애 중에는 자동 재전송하지 않는다. 연결 유지용 WebSocket Ping/Pong을 사용한다. 바이너리 입력, 크기 초과, 느린 소비자의 출력 대기열 초과 시 연결을 닫는다.

## 범위와 검증

- 공통 Redis 채널 plyt:v1:realtime에 발행한다. 구독 전용 스레드가 이벤트를 받아 각 게이트웨이에서 방별로 전달한다. Redis 재연결 후 다시 구독한다.
- 서로 다른 배포 환경에 같은 Redis를 공유하지 않는다. 채널 자체에는 방별 접근 통제가 없으며 Redis 접근자를 신뢰한다. 토큰은 Redis 이벤트에 넣지 않는다.
- 프로세스당 연결 256개, 연결당 출력 64건, 구독 대기열 1024건으로 제한한다. 과부하 시 이벤트가 유실될 수 있다. Pub/Sub은 오프라인 재생, 저장, 순서 복구를 제공하지 않는다. 발행은 동기 호출이므로 Redis 지연 시 이벤트 루프도 지연될 수 있다.
- 운영 전에는 회원 세션과 방 멤버십 검증, 차단·강퇴, 요청 속도 제한, WSS 및 메시지 저장 정책이 필요하다.
- 저장소 루트에서 python3 backend/tests/websocket.py 로 두 서버 간 전송, 방 격리, 입장 제한, 재접속, Redis 중단 및 복구를 검사한다. 테스트는 임시 Redis 소켓을 사용한다.
