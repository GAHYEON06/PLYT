## main 운영 주소

웹과 앱의 운영 주소는 https://plyt-iota.vercel.app/v1 이다. Vercel 프로젝트 plyt의 Production 환경에 PLYT_ORIGIN=https://plyt-iota.vercel.app 을 지정한다. 아래 plyt-cloud-06은 별도 구버전 배포다. 새 도메인 로그인 복귀 주소도 Supabase Auth 허용 목록에 추가해야 한다. 편집용 DB 함수가 없는 환경에서는 비공개 녹화로 저장하고 공개 게시 버튼을 비활성화한다.

# PLYT Online 시험 배포

[웹앱](https://plyt-cloud-06.vercel.app/v1) · [상태 확인](https://plyt-cloud-06.vercel.app/online) · [비공개 iOS 저장소](https://github.com/GAHYEON06/PLYT-iOS-Cloud)

## 닉네임#태그 배포 순서

1. 운영 DB 백업을 확인한 뒤 접속이 적은 시간에 Supabase SQL Editor에서 [nickname_tags.sql](supabase/nickname_tags.sql)을 적용한다. 신규 설치 순서는 `PLYT_v1.3.sql` → `cloud.sql` → `nickname_tags.sql`이다. 이미 적용한 스크립트는 건너뛴다.
   채팅 첨부 파일 삭제를 활성화하려면 이어서 [room_files.sql](supabase/room_files.sql)을 실행한다. 운영 Vercel에서는 [Node.js 서버](frontend/release/services.mjs)와 웹을 함께 배포한다. 별도 Python 환경은 [서버](server/cloud.py)도 갱신한다. 테스트 방에서 작성자는 본인 파일을 삭제할 수 있고 다른 멤버는 삭제할 수 없는지 확인한다.
2. 마지막 조회에서 `accounts`와 `tagged_accounts`가 같고 `duplicate_names_enabled`가 참인지 확인한다. 실패하면 배포를 보류한다. 잠금 시간 초과 시 트랜잭션 종료 후 다시 실행할 수 있다. 기존 태그는 재실행해도 유지된다.
3. Vercel의 운영 프로젝트를 GitHub `GAHYEON06/PLYT`의 `main`에 연결하고 Root Directory는 저장소 루트로 둔다. 루트 `vercel.json`과 `package.json`이 웹과 API를 함께 빌드한다. 아래의 서버 환경 변수 세 개를 Production에 등록한다. 운영 도메인을 변경하면 `PLYT_ORIGIN`에 HTTPS 출처를 지정하고 Supabase의 OAuth 복귀 주소에도 새 도메인의 `/v1`을 추가한다. 서비스 키는 서버 환경 변수로만 보관한다. 배포 후 `/online`의 version이 5인지 확인한다. 아래 수동 CLI 배포는 Git 배포를 사용하지 않을 때만 실행한다.
4. 웹에서 같은 닉네임의 테스트 계정 둘로 각각 내 프로필을 연다. 서로 다른 네 자리 태그가 표시되는지 확인한다. 한쪽에서 ‘닉네임#태그 복사’를 누르고 다른 쪽의 친구 → 친구 추가에 붙여 넣어 올바른 프로필이 검색되는지 확인한다.

기존 계정, 팔로우, DM은 UUID로 유지한다. 태그 범위는 0000~9999이며 대소문자를 구분하지 않는 같은 닉네임 안에서만 고유하다. 이름 변경 시 기존 번호가 이미 사용 중이면 다른 번호가 할당된다. 공개 검색은 전체 닉네임과 태그가 일치할 때만 가능하고 차단 관계에는 결과를 반환하지 않는다. 기존 UUID와 초대 링크도 계속 사용할 수 있다.

## 사용하기

이메일 계정이나 Google로 로그인한다. 새 대화방을 만들고 초대 링크를 공유한다. Android에서는 대화방 메뉴의 초대 링크 입력도 가능하다. PC Chrome에서 라이브 시작하기를 누르고 공유할 창이나 탭을 선택한다. 시청자는 같은 방에서 시청하기를 누른다. 웹은 작은 화면을 여러 개 볼 수 있고, 휴대폰 앱은 방송을 선택해 전환한다. 초대 링크와 다운로드 주소를 공개 게시하지 않는다.

iPhone과 iPad에서는 iOS 또는 iPadOS 17 이상이 필요하다. PLYT를 열고 ‘Google로 시작하기’를 누른 후 시스템 인증 창에서 Google 계정을 선택한다. 처음 사용하는 계정에는 닉네임 설정이 표시될 수 있다. 1.1에서는 인증 후 홈이 나타난다. 앱을 완전히 닫은 뒤 다시 열어 로그인 유지 여부를 확인한다.

### iPhone과 iPad에서 PLYT 1.1 사용하기

- 홈에서 라이브 중인 친구와 인기 클립을 확인한다. 대화방과 친구가 왼쪽에 보이는 넓은 창에서는 위쪽 탐색 메뉴를 사용한다. 창을 좁히면 화면 아래에 홈, 대화, 친구, 내 정보가 나타난다.
- 대화방 옆 + 메뉴에서 그룹을 만들거나 초대 링크로 참여한다. 대화 목록에서 방을 길게 누르면 해당 기기에 고정된다. 친구의 DM 버튼으로 개인 대화를 시작할 수 있다.
- 대화방 돋보기는 최근 메시지 50개를 검색한다. 문서 아이콘으로 공유 항목을 모아 본다. 라이브가 있으면 ‘보러 가기’로 관전하며 채팅할 수 있다. 개인 서명판에는 화면 송출 확장이 없다.
- 내 정보에서 내 클립과 비공개 녹화를 연다. 닉네임과 소개를 수정하거나 프로필을 공유할 수 있다. 홈에서 숏츠를 선택하면 위아래로 넘겨 볼 수 있다.
- 후원 계좌는 로컬에서 서명하기 전 Info.plist의 PLYTCoffee에 설정한다. 설치 파일을 가진 사람은 이 값을 볼 수 있다. 계좌가 없는 일반 빌드는 웹앱으로 안내한다. 복사 버튼은 송금을 실행하지 않는다.
- 무료 개인 개발용 프로비저닝은 발급일로부터 7일 후에 만료된다. [Sideloadly 자동 갱신](https://sideloadly.io/faq.html)은 자동 갱신 등록과 PC의 USB 또는 Wi-Fi 연결이 필요하다. 웹 버전은 Safari에서 [PLYT](https://plyt-cloud-06.vercel.app/v1)를 열고 공유 → 홈 화면에 추가를 선택한다.

온라인 Android 시험판은 앱 이름이 PLYT Online이고 패키지가 com.plyt.mobile.cloud.internet이다. 구형 PLYT Cloud는 개발용이다. 후원 계좌는 android/local.properties의 plyt.account에서 APK에 포함되며 설치한 사람이 볼 수 있다. 로그인 화면과 상단 커피 후원, 내 정보의 설정에서 후원 창을 연다. 계좌번호 복사와 설치된 은행 앱 선택까지만 지원한다. 자동 이체나 입금 확인은 없다.

웹에서 클립 녹화를 누르면 지금부터 최대 15초를 녹화한다. 다운로드하거나 비공개로 저장할 수 있다. 파일당 4MB, 사용자당 5개를 기준으로 업로드를 제한한다. 웹의 내 클립에서 관리한다. Android의 내 정보와 iOS 클립 화면에서 같은 계정의 녹화본 목록을 조회한다. 기기별 재생 코덱 지원이 다를 수 있다. 공개 숏츠 및 기존 서버 편집본과 분리된 보관함이다.

## 운영 설정

- [Supabase URL 설정](https://supabase.com/dashboard/project/tlztstoqrouyffmikjgq/auth/url-configuration)의 기본 Site URL은 `https://plyt-cloud-06.vercel.app/v1`이다. 이 웹 주소와 PLYT Online 전용 `com.plyt.mobile.cloud.internet://oauth/**`, 구버전 호환용 `plyt-cloud://oauth/**`, 개발용 `http://localhost:3000`을 복귀 주소로 등록했다.
- Android는 PLYT Online 0.4.2 이상을 사용한다. Google이나 카카오로 로그인할 때 브라우저에서 앱 열기 확인을 요청하면 PLYT Online을 연다. 개발용 PLYT Cloud를 함께 설치할 수 있다. 5분 안에 인증을 끝내지 못하면 로그인 화면에서 다시 시작한다.
- iOS의 Google 복귀 주소 허용 패턴은 `com.plyt.mobile.cloud.ios://oauth/google*`이다. 로그인 시작 요청은 `client`에 `ios-online`을 전달한다. 앱은 콜백 경로, 5분 만료 시간과 요청별 state를 확인한다. 인증에 필요한 임시 쿠키와 세션 갱신 정보는 각각 Keychain을 사용한다.
- Google과 카카오에 등록할 Supabase 콜백은 `https://tlztstoqrouyffmikjgq.supabase.co/auth/v1/callback`이다. Google 클라이언트 ID는 웹을 먼저 두고 Android를 쉼표로 구분한다. 웹 클라이언트의 시크릿은 [Supabase 로그인 제공자 설정](https://supabase.com/dashboard/project/tlztstoqrouyffmikjgq/auth/providers)에서만 관리한다.
- 서버 배포 전 frontend에서 `node release/prepare.mjs` 실행 후 `node release/test-oauth.mjs`를 실행한다. 로컬 테스트 서버와 실제 Supabase SDK를 사용해 로그인 시작부터 PKCE 코드 교환, 세션 발급과 프로필 조회까지 검증한다. 실제 사용자 계정이 필요 없다.
- 백엔드는 Vercel의 plyt-cloud-06 프로젝트에 배포했다. 서버에는 SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SERVICE_ROLE_KEY 환경 변수가 필요하다. 마지막 값은 서버 전용이다. 웹 브라우저는 Supabase에 직접 인증하고 공개 RPC에 접근한다. 모바일은 /api/v1 및 /api/ws를 사용한다. 개인 후원 계좌는 웹 빌드에서 제외한다.
- 이 프로젝트는 단기 소규모 테스트용이다. 상업 서비스로 사용하기 전에 호스팅 플랜 조건을 확인한다. 미디어는 STUN을 사용한 WebRTC 직접 연결이며 상대방에게 네트워크 주소가 보일 수 있다. 친구끼리만 테스트한다. TURN과 SFU가 없어 일부 이동통신망 및 기업망에서 실패할 수 있다. 방송당 기존 DB의 시청자 제한은 4명이다. WSS는 270초마다 재연결하므로 순간 중단이 발생할 수 있다. 장시간 안정성 및 부하를 별도로 검증해야 한다.
- 서버 FFmpeg/HLS, 자동 되감기, Windows 원본 창 오버레이는 기존 로컬 모드에 남아 있다. 온라인 환경에서 웹 방송 음성 및 마이크는 기기 권한을 따른다. 시청자의 말하기는 방송자에게 보내는 기능이다. iOS 방송 확장은 화면 영상만 보내며 게임 내부 오디오와 마이크를 전송하지 않는다.

## 다시 빌드하기

1. Windows에서 Node 24와 Android SDK 37을 사용한다. frontend에서 npm.cmd ci 실행 후 .env.example을 참고해 로컬 설정을 준비한다. 기존 DB의 SQL은 다시 실행하지 않는다.
2. frontend에서 npm.cmd test를 실행한다. PowerShell에서 $env:VITE_DIRECT='1' 및 $env:VITE_TOSS_ACCOUNT=' ' 설정 후 npm.cmd run build, node release/prepare.mjs 순으로 실행한다. .publish의 프로젝트 연결을 확인하고 해당 폴더에서만 Vercel CLI로 배포한다. 테스트는 node --env-file=.env.local release/test.mjs 로 실행한다. 임시 테스트 계정을 만들고 정리하는 통합 테스트다.
3. Android Studio에서 android를 열고 internet 변형을 선택한다. 명령줄은 .\gradlew.bat :app:assembleInternet 을 사용한다. 개발 키로 서명된 직접 설치용이며 Play 스토어 배포용 서명 키가 아니다. QA 기기 테스트는 -PonlineTest :app:installInternetQA :app:installInternetQAAndroidTest 로 별도 설치한다.
4. iOS 저장소에서 XcodeGen으로 xcodegen generate 후 PLYT.xcodeproj를 연다. GitHub Actions는 수동 실행 방식이다. PLYT-Simulator.zip은 시뮬레이터용이다. Tests/simulator.sh는 별도 테스트 앱인 Redirector에서 모의 로그인 결과를 전송한다. iPhone에서는 백그라운드 복귀를, iPad에서는 종료 상태에서 링크로 다시 열리는지 확인한다. 두 기기 모두 잘못된 링크 거부와 재실행 시 Keychain 세션 복원을 검사한다. 실제 Google 계정 인증과 시스템 인증 창에서의 복귀는 실기기에서 따로 확인한다.
5. 두 실기기용 IPA는 모두 설치 전에 서명해야 한다. PLYT-Login-Unsigned.ipa는 개인 서명용으로 화면 방송 확장을 제외했다. 방송 확장이 포함된 PLYT-Unsigned.ipa에는 Apple 개발 팀의 서명, App Group group.com.plyt.mobile.cloud 및 두 타깃의 프로비저닝이 필요하다. TestFlight에는 업로드하지 않았다.

개발용으로 서명한 앱을 실행하려면 기기의 설정 → 개인정보 보호 및 보안 → 보안 → 개발자 모드에서 기기 보안이 낮아진다는 경고를 읽고 계속할지 결정한다. 계속하려면 재시동 후 잠금을 해제하고 켜기를 선택해 기기 암호로 확인한다. 항목이 보이지 않으면 개발용으로 서명한 앱을 설치한 뒤 설정을 다시 확인한다. [Apple 개발자 모드 안내](https://developer.apple.com/documentation/xcode/enabling-developer-mode-on-a-device) · [개발자 모드 메뉴가 표시되는 조건](https://developer.apple.com/videos/play/wwdc2022/110344/)

개인 서명한 PLYT를 열 때 개발자를 신뢰할 수 없다는 알림이 뜨면 인터넷에 연결한 상태에서 설정 → 일반 → VPN 및 기기 관리 → 개발자 앱을 확인한다. 서명할 때 사용한 본인의 Apple 계정과 앱 목록의 PLYT가 모두 일치할 때만 해당 개발자를 신뢰한다. 이 설정은 같은 개발자가 서명한 다른 앱에도 영향을 줄 수 있다. 모르는 조직이나 계정이 표시되면 진행하지 않는다. [Sideloadly의 기기 신뢰 안내](https://sideloadly.io/faq.html)


## 공식 봇

친구 탭에서 PLYT 공식 BOT을 선택하면 안내 DM이 열린다. 대화방 연습, 모의 라이브와 10초 샘플 클립은 기기 안에서 실행된다. 기존 회원과 신규 회원 모두 이용할 수 있다. 봇은 회원 수, 친구 수, 초대 대상, 인기 순위에 포함되지 않는다. 숨김 설정은 기기별로 계정에 귀속되며 친구 탭에서 되돌릴 수 있다. DB 작업은 필요 없다.

## Vercel Git 배포

새 프로젝트를 가져올 때 Vercel이 `Services`를 자동으로 선택하면 Application Preset을 `Other`로 변경한다. 저장소 루트의 `vercel.json`이 빌드 명령과 출력 경로를 지정한다.

기존 운영 프로젝트 `plyt-cloud-06`에서 Git 저장소를 `GAHYEON06/PLYT`, Production Branch를 `main`, Root Directory를 저장소 루트로 설정한다. Node 24를 사용한다. 운영 환경에 `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`가 필요하다. 서버 키를 VITE_ 변수에 넣지 않는다. 세 값 중 하나라도 없으면 배포 빌드가 중단된다.

루트에서 `npm ci`와 `npm run build`를 실행하면 웹과 API가 함께 준비된다. `vercel.json`과 `apps/cloud/frontend/release/vercel.json`의 공통 설정을 동기화한다. 배포 후 /online 응답과 /v1 로그인, 친구 → 공식 봇 → 샘플 클립을 확인한다. 모바일 앱은 별도로 빌드한다.

## 라이브 편집과 네트워크 설정

웹 직접 연결 모드에서 송출 또는 시청 중인 스트림의 최근 120초를 브라우저 메모리에 보관한다. 시청 시작 전 영상은 포함되지 않는다. 스트림 전환과 재접속으로 영상 트랙이 교체되면 새로 기록한다. WebM MediaSource와 MediaRecorder를 지원해야 하며, 구간 파일 생성에는 video.captureStream이 필요하다. 편집기를 열면 선택 범위가 고정되고 오른쪽 아래에 현재 라이브가 표시된다. 3분 안에 편집을 마친다. 1~120초를 선택하고 제목을 입력하면 재생 시간만큼 다시 녹화한다. 하단의 기존 클립 녹화 버튼은 즉시 녹화하는 15초 기능이다.

### 운영 반영

1. Supabase에서 기존 room_files.sql 적용 이후 [live_studio.sql](supabase/live_studio.sql)을 실행한다. 운영 데이터에는 test_studio.sql을 실행하지 않는다. 새 함수는 service_role만 호출할 수 있다. 앱에서 보낸 사용자 ID나 저장소 경로를 사용하지 않는다.
2. 공개 또는 비공개 저장은 생성된 파일이 4MB 이하여야 하며 계정당 편집 클립은 최대 30개다. 초과 시 다운로드할 수 있다. 게시된 영상은 기존 클립 재생·공유·삭제 권한을 따른다. 방송 중 또는 종료 후 5분 안에 저장해야 한다. 공개는 확인을 거쳐 커뮤니티와 숏츠에 반영된다. 기존 비공개 녹화 5개 제한은 별도다.
3. Vercel 서버의 PLYT_CREATOR_LINKS에 운영자가 확인한 방송인 UUID와 HTTPS 후원 페이지 URL의 JSON 매핑을 설정한다. 예시로 {"방송인 UUID":"https://example.org/creator"} 형식을 쓴다. 삭제 시 승인이 해제된다. 외부 후원 페이지에서 결제하며 자체 결제·정산 처리는 없다.
4. TURN REST 방식의 중계 서버가 있을 때 PLYT_TURN_URLS에 쉼표로 구분한 주소를 지정하고 PLYT_TURN_SECRET에 서버 공유 비밀을 설정한다. 두 값 모두 서버 전용이다. 예시 주소는 turn:relay.example.org:3478?transport=udp,turns:relay.example.org:5349이다. 권한을 확인한 WebSocket의 ready 메시지에서 웹·Android·iOS에 한 시간짜리 자격 증명을 전달한다. 미설정 시 STUN만 사용한다. SFU나 시청 인원 제한은 변경하지 않는다.
5. Git 배포의 Node 게이트웨이가 /cloud/114(편집 파일), 115(방송 클립과 후원 링크), 116(진행 중인 게임 집계), 118(공개 클립 순위)을 처리한다. DB 함수를 적용하기 전에는 공개·비공개 저장과 방송별 목록이 동작하지 않는다. 홈은 기존 친구 게임과 인기 피드로 돌아간다. 독립 실행용 Python 게이트웨이는 이 확장의 대상에 포함되지 않는다.

### 검증

- frontend 폴더에서 npm test, npm run build, node release/prepare.mjs, node release/check-studio.mjs를 순서대로 실행한다. 마지막 검사는 임시 키와 모의 저장소만 사용한다.
- Chrome에서 npm run test:e2e -- studio.spec.ts multistream.spec.ts를 실행한다. PLYT_SOAK=1 환경 변수를 지정하면 120초 버퍼가 교체되는지, 3개 스트림이 270초 동안 프레임을 보내고 연결 하나가 끊겨도 복구되는지 검사한다. 영상은 테스트 캔버스에서 생성하고 시그널링은 로컬에서 대체한다.
- 별도 테스트 DB에 기본 스키마와 위 마이그레이션을 적용한 뒤 [test_studio.sql](supabase/test_studio.sql)을 실행한다. 빈 DB에서 일회용 계정으로 실행하며 마지막에 롤백한다.
