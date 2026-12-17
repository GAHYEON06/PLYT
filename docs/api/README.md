# PLYT API 문서

**[게임 방송 API 명세서 v0.1 초안](v0.1/PLYT_API_v0.1.md)** · [OpenAPI 3.0.3](v0.1/openapi.yaml) · [검색용 HTML](v0.1/PLYT_API_v0.1.html) · [공유용 ZIP](v0.1/PLYT_API_v0.1.zip)

HTTP 53개 중 상태 확인 3개는 구현됐고, 게임 방송용 50개는 기능명세서 확정 전 제안이다. WebSocket은 개발용 이벤트와 향후 제안을 구분했다. 검색하려면 ZIP을 내려받아 압축을 풀고 HTML 파일을 브라우저에서 연다.

## 기존 HTTP API

| 메서드 | 경로 | 동작 |
| --- | --- | --- |
| GET | /api/health, /api/spaces | 상태, 공간 목록 |
| POST | /api/auth/register, /api/auth/login, /api/auth/logout | 계정과 세션 |
| GET | /api/me | 내 정보 |
| GET, POST | /api/favorites | 즐겨찾기 조회와 변경 |
| GET, POST | /api/requests | 요청 목록과 생성 |
| POST | /api/requests/{id}/action | 취소, 제안, 수락, 거절, 확정 |
| GET | /api/requests/{id}/events | 이력 조회 |

인증 요청은 Authorization 헤더에 Bearer 토큰을 전달한다. 본문 예시는 [PowerShell 통합 테스트](../../backend/tests/integration-test.ps1)를 참고한다.

## 격리 테스트

루트에서 PowerShell 7로 실행한다. 새 데이터 폴더와 비어 있는 18081 포트를 사용한다.

```powershell
$qa = New-Item -Type Directory -Path (Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid()))
$env:PORT = '18081'
$p = Start-Process ./build/plyt-server -ArgumentList $qa.FullName -PassThru
try {
    Start-Sleep 2
    ./backend/tests/integration-test.ps1 -DataRoot $qa.FullName
} finally {
    $p | Stop-Process
    Remove-Item Env:PORT
}
```

테스트는 관리자 계정을 만들고 세션 정보를 기록한다. 운영 데이터 폴더를 지정하지 않는다.

[공통 응답, 오류 코드 및 서버 로그](contract.md)
