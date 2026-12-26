# PostgreSQL 연결 가이드

C++ 계정 인증은 SQLite를 사용한다. PostgreSQL 연결은 첫 쿼리 때 생성하며 스키마를 자동 적용하지 않는다. 연결 성공은 테이블 준비나 데이터 이관을 뜻하지 않는다.

## Ubuntu 로컬

libpq-dev와 PostgreSQL이 필요하다. 로컬 계정에 plyt_dev 접속 권한이 있는 상태에서 저장소 루트에서 실행한다.

```sh
psql -d plyt_dev -c 'select current_user,current_database()'
cmake -S . -B build -DPLYT_PG_TESTS=ON -DCMAKE_BUILD_TYPE=Release
cmake --build build -j2
./build/pg-check
PORT=18082 ./build/plyt-server
```

기본 DB는 plyt_dev다. PGDATABASE, PGHOST, PGPORT, PGUSER 및 PGPASSFILE은 실행 프로세스 환경에서 설정한다. Ubuntu 기본 연결은 유닉스 소켓과 현재 사용자다. 원격에서는 인증서와 PGSSLMODE=verify-full을 구성한다. 로컬 실행 파일은 .env를 자동으로 읽지 않는다.

- GET /api/health는 기존 서버의 응답을 확인한다.
- GET /api/health/postgres는 SELECT 1과 커밋 성공 시 200, 실패 시 503을 반환한다. DB 주소, 사용자명과 오류 원문을 응답에 포함하지 않는다.
- pg-check는 임시 테이블을 사용한다. 테스트 계정에는 TEMP 권한이 필요하다.

## 로컬 Docker 개발

기본 compose.yaml에는 DB가 없다. PostgreSQL을 함께 실행하려면 저장소 루트의 비공개 .env에 PLYT_DB_PASSWORD를 지정한다. 최초 생성한 암호는 볼륨이 유지되는 동안 같은 값을 사용한다.

```sh
docker compose --env-file .env -f infra/compose.yaml -f infra/compose.postgres.yaml up -d --build
curl -fsS http://127.0.0.1:18083/api/health/postgres
docker compose --env-file .env -f infra/compose.yaml -f infra/compose.postgres.yaml down
```

Compose DB는 WSL의 DB와 분리되고 호스트 포트를 열지 않는다. 로컬 개발용으로 초기 관리자 계정과 컨테이너 환경변수를 사용한다. 운영 배포 전에는 제한된 별도 역할과 비밀 저장소를 구성한다.

## C++에서 사용하기

```cpp
pool.transaction([&](plyt::pg::Session &db) {
  auto result = db.query("SELECT $1::text", {displayName});
  // PQntuples, PQgetisnull, PQgetvalue로 결과를 읽는다.
});
```

프로세스당 풀 하나를 공유한다. 콜백 안에서만 Session을 사용하고 트랜잭션 명령과 세션 설정을 직접 변경하지 않는다. 값은 매개변수로 전달하고 테이블명은 고정한다. 예외 시 롤백하며 깨진 연결은 폐기한다. 중복 쓰기를 피하기 위해 실패한 작업은 자동 재실행하지 않는다.

기본 최대 4개, 풀 대기 1초, 접속 제한 3초, 쿼리 제한 5초, 잠금 대기 2초다. 각각 별도 제한으로 전체 HTTP 요청 제한과 다르다.
