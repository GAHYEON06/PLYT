# PLYT API 문서

## 최신 · [v0.3 기능별 명세서](v0.3/PLYT_API_v0.3.md)

[검색 및 인쇄용 HTML](v0.3/PLYT_API_v0.3.html) · [방송 OpenAPI 18085](v0.3/openapi-media.yaml) · [계정 OpenAPI 18082](v0.3/openapi-account.yaml) · [전체 ZIP](v0.3/PLYT_API_v0.3.zip)

Notion 기능 40개를 구현 HTTP 35개 및 개발용 채팅과 대조했다. P01–31과 E01–05는 제안으로만 표시하며 OpenAPI에서 제외했다. 방송은 18085에서 로그인한다. HTML은 내려받아 브라우저에서 연다.

## 이전 버전

**[API 명세서 v0.2 HTML](v0.2/PLYT_API_v0.2.html)** · back ffc78a8 기준 HTTP 35개 및 WebSocket. 파일을 내려받아 브라우저에서 연다.

**[게임 방송 API 명세서 v0.1 초안](v0.1/PLYT_API_v0.1.md)** · [OpenAPI 3.0.3](v0.1/openapi.yaml) · [검색용 HTML](v0.1/PLYT_API_v0.1.html) · [공유용 ZIP](v0.1/PLYT_API_v0.1.zip)

v0.1은 기능 검토용 초안이다. 현재 방송방 초대, 접근 권한, WebRTC, HLS 및 클립 API는 [미디어 서버 문서](../../media/webrtc/README.md)를 참고한다.

## C++ 계정 및 상태 API

| 메서드 | 경로 | 동작 |
| --- | --- | --- |
| GET | /api/health, /api/health/postgres, /api/health/redis | 서버와 저장소 연결 상태 |
| POST | /api/auth/register, /api/auth/login, /api/auth/logout | 계정과 세션 |
| GET | /api/me | 내 정보 |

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

테스트는 테스트 계정을 만들고 세션 정보를 기록한다. 운영 데이터 폴더를 지정하지 않는다.

[공통 응답, 오류 코드 및 서버 로그](contract.md)
