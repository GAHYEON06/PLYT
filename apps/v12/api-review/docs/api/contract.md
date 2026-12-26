# PLYT HTTP 응답과 요청 로그

기존 /api/ 경로에서 새 클라이언트는 HTTP 상태와 code로 분기하고 data를 읽는다. 기존 API 클라이언트와의 호환을 위해 성공 데이터의 필드는 최상위에도 유지한다. ok, code, data, error, requestId는 공통 필드 이름이다.

```json
{"ok":true,"code":"OK","data":{"ok":true,"service":"PLYT C++"},"error":null,"requestId":"0123456789abcdef0123456789abcdef","service":"PLYT C++"}
```

```json
{"ok":false,"code":"UNAUTHORIZED","data":null,"error":"로그인이 필요해요.","requestId":"0123456789abcdef0123456789abcdef"}
```

X-Request-Id와 X-Api-Code 헤더는 각각 requestId와 code에 대응한다. 오류 문구는 표시용이며 분기 조건으로 쓰지 않는다.

| HTTP | code | 처리 |
|---|---|---|
| 200 | OK | data 사용 |
| 400 | INVALID_JSON | JSON 문법과 필드 타입 확인 |
| 400 | INVALID_INPUT | 필수값과 범위 확인 |
| 401 | UNAUTHORIZED | 인증 정보 확인 |
| 403 | FORBIDDEN | 권한 확인 |
| 404 | NOT_FOUND | 경로 또는 리소스 확인 |
| 405 | METHOD_NOT_ALLOWED | HTTP 메서드 확인 |
| 409 | CONFLICT | 최신 상태를 조회한 뒤 재시도 |
| 413 | PAYLOAD_TOO_LARGE | 본문 크기 축소 |
| 429 | RATE_LIMITED | 요청 빈도 낮추기 |
| 500 | INTERNAL_ERROR | 요청 ID로 로그 확인 |
| 503 | DB_UNAVAILABLE | PostgreSQL 상태 확인 |
| 503 | REDIS_UNAVAILABLE | Redis 연결 및 인증 확인 |
| 503 | SERVICE_UNAVAILABLE | 서비스 가용성 확인 |
| 기타 4xx | REQUEST_ERROR | 요청 형식 확인 |

라우터의 미등록 경로와 메서드 조합은 404로 처리될 수 있다. HTTP 파싱 전에 연결이 끊기거나 경로가 식별되지 않으면 JSON 응답이 보장되지 않는다.

## 서버에서 요청 찾기

기본 실행 루트의 data/server.jsonl과 표준 오류에 API 요청마다 JSON 한 줄을 기록한다. 5 MiB 이상이면 다음 쓰기 전에 .1로 교체한다. 최근 백업 하나만 유지한다. 단일 프로세스 기준이며 컨테이너 출력의 보관 정책은 별도로 관리한다.

```sh
tail -f data/server.jsonl
grep -F '요청ID' data/server.jsonl data/server.jsonl.1
python3 backend/tests/api_contract.py
```

timestampMs는 유닉스 밀리초, durationUs는 라우팅 시작부터 응답 작성 직전까지의 마이크로초다. INFO는 정상, WARN은 4xx, ERROR는 5xx다. route는 허용 목록과 경로 패턴으로 제한한다. 미등록 경로는 /api/unknown이다. 요청 본문, 인증 헤더, 쿠키, 쿼리, URL의 동적 ID와 SQL 원문은 기록하지 않는다. 로그 파일을 웹 루트로 노출하지 않는다.
