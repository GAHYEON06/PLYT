# PostgreSQL 16 검증

저장소 루트에서 비어 있는 일회용 DB에만 실행한다. DB 생성 권한이 필요하다. 소유자 권한으로 실행하며 각 파일은 별도 트랜잭션이다.

```sh
createdb plyt_schema_test &&
psql -X -v ON_ERROR_STOP=1 -d plyt_schema_test \
  -f database/migrations/001_up.sql \
  -f database/tests/001.sql \
  -f database/migrations/001_down.sql \
  -f database/migrations/001_up.sql
```

001_up.sql은 plyt 스키마가 이미 있으면 중단한다. 테스트 행은 롤백한다. 001_down.sql은 v1 테이블과 그 데이터를 삭제한다. 데이터 복구 기능은 없으므로 실제 데이터가 있는 환경에서는 사용하지 않는다.
