# 서버 구조

backend/src/main.cpp에서 controllers/http.cpp의 runServer를 호출한다. HTTP 라우팅과 초기 테이블 생성은 controllers에 남아 있다. 공통 선언은 backend/include/plyt.hpp에 모았다.

| 경로 | 현재 역할 |
| --- | --- |
| middleware/session.cpp | Bearer 세션 조회와 만료 검사 |
| services/validation.cpp | 요청 필드, 일시, 시간 중복 검증 |
| repositories/requests.cpp | 요청과 이벤트 조회 및 저장 |
| database/sqlite.cpp | SQL 바인딩과 실행 |
| utils/crypto.cpp | 키 생성과 암호 처리 |

## 후속 개발

config, models, websocket은 설정과 데이터 모델, 실시간 통신을 분리할 위치다. media는 방송 수신과 시간 조각 저장, worker는 저장된 조각 기반의 비동기 처리를 담당할 예정이다. 현재 Compose는 API만 실행한다.
