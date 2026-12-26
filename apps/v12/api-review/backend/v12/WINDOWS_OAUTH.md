# Windows Google·카카오 로그인 연결

## 개발자 콘솔 등록

서버 PC의 웹 주소는 http://localhost:5218/v1 이다. 두 서비스에는 아래 콜백 주소를 각각 등록한다. 경로 끝에 슬래시를 덧붙이지 않는다.

| 제공자 | 등록할 리디렉션 URI | 입력값 |
|---|---|---|
| Google | http://localhost:5218/auth/callback/google | 웹 애플리케이션의 클라이언트 ID 및 보안 비밀번호 |
| 카카오 | http://localhost:5218/auth/callback/kakao | REST API 키 및 카카오 로그인용 클라이언트 시크릿 |

1. [Google Cloud](https://console.cloud.google.com/auth/clients)에서 프로젝트를 선택한다. Google Auth Platform의 앱 정보와 대상을 설정하고 테스트 상태라면 테스트 사용자를 추가한다. 웹 애플리케이션용 OAuth 클라이언트를 생성하고 승인된 리디렉션 URI에 위 Google 주소를 등록한다. PLYT가 요청하는 범위는 openid와 email이다. [Google 웹 서버 인증 문서](https://developers.google.com/identity/protocols/oauth2/web-server)
2. [Kakao Developers](https://developers.kakao.com/console/app)에서 앱을 선택하고 카카오 로그인을 활성화한다. REST API 키에 해당하는 리다이렉트 URI를 등록한다. 카카오계정 이메일(account_email) 동의항목과 사용 권한, 로그인용 클라이언트 시크릿을 확인한다. 이메일 권한이 없는 앱에서는 현재 PLYT 정책상 가입을 완료할 수 없다. [사전 설정](https://developers.kakao.com/docs/ko/kakaologin/prerequisite) · [REST API](https://developers.kakao.com/docs/ko/kakaologin/rest-api)

## PC에 저장

1. 프로젝트 루트의 Setup-PLYT-OAuth.cmd를 실행한다. google 또는 kakao를 입력한다.
2. ID와 시크릿을 차례로 입력한다. 입력 중 글자가 보이지 않는다. 제공자별로 한 번씩 실행한다.
3. Check-PLYT-OAuth.cmd에서 CONFIGURED가 표시되는지 확인한다. 이 표시는 로컬 값을 읽을 수 있다는 의미다. 발급처의 유효성 검증은 실제 로그인으로 확인한다.
4. 서버와 동일한 Windows 사용자로 실행한다. 기본 저장 위치는 %LOCALAPPDATA%\PLYT\v12이며 oauth-google.dpapi, oauth-kakao.dpapi 파일을 사용한다. 다른 PC에 복사해서 사용하지 않는다. 환경변수 PLYT_GOOGLE_ID 및 PLYT_GOOGLE_SECRET 또는 PLYT_KAKAO_ID 및 PLYT_KAKAO_SECRET 중 한 항목이라도 있으면 해당 제공자는 그 환경변수 쌍이 우선한다. 환경변수 변경은 실행기 재시작이 필요하다. DPAPI 파일은 다음 인증 요청부터 읽는다.
5. 키나 인증 코드, 콜백 쿼리 전체를 채팅·저장소·로그에 공유하지 않는다.

## 실계정 검증 순서

- 기본 주소에서 Google 로그인 후 가입, 새로고침, 로그아웃, 재로그인 후 같은 사용자로 돌아오는지 확인한다. 카카오에서도 별도 테스트 계정으로 반복한다.
- 같은 이메일로 가입된 경우 기존 로그인 방법으로 들어가 상단 닉네임 → 로그인 계정 관리에서 연결한다. 다른 계정으로 로그인할 의도라면 먼저 로그아웃한다.
- 연결 후 로그아웃하고 새 로그인 방법으로 접속해 내 클립과 프로필을 확인한다. 해제 시 해당 제공자에서 인증을 다시 진행한다. 해제는 PLYT 내부 로그인 연결을 삭제하고 다른 PLYT 세션을 종료한다. 제공자 측 앱 동의 철회와는 별개다.
- 마지막 로그인 수단 해제는 차단한다. 연결·해제 중에는 다른 탭에서 로그인 세션을 바꾸지 않는다. 활성 방송 중에는 로그인 전환으로 연결이 끊길 수 있다.
- 동일 Wi-Fi의 다른 기기에서 localhost는 그 기기 자신을 가리킨다. 현재 소셜 로그인은 기본 주소로 제한한다. 외부 서비스용 HTTPS 주소 확정 후 별도 등록·검증이 필요하다.

## API와 회귀 검사

기존 3번 start 및 4번 exchange를 사용한다. 선택 헤더 X-PLYT-OAuth-Intent는 login(기본), link, unlink를 지원한다. 연결과 해제는 start에서 기존 Bearer 토큰과 세션 쿠키를 확인한다. 5분 일회성 state, 브라우저 쿠키, S256 PKCE를 적용한다. 제공자의 고유 식별자로 계정을 조회한다. 검증된 이메일만 사용하고 이메일 일치만으로 계정을 합치지 않는다.

프로젝트 루트 PowerShell에서 다음을 실행한다. 모의 인증은 별도 임시 데이터 폴더와 로컬 서버를 사용한다.

```powershell
$env:PLYT_PYTHON = (Resolve-Path PLYT-Windows/.venv/Scripts/python.exe).Path
& $env:PLYT_PYTHON api-review/backend/v12/test_oauth.py
Set-Location PLYT-front/frontend
npm.cmd run build
node lab/check-oauth.mjs
```
