# Redis 연결과 자동 검증

Ubuntu에서는 libhiredis-dev, pkg-config, redis-server가 필요하다. 서버는 Redis가 없어도 시작한다. GET /api/health/redis는 PING 응답이 PONG이면 200 OK, 연결 또는 인증 실패 시 503 REDIS_UNAVAILABLE을 반환한다. 기존 API와 PostgreSQL 상태는 독립적이다.

## 설정

- PLYT_REDIS_HOST와 PLYT_REDIS_PORT 기본값은 127.0.0.1과 6379다.
- PLYT_REDIS_SOCKET이 지정되면 TCP 대신 유닉스 소켓을 사용한다.
- PLYT_REDIS_PASSWORD는 선택 사항이며 기본 사용자에 대한 AUTH에 사용한다. 비밀값을 저장소에 넣지 않는다.
- 로컬 개발용으로 TLS를 구성하지 않았다. 외부에 포트를 열지 않는다.
- Docker에서는 docker compose -f infra/compose.yaml -f infra/compose.redis.yaml up -d --build 로 실행한다. 캐시 컨테이너는 전용 내부망에만 연결하며 데이터를 영구 저장하지 않는다.

## C++ 사용법

```cpp
#include "redis_store.hpp"
// 예시 키는 실제 서비스 정책과 별개다.
plyt::cache::put("example:42", "online", 30);
auto value = plyt::cache::get("example:42");
plyt::cache::erase("example:42");
```

실제 키에는 plyt:v1: 접두사를 붙인다. TTL 단위는 초이며 양수만 허용한다. 키가 없으면 get은 std::nullopt, erase는 false다. 명령 실패는 예외로 전달한다. 스레드별 연결을 재사용하며 연결과 소켓 입출력 제한은 각각 1초다. 실패한 연결은 폐기하고 다음 호출에 다시 연결한다. 쓰기 요청을 자동 재전송하지 않는다. 사용자 접속 상태와 채팅 정책은 아직 연결하지 않았다.

## GitHub Actions와 동일한 로컬 검사

```sh
cmake -S . -B build -DCMAKE_BUILD_TYPE=Release -DPLYT_PG_TESTS=ON -DPLYT_REDIS_TESTS=ON
cmake --build build -j2
python3 backend/tests/redis_integration.py
```

임시 디렉터리에서 별도 Redis와 API를 시작한다. TCP를 끈 Redis에서 인증, 만료, 바이너리 값, 삭제, 동시 접근, 장애 복구, 로그 노출 여부를 검사한다. 개발용 Redis의 키는 사용하지 않는다.
