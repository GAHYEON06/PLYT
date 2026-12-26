# PLYT API v1.3

## 개정 요약


와이어프레임 기반 구현 계약 개정안 · HTTP 89개 · 실시간 메시지 30개 · 기능 41개 · 화면 전환 57개와 공통 항목 8개

[피그마 원본](https://www.figma.com/design/7E7bkMh0LtwVJaVkSPp8em/?node-id=0-1) · [기획 원본](https://app.notion.com/p/42af1c90640a800c932be3a3d8c781d0)

서버 적용 전 검토본이다. 경로는 /api/v1과 /ws/v1을 유지한다. 기능 ID는 기존 41개를 사용하며 신규 경로는 082~089이다. 이전 문서의 화면 설명과 충돌할 때는 이 문서의 v1.3 변경 규칙을 적용한다. 각 예시는 독립적인 형식 예시다.

## 핵심 변경과 호환성

- 로그인 화면 1~9. 닉네임 가용 여부는 082에서 표시하고 최종 시작 시 001에서 유일성을 다시 보장한다. 소셜 최초 설정은 004 이후 이름·사진 설정에 080을 쓴다. 이메일 가입 폼의 비밀번호 확인은 클라이언트가 검사한다.
- 홈 10~21. 008의 친구 방송·최근 방·새 클립을 먼저 표시한다. 066은 커뮤니티 전용 진입점이다. 검색 084는 유형별로 호출한다. 초대는 083 조회 후 025로 소비하며 방장만 085를 읽는다.
- 방 22~26. 방과 conversationId는 방송이 끝나도 유지한다. 송출 중 탈퇴는 087 후 018 순이다. 방 삭제 전 모든 송출 종료가 필요하다.
- 시청 27~34. 각 스트림의 녹화 시간축은 독립적이다. 052와 053은 같은 streamId를 사용하고 editId로 원본을 고정한다. 054~057에는 다른 원본을 덮어쓸 수 없다. 무료 120초 유지, 300초 확장은 후속이다.
- 송출 35~40. 캡처 허용 뒤 034로 첫 세션을 만든다. 승인된 미션의 결과 045는 대상 스트리머만 판정한다. 제안자 전용이던 구버전 클라이언트는 반드시 수정한다. 수락 버튼은 044로 유지한다.
- 다중 송출 41~47. 방당 활성 세션 하나, 사용자당 해당 세션에서 활성 스트림 하나다. 첫 송출자도 streams에서 본인 userId를 찾아 037을 호출한다. 다른 멤버는 086 → 036 → 037로 추가 송출하고 다른 사람의 영상은 038을 별도로 호출한다. 각 연결은 독립된 connectionId를 갖는다. 모아 보기·크게 보기와 주 음원 선택은 화면 상태다.
- 클립 48~51. 생성 직후 비공개다. 소유자가 공개 전환에 동의한 뒤 059 → 062 순으로 공유한다. 링크 전용 공개와 타인의 링크 발급은 미확정이며 이번 계약에서 허용하지 않는다.
- 친구 52~55. 새 가입자의 초대자 팔로우는 단방향이고 친구 및 DM은 맞팔 기준이다. 075의 streamId로 친구 영상을 선택한다. 방 비멤버에게 시청 권한을 부여하지 않는다.
- 프로필 56~57. 049 전체 교체를 보존하고 088은 지정한 슬롯만 변경한다. 이미지 변경과 초기화는 동시에 요청할 수 없다.

### 세션과 이벤트 규칙

1. 세션은 준비 중인 스트림만 있으면 preparing, 하나라도 송출 중이면 live, 송출 중인 영상 없이 재연결 대기 스트림이 있으면 reconnecting이다. 마지막 스트림 제거는 세션 종료와 방 참조 제거를 한 번에 처리한다. 041은 마지막 단독 송출 전용이다.
2. Live.publisher, title, gameName, drawingEnabled, thumbnailUrl은 가장 먼저 등록된 활성 스트림의 대표 표시값이다. 동률은 streamId 순이다. 종료 후 마지막 값은 표시용으로만 유지한다. 권한은 인증 사용자와 개별 Stream.publisher로 판정한다. 송출자 한 명의 재연결 실패로 다른 사람의 녹화를 지우지 않는다.
3. stream.joined는 등록, stream.updated는 상태·정보 변경, stream.left는 제거 시 conversation 채널로 전송한다. 변경마다 세션 revision을 1 증가시키고 live.changed 스냅샷과 같은 값을 쓴다. 구독 후 035로 초기화한다. 이전·동일 버전은 중복 처리하지 않고 번호가 건너뛰면 035를 다시 읽는다. 시청자 수 증감은 live.viewers로 별도 처리한다.
4. HTTP 대상 생략은 활성 스트림이 하나일 때만 허용한다. WebSocket 그림 명령에는 streamId가 필수다. 대상이 다른 방이거나 해당 세션에 속하지 않으면 404, 권한 부족은 403으로 처리한다. 강퇴·탈퇴 시 모든 구독·미디어 접근권을 회수한다.
5. 미션·그림·후원은 지정 스트림에 귀속한다. 그림 좌표는 영상 콘텐츠 영역 기준이다. 미션 제안자 이미지 설정과 결과 판정 권한은 별개다. 기본 성공 효과는 호환 키 stone을 유지하고 왕관 표시로 매핑할지 디자인 합의가 필요하다. 실패 ink와 사용자 이미지 custom을 구분한다.
6. 화면에서 확인되지 않은 정책은 개발 기본안이다. 최대 송출 인원은 3명으로 고정하지 않는다. 세션별 동시 관전은 기존 4인 제한을 사용자 단위로 적용하는 안이다. 한 계정의 복수 구독은 한 명이다. 과금, 링크 전용 공개, 비친구 DM, 미션 중 방해는 이번 변경에서 제외한다.

### 적용 순서

1. 기존 데이터를 세션별 스트림 한 건으로 이관하고 기존 클립 식별자는 보존한다. 세션·사용자 조합의 활성 스트림 유일성과 마지막 종료 트랜잭션을 검증한다.
2. 서버 스키마·권한·WebRTC·녹화 경로와 이벤트를 먼저 준비한다. 기존 코드의 81개 고정 라우트 생성기와 단일 publisher 가정을 함께 교체한다.
3. 새 클라이언트가 필수 필드와 신규 이벤트를 처리한 뒤 다중 송출을 활성화한다. 구버전의 엄격한 응답 검증, 그림 요청, 045 권한 변경은 자동 호환되지 않는다. 혼용 기간에는 기능 플래그 또는 별도 배포 환경으로 격리한다.
4. 롤백 시 신규 송출 등록을 먼저 차단하고 복수 스트림을 정리한 후 단일 모드로 복귀한다. 기존 방송 데이터와 클립은 삭제하지 않는다.



## 변경 목록

직접 변경한 경로 기준이다. 유지로 표시된 경로도 Live·Stream·Connection·Mission·Friend·Window·Edit·Clip 등 참조 모델이 변경될 수 있다.

번호 | 구분 | 기능 | 적용 규칙
---|---|---|---
HTTP-001 | 변경 | 회원가입 | 공개 · 이메일·닉네임 중복 검사 후 가입과 로그인 처리 프로필 입력 완료 시 제출. 082는 예약이 아니므로 저장 시 이름 유일성 재검사.
HTTP-008 | 변경 | 홈요약 | 회원 · 각 목록 최대 5개. recentRooms는 대화 바로가기, followingClips는 공개 클립 미리보기, unreadCount는 알림 수. liveFriends가 비면 숨김. 방송 시작은 그룹 방에서만 노출 홈의 기본 화면은 친구 라이브·최근 방·새 클립. 066은 커뮤니티 탭. 최근 대화방에 lastMessage와 unreadCount 포함.
HTTP-009 | 변경 | 친구방송 | 회원 · 맞팔이며 본인이 가입한 방의 진행 중 방송만, 최신 시작순 친구가 송출 중인 세션을 liveId로 중복 제거하고 streams에서 해당 친구를 찾는다.
HTTP-011 | 변경 | 팔로잉클립 | 회원 · 홈 새 클립. 팔로우한 계정의 공개 클립만 최신순. 빈 목록은 공개 피드로 안내
HTTP-018 | 변경 | 대화방탈퇴 | 멤버 · 일반 멤버는 즉시 탈퇴. 송출 중인 본인은 먼저 방송 종료. 방장은 후임 지정과 탈퇴를 원자적으로 처리. 마지막 멤버면 삭제 대기 본인 스트림은 먼저 087로 종료. 탈퇴자의 모든 구독 해제.
HTTP-019 | 변경 | 대화방삭제 | 방장 · 삭제 확인 후 목록·대화·초대 접근 차단. 반복 요청으로 기한 연장 금지 활성 송출이 있으면 삭제 거절. 종료 후 권한과 초대 회수. 세션 상태 검사와 변경은 동일 트랜잭션에서 수행.
HTTP-024 | 변경 | 앱내초대 | 방장 · 수신자에게만 알림. 대기 중인 중복 초대는 기존 초대 반환 같은 방·수신자에 유효한 대기 초대가 있으면 기존 초대 반환.
HTTP-025 | 변경 | 링크입장 | 회원 · 로그인 후 복귀. 유효한 초대로 기존 멤버가 접근하면 바로 방 반환 083 조회와 별개로 수락 시 재검사 후 원자적으로 소비.
HTTP-031 | 변경 | 메시지기록 | 대화멤버 · 최초 최신 묶음, cursor로 과거 조회. 복구 시 afterSeq 초과분을 오름차순으로 조회 search 지정 시 메시지와 파일명 검색. author는 보낸 사람, files=1은 첨부 및 링크 필터. fileId 지정 시 대화 참여 권한을 재검사하고 해당 대화의 파일만 Base64 content로 반환.
HTTP-032 | 변경 | 메시지전송 | 대화멤버 · WS 연결 실패 시 같은 clientEventId 사용. 저장 후 WS로 배포 multipart/form-data로 파일 1개와 clientEventId 전송 가능. 최대 2,000,000바이트. file 메시지의 text는 파일명, size는 바이트 단위. PNG, JPEG, WebP, MP4, WebM, PDF, TXT, CSV, DOCX, PPTX, XLSX 허용.
HTTP-034 | 변경 | 라이브생성 | 멤버 · 캡처 동의 후 방의 첫 세션과 본인 스트림 생성. 중복 생성은 409 LIVE_EXISTS. 035 조회 후 086 사용. 미입력 시 방 이름과 기타 사용. 최초 미디어 전 알림 금지.
HTTP-035 | 변경 | 라이브상태 | 멤버 · 활성 스트림 전체와 revision 반환. 종료 후 streams는 빈 배열. publisher는 대표 표시용이며 권한 근거로 쓰지 않는다.
HTTP-037 | 변경 | 화면송출 | 해당 스트림 송출자 · 자신의 영상 하나와 선택적 소리 전송. 첫 수신 시 해당 스트림의 녹화 시작. streamId 생략은 단일 스트림에서만 허용. 복수 대상은 409 STREAM_REQUIRED.
HTTP-038 | 변경 | 시청입장 | 멤버 · 다른 사람의 스트림 구독. 송출 중에도 가능. 자기 영상은 로컬 미리보기 사용. 실연결 후 사용자별 집계. streamId 생략은 단일 스트림에서만 허용. 복수 대상은 409 STREAM_REQUIRED.
HTTP-039 | 변경 | 시청자목록 | 참여자 · 계정 기준 중복 제외, 연결 종료 후 명단 갱신 여러 스트림을 보더라도 userId 기준 한 번만 집계.
HTTP-040 | 변경 | 미디어연결해제 | 연결본인 · 시청 중단 또는 재협상 전 정리. 그룹 멤버십은 유지 connectionId 하나만 해제. 송출 연결의 유예 만료는 해당 스트림에만 적용.
HTTP-041 | 변경 | 방송종료 | 단독 송출자 · 남은 스트림이 본인 것 하나일 때 종료. 복수이면 409 USE_STREAM_END. 반복 호출은 기존 종료 시각. 개별 종료는 087. 세션 상태 검사와 변경은 동일 트랜잭션에서 수행.
HTTP-042 | 변경 | 미션목록 | 참여자 · 재접속 시 활성 미션 복원 응답 Mission.streamId로 대상 구분.
HTTP-043 | 변경 | 미션제안 | 시청자 · 전송 실패 시 동일 멱등 키로 재시도. 승인된 이미지 또는 기본 효과 사용 streamId 생략은 단일 스트림에서만 허용. 복수 대상은 409 STREAM_REQUIRED. 대상 스트림의 상태와 참여 권한을 요청 시 재검증.
HTTP-044 | 변경 | 수락거절 | 송출자 · pending에서만 처리. 수락하면 accepted, 거절하면 rejected 지정된 스트림 소유자만 가능.
HTTP-045 | 변경 | 미션판정 | 대상 스트림 송출자 · accepted 상태와 version 일치 필수. 판정·채팅·effect.play를 한 번 처리. 미션 제안자에게 판정 권한 없음.
HTTP-046 | 변경 | 가상후원 | 시청자 · 기본 이미지 지원. 결제·잔액 변경 없음. 화면과 채팅에 표시 streamId 생략은 단일 스트림에서만 허용. 복수 대상은 409 STREAM_REQUIRED. 대상 스트림의 상태와 참여 권한을 요청 시 재검증.
HTTP-049 | 변경 | 기본효과설정 | 회원 · 용도·소유자 검사. 전체 교체, 생략한 슬롯은 기본값 개별 변경에는 088 사용.
HTTP-051 | 변경 | 그리기허용 | 송출자 · 차단 시 모든 획 제거 및 새 입력 거부 streamId 생략은 단일 스트림에서만 허용. 복수 대상은 409 STREAM_REQUIRED. 대상 스트림의 상태와 참여 권한을 요청 시 재검증.
HTTP-052 | 변경 | 되감기조회 | 참여자 · 현재 끝점 기준 과거 거리. 생략 시 유효 범위 조회. 미니 화면은 기존 WebRTC 유지 streamId 생략은 단일 스트림에서만 허용. 복수 대상은 409 STREAM_REQUIRED.
HTTP-053 | 변경 | 편집구간고정 | 참여자 · 고정 HLS 미리보기. 반환한 만료 시각 또는 라이브 종료 중 이른 시점까지 유효 streamId 생략은 단일 스트림에서만 허용. 복수 대상은 409 STREAM_REQUIRED. 대상 스트림의 상태와 참여 권한을 요청 시 재검증.
HTTP-055 | 변경 | 클립생성 | 편집자 · 작업 접수 시 원본 구간 확보. 기본 비공개. 준비 완료 후 공개 또는 방 공유 editId로 원본 스트림 고정. 다른 스트림과 혼합 불가.
HTTP-058 | 변경 | 개인보관함 | 회원 · 비공개 포함 본인 소유만 최신순
HTTP-059 | 변경 | 클립수정 | 소유자 · 비공개 변경 시 피드, 외부 공유 링크 및 기존 재생 권한 철회
HTTP-064 | 변경 | 외부뷰어 | 공개 · 만료·삭제·철회·비공개를 동일하게 처리. 비회원은 읽기 전용
HTTP-066 | 변경 | 공개피드 | 회원 · 커뮤니티 탭. 팔로우 관계 없이 공개 클립 조회. 기본 최신순. 인기순은 좋아요 수, 생성시각, clipId 내림차순. 비공개·차단 제외
HTTP-067 | 변경 | 클립뷰어 | 회원 · 공개 또는 소유자. 방 공유는 해당 roomId의 현 멤버 여부 확인
HTTP-075 | 변경 | 친구목록 | 회원 · 맞팔로우만. 접근할 수 없는 방의 라이브 정보는 생략 live가 있으면 친구 본인의 streamId를 함께 반환.
HTTP-079 | 변경 | 프로필클립 | 회원 · 공개 클립만 최신순
HTTP-080 | 변경 | 프로필수정 | 회원 · 이름 중복과 이미지 소유권 검사. 이미지 교체와 삭제 동시 지정 금지 닉네임 변경 전 082 사용 가능.
HTTP-082 | 신규 | 닉네임 사용 가능 여부 | 공개 · 공백 제거·NFC·2~20자. 사용 중이면 200 available=false. 토큰이 있으면 본인 이름 제외. 계정 정보 미반환, 요청 제한 적용.
HTTP-083 | 신규 | 초대 미리보기 | 회원 · 로그인 후 링크를 소비하지 않고 최소 정보만 조회. 025에서 수락. 멤버와 대화 내역은 제외.
HTTP-084 | 신규 | 친구·클립 검색 | 회원 · type별 개별 요청. friends는 맞팔 닉네임, clips는 공개 클립 제목. NFC 정규화 후 대소문자 무시 부분 일치. 차단 제외 후 최신순, 동률은 ID순. 친구는 이름·ID순. 검색어와 유형 변경 시 커서 폐기.
HTTP-085 | 신규 | 보낸 초대 조회 | 방장 · 만료 전 pending 직접 초대만 최신순 조회. recipientId 기준 보냄 표시. 원본 토큰·링크 미반환.
HTTP-086 | 신규 | 추가 송출 등록 | 멤버 · 진행 중인 세션에 사용자당 하나. preparing 반환 후 036·037 호출. 제목 생략 시 방 이름, 게임명 생략 시 기타. 60초 내 미송출 시 개별 종료. 세션 상태 검사와 변경은 동일 트랜잭션에서 수행.
HTTP-087 | 신규 | 내 송출 종료 | 해당 송출자 · 본인 스트림만 제거. 다른 송출·수신 유지. 마지막이면 세션 종료. 같은 키 재시도는 최초 응답 재사용. 세션 상태 검사와 변경은 동일 트랜잭션에서 수행.
HTTP-088 | 신규 | 효과 개별 변경 | 회원 · cheer·win·lose 중 한 슬롯만 변경. 승인된 본인 이미지의 용도가 일치해야 함. reset=true로 기본값 복원. 나머지 두 슬롯 유지.
HTTP-089 | 신규 | 계정 신고 접수 | 회원 · 본인 외의 계정을 신고. 동일 대상 재접수 시 본인의 직전 신고를 갱신한다. 신고 사유나 상세 내용은 공개되지 않는다.



## 공통 규칙

## 공통 인증과 실패 처리

- 일반 가입은 이메일, 닉네임, 비밀번호를 받는다. 이메일 앞뒤 공백 제거와 소문자 정규화, 닉네임 NFC 정규화 후 중복 확인을 한다. 비밀번호는 원문 그대로 검증한다. 길이는 Unicode 코드 포인트 기준이며 기존 시험판의 UTF-8 바이트 규칙과 다르다.
- 액세스 토큰은 Bearer 15분, 회전형 리프레시 쿠키는 7일. HttpOnly, Secure, SameSite=Lax, Path=/api/v1/auth. 쿠키 요청은 Origin 검사와 CSRF 방어를 적용한다. 401이면 갱신 한 번 후 원래 요청 재시도, 갱신 실패 시 로그인으로 복귀한다. 로그아웃 시 해당 세션의 티켓과 연결을 폐기한다.
- 카카오·구글은 start로 받은 authorizationUrl로 이동한다. 제공자 콜백은 프론트의 /auth/callback/{provider}로 등록하고 code와 state를 exchange로 보낸다. state는 브라우저에 귀속하고 한 번만 사용한다. 기존 계정과 이메일만 같은 경우 LINK_REQUIRED로 기존 로그인 경로를 안내하고 임의의 계정 병합은 금지한다.
- 성공 본문은 ok=true, requestId, data. 목록은 data.items와 nextCursor를 사용한다. 빈 목록은 []와 null이다. 기본 20건, 최대 50건이며 정렬 동률은 ID로 구분한다. 다음 조회는 같은 사용자·필터에서만 불투명 cursor를 재사용한다. PATCH는 바꿀 필드만 보내며 빈 객체는 거부한다.
- Idempotency-Key가 명시된 요청에는 UUID를 보낸다. 사용자·메서드·경로·키별 24시간 보관한다. 같은 본문은 같은 결과, 다른 본문은 409 KEY_REUSED. 429는 Retry-After 이후 재시도한다. 연결이 끊겼을 때 결괏값이 불명확한 쓰기는 같은 키로만 재시도한다.
- GET과 DELETE에는 본문이 없다. JSON이 아닌 업로드는 multipart/form-data다. 서버는 경로별 권한과 소유권을 매번 확인하고 사용자 ID를 요청 본문에서 신뢰하지 않는다. 로그에는 토큰·SDP·비밀번호·초대 원문을 기록하지 않는다.

~~~json
{"ok":false,"requestId":"00000000-0000-4000-8000-000000000001","error":{"code":"NAME_TAKEN","message":"이미 사용 중인 닉네임입니다.","field":"name"}}
~~~

HTTP | 화면 처리
---|---
400 / 409 | error.field가 있으면 입력창 아래 표시. 상태 충돌이면 현재 리소스 재조회
401 / 403 | 세션 만료와 권한 부족 구분. 강퇴 시 캐시·영상·구독 정리
404 / 410 | 비공개·삭제는 존재 여부 숨김. 만료된 초대·편집은 새로 시작
413 / 415 / 416 | 크기·형식·영상 범위 확인. 서버의 현재 범위로 재선택
429 / 500 / 502 / 503 | 재시도 대기 안내, requestId로 문의. 무한 자동 재시도 금지

## 방과 권한

역할 | 허용 범위 | 거부 조건
---|---|---
비회원 | 로그인·가입, 유효한 외부 공유 링크 재생 | 댓글·좋아요는 로그인 후 복귀
멤버 | 방 채팅·이력, 라이브 시작·시청 | 비회원 방의 라이브와 썸네일은 홈과 친구 상태에서 제외
방장 | 방 설정, 초대·철회, 강퇴·양도, 삭제 | 다른 사람의 클립·댓글 삭제 권한 없음
송출자 | 본인 방송 종료, 미션 수락·거절, 그림 차단·전체 삭제 | 방장과 별개 역할. 스트림당 1명
시청자 | 연결된 방송의 미션·가상 후원·그리기·편집 | 종료·강퇴·정지 시 실시간 권한 회수
친구 | 맞팔로우 관계에서 DM 생성과 전송 | 차단 또는 맞팔 해제 시 새 DM 전송 불가
소유자 | 자기 프로필·이미지·클립·댓글·편집 작업 관리 | 타인의 리소스 ID만으로 접근 불가

방 이름은 필수다. 앱 내 초대는 수신자만 수락하고 초대 링크는 1회·10분 유효하다. 공유 시 fragment로 전달하고 교환 후 주소에서 제거한다. 가입 처리와 정원 확인, 초대 사용 처리를 한 트랜잭션에서 수행한다. 기존 멤버의 중복 수락은 멤버십을 추가하지 않는다.

연결 해제, 방송 종료, 방 탈퇴, 방 삭제는 각각 다른 작업이다. 송출자는 방송 종료 후 탈퇴한다. 방장이 탈퇴하면 후임 지정을 동시에 처리하고 마지막 멤버가 나가면 삭제 대기로 전환한다. 삭제 시점부터 168시간 동안 복구를 허용하고 서버 시각이 restoreUntil 이상이면 복구를 거절한다. 대기 중 방 조회와 방 공유 권한은 차단한다. 기한 후 대화 내역·방 데이터를 파기한다. 독립적인 개인 클립은 보관하고 방 공유 연결만 제거한다. 백업 복원 시 삭제 기록을 재적용해 파기된 방의 일반 접근을 차단한다.

## 방송·영상·클립

- preparing → live → reconnecting → live 또는 ended. 동일 방의 활성 방송은 하나다. 송출 권한 취소 시 해당 준비 스트림을 087로 정리한다. 연결 실패는 기존 connectionId를 정리하고 ICE 재조회와 새 offer로 재협상한다. 재연결 유예 30초 후 해당 스트림만 종료한다. 수신자 재접속은 새 방송을 만들지 않는다.
- 화면 공유는 클라이언트 권한으로 시작한다. 영상 트랙 하나와 선택적 오디오 트랙으로 ICE 수집을 완료한 offer SDP를 전송하고 응답 type과 sdp로 원격 설명을 설정한다. 연결 품질 저하 시 클라이언트가 해상도·비트레이트를 조정한다. 영상 데이터는 채팅 WebSocket에 보내지 않는다.
- 무료 기본 120000ms. 방송 시작 직후에는 누적된 분량까지만 허용한다. offsetMs는 실시간 끝점으로부터의 거리다. HLS 주소는 단기 서명으로 보호한다. 구간은 개별 스트림 시작 기준 정수 ms의 반열린 구간이다. gaps와 겹치면 재선택한다.
- 편집 기준은 max(earliestMs, anchorMs − windowMs) ≤ startMs < endMs ≤ anchorMs. 예를 들어 originMs=60000이고 플레이어에서 85~105초를 선택하면 startMs=145000, endMs=165000이다. 클립 미리보기는 고정 HLS를 사용한다.
- 되감기 중 메인은 과거 영상, PiP는 음소거 라이브다. PiP 미지원 시 앱 내부 미니 플레이어로 대체한다. 복귀 시 과거 재생과 임시 편집을 정리한다. 방송 종료 시 미저장 버퍼와 미제출 편집은 폐기하되 접수된 작업에 필요한 구간은 완료까지 보호한다.
- queued → encoding → ready 또는 failed. WebSocket clip.job을 우선 사용하고 누락 시 상태 조회로 복원한다. 같은 요청 재전송과 실패 작업 재시도는 구분한다. 저장한 클립은 비공개가 기본이다. 방 공유는 원본 방 멤버에게만 허용하고 외부 링크는 공개된 클립만 허용한다. 비공개 전환 시 기존 공유를 철회한다.
- 피드·홈·공유에서 같은 전체 화면 뷰어를 연다. 조회 시점마다 권한과 만료를 확인한다. 삭제·차단 이후에는 미디어 조각 요청도 거부한다. 내려받은 사본까지 회수할 수는 없다.

## 실시간 프로토콜

연결 주소는 wss://서비스호스트/ws/v1이다. 개인 알림은 personal과 본인 userId, 채팅은 conversation과 conversationId, 방송 효과는 live와 liveId로 구독한다. 서버가 topic별 권한을 확인한다. 최초 5초 안에 session.auth를 보내고 session.ready 이후 구독한다. URL에 인증 토큰을 넣지 않는다.

- 각 요청에 고유 clientEventId를 보낸다. 인증과 구독은 ready 응답, 기타 명령은 ack 또는 error로 처리한다. 25초마다 서버가 Ping을 보내고 두 번 응답이 없으면 연결을 정리한다. 복구는 새 티켓과 1·2·4·8초 지연으로 최대 30초 간격까지 시도한다.
- 대화별 seq는 1부터 증가한다. 구독 승인 직후 이벤트를 임시 보관하고 마지막 저장 seq 이후를 HTTP로 조회한 뒤 messageId로 중복 제거한다. 이력 복구는 afterSeq와 서버가 돌려준 cursor를 같은 조건으로 사용한다. 실시간 전송 실패 시 같은 clientEventId로 HTTP 대체 전송한다. 서버는 발신자·대화·clientEventId별 한 번만 기록하고 커밋한 뒤 배포한다.
- 소켓 이벤트의 데이터 출처는 서버다. 사용자 이름·권한을 임의 전달할 수 없다. 미션·후원은 HTTP로 생성한 뒤 이벤트로 수신한다. pending → accepted 또는 rejected, accepted → success 또는 failure, 종료 시 미완료는 expired. 대상 스트리머가 한 번만 판정한다. version이 오래된 경우 409 후 다시 조회한다.
- 그림 좌표는 영상 여백을 뺀 영역의 좌상단 (0,0)부터 우하단 (1,1)까지다. width는 기준 영상 폭 1920px 기준으로 환산한다. 자기 획만 취소하고 전체 삭제는 송출자만 가능하다. 서버가 보낸 expiresAt으로 삭제하며 재접속 시 과거 획은 재생하지 않는다. 그리기 차단 시 전체 삭제한다. Windows 원본 창 식별이 불확실하면 플레이어에만 표시한다.
- 후원은 금전 거래가 없다. 미션 효과와 후원은 명시한 승인 이미지, 사용자 기본 설정, 서비스 기본값 순서로 선택한다. 도배·금칙어 위반은 서버에서 거절한다. 전송 실패 시 재시도 버튼을 보여 준다.



## 인수 기준

## 기본 정책과 인수 기준

### Notion 반영 범위

- LIVE-00~09 · 평소에는 그룹 대화방을 유지한다. 라이브 종료와 방 삭제를 구별한다. 그룹 방의 라이브 시작 알림은 실제 영상이 들어온 뒤 한 번만 발행한다.
- LIVE-10A/B · 방장이 남은 멤버에게 양도하고 탈퇴한다. 마지막 탈퇴와 방장 삭제는 복구 대기로 전환한다. 삭제 직후 접근을 차단하고 7일 경과 후 데이터를 파기해 복구 요구를 충족한다.
- CLIP-01~05 · 최근 120초를 무료로 제공한다. 피드 공개 여부는 클립별로 선택한다. CLIP-06의 300초는 후속 제품에만 해당하며 v1.3는 free 및 120000만 반환한다. 결제 요청은 받지 않는다.
- COMM-05와 SOCIAL-01~03 · 맞팔이면 친구다. 친구 신청 승인 단계는 없다. 방 초대 수락은 친구 관계와 별개다. 미션 도중 방해인 INTER-06은 제외한다.

### 원문에서 지정하지 않은 개발 기본값

아래 수치는 구현과 QA에 적용하는 초기 설정이다. 운영 부하 실측값은 아니다. 모든 제한은 서버가 검사하고 UI는 같은 값을 사용한다.

구분 | 적용 규칙 | 경계 및 예외
---|---|---
계정 | 닉네임 2~20자, 이메일 254자 이하, 비밀번호 8~128자 | NFC 닉네임 중복은 409 NAME_TAKEN. 유효하지 않은 이메일·비밀번호는 400 INVALID_INPUT
세션 | 액세스 15분, 갱신 쿠키 7일, WS 티켓 30초 1회 | 재사용 티켓 거부. 로그아웃 시 연결 종료. 재인증 후 구독 복원
방 | 방장 포함 20명, 제목 1~80자, 초대 후보 19명 이하 | 정원은 수락 시 검사. 초대 대기자는 정원 제외. 동시 수락 시 초과분 409 ROOM_FULL
초대 | 방 링크·앱 초대는 10분, 친구 가입 링크는 7일 | 발급·철회는 방장. 앱 초대는 수신자에게 귀속. 이미 멤버인 동일 사용자의 재수락은 기존 방 반환
송출 | 멤버 누구나 시작 가능. 동시 송출 지원, 세션당 시청 계정 최대 4명 | 5번째는 429 VIEWER_LIMIT. 60초 준비 시간, 30초 재접속 유예. 시청자 목록은 계정 중복 제외
채팅 | 1~1000자, 앞뒤 공백 제거 후 빈 값 금지, 사용자·대화별 10초에 10건 | 금칙어 거절. DM은 차단·맞팔 해제 후 새 전송 금지, 본인의 기존 이력만 열람
미션 | 1~100자, 스트림별 pending과 accepted 합계 최대 3개 | 송출자가 수락·거절. 대상 송출자만 결과를 확정. 충돌 시 409 STATE_CONFLICT
가상 후원 | 메시지 생략 가능, 입력 시 1~100자. 시청자별 방송당 5초에 1건 | 연속 전송 429 CHEER_LIMIT. 유료 재화 이동 없음
그림 | 1~1500점, 폭 1~25, 한 획 30초 유지, 시청자별 초당 5획 | 프레임 최대 128 KiB. 차단 시 기존 획 삭제 및 신규 전송 거부. 본인 획만 취소
이미지 | PNG·JPEG·WebP 최대 2 MiB, 실제 디코딩과 검수 승인 필수 | 초과 413, 형식 오류 415, 미승인 409 ASSET_PENDING. 사용처 및 소유자 검증
편집 | 최소 1000ms, 최대 120000ms. 편집 보호 5분 또는 방송 종료 중 빠른 시점 | 999ms는 400 CLIP_TOO_SHORT, 120001ms는 416 OUT_OF_WINDOW. 실패 작업의 원본은 1시간 보호
공유 | 공개 링크 7일, 재생 주소 5분. 방 공유는 현재 멤버만 허용 | 비공개 변경·삭제 즉시 접근 차단. 외부 링크는 404 SHARE_UNAVAILABLE로 통일
친구 | 가입 초대 경유자는 가입 시 동의 후 초대자를 자동 팔로우 | 기존 회원은 프로필 이동. 반대편의 팔로우를 강제로 생성하지 않음
홈 | 친구 중심 홈 우선. 홈 요약 목록은 각각 최대 5개 | 없는 목록은 빈 배열. 멤버가 아닌 방의 방송은 알림에도 노출하지 않음

### 실시간 메시지 라우팅

채널 | 이벤트 | 전달 대상과 순서
---|---|---
제어 | session.auth, session.ready, subscription.add, subscription.ready, subscription.remove, ack, error | 연결 본인. 클라이언트는 eventId로 중복 제거
personal | notification.created, presence.changed, clip.job | 수신자 본인에게만. 접속 상태는 맞팔에게만 전송. 인코딩 결과는 작업 생성자에게 전달
conversation | message.send, message.created, conversation.read, room.member, room.deleted, live.changed, stream.joined, stream.updated, stream.left | 해당 대화 멤버. 퇴장·삭제 통지 후 접근 차단. DM에는 방 이벤트 미발행
live | live.viewers, mission.changed, effect.play, cheer.created, drawing.* | 해당 방송의 송출자·시청자만. 제목과 권한 변경 시 최신 상태 재조회

실시간 오류는 error.payload.code로 분기한다. 인증 실패 UNAUTHORIZED는 새 티켓으로 재접속하고, FORBIDDEN은 재전송하지 않는다. INVALID_EVENT는 데이터 구조를 확인한다. RATE_LIMITED는 retryAfterSec 후 재시도한다. DRAWING_DISABLED는 입력 도구를 잠근다. 연결 종료 코드는 1000 정상, 1009 크기 초과, 4401 인증 실패, 4403 권한 회수다.

### 인수 테스트

번호 | 사전 조건과 행동 | 통과 조건
---|---|---
QA-01 | A가 이메일 가입 후 갱신, 기존 쿠키 재사용 | 새 토큰으로 본인 조회 성공, 이전 쿠키는 401
QA-02 | B가 로그인 전에 초대 링크를 열고 가입 후 복귀 | 원래 방에 멤버 하나만 생성. 재수락으로 정원이 줄지 않음
QA-03 | 멤버가 아닌 C가 방 ID와 liveId로 조회·구독 | 데이터와 썸네일, 방송 효과 미전달. 강퇴 후 기존 연결도 종료
QA-04 | 같은 방에서 두 계정이 동시에 방송 시작 | 한 요청만 성공, 다른 요청은 409 LIVE_EXISTS. 종료 후 채팅 유지
QA-05 | 메시지 확정 직후 네트워크 단절, 동일 clientEventId로 복구 | 이력 한 건, 기존 messageId와 seq 재사용, 읽음 위치 역행 금지
QA-06 | 수락한 미션의 version으로 성공·실패를 동시 제출 | 한 결과만 커밋하고 채팅과 효과 한 번씩 전송
QA-07 | 그림 차단 후 기존 선 및 신규 입력 검사 | 모든 참여자에게서 선 제거. 다른 프로그램에 잘못 표시하지 않음
QA-08 | 방송 시작 직후 버퍼 조회, 120초·초과 구간 저장 | 실제 누적 시간만 선택 가능. 120초 포함, 초과 거절. 동일 키 요청은 작업 하나
QA-09 | 외부 링크를 연 뒤 클립을 비공개로 변경 | 피드·공유 및 기존 미디어 요청 차단. 소유자는 보관함에서 재생 가능
QA-10 | 삭제 7일 직전과 경계 시각에 각각 복구 시도 | 직전은 복구, 경계부터 거부. 이전 초대 링크와 송출 연결은 복원되지 않음
QA-11 | 같은 사용자 쌍이 DM을 동시에 열고 차단 | conversationId는 하나. 차단 뒤 새 전송은 403
QA-12 | 되감기 중 PiP 지원·미지원 기기에서 실시간 복귀 | 기존 라이브 연결 유지. 미지원 시 미니 화면으로 대체. 소리 중복 없음
QA-13 | 신규 회원, 팔로잉·방·친구 없음 | 공개 클립과 대화 진입을 유지하고 라이브 시작 버튼은 숨김
QA-14 | 홈 요약 지연 또는 실패 | 홈 오류와 재시도 버튼을 표시하고 커뮤니티 탭 이동 허용
QA-15 | 친구인 클립 작성자와 대화 선택 | 기존 DM을 재사용하고 차단 상태에서는 전송 거부
QA-16 | 082에서 같은 이름 확인 후 두 계정이 동시 가입 | 001은 한 건만 성공, 나머지 409 NAME_TAKEN
QA-17 | 083 두 번 조회 후 025 수락 | 조회는 토큰을 소비하지 않으며 만료 후 410
QA-18 | 084에서 차단 사용자 및 비공개 클립 검색 | 모든 페이지에서 제외, 빈 목록도 type 유지
QA-19 | 직접 초대 반복 발급 후 수락 | 085에서 대기 1건만 노출되고 수락 후 제외
QA-20 | A 시작 후 B·C가 086 등록, B가 A 관전 | 세 스트림 표시 및 계정 중복 제외. 자기 영상 구독 거절
QA-21 | 두 스트림에서 대상 누락 또는 다른 방 ID 대입 | 409 STREAM_REQUIRED 또는 404. 다른 영상으로 대체 금지
QA-22 | B 대상 미션을 제안자와 C가 판정 | 둘 다 403, 수락한 B만 045 성공. 이전 version 재시도는 409
QA-23 | A 종료 후 B 재접속, 마지막 두 명 동시 종료 | A 퇴장 후 B·C 유지. 마지막 종료 알림 한 번, 채팅 유지
QA-24 | 서로 다른 두 스트림에서 같은 시간대 클립 편집 | 원본별 독립 재생. 한쪽 종료 후 이미 접수한 작업 유지
QA-25 | 그림·후원을 A에게 전송하고 B에서 관찰 | B 영상에 오표시 없음. 강퇴 후 전송과 재구독 차단
QA-26 | 088에서 win만 초기화, 잘못된 용도·타인 이미지 전송 | 다른 슬롯 보존, 잘못된 요청 거절. assetId와 reset 동시 요청은 400
QA-27 | stream.updated 누락 뒤 높은 revision 수신 | 035 재조회 후 중복·과거 이벤트 무시


## 화면별 매칭


영역 | 이동 | 화면 | 기능 | HTTP
---|---|---|---|---
1 | 1 | 로그인 → 회원가입 | LOGIN-02 | HTTP-001
1 | 2 | 카카오·Google 시작 | LOGIN-03, LOGIN-04 | HTTP-003, HTTP-004, HTTP-005, HTTP-007, HTTP-080
1 | 3 | 이메일 가입 → 프로필 설정 | LOGIN-02 | HTTP-001, HTTP-047, HTTP-080
1 | 4 | 닉네임 중복 안내 | SOCIAL-04, LOGIN-02 | HTTP-001, HTTP-080, HTTP-082
1 | 5 | 이메일 로그인 | LOGIN-01 | HTTP-002, HTTP-005, HTTP-007
1 | 6 | 회원가입 → 로그인 | LOGIN-01 | HTTP-002
1 | 7 | 초대 링크로 입장 | LIVE-03 | HTTP-083, HTTP-025, HTTP-015, HTTP-022, HTTP-023
1 | 8 | 닉네임·사진 설정 → 시작 | SOCIAL-04 | HTTP-001, HTTP-047, HTTP-048, HTTP-080, HTTP-007
1 | 9 | 중복 이름 수정 후 재시작 | SOCIAL-04 | HTTP-001, HTTP-080
2 | 10 | 홈 알림 열기 | HOME-04 | HTTP-008, HTTP-012, HTTP-013, HTTP-081
2 | 11 | ＋ 그룹 대화방 만들기 | LIVE-00 | HTTP-075, HTTP-074, HTTP-047
2 | 12 | 지금 라이브 중인 친구 → 시청 | HOME-01, LIVE-05 | HTTP-008, HTTP-009, HTTP-035, HTTP-036, HTTP-038
2 | 13 | 최근 참여한 방 → 그룹 대화방 | HOME-02 | HTTP-008, HTTP-010, HTTP-015, HTTP-022, HTTP-031
2 | 14 | 친구의 새 클립 → 뷰어 | HOME-03, COMM-02 | HTTP-008, HTTP-011, HTTP-067
2 | 15 | 커뮤니티 탭 | COMM-01 | HTTP-066
2 | 16 | 친구 탭 · 계정 신고 | SOCIAL-01 | HTTP-075, HTTP-081, HTTP-089
2 | 17 | 내 클립 탭 | CLIP-04 | HTTP-058
2 | 18 | 내 프로필 아이콘 | SOCIAL-04 | HTTP-007, HTTP-058
2 | 19 | 초대 알림 참여 | HOME-04, LIVE-03 | HTTP-012, HTTP-026, HTTP-013, HTTP-015
2 | 20 | 라이브 알림 보기 | HOME-04, LIVE-05 | HTTP-012, HTTP-013, HTTP-035, HTTP-038
2 | 21 | 방 만들기 제출 | LIVE-00 | HTTP-014, HTTP-015, HTTP-022, HTTP-031
2 | 공통 | 클립·친구 검색 | HOME-01, COMM-01, SOCIAL-01 | HTTP-066, HTTP-075, HTTP-084
2 | 공통 | 팔로우 알림 처리 | HOME-04, COMM-05 | HTTP-012, HTTP-013, HTTP-072, HTTP-078
3 | 22 | 방 초대 모달 | LIVE-02 | HTTP-022, HTTP-023, HTTP-024, HTTP-027, HTTP-075, HTTP-085
3 | 23 | 대화방 메뉴·방 설정 | LIVE-00, LIVE-10A, LIVE-10B | HTTP-015, HTTP-016, HTTP-022, HTTP-028
3 | 24 | 라이브 시작하기 → 공유 선택 | LIVE-01, LIVE-04 | HTTP-034, HTTP-036, HTTP-037
3 | 25 | 메뉴에서 친구 초대 | LIVE-02 | HTTP-023, HTTP-024, HTTP-027, HTTP-075, HTTP-085
3 | 26 | 탈퇴·삭제 → 홈 | LIVE-10A, LIVE-10B | HTTP-017, HTTP-018, HTTP-019, HTTP-020, HTTP-021, HTTP-040
3 | 공통 | 상시 채팅과 멤버 상태 | LIVE-06 | HTTP-015, HTTP-022, HTTP-031, HTTP-032, HTTP-033, HTTP-081
4 | 27 | 되감기와 PiP | LIVE-07, LIVE-08, CLIP-01 | HTTP-052, HTTP-065
4 | 28 | 클립 구간 선택 | CLIP-02, CLIP-06 | HTTP-052, HTTP-053, HTTP-054, HTTP-065
4 | 29 | 그리기 모드 | INTER-05 | HTTP-051, HTTP-081
4 | 30 | 가상 후원 | INTER-03 | HTTP-046, HTTP-047, HTTP-048, HTTP-049, HTTP-050, HTTP-081
4 | 31 | 미션 보내기 | INTER-01 | HTTP-042, HTTP-043, HTTP-044, HTTP-081
4 | 32 | 실시간으로 돌아가기 | LIVE-07, LIVE-08 | HTTP-035, HTTP-038, HTTP-052
4 | 33 | 클립 저장 → 보관함 | CLIP-03, CLIP-04 | HTTP-055, HTTP-056, HTTP-057, HTTP-058, HTTP-059, HTTP-061, HTTP-081
4 | 34 | 그리기 끝내기 | INTER-05 | HTTP-051, HTTP-081
4 | 플랜 | 5분 확장 | CLIP-06 | HTTP-065, HTTP-052, HTTP-053, HTTP-055
5 | 35 | 화면 송출하기 → 스트리머 화면 | LIVE-01, LIVE-04 | HTTP-034, HTTP-035, HTTP-036, HTTP-037, HTTP-040, HTTP-081
5 | 36 | 스트리머가 미션 성공 판정 | INTER-01, INTER-02 | HTTP-042, HTTP-044, HTTP-045, HTTP-081
5 | 37 | 스트리머가 실패 판정 | INTER-02 | HTTP-045, HTTP-049, HTTP-050, HTTP-081
5 | 38 | 라이브 종료 확인창 | LIVE-09 | HTTP-041
5 | 39 | 종료 확정 → 대화방 | LIVE-09 | HTTP-041, HTTP-040, HTTP-081
5 | 40 | 종료 취소 | LIVE-09 | 없음
6 | 41 | 나도 송출하기 | LIVE-01, LIVE-04 | HTTP-034, HTTP-035, HTTP-036, HTTP-037, HTTP-038, HTTP-086
6 | 42 | 라이브 방 들어가기 · 2인 시청 | LIVE-05 | HTTP-035, HTTP-036, HTTP-038, HTTP-039, HTTP-040
6 | 43 | 세 번째 송출자 합류 자동 반영 | LIVE-05 | HTTP-035, HTTP-081
6 | 44 | 모아 보기 → 크게 보기 | LIVE-05, LIVE-07 | HTTP-038, HTTP-040, HTTP-052
6 | 45 | 미션 받을 사람 선택 | INTER-01, INTER-02 | HTTP-042, HTTP-043, HTTP-044, HTTP-045
6 | 46 | 내 송출 끄기 → 관전 유지 | LIVE-09, LIVE-05 | HTTP-040, HTTP-041, HTTP-038, HTTP-081, HTTP-087
6 | 47 | 크게 보기 → 모아 보기 | LIVE-05 | HTTP-035, HTTP-038, HTTP-040
6 | 공통 | 스트림별 저장과 접근 통제 | CLIP-01, CLIP-02, LIVE-07 | HTTP-052, HTTP-053, HTTP-055, HTTP-061
7 | 48 | 클립 보관함 → 링크 공유 | CLIP-04, CLIP-05 | HTTP-058, HTTP-059, HTTP-060, HTTP-062, HTTP-063, HTTP-064
7 | 49 | 커뮤니티 카드 → 클립 뷰어 | COMM-01, COMM-02 | HTTP-066, HTTP-067, HTTP-069
7 | 50 | 뷰어 공유 | CLIP-05, COMM-02 | HTTP-062, HTTP-063, HTTP-064, HTTP-067
7 | 51 | 작성자 → 다른 사람 프로필 | SOCIAL-04, COMM-05 | HTTP-078, HTTP-079, HTTP-072, HTTP-074
7 | 공통 | 좋아요·댓글·팔로우 | COMM-03, COMM-04, COMM-05 | HTTP-068, HTTP-069, HTTP-070, HTTP-071, HTTP-072, HTTP-073, HTTP-074
8 | 52 | 친구 초대 링크 | SOCIAL-02 | HTTP-076, HTTP-077
8 | 53 | 친구 목록 → DM | SOCIAL-03 | HTTP-029, HTTP-030, HTTP-031, HTTP-032, HTTP-033, HTTP-081
8 | 54 | 타인 프로필 → DM | SOCIAL-03, COMM-05 | HTTP-030, HTTP-031, HTTP-032, HTTP-073
8 | 55 | 친구 목록 시청하기 | SOCIAL-01, LIVE-05 | HTTP-075, HTTP-035, HTTP-036, HTTP-038, HTTP-081
9 | 56 | 내 프로필 → 프로필 수정 | SOCIAL-04, CLIP-04 | HTTP-007, HTTP-047, HTTP-048, HTTP-080, HTTP-058, HTTP-082
9 | 57 | 설정 → 커스텀 이미지 | INTER-04 | HTTP-047, HTTP-048, HTTP-049, HTTP-050, HTTP-088
9 | 공통 | 계정·알림 설정 메뉴 | LOGIN-01, HOME-04 | HTTP-006, HTTP-007, HTTP-012, HTTP-013
4 | 보류 | 미션 중 방해 | INTER-06 | 없음



## 기능별 연동표


기능 | 이름 | 동작 | 연동 ID
---|---|---|---
LOGIN-01 | 일반 로그인 | 이메일 사용자 조회 → 비밀번호 → 토큰발급 → 로그인 | HTTP-002, HTTP-005, HTTP-006, HTTP-007
LOGIN-02 | 일반 회원가입 | 프로필 설정 후 최종 가입 요청. 이름 중복 검사 후 저장 | HTTP-001, HTTP-082
LOGIN-03 | 카카오 로그인 | 카카오 인증 → 사용자 정보 조회 → 기존 회원이면 로그인, 없으면 회원가입 후 로그인 → 토큰 발급 | HTTP-003, HTTP-004, HTTP-005
LOGIN-04 | 구글 로그인 | 구글 인증 → 사용자 정보 조회 → 기존 회원이면 로그인, 없으면 회원가입 후 로그인 → 토큰발급 | HTTP-003, HTTP-004, HTTP-005
HOME-01 | 현재 라이브 중인 친구 | 홈에서 방 멤버인 맞팔 친구의 진행 중 송출 표시 | HTTP-008, HTTP-009, HTTP-084
HOME-02 | 최근 참여한 방 | 최근 활동순 대화방 → 그룹 대화방 | HTTP-008, HTTP-010, HTTP-015
HOME-03 | 친구들의 새로운 클립 | 팔로잉 사용자의 최근 클립을 최신순으로 조회 → 누르면 클립 뷰어(COMM-02) | HTTP-008, HTTP-011
HOME-04 | 알림 | 받은 초대 목록 조회 → 수락하면 방 멤버로 추가 후 입장, 거절하면 목록에서 삭제 | HTTP-008, HTTP-012, HTTP-013, HTTP-024, HTTP-026, notification.created
LIVE-00 | 대화방 생성 | 그룹 대화방 생성 → 팔로워 리스트 중에서 멤버 초대 → 방 제목 설정 → 방 프로필 설정 ( 건너뛰기 가능 ) → 방 생성 완료 | HTTP-014, HTTP-015, HTTP-016, HTTP-022, HTTP-047, HTTP-074, room.member
LIVE-01 | 라이브 방 생성 | 최초 세션 생성 또는 기존 세션에 내 스트림 추가 | HTTP-034, HTTP-035, live.changed, HTTP-086, stream.joined, stream.updated, stream.left
LIVE-02 | 초대 링크 생성·공유 | 초대 토큰 생성 → 초대 링크 발급 → 복사·외부 앱(카톡 등) 공유 또는 친구 선택 후 앱 내 초대 전송 | HTTP-022, HTTP-023, HTTP-024, HTTP-027, HTTP-085
LIVE-03 | 초대 링크로 입장 | 토큰 검증 → 로그인 여부 확인(미로그인 시 로그인/회원가입 후 복귀) → 방 멤버 추가 → 방 입장 | HTTP-025, HTTP-026, HTTP-028, HTTP-083
LIVE-04 | 화면 공유 | 화면 공유 권한 요청 → 공유할 화면 선택 → 스트림 송출 시작 → 소급 녹화 시작(CLIP-01) | HTTP-036, HTTP-037, HTTP-040, live.changed, HTTP-086, stream.joined, stream.updated, stream.left
LIVE-05 | 라이브 시청 | 활성 스트림별 구독·모아 보기·크게 보기 | HTTP-035, HTTP-036, HTTP-038, HTTP-039, HTTP-040, live.changed, live.viewers, HTTP-086, HTTP-087, stream.joined, stream.updated, stream.left
LIVE-06 | 실시간 채팅 | 메시지 전송 → 웹소켓으로 라이브 참여자 전체에게 실시간 전달 → 그룹 대화방 기록에도 저장 | HTTP-031, HTTP-032, HTTP-033, HTTP-081, subscription.add, subscription.ready, subscription.remove, message.send, message.created
LIVE-07 | 120초 뒤로가기 | 소급 녹화 버퍼(CLIP-01) 조회 → 선택 시점부터 재생 → 실시간 라이브는 PiP로 유지(LIVE-08) | HTTP-052
LIVE-08 | PiP 모드 | 라이브 화면 PiP 축소 → 메인엔 되감은 장면 재생 → PiP 탭 시 실시간으로 복귀 | HTTP-052
LIVE-09 | 라이브 종료 | 내 송출 종료 후 관전 유지. 마지막 송출 종료 시 대화방 복귀 | HTTP-041, live.changed, HTTP-087, stream.joined, stream.updated, stream.left
LIVE-10A | 대화방 탈퇴 | 그룹 대화방 탈퇴  → 멤버인 경우 일반 탈퇴  방장인 경우 → 방장 양도 후 탈퇴 | HTTP-017, HTTP-018, room.member
LIVE-10B | 대화방 삭제 | 그룹 대화방 삭제 → 안내메세지 → 삭제 → 대화방 채팅 내역 및 데이터 파기 | HTTP-019, HTTP-020, HTTP-021, room.deleted
INTER-01 | 미션 | 활성 스트림 선택 → 제안 → 대상 송출자 수락 또는 거절 | HTTP-042, HTTP-043, HTTP-044, mission.changed
INTER-02 | 성공,실패 효과 | 대상 송출자 판정 → 결과 이벤트와 채팅 한 번 발행 | HTTP-045, mission.changed, effect.play
INTER-03 | 가상 후원 콘텐츠 | 후원 선택 → 메시지 입력(선택) → 설정된 후원 이미지(없으면 기본 이미지)와 함께 라이브 화면·채팅에 표시 | HTTP-046, cheer.created
INTER-04 | 커스텀 이미지 설정 | 전체 교체 또는 슬롯별 설정·초기화 | HTTP-047, HTTP-048, HTTP-049, HTTP-050, HTTP-088
INTER-05 | 그림 그리기 | 그리기 모드 진입 → 획 데이터 실시간 전송 → 스트리머·시청자 화면에 표시 → 일정 시간 (30초?)후 자동 삭제  | HTTP-051, HTTP-081, drawing.settings, drawing.stroke, drawing.created, drawing.remove, drawing.removed, drawing.clear, drawing.cleared
INTER-06 | 미션 중 방해 (보류) | 추후 확정 | 보류
CLIP-01 | 소급 녹화 | 송출 영상을 120초 버퍼에 계속 덮어쓰며 저장 → 뒤로가기(LIVE-07)·구간 선택(CLIP-02)에서 사용 → 라이브 종료 시 버퍼 폐기 | HTTP-052
CLIP-02 | 구간 선택 | 버퍼 타임라인 표시 → 시작·끝 지정(최대 120초) → 미리보기 | HTTP-053, HTTP-054
CLIP-03 | 클립 생성 | 인코딩 → 저장 → 클립 보관함(CLIP-04)에 추가 → 피드 공개 여부 선택 / 방에 공유 | HTTP-055, HTTP-056, HTTP-057, HTTP-061, clip.job
CLIP-04 | 클립 보관함 | 내 클립 목록 조회 → 공개/비공개 설정, 제목 수정, 삭제 | HTTP-058, HTTP-059, HTTP-060
CLIP-05 | 외부 링크 공유 | 공유 링크 생성 → 외부 앱으로 공유 → 링크 열면 웹 뷰어로 재생 | HTTP-062, HTTP-063, HTTP-064
CLIP-06 | 확장 녹화 (유료) | 구독 상태 확인 → 버퍼 5분으로 확장 → 이후 CLIP-02\~03과 동일 | HTTP-065
COMM-01 | 클립 피드 | 공개 클립 조회(최신순, 인기순) → 스크롤하며 계속 불러오기 → 누르면 클립 뷰어(COMM-02) | HTTP-066, HTTP-084
COMM-02 | 클립 뷰어 | 클립 재생 → 좋아요·댓글·공유 버튼 표시 → 작성자 프로필로 이동 가능 | HTTP-064, HTTP-067
COMM-03 | 좋아요 | 좋아요 여부 확인 → 추가 또는 취소 → 좋아요 수 갱신 | HTTP-068
COMM-04 | 댓글 | 댓글 저장 → 클립 댓글 목록 갱신 → 클립 작성자에게 알림 | HTTP-069, HTTP-070, HTTP-071
COMM-05 | 팔로우 | 팔로우 관계 저장 → 상대에게 알림 → 팔로우 목록 갱신 → 맞팔이면 친구 목록(SOCIAL-01)에 추가 | HTTP-072, HTTP-073, HTTP-074
SOCIAL-01 | 친구 목록 | 서로 팔로우한 사용자 조회 → 온라인·라이브 중 상태 표시 → 누르면 프로필이나 DM으로 이동 | HTTP-075, presence.changed, HTTP-084, HTTP-089
SOCIAL-02 | 친구 초대 | 개인 초대 링크 생성 → 외부 공유 → 친구 가입 시 자동 팔로우 연결 | HTTP-076, HTTP-077
SOCIAL-03 | DM | 기존 DM방이 있으면 이동, 없으면 생성 → 메시지 전송 → DB 저장 → 웹소켓으로 실시간 전달 → 미접속 시 안 읽음 표시 | HTTP-029, HTTP-030, HTTP-031, HTTP-032, HTTP-033, HTTP-073, HTTP-081, subscription.add, subscription.ready, subscription.remove, message.send, message.created, conversation.read
SOCIAL-04 | 프로필 | 닉네임·프로필 이미지·소개, 팔로워·팔로잉 수, 공개 클립 표시 → 내 프로필이면 수정 가능 | HTTP-007, HTTP-047, HTTP-078, HTTP-079, HTTP-080, HTTP-082



## HTTP-001 · 회원가입

**변경**　`POST /api/v1/auth/register`

공개 · 이메일·닉네임 중복 검사 후 가입과 로그인 처리 프로필 입력 완료 시 제출. 082는 예약이 아니므로 저장 시 이름 유일성 재검사.

관련 기능　LOGIN-02


**요청 본문**　application/json 필수

필드명 뒤 ?는 선택 입력이다.

`{ name string minLength=2 maxLength=20 pattern=\S, email string email maxLength=254, password string minLength=8 maxLength=128 }`

~~~json
{
  "name": "플레이어01",
  "email": "user@example.test",
  "password": "example-only-123"
}
~~~

**성공 201**　`Session`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "me": {
      "user": {
        "userId": "00000000-0000-4000-8000-000000000620",
        "name": "플레이어01",
        "avatarUrl": "https://media.example.test/signed-resource"
      },
      "email": "user@example.test",
      "bio": "함께 플레이해요",
      "providers": [
        "email"
      ]
    },
    "accessToken": "opaque-example-value",
    "expiresIn": 900
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
409 | EMAIL_TAKEN / NAME_TAKEN



## HTTP-002 · 이메일로그인

**유지**　`POST /api/v1/auth/login`

공개 · 등록 여부를 구분하지 않고 인증 실패 안내. 소셜 계정은 소셜 로그인 선택지를 함께 표시

관련 기능　LOGIN-01


**요청 본문**　application/json 필수

필드명 뒤 ?는 선택 입력이다.

`{ email string email maxLength=254, password string minLength=8 maxLength=128 }`

~~~json
{
  "email": "user@example.test",
  "password": "example-only-123"
}
~~~

**성공 200**　`Session`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "me": {
      "user": {
        "userId": "00000000-0000-4000-8000-000000000620",
        "name": "플레이어01",
        "avatarUrl": "https://media.example.test/signed-resource"
      },
      "email": "user@example.test",
      "bio": "함께 플레이해요",
      "providers": [
        "email"
      ]
    },
    "accessToken": "opaque-example-value",
    "expiresIn": 900
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | INVALID_CREDENTIALS



## HTTP-003 · 소셜인증시작

**유지**　`POST /api/v1/auth/oauth/{provider}/start`

공개 · kakao 또는 google. 허용한 앱 내부 복귀 경로만 저장하고 서버에서 PKCE와 일회용 state 생성

관련 기능　LOGIN-03, LOGIN-04


위치 | 이름 | 필수 | 형식
---|---|---|---
path | provider | 필수 | string kakao/google


**요청 본문**　application/json 필수

필드명 뒤 ?는 선택 입력이다.

`{ returnPath? string }`

~~~json
{}
~~~

**성공 200**　`{ authorizationUrl string uri, state string }`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "authorizationUrl": "https://provider.example.test/authorize?state=opaque-example-value",
    "state": "opaque-example-value"
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT / INVALID_RETURN_PATH
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
404 | NOT_FOUND



## HTTP-004 · 소셜인증완료

**유지**　`POST /api/v1/auth/oauth/{provider}/exchange`

공개 · 인증 창에서 받은 코드를 교환. provider와 subject 기준 최초 가입. 이메일 일치만으로 자동 연결 금지

관련 기능　LOGIN-03, LOGIN-04


위치 | 이름 | 필수 | 형식
---|---|---|---
path | provider | 필수 | string kakao/google


**요청 본문**　application/json 필수

필드명 뒤 ?는 선택 입력이다.

`{ code string, state string }`

~~~json
{
  "code": "opaque-example-value",
  "state": "opaque-example-value"
}
~~~

**성공 200**　`Session`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "me": {
      "user": {
        "userId": "00000000-0000-4000-8000-000000000620",
        "name": "플레이어01",
        "avatarUrl": "https://media.example.test/signed-resource"
      },
      "email": "user@example.test",
      "bio": "함께 플레이해요",
      "providers": [
        "email"
      ]
    },
    "accessToken": "opaque-example-value",
    "expiresIn": 900
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT / OAUTH_STATE_INVALID
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
404 | NOT_FOUND
409 | LINK_REQUIRED
502 | PROVIDER_UNAVAILABLE



## HTTP-005 · 세션갱신

**유지**　`POST /api/v1/auth/refresh`

쿠키 · 기존 쿠키를 폐기하고 회전. 동시 요청은 클라이언트에서 한 번만 실행

관련 기능　LOGIN-01, LOGIN-03, LOGIN-04


**성공 200**　`{ accessToken string, expiresIn integer minimum=0 }`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "accessToken": "opaque-example-value",
    "expiresIn": 900
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED / REFRESH_EXPIRED



## HTTP-006 · 로그아웃

**유지**　`POST /api/v1/auth/logout`

쿠키 · 현재 세션과 WS·미디어 연결 종료, 쿠키 제거. 만료된 세션도 성공 처리

관련 기능　LOGIN-01


**성공 200**　`Ack`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "done": true
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED



## HTTP-007 · 내정보

**유지**　`GET /api/v1/me`

회원 · 새로고침 후 세션 복원 및 계정 확인

관련 기능　LOGIN-01, SOCIAL-04


**성공 200**　`Me`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "user": {
      "userId": "00000000-0000-4000-8000-000000000620",
      "name": "플레이어01",
      "avatarUrl": "https://media.example.test/signed-resource"
    },
    "email": "user@example.test",
    "bio": "함께 플레이해요",
    "providers": [
      "email"
    ]
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED



## HTTP-008 · 홈요약

**변경**　`GET /api/v1/home`

회원 · 각 목록 최대 5개. recentRooms는 대화 바로가기, followingClips는 공개 클립 미리보기, unreadCount는 알림 수. liveFriends가 비면 숨김. 방송 시작은 그룹 방에서만 노출 홈의 기본 화면은 친구 라이브·최근 방·새 클립. 066은 커뮤니티 탭. 최근 대화방에 lastMessage와 unreadCount 포함.

관련 기능　HOME-01, HOME-02, HOME-03, HOME-04


**성공 200**　`{ liveFriends Live[], recentRooms Room[], followingClips Clip[], unreadCount integer minimum=0 }`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "liveFriends": [
      {
        "liveId": "00000000-0000-4000-8000-000000000605",
        "roomId": "00000000-0000-4000-8000-000000000618",
        "publisher": {
          "userId": "00000000-0000-4000-8000-000000000620",
          "name": "플레이어01",
          "avatarUrl": "https://media.example.test/signed-resource"
        },
        "state": "live",
        "startedAt": "2026-12-18T09:00:00Z",
        "viewerCount": 1,
        "drawingEnabled": true,
        "streams": [
          {
            "streamId": "00000000-0000-4000-8000-000000000913",
            "liveId": "00000000-0000-4000-8000-000000000605",
            "publisher": {
              "userId": "00000000-0000-4000-8000-000000000620",
              "name": "플레이어01",
              "avatarUrl": "https://media.example.test/signed-resource"
            },
            "state": "live",
            "title": "오늘의 협동 플레이",
            "gameName": "게임 이름",
            "startedAt": "2026-12-18T09:00:00Z",
            "drawingEnabled": true
          }
        ],
        "revision": 1,
        "title": "오늘의 협동 플레이",
        "gameName": "게임 이름"
      }
    ],
    "recentRooms": [
      {
        "roomId": "00000000-0000-4000-8000-000000000618",
        "conversationId": "00000000-0000-4000-8000-000000001480",
        "title": "금요일 게임방",
        "ownerId": "00000000-0000-4000-8000-000000000728",
        "memberCount": 1,
        "lastActivityAt": "2026-12-18T09:00:00Z"
      }
    ],
    "followingClips": [
      {
        "clipId": "00000000-0000-4000-8000-000000000597",
        "author": {
          "userId": "00000000-0000-4000-8000-000000000620",
          "name": "플레이어01",
          "avatarUrl": "https://media.example.test/signed-resource"
        },
        "title": "금요일 게임방",
        "thumbnailUrl": "https://media.example.test/signed-resource",
        "durationMs": 20000,
        "visibility": "public",
        "likeCount": 1,
        "commentCount": 1,
        "liked": true,
        "createdAt": "2026-12-18T09:00:00Z",
        "streamId": "00000000-0000-4000-8000-000000000913"
      }
    ],
    "unreadCount": 1
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED



## HTTP-009 · 친구방송

**변경**　`GET /api/v1/home/lives`

회원 · 맞팔이며 본인이 가입한 방의 진행 중 방송만, 최신 시작순 친구가 송출 중인 세션을 liveId로 중복 제거하고 streams에서 해당 친구를 찾는다.

관련 기능　HOME-01


위치 | 이름 | 필수 | 형식
---|---|---|---
query | cursor | 선택 | string
query | limit | 선택 | integer minimum=1 maximum=50 default=20


**성공 200**　`{ items Live[], nextCursor string }`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "items": [
      {
        "liveId": "00000000-0000-4000-8000-000000000605",
        "roomId": "00000000-0000-4000-8000-000000000618",
        "publisher": {
          "userId": "00000000-0000-4000-8000-000000000620",
          "name": "플레이어01",
          "avatarUrl": "https://media.example.test/signed-resource"
        },
        "state": "live",
        "startedAt": "2026-12-18T09:00:00Z",
        "viewerCount": 1,
        "drawingEnabled": true,
        "streams": [
          {
            "streamId": "00000000-0000-4000-8000-000000000913",
            "liveId": "00000000-0000-4000-8000-000000000605",
            "publisher": {
              "userId": "00000000-0000-4000-8000-000000000620",
              "name": "플레이어01",
              "avatarUrl": "https://media.example.test/signed-resource"
            },
            "state": "live",
            "title": "오늘의 협동 플레이",
            "gameName": "게임 이름",
            "startedAt": "2026-12-18T09:00:00Z",
            "drawingEnabled": true
          }
        ],
        "revision": 1,
        "title": "오늘의 협동 플레이",
        "gameName": "게임 이름"
      }
    ],
    "nextCursor": null
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED



## HTTP-010 · 최근대화방

**유지**　`GET /api/v1/rooms`

회원 · 최근 활동순. 탈퇴·삭제된 방 제외

관련 기능　HOME-02


위치 | 이름 | 필수 | 형식
---|---|---|---
query | cursor | 선택 | string
query | limit | 선택 | integer minimum=1 maximum=50 default=20


**성공 200**　`{ items Room[], nextCursor string }`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "items": [
      {
        "roomId": "00000000-0000-4000-8000-000000000618",
        "conversationId": "00000000-0000-4000-8000-000000001480",
        "title": "금요일 게임방",
        "ownerId": "00000000-0000-4000-8000-000000000728",
        "memberCount": 1,
        "lastActivityAt": "2026-12-18T09:00:00Z"
      }
    ],
    "nextCursor": null
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED



## HTTP-011 · 팔로잉클립

**변경**　`GET /api/v1/home/clips`

회원 · 홈 새 클립. 팔로우한 계정의 공개 클립만 최신순. 빈 목록은 공개 피드로 안내

관련 기능　HOME-03


위치 | 이름 | 필수 | 형식
---|---|---|---
query | cursor | 선택 | string
query | limit | 선택 | integer minimum=1 maximum=50 default=20


**성공 200**　`{ items Clip[], nextCursor string }`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "items": [
      {
        "clipId": "00000000-0000-4000-8000-000000000597",
        "author": {
          "userId": "00000000-0000-4000-8000-000000000620",
          "name": "플레이어01",
          "avatarUrl": "https://media.example.test/signed-resource"
        },
        "title": "금요일 게임방",
        "thumbnailUrl": "https://media.example.test/signed-resource",
        "durationMs": 20000,
        "visibility": "public",
        "likeCount": 1,
        "commentCount": 1,
        "liked": true,
        "createdAt": "2026-12-18T09:00:00Z",
        "streamId": "00000000-0000-4000-8000-000000000913"
      }
    ],
    "nextCursor": null
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED



## HTTP-012 · 알림목록

**유지**　`GET /api/v1/notifications`

회원 · 초대 resourceId는 invitationId. 라이브 시작·팔로우·댓글은 각각 대상 ID로 이동

관련 기능　HOME-04


위치 | 이름 | 필수 | 형식
---|---|---|---
query | cursor | 선택 | string
query | limit | 선택 | integer minimum=1 maximum=50 default=20
query | unreadOnly | 선택 | boolean


**성공 200**　`{ items Notice[], nextCursor string }`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "items": [
      {
        "notificationId": "00000000-0000-4000-8000-000000001460",
        "kind": "roomInvite",
        "resourceId": "00000000-0000-4000-8000-000000001266",
        "createdAt": "2026-12-18T09:00:00Z"
      }
    ],
    "nextCursor": null
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED



## HTTP-013 · 알림읽음

**유지**　`PUT /api/v1/notifications/{notificationId}/read`

수신자 · 첫 읽음 시각 유지. 초대 수락과 별개

관련 기능　HOME-04


위치 | 이름 | 필수 | 형식
---|---|---|---
path | notificationId | 필수 | string uuid


**성공 200**　`{ readAt string date-time }`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "readAt": "2026-12-18T09:00:00Z"
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN
404 | NOT_FOUND



## HTTP-014 · 대화방생성

**유지**　`POST /api/v1/rooms`

회원 · 공백 제목 금지. 방장 지정과 대화 생성은 한 트랜잭션. 초대한 팔로워는 수락 후 입장

관련 기능　LIVE-00


위치 | 이름 | 필수 | 형식
---|---|---|---
header | Idempotency-Key | 필수 | string uuid


**요청 본문**　application/json 필수

필드명 뒤 ?는 선택 입력이다.

`{ title string minLength=1 maxLength=80 pattern=\S, imageId? string uuid, inviteeIds? string uuid[] }`

~~~json
{
  "title": "금요일 게임방"
}
~~~

**성공 201**　`{ room Room, invitations Invite[] }`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "room": {
      "roomId": "00000000-0000-4000-8000-000000000618",
      "conversationId": "00000000-0000-4000-8000-000000001480",
      "title": "금요일 게임방",
      "ownerId": "00000000-0000-4000-8000-000000000620",
      "memberCount": 1,
      "lastActivityAt": "2026-12-18T09:00:00Z"
    },
    "invitations": []
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT / INVALID_TITLE
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
409 | KEY_REUSED / ASSET_PENDING
403 | NOT_FOLLOWER



## HTTP-015 · 방상세

**유지**　`GET /api/v1/rooms/{roomId}`

멤버 · conversationId로 이전 대화 조회. liveId가 있으면 시청 가능

관련 기능　LIVE-00, HOME-02


위치 | 이름 | 필수 | 형식
---|---|---|---
path | roomId | 필수 | string uuid


**성공 200**　`Room`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "roomId": "00000000-0000-4000-8000-000000000618",
    "conversationId": "00000000-0000-4000-8000-000000001480",
    "title": "금요일 게임방",
    "ownerId": "00000000-0000-4000-8000-000000000728",
    "memberCount": 1,
    "lastActivityAt": "2026-12-18T09:00:00Z"
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN
404 | NOT_FOUND



## HTTP-016 · 방정보수정

**유지**　`PATCH /api/v1/rooms/{roomId}`

방장 · 이미지 교체와 삭제 동시 지정 금지

관련 기능　LIVE-00


위치 | 이름 | 필수 | 형식
---|---|---|---
path | roomId | 필수 | string uuid


**요청 본문**　application/json 필수

필드명 뒤 ?는 선택 입력이다.

`{ title? string minLength=1 maxLength=80 pattern=\S, imageId? string uuid, removeImage? boolean }`

~~~json
{
  "title": "금요일 게임방"
}
~~~

**성공 200**　`Room`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "roomId": "00000000-0000-4000-8000-000000000618",
    "conversationId": "00000000-0000-4000-8000-000000001480",
    "title": "금요일 게임방",
    "ownerId": "00000000-0000-4000-8000-000000000620",
    "memberCount": 1,
    "lastActivityAt": "2026-12-18T09:00:00Z"
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN
404 | NOT_FOUND
409 | ASSET_PENDING



## HTTP-017 · 방장양도

**유지**　`PUT /api/v1/rooms/{roomId}/owner`

방장 · 대상의 현재 멤버십을 재검사. 일반 양도 시 기존 방장은 멤버로 유지

관련 기능　LIVE-10A


위치 | 이름 | 필수 | 형식
---|---|---|---
path | roomId | 필수 | string uuid


**요청 본문**　application/json 필수

필드명 뒤 ?는 선택 입력이다.

`{ userId string uuid }`

~~~json
{
  "userId": "00000000-0000-4000-8000-000000000620"
}
~~~

**성공 200**　`Room`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "roomId": "00000000-0000-4000-8000-000000000618",
    "conversationId": "00000000-0000-4000-8000-000000001480",
    "title": "금요일 게임방",
    "ownerId": "00000000-0000-4000-8000-000000000620",
    "memberCount": 1,
    "lastActivityAt": "2026-12-18T09:00:00Z"
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN
404 | NOT_FOUND
409 | NOT_MEMBER



## HTTP-018 · 대화방탈퇴

**변경**　`POST /api/v1/rooms/{roomId}/leave`

멤버 · 일반 멤버는 즉시 탈퇴. 송출 중인 본인은 먼저 방송 종료. 방장은 후임 지정과 탈퇴를 원자적으로 처리. 마지막 멤버면 삭제 대기 본인 스트림은 먼저 087로 종료. 탈퇴자의 모든 구독 해제.

관련 기능　LIVE-10A


위치 | 이름 | 필수 | 형식
---|---|---|---
path | roomId | 필수 | string uuid
header | Idempotency-Key | 필수 | string uuid


**요청 본문**　application/json 필수

필드명 뒤 ?는 선택 입력이다.

`{ successorId? string uuid }`

~~~json
{
  "successorId": "00000000-0000-4000-8000-000000001159"
}
~~~

**성공 200**　`{ deleted boolean, nextOwnerId? string uuid, restoreUntil? string date-time }`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "deleted": false,
    "nextOwnerId": "00000000-0000-4000-8000-000000001159"
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN
404 | NOT_FOUND
409 | KEY_REUSED / SUCCESSOR_REQUIRED / LIVE_ACTIVE



## HTTP-019 · 대화방삭제

**변경**　`DELETE /api/v1/rooms/{roomId}`

방장 · 삭제 확인 후 목록·대화·초대 접근 차단. 반복 요청으로 기한 연장 금지 활성 송출이 있으면 삭제 거절. 종료 후 권한과 초대 회수. 세션 상태 검사와 변경은 동일 트랜잭션에서 수행.

관련 기능　LIVE-10B


위치 | 이름 | 필수 | 형식
---|---|---|---
path | roomId | 필수 | string uuid


**성공 200**　`{ roomId string uuid, deletedAt string date-time, restoreUntil string date-time }`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "roomId": "00000000-0000-4000-8000-000000000618",
    "deletedAt": "2026-12-18T09:00:00Z",
    "restoreUntil": "2026-12-25T09:00:00Z"
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN
404 | NOT_FOUND
409 | LIVE_ACTIVE / LIVE_EXISTS



## HTTP-020 · 복구목록

**유지**　`GET /api/v1/me/deleted-rooms`

전방장 · 본인이 삭제한 방 및 마지막 탈퇴로 삭제된 방을 복구 기한 안에만 노출

관련 기능　LIVE-10B


위치 | 이름 | 필수 | 형식
---|---|---|---
query | cursor | 선택 | string
query | limit | 선택 | integer minimum=1 maximum=50 default=20


**성공 200**　`{ items DeletedRoom[], nextCursor string }`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "items": [
      {
        "roomId": "00000000-0000-4000-8000-000000000618",
        "title": "금요일 게임방",
        "restoreUntil": "2026-12-25T09:00:00Z"
      }
    ],
    "nextCursor": null
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN



## HTTP-021 · 대화방복구

**유지**　`POST /api/v1/rooms/{roomId}/restore`

전방장 · 삭제 당시 멤버와 메시지를 복구. 마지막 탈퇴자는 방장으로 복귀. 초대 링크와 방송은 복구하지 않음

관련 기능　LIVE-10B


위치 | 이름 | 필수 | 형식
---|---|---|---
path | roomId | 필수 | string uuid
header | Idempotency-Key | 필수 | string uuid


**성공 200**　`Room`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "roomId": "00000000-0000-4000-8000-000000000618",
    "conversationId": "00000000-0000-4000-8000-000000001480",
    "title": "금요일 게임방",
    "ownerId": "00000000-0000-4000-8000-000000000728",
    "memberCount": 1,
    "lastActivityAt": "2026-12-18T09:00:00Z"
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN
404 | NOT_FOUND
409 | KEY_REUSED / ALREADY_ACTIVE
410 | RESTORE_EXPIRED



## HTTP-022 · 멤버목록

**유지**　`GET /api/v1/rooms/{roomId}/members`

멤버 · 방장 양도 후보 및 초대 중복 확인

관련 기능　LIVE-00, LIVE-02


위치 | 이름 | 필수 | 형식
---|---|---|---
path | roomId | 필수 | string uuid
query | cursor | 선택 | string
query | limit | 선택 | integer minimum=1 maximum=50 default=20


**성공 200**　`{ items Member[], nextCursor string }`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "items": [
      {
        "user": {
          "userId": "00000000-0000-4000-8000-000000000620",
          "name": "플레이어01",
          "avatarUrl": "https://media.example.test/signed-resource"
        },
        "role": "owner",
        "joinedAt": "2026-12-18T09:00:00Z",
        "online": true
      }
    ],
    "nextCursor": null
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN
404 | NOT_FOUND



## HTTP-023 · 링크발급

**유지**　`POST /api/v1/rooms/{roomId}/invites`

방장 · 응답 url의 fragment에 1회용 토큰 포함. 만료 후 재발급

관련 기능　LIVE-02


위치 | 이름 | 필수 | 형식
---|---|---|---
path | roomId | 필수 | string uuid
header | Idempotency-Key | 필수 | string uuid


**성공 200**　`Invite`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "invitationId": "00000000-0000-4000-8000-000000001266",
    "roomId": "00000000-0000-4000-8000-000000000618",
    "expiresAt": "2026-12-18T09:05:00Z",
    "status": "pending",
    "url": "https://app.example.test/invite#opaque-example-value"
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN
404 | NOT_FOUND
409 | KEY_REUSED



## HTTP-024 · 앱내초대

**변경**　`POST /api/v1/rooms/{roomId}/invitations`

방장 · 수신자에게만 알림. 대기 중인 중복 초대는 기존 초대 반환 같은 방·수신자에 유효한 대기 초대가 있으면 기존 초대 반환.

관련 기능　LIVE-02, HOME-04


위치 | 이름 | 필수 | 형식
---|---|---|---
path | roomId | 필수 | string uuid
header | Idempotency-Key | 필수 | string uuid


**요청 본문**　application/json 필수

필드명 뒤 ?는 선택 입력이다.

`{ recipientId string uuid }`

~~~json
{
  "recipientId": "00000000-0000-4000-8000-000000001136"
}
~~~

**성공 200**　`Invite`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "invitationId": "00000000-0000-4000-8000-000000001266",
    "roomId": "00000000-0000-4000-8000-000000000618",
    "expiresAt": "2026-12-18T09:05:00Z",
    "status": "pending",
    "recipientId": "00000000-0000-4000-8000-000000001136"
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN / NOT_FOLLOWER
404 | NOT_FOUND
409 | KEY_REUSED / ALREADY_MEMBER



## HTTP-025 · 링크입장

**변경**　`POST /api/v1/invites/accept`

회원 · 로그인 후 복귀. 유효한 초대로 기존 멤버가 접근하면 바로 방 반환 083 조회와 별개로 수락 시 재검사 후 원자적으로 소비.

관련 기능　LIVE-03


위치 | 이름 | 필수 | 형식
---|---|---|---
header | Idempotency-Key | 필수 | string uuid


**요청 본문**　application/json 필수

필드명 뒤 ?는 선택 입력이다.

`{ token string }`

~~~json
{
  "token": "opaque-example-value"
}
~~~

**성공 200**　`Room`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "roomId": "00000000-0000-4000-8000-000000000618",
    "conversationId": "00000000-0000-4000-8000-000000001480",
    "title": "금요일 게임방",
    "ownerId": "00000000-0000-4000-8000-000000000728",
    "memberCount": 1,
    "lastActivityAt": "2026-12-18T09:00:00Z"
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
409 | KEY_REUSED / ROOM_FULL
410 | INVITE_EXPIRED
404 | INVALID_INVITE



## HTTP-026 · 초대응답

**유지**　`POST /api/v1/invitations/{invitationId}/respond`

수신자 · 거절 시 대기 목록에서 제거. 수락 시 room 필수

관련 기능　LIVE-03, HOME-04


위치 | 이름 | 필수 | 형식
---|---|---|---
path | invitationId | 필수 | string uuid
header | Idempotency-Key | 필수 | string uuid


**요청 본문**　application/json 필수

필드명 뒤 ?는 선택 입력이다.

`{ decision string accept/decline }`

~~~json
{
  "decision": "accept"
}
~~~

**성공 200**　`{ status string accepted/declined, room? Room }`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "status": "accepted",
    "room": {
      "roomId": "00000000-0000-4000-8000-000000000618",
      "conversationId": "00000000-0000-4000-8000-000000001480",
      "title": "금요일 게임방",
      "ownerId": "00000000-0000-4000-8000-000000000728",
      "memberCount": 1,
      "lastActivityAt": "2026-12-18T09:00:00Z"
    }
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN
404 | NOT_FOUND
409 | KEY_REUSED / ROOM_FULL
410 | INVITE_EXPIRED



## HTTP-027 · 초대철회

**유지**　`DELETE /api/v1/invitations/{invitationId}`

방장 · 대기 중인 링크 및 앱 내 초대 사용 중지

관련 기능　LIVE-02


위치 | 이름 | 필수 | 형식
---|---|---|---
path | invitationId | 필수 | string uuid


**성공 200**　`Ack`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "done": true
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN
404 | NOT_FOUND
409 | ALREADY_ACCEPTED



## HTTP-028 · 강제퇴장

**유지**　`DELETE /api/v1/rooms/{roomId}/members/{userId}`

방장 · 자신 제외. 기존 미디어 연결, 재생 권한, 소켓 구독 즉시 회수

관련 기능　LIVE-03


위치 | 이름 | 필수 | 형식
---|---|---|---
path | roomId | 필수 | string uuid
path | userId | 필수 | string uuid


**성공 200**　`Ack`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "done": true
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN
404 | NOT_FOUND
409 | OWNER_PROTECTED



## HTTP-029 · DM목록

**유지**　`GET /api/v1/dms`

회원 · 최근 활동순. 미접속 중 수신한 메시지도 unreadCount 반영

관련 기능　SOCIAL-03


위치 | 이름 | 필수 | 형식
---|---|---|---
query | cursor | 선택 | string
query | limit | 선택 | integer minimum=1 maximum=50 default=20


**성공 200**　`{ items DM[], nextCursor string }`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "items": [
      {
        "conversationId": "00000000-0000-4000-8000-000000001480",
        "peer": {
          "userId": "00000000-0000-4000-8000-000000000620",
          "name": "플레이어01",
          "avatarUrl": "https://media.example.test/signed-resource"
        },
        "unreadCount": 1,
        "lastActivityAt": "2026-12-18T09:00:00Z"
      }
    ],
    "nextCursor": null
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED



## HTTP-030 · DM열기

**유지**　`POST /api/v1/dms`

친구 · 클립 작성자와 친구일 때 대화 선택 시 호출. 정렬한 두 사용자 ID로 유일성 보장. 기존 대화 반환 또는 생성

관련 기능　SOCIAL-03


위치 | 이름 | 필수 | 형식
---|---|---|---
header | Idempotency-Key | 필수 | string uuid


**요청 본문**　application/json 필수

필드명 뒤 ?는 선택 입력이다.

`{ userId string uuid }`

~~~json
{
  "userId": "00000000-0000-4000-8000-000000000620"
}
~~~

**성공 200**　`DM`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "conversationId": "00000000-0000-4000-8000-000000001480",
    "peer": {
      "userId": "00000000-0000-4000-8000-000000000620",
      "name": "플레이어01",
      "avatarUrl": "https://media.example.test/signed-resource"
    },
    "unreadCount": 1,
    "lastActivityAt": "2026-12-18T09:00:00Z"
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN / NOT_FRIEND / BLOCKED
409 | KEY_REUSED



## HTTP-031 · 메시지기록

**변경**　`GET /api/v1/conversations/{conversationId}/messages`

대화멤버 · 최초 최신 묶음, cursor로 과거 조회. 복구 시 afterSeq 초과분을 오름차순으로 조회 search 지정 시 메시지와 파일명 검색. author는 보낸 사람, files=1은 첨부 및 링크 필터. fileId 지정 시 대화 참여 권한을 재검사하고 해당 대화의 파일만 Base64 content로 반환.

관련 기능　SOCIAL-03, LIVE-06


위치 | 이름 | 필수 | 형식
---|---|---|---
path | conversationId | 필수 | string uuid
query | cursor | 선택 | string
query | limit | 선택 | integer minimum=1 maximum=50 default=20
query | afterSeq | 선택 | integer minimum=0
query | search | 선택 | string maxLength=100
query | author | 선택 | string uuid
query | files | 선택 | string 0/1
query | fileId | 선택 | string uuid


**성공 200**　`{ items Message[], nextCursor string } 또는 { content string byte }`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "items": [
      {
        "messageId": "00000000-0000-4000-8000-000000000914",
        "conversationId": "00000000-0000-4000-8000-000000001480",
        "seq": 1,
        "author": {
          "userId": "00000000-0000-4000-8000-000000000620",
          "name": "플레이어01",
          "avatarUrl": "https://media.example.test/signed-resource"
        },
        "kind": "text",
        "text": "좋은 경기!",
        "createdAt": "2026-12-18T09:00:00Z"
      }
    ],
    "nextCursor": null
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT / INVALID_CURSOR
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN
404 | NOT_FOUND



## HTTP-032 · 메시지전송

**변경**　`POST /api/v1/conversations/{conversationId}/messages`

대화멤버 · WS 연결 실패 시 같은 clientEventId 사용. 저장 후 WS로 배포 multipart/form-data로 파일 1개와 clientEventId 전송 가능. 최대 2,000,000바이트. file 메시지의 text는 파일명, size는 바이트 단위. PNG, JPEG, WebP, MP4, WebM, PDF, TXT, CSV, DOCX, PPTX, XLSX 허용.

관련 기능　SOCIAL-03, LIVE-06


위치 | 이름 | 필수 | 형식
---|---|---|---
path | conversationId | 필수 | string uuid
header | Idempotency-Key | 필수 | string uuid


**요청 본문**　application/json 필수

필드명 뒤 ?는 선택 입력이다.

`{ clientEventId string uuid, text string minLength=1 maxLength=1000 pattern=\S, liveId? string uuid }`

~~~json
{
  "clientEventId": "00000000-0000-4000-8000-000000001326",
  "text": "좋은 경기!"
}
~~~

**요청 본문**　multipart/form-data 필수

필드명 뒤 ?는 선택 입력이다.

`{ clientEventId string uuid, file string binary }`

**성공 201**　`Message`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "messageId": "00000000-0000-4000-8000-000000000914",
    "conversationId": "00000000-0000-4000-8000-000000001480",
    "seq": 1,
    "author": {
      "userId": "00000000-0000-4000-8000-000000000620",
      "name": "플레이어01",
      "avatarUrl": "https://media.example.test/signed-resource"
    },
    "kind": "text",
    "text": "좋은 경기!",
    "createdAt": "2026-12-18T09:00:00Z"
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT / TEXT_REJECTED
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN / BLOCKED
404 | NOT_FOUND
409 | KEY_REUSED



## HTTP-033 · 읽음변경

**유지**　`PUT /api/v1/conversations/{conversationId}/read`

대화멤버 · 저장된 최대 seq 초과 거부, 기존 읽음 위치보다 이전 값 무시

관련 기능　SOCIAL-03, LIVE-06


위치 | 이름 | 필수 | 형식
---|---|---|---
path | conversationId | 필수 | string uuid


**요청 본문**　application/json 필수

필드명 뒤 ?는 선택 입력이다.

`{ lastReadSeq integer minimum=0 }`

~~~json
{
  "lastReadSeq": 1
}
~~~

**성공 200**　`{ lastReadSeq integer minimum=0, unreadCount integer minimum=0 }`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "lastReadSeq": 1,
    "unreadCount": 1
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT / INVALID_SEQUENCE
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN
404 | NOT_FOUND



## HTTP-034 · 라이브생성

**변경**　`POST /api/v1/rooms/{roomId}/lives`

멤버 · 캡처 동의 후 방의 첫 세션과 본인 스트림 생성. 중복 생성은 409 LIVE_EXISTS. 035 조회 후 086 사용. 미입력 시 방 이름과 기타 사용. 최초 미디어 전 알림 금지.

관련 기능　LIVE-01


위치 | 이름 | 필수 | 형식
---|---|---|---
path | roomId | 필수 | string uuid
header | Idempotency-Key | 필수 | string uuid


**요청 본문**　application/json 선택

필드명 뒤 ?는 선택 입력이다.

`{ title? string minLength=1 maxLength=80 pattern=\S, gameName? string minLength=1 maxLength=60 pattern=\S }`

~~~json
{}
~~~

**성공 201**　`Live`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "liveId": "00000000-0000-4000-8000-000000000605",
    "roomId": "00000000-0000-4000-8000-000000000618",
    "publisher": {
      "userId": "00000000-0000-4000-8000-000000000620",
      "name": "플레이어01",
      "avatarUrl": "https://media.example.test/signed-resource"
    },
    "state": "preparing",
    "startedAt": "2026-12-18T09:00:00Z",
    "viewerCount": 0,
    "drawingEnabled": true,
    "streams": [
      {
        "streamId": "00000000-0000-4000-8000-000000000913",
        "liveId": "00000000-0000-4000-8000-000000000605",
        "publisher": {
          "userId": "00000000-0000-4000-8000-000000000620",
          "name": "플레이어01",
          "avatarUrl": "https://media.example.test/signed-resource"
        },
        "state": "preparing",
        "title": "오늘의 협동 플레이",
        "gameName": "게임 이름",
        "startedAt": "2026-12-18T09:00:00Z",
        "drawingEnabled": true
      }
    ],
    "revision": 1,
    "title": "오늘의 협동 플레이",
    "gameName": "게임 이름"
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN
404 | NOT_FOUND
409 | KEY_REUSED / LIVE_EXISTS



## HTTP-035 · 라이브상태

**변경**　`GET /api/v1/lives/{liveId}`

멤버 · 활성 스트림 전체와 revision 반환. 종료 후 streams는 빈 배열. publisher는 대표 표시용이며 권한 근거로 쓰지 않는다.

관련 기능　LIVE-01, LIVE-05


위치 | 이름 | 필수 | 형식
---|---|---|---
path | liveId | 필수 | string uuid


**성공 200**　`Live`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "liveId": "00000000-0000-4000-8000-000000000605",
    "roomId": "00000000-0000-4000-8000-000000000618",
    "publisher": {
      "userId": "00000000-0000-4000-8000-000000000620",
      "name": "플레이어01",
      "avatarUrl": "https://media.example.test/signed-resource"
    },
    "state": "live",
    "startedAt": "2026-12-18T09:00:00Z",
    "viewerCount": 1,
    "drawingEnabled": true,
    "streams": [
      {
        "streamId": "00000000-0000-4000-8000-000000000913",
        "liveId": "00000000-0000-4000-8000-000000000605",
        "publisher": {
          "userId": "00000000-0000-4000-8000-000000000620",
          "name": "플레이어01",
          "avatarUrl": "https://media.example.test/signed-resource"
        },
        "state": "live",
        "title": "오늘의 협동 플레이",
        "gameName": "게임 이름",
        "startedAt": "2026-12-18T09:00:00Z",
        "drawingEnabled": true
      }
    ],
    "revision": 1,
    "title": "오늘의 협동 플레이",
    "gameName": "게임 이름"
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN
404 | NOT_FOUND



## HTTP-036 · ICE설정

**유지**　`GET /api/v1/lives/{liveId}/ice`

멤버 · 송출·시청 전 단기 TURN 자격 발급

관련 기능　LIVE-04, LIVE-05


위치 | 이름 | 필수 | 형식
---|---|---|---
path | liveId | 필수 | string uuid


**성공 200**　`{ iceServers Ice[], expiresAt string date-time }`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "iceServers": [
      {
        "urls": [
          "stun:stun.example.test:3478"
        ]
      }
    ],
    "expiresAt": "2026-12-18T09:05:00Z"
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN
404 | NOT_FOUND
410 | LIVE_ENDED



## HTTP-037 · 화면송출

**변경**　`POST /api/v1/lives/{liveId}/publish`

해당 스트림 송출자 · 자신의 영상 하나와 선택적 소리 전송. 첫 수신 시 해당 스트림의 녹화 시작. streamId 생략은 단일 스트림에서만 허용. 복수 대상은 409 STREAM_REQUIRED.

관련 기능　LIVE-04


위치 | 이름 | 필수 | 형식
---|---|---|---
path | liveId | 필수 | string uuid
header | Idempotency-Key | 필수 | string uuid


**요청 본문**　application/json 필수

필드명 뒤 ?는 선택 입력이다.

`{ sdp string, streamId? string uuid }`

~~~json
{
  "sdp": "v=0\r\n…",
  "streamId": "00000000-0000-4000-8000-000000000913"
}
~~~

**성공 200**　`Connection`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "connectionId": "00000000-0000-4000-8000-000000001245",
    "type": "answer",
    "sdp": "v=0\r\n…",
    "streamId": "00000000-0000-4000-8000-000000000913"
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT / INVALID_SDP
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN
404 | NOT_FOUND / STREAM_NOT_FOUND
409 | KEY_REUSED / ALREADY_PUBLISHING / STREAM_REQUIRED



## HTTP-038 · 시청입장

**변경**　`POST /api/v1/lives/{liveId}/view`

멤버 · 다른 사람의 스트림 구독. 송출 중에도 가능. 자기 영상은 로컬 미리보기 사용. 실연결 후 사용자별 집계. streamId 생략은 단일 스트림에서만 허용. 복수 대상은 409 STREAM_REQUIRED.

관련 기능　LIVE-05


위치 | 이름 | 필수 | 형식
---|---|---|---
path | liveId | 필수 | string uuid
header | Idempotency-Key | 필수 | string uuid


**요청 본문**　application/json 필수

필드명 뒤 ?는 선택 입력이다.

`{ sdp string, streamId? string uuid }`

~~~json
{
  "sdp": "v=0\r\n…",
  "streamId": "00000000-0000-4000-8000-000000000913"
}
~~~

**성공 200**　`Connection`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "connectionId": "00000000-0000-4000-8000-000000001245",
    "type": "answer",
    "sdp": "v=0\r\n…",
    "streamId": "00000000-0000-4000-8000-000000000913"
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED / VIEWER_LIMIT
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN
404 | NOT_FOUND / STREAM_NOT_FOUND
409 | KEY_REUSED / NOT_LIVE / STREAM_REQUIRED
410 | LIVE_ENDED / LIVE_ENDED



## HTTP-039 · 시청자목록

**변경**　`GET /api/v1/lives/{liveId}/viewers`

참여자 · 계정 기준 중복 제외, 연결 종료 후 명단 갱신 여러 스트림을 보더라도 userId 기준 한 번만 집계.

관련 기능　LIVE-05


위치 | 이름 | 필수 | 형식
---|---|---|---
path | liveId | 필수 | string uuid
query | cursor | 선택 | string
query | limit | 선택 | integer minimum=1 maximum=50 default=20


**성공 200**　`{ items User[], nextCursor string }`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "items": [
      {
        "userId": "00000000-0000-4000-8000-000000000620",
        "name": "플레이어01",
        "avatarUrl": "https://media.example.test/signed-resource"
      }
    ],
    "nextCursor": null
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN
404 | NOT_FOUND



## HTTP-040 · 미디어연결해제

**변경**　`DELETE /api/v1/connections/{connectionId}`

연결본인 · 시청 중단 또는 재협상 전 정리. 그룹 멤버십은 유지 connectionId 하나만 해제. 송출 연결의 유예 만료는 해당 스트림에만 적용.

관련 기능　LIVE-04, LIVE-05


위치 | 이름 | 필수 | 형식
---|---|---|---
path | connectionId | 필수 | string uuid


**성공 200**　`Ack`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "done": true
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN
404 | NOT_FOUND



## HTTP-041 · 방송종료

**변경**　`POST /api/v1/lives/{liveId}/end`

단독 송출자 · 남은 스트림이 본인 것 하나일 때 종료. 복수이면 409 USE_STREAM_END. 반복 호출은 기존 종료 시각. 개별 종료는 087. 세션 상태 검사와 변경은 동일 트랜잭션에서 수행.

관련 기능　LIVE-09


위치 | 이름 | 필수 | 형식
---|---|---|---
path | liveId | 필수 | string uuid
header | Idempotency-Key | 필수 | string uuid


**성공 200**　`{ endedAt string date-time }`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "endedAt": "2026-12-18T09:00:00Z"
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN
404 | NOT_FOUND
409 | KEY_REUSED / NOT_PUBLISHER / USE_STREAM_END



## HTTP-042 · 미션목록

**변경**　`GET /api/v1/lives/{liveId}/missions`

참여자 · 재접속 시 활성 미션 복원 응답 Mission.streamId로 대상 구분.

관련 기능　INTER-01


위치 | 이름 | 필수 | 형식
---|---|---|---
path | liveId | 필수 | string uuid
query | cursor | 선택 | string
query | limit | 선택 | integer minimum=1 maximum=50 default=20


**성공 200**　`{ items Mission[], nextCursor string }`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "items": [
      {
        "missionId": "00000000-0000-4000-8000-000000000943",
        "liveId": "00000000-0000-4000-8000-000000000605",
        "author": {
          "userId": "00000000-0000-4000-8000-000000000620",
          "name": "플레이어01",
          "avatarUrl": "https://media.example.test/signed-resource"
        },
        "text": "좋은 경기!",
        "state": "pending",
        "version": 1,
        "streamId": "00000000-0000-4000-8000-000000000913"
      }
    ],
    "nextCursor": null
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN
404 | NOT_FOUND



## HTTP-043 · 미션제안

**변경**　`POST /api/v1/lives/{liveId}/missions`

시청자 · 전송 실패 시 동일 멱등 키로 재시도. 승인된 이미지 또는 기본 효과 사용 streamId 생략은 단일 스트림에서만 허용. 복수 대상은 409 STREAM_REQUIRED. 대상 스트림의 상태와 참여 권한을 요청 시 재검증.

관련 기능　INTER-01


위치 | 이름 | 필수 | 형식
---|---|---|---
path | liveId | 필수 | string uuid
header | Idempotency-Key | 필수 | string uuid


**요청 본문**　application/json 필수

필드명 뒤 ?는 선택 입력이다.

`{ text string minLength=1 maxLength=100 pattern=\S, winAssetId? string uuid, loseAssetId? string uuid, streamId? string uuid }`

~~~json
{
  "text": "좋은 경기!",
  "streamId": "00000000-0000-4000-8000-000000000913"
}
~~~

**성공 201**　`Mission`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "missionId": "00000000-0000-4000-8000-000000000943",
    "liveId": "00000000-0000-4000-8000-000000000605",
    "author": {
      "userId": "00000000-0000-4000-8000-000000000620",
      "name": "플레이어01",
      "avatarUrl": "https://media.example.test/signed-resource"
    },
    "text": "좋은 경기!",
    "state": "pending",
    "version": 1,
    "streamId": "00000000-0000-4000-8000-000000000913"
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT / TEXT_REJECTED
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN
404 | NOT_FOUND / STREAM_NOT_FOUND
409 | KEY_REUSED / ASSET_PENDING / MISSION_LIMIT / STREAM_REQUIRED



## HTTP-044 · 수락거절

**변경**　`POST /api/v1/missions/{missionId}/decision`

송출자 · pending에서만 처리. 수락하면 accepted, 거절하면 rejected 지정된 스트림 소유자만 가능.

관련 기능　INTER-01


위치 | 이름 | 필수 | 형식
---|---|---|---
path | missionId | 필수 | string uuid
header | Idempotency-Key | 필수 | string uuid


**요청 본문**　application/json 필수

필드명 뒤 ?는 선택 입력이다.

`{ decision string accept/reject, version integer minimum=0 }`

~~~json
{
  "decision": "accept",
  "version": 1
}
~~~

**성공 200**　`Mission`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "missionId": "00000000-0000-4000-8000-000000000943",
    "liveId": "00000000-0000-4000-8000-000000000605",
    "author": {
      "userId": "00000000-0000-4000-8000-000000000620",
      "name": "플레이어01",
      "avatarUrl": "https://media.example.test/signed-resource"
    },
    "text": "좋은 경기!",
    "state": "accepted",
    "version": 2,
    "streamId": "00000000-0000-4000-8000-000000000913"
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN
404 | NOT_FOUND
409 | KEY_REUSED / STATE_CONFLICT



## HTTP-045 · 미션판정

**변경**　`POST /api/v1/missions/{missionId}/result`

대상 스트림 송출자 · accepted 상태와 version 일치 필수. 판정·채팅·effect.play를 한 번 처리. 미션 제안자에게 판정 권한 없음.

관련 기능　INTER-02


위치 | 이름 | 필수 | 형식
---|---|---|---
path | missionId | 필수 | string uuid
header | Idempotency-Key | 필수 | string uuid


**요청 본문**　application/json 필수

필드명 뒤 ?는 선택 입력이다.

`{ result string success/failure, version integer minimum=0 }`

~~~json
{
  "result": "success",
  "version": 2
}
~~~

**성공 200**　`Mission`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "missionId": "00000000-0000-4000-8000-000000000943",
    "liveId": "00000000-0000-4000-8000-000000000605",
    "author": {
      "userId": "00000000-0000-4000-8000-000000000620",
      "name": "플레이어01",
      "avatarUrl": "https://media.example.test/signed-resource"
    },
    "text": "좋은 경기!",
    "state": "success",
    "version": 3,
    "streamId": "00000000-0000-4000-8000-000000000913"
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN
404 | NOT_FOUND
409 | KEY_REUSED / STATE_CONFLICT



## HTTP-046 · 가상후원

**변경**　`POST /api/v1/lives/{liveId}/cheers`

시청자 · 기본 이미지 지원. 결제·잔액 변경 없음. 화면과 채팅에 표시 streamId 생략은 단일 스트림에서만 허용. 복수 대상은 409 STREAM_REQUIRED. 대상 스트림의 상태와 참여 권한을 요청 시 재검증.

관련 기능　INTER-03


위치 | 이름 | 필수 | 형식
---|---|---|---
path | liveId | 필수 | string uuid
header | Idempotency-Key | 필수 | string uuid


**요청 본문**　application/json 필수

필드명 뒤 ?는 선택 입력이다.

`{ message? string minLength=1 maxLength=100 pattern=\S, assetId? string uuid, streamId? string uuid }`

~~~json
{
  "streamId": "00000000-0000-4000-8000-000000000913"
}
~~~

**성공 200**　`{ cheerId string uuid, assetUrl string uri }`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "cheerId": "00000000-0000-4000-8000-000000000692",
    "assetUrl": "https://media.example.test/signed-resource"
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT / TEXT_REJECTED
429 | RATE_LIMITED / CHEER_LIMIT
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN
404 | NOT_FOUND / STREAM_NOT_FOUND
409 | KEY_REUSED / ASSET_PENDING / STREAM_REQUIRED



## HTTP-047 · 이미지업로드

**유지**　`POST /api/v1/assets`

회원 · 파일 실제 형식과 용량 검사. 검수 승인 전 사용 불가

관련 기능　INTER-04, SOCIAL-04, LIVE-00


위치 | 이름 | 필수 | 형식
---|---|---|---
header | Idempotency-Key | 필수 | string uuid


**요청 본문**　multipart/form-data 필수

필드명 뒤 ?는 선택 입력이다.

`{ usage string avatar/room/cheer/win/lose, file string binary }`

**성공 202**　`Asset`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "assetId": "00000000-0000-4000-8000-000000000717",
    "usage": "avatar",
    "status": "pending"
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
409 | KEY_REUSED
413 | FILE_TOO_LARGE
415 | INVALID_IMAGE



## HTTP-048 · 이미지검수조회

**유지**　`GET /api/v1/assets/{assetId}`

소유자 · approved에서만 url 발급. rejected일 때 기본 이미지 유지

관련 기능　INTER-04


위치 | 이름 | 필수 | 형식
---|---|---|---
path | assetId | 필수 | string uuid


**성공 200**　`Asset`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "assetId": "00000000-0000-4000-8000-000000000717",
    "usage": "avatar",
    "status": "pending",
    "url": "https://media.example.test/signed-resource"
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN
404 | NOT_FOUND



## HTTP-049 · 기본효과설정

**변경**　`PUT /api/v1/me/effects`

회원 · 용도·소유자 검사. 전체 교체, 생략한 슬롯은 기본값 개별 변경에는 088 사용.

관련 기능　INTER-04


**요청 본문**　application/json 필수

필드명 뒤 ?는 선택 입력이다.

`{ cheerAssetId? string uuid, winAssetId? string uuid, loseAssetId? string uuid }`

~~~json
{}
~~~

**성공 200**　`Effects`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "cheerUrl": "https://media.example.test/signed-resource",
    "winUrl": "https://media.example.test/signed-resource",
    "loseUrl": "https://media.example.test/signed-resource"
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
409 | CONFLICT / ASSET_PENDING / ASSET_PENDING



## HTTP-050 · 기본효과조회

**유지**　`GET /api/v1/me/effects`

회원 · 업로드 이미지 미설정 시 기본 이미지 URL 반환

관련 기능　INTER-04


**성공 200**　`Effects`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "cheerUrl": "https://media.example.test/signed-resource",
    "winUrl": "https://media.example.test/signed-resource",
    "loseUrl": "https://media.example.test/signed-resource"
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED



## HTTP-051 · 그리기허용

**변경**　`PUT /api/v1/lives/{liveId}/drawing`

송출자 · 차단 시 모든 획 제거 및 새 입력 거부 streamId 생략은 단일 스트림에서만 허용. 복수 대상은 409 STREAM_REQUIRED. 대상 스트림의 상태와 참여 권한을 요청 시 재검증.

관련 기능　INTER-05


위치 | 이름 | 필수 | 형식
---|---|---|---
path | liveId | 필수 | string uuid


**요청 본문**　application/json 필수

필드명 뒤 ?는 선택 입력이다.

`{ enabled boolean, streamId? string uuid }`

~~~json
{
  "enabled": true,
  "streamId": "00000000-0000-4000-8000-000000000913"
}
~~~

**성공 200**　`{ enabled boolean, ttlSec integer minimum=0 }`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "enabled": true,
    "ttlSec": 30
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN
404 | NOT_FOUND / STREAM_NOT_FOUND
410 | LIVE_ENDED
409 | STREAM_REQUIRED



## HTTP-052 · 되감기조회

**변경**　`GET /api/v1/lives/{liveId}/replay`

참여자 · 현재 끝점 기준 과거 거리. 생략 시 유효 범위 조회. 미니 화면은 기존 WebRTC 유지 streamId 생략은 단일 스트림에서만 허용. 복수 대상은 409 STREAM_REQUIRED.

관련 기능　CLIP-01, LIVE-07, LIVE-08


위치 | 이름 | 필수 | 형식
---|---|---|---
path | liveId | 필수 | string uuid
query | offsetMs | 선택 | integer minimum=0 maximum=120000
query | streamId | 선택 | string uuid


**성공 200**　`Window`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "earliestMs": 10000,
    "latestMs": 30000,
    "windowMs": 120000,
    "gaps": [],
    "playlistUrl": "https://media.example.test/signed-resource",
    "expiresAt": "2026-12-18T09:05:00Z",
    "streamId": "00000000-0000-4000-8000-000000000913"
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN
404 | NOT_FOUND / STREAM_NOT_FOUND
409 | BUFFER_EMPTY / STREAM_REQUIRED
416 | OUT_OF_WINDOW
410 | LIVE_ENDED



## HTTP-053 · 편집구간고정

**변경**　`POST /api/v1/lives/{liveId}/edits`

참여자 · 고정 HLS 미리보기. 반환한 만료 시각 또는 라이브 종료 중 이른 시점까지 유효 streamId 생략은 단일 스트림에서만 허용. 복수 대상은 409 STREAM_REQUIRED. 대상 스트림의 상태와 참여 권한을 요청 시 재검증.

관련 기능　CLIP-02


위치 | 이름 | 필수 | 형식
---|---|---|---
path | liveId | 필수 | string uuid
header | Idempotency-Key | 필수 | string uuid
query | streamId | 선택 | string uuid


**성공 200**　`Edit`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "editId": "00000000-0000-4000-8000-000000000595",
    "liveId": "00000000-0000-4000-8000-000000000605",
    "originMs": 10000,
    "anchorMs": 30000,
    "earliestMs": 10000,
    "windowMs": 120000,
    "playlistUrl": "https://media.example.test/signed-resource",
    "expiresAt": "2026-12-18T09:05:00Z",
    "streamId": "00000000-0000-4000-8000-000000000913"
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN
404 | NOT_FOUND / STREAM_NOT_FOUND
409 | KEY_REUSED / BUFFER_EMPTY / STREAM_REQUIRED
410 | LIVE_ENDED



## HTTP-054 · 편집취소

**유지**　`DELETE /api/v1/edits/{editId}`

편집자 · 보호 중인 구간 해제. 이미 생성된 클립은 유지

관련 기능　CLIP-02


위치 | 이름 | 필수 | 형식
---|---|---|---
path | editId | 필수 | string uuid


**성공 200**　`Ack`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "done": true
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN
404 | NOT_FOUND



## HTTP-055 · 클립생성

**변경**　`POST /api/v1/edits/{editId}/clips`

편집자 · 작업 접수 시 원본 구간 확보. 기본 비공개. 준비 완료 후 공개 또는 방 공유 editId로 원본 스트림 고정. 다른 스트림과 혼합 불가.

관련 기능　CLIP-03


위치 | 이름 | 필수 | 형식
---|---|---|---
path | editId | 필수 | string uuid
header | Idempotency-Key | 필수 | string uuid


**요청 본문**　application/json 필수

필드명 뒤 ?는 선택 입력이다.

`{ title string minLength=1 maxLength=80 pattern=\S, startMs integer minimum=0, endMs integer minimum=0 }`

~~~json
{
  "title": "역전 장면",
  "startMs": 10000,
  "endMs": 30000
}
~~~

**성공 202**　`Job`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "jobId": "00000000-0000-4000-8000-000000000488",
    "status": "queued"
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT / CLIP_TOO_SHORT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN
404 | NOT_FOUND
409 | KEY_REUSED / MEDIA_GAP
416 | OUT_OF_WINDOW
410 | EDIT_EXPIRED



## HTTP-056 · 생성상태

**유지**　`GET /api/v1/clip-jobs/{jobId}`

생성자 · ready이면 clipId, failed이면 failureCode 필수. 결과 유실 시 새 작업 대신 상태 조회

관련 기능　CLIP-03


위치 | 이름 | 필수 | 형식
---|---|---|---
path | jobId | 필수 | string uuid


**성공 200**　`Job`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "jobId": "00000000-0000-4000-8000-000000000488",
    "status": "queued"
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN
404 | NOT_FOUND



## HTTP-057 · 인코딩재시도

**유지**　`POST /api/v1/clip-jobs/{jobId}/retry`

생성자 · 실패한 작업만 새 jobId로 재시도. 원본 폐기 시 재시도 불가

관련 기능　CLIP-03


위치 | 이름 | 필수 | 형식
---|---|---|---
path | jobId | 필수 | string uuid
header | Idempotency-Key | 필수 | string uuid


**성공 202**　`Job`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "jobId": "00000000-0000-4000-8000-000000000488",
    "status": "queued"
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN
404 | NOT_FOUND
409 | KEY_REUSED / NOT_FAILED
410 | SOURCE_EXPIRED



## HTTP-058 · 개인보관함

**변경**　`GET /api/v1/me/clips`

회원 · 비공개 포함 본인 소유만 최신순

관련 기능　CLIP-04


위치 | 이름 | 필수 | 형식
---|---|---|---
query | cursor | 선택 | string
query | limit | 선택 | integer minimum=1 maximum=50 default=20


**성공 200**　`{ items Clip[], nextCursor string }`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "items": [
      {
        "clipId": "00000000-0000-4000-8000-000000000597",
        "author": {
          "userId": "00000000-0000-4000-8000-000000000620",
          "name": "플레이어01",
          "avatarUrl": "https://media.example.test/signed-resource"
        },
        "title": "금요일 게임방",
        "thumbnailUrl": "https://media.example.test/signed-resource",
        "durationMs": 20000,
        "visibility": "private",
        "likeCount": 1,
        "commentCount": 1,
        "liked": true,
        "createdAt": "2026-12-18T09:00:00Z",
        "streamId": "00000000-0000-4000-8000-000000000913"
      }
    ],
    "nextCursor": null
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED



## HTTP-059 · 클립수정

**변경**　`PATCH /api/v1/clips/{clipId}`

소유자 · 비공개 변경 시 피드, 외부 공유 링크 및 기존 재생 권한 철회

관련 기능　CLIP-04


위치 | 이름 | 필수 | 형식
---|---|---|---
path | clipId | 필수 | string uuid


**요청 본문**　application/json 필수

필드명 뒤 ?는 선택 입력이다.

`{ title? string minLength=1 maxLength=80 pattern=\S, visibility? string private/public }`

~~~json
{
  "title": "금요일 게임방"
}
~~~

**성공 200**　`Clip`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "clipId": "00000000-0000-4000-8000-000000000597",
    "author": {
      "userId": "00000000-0000-4000-8000-000000000620",
      "name": "플레이어01",
      "avatarUrl": "https://media.example.test/signed-resource"
    },
    "title": "금요일 게임방",
    "thumbnailUrl": "https://media.example.test/signed-resource",
    "durationMs": 20000,
    "visibility": "private",
    "likeCount": 1,
    "commentCount": 1,
    "liked": true,
    "createdAt": "2026-12-18T09:00:00Z",
    "streamId": "00000000-0000-4000-8000-000000000913"
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN
404 | NOT_FOUND
409 | NOT_READY



## HTTP-060 · 클립삭제

**유지**　`DELETE /api/v1/clips/{clipId}`

소유자 · 사용자 확인 후 요청. 공유·피드·재생 접근 즉시 차단

관련 기능　CLIP-04


위치 | 이름 | 필수 | 형식
---|---|---|---
path | clipId | 필수 | string uuid


**성공 200**　`Ack`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "done": true
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN
404 | NOT_FOUND



## HTTP-061 · 방공유

**유지**　`POST /api/v1/rooms/{roomId}/clips`

소유자 · 원본 방 멤버인 생성자만 가능. 비공개 클립은 해당 방에만 명시적 시청 권한 부여

관련 기능　CLIP-03


위치 | 이름 | 필수 | 형식
---|---|---|---
path | roomId | 필수 | string uuid
header | Idempotency-Key | 필수 | string uuid


**요청 본문**　application/json 필수

필드명 뒤 ?는 선택 입력이다.

`{ clipId string uuid }`

~~~json
{
  "clipId": "00000000-0000-4000-8000-000000000597"
}
~~~

**성공 200**　`Message`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "messageId": "00000000-0000-4000-8000-000000000914",
    "conversationId": "00000000-0000-4000-8000-000000001480",
    "seq": 1,
    "author": {
      "userId": "00000000-0000-4000-8000-000000000620",
      "name": "플레이어01",
      "avatarUrl": "https://media.example.test/signed-resource"
    },
    "kind": "clip",
    "createdAt": "2026-12-18T09:00:00Z",
    "clipId": "00000000-0000-4000-8000-000000000597"
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN / NOT_MEMBER
404 | NOT_FOUND
409 | KEY_REUSED



## HTTP-062 · 외부링크발급

**유지**　`POST /api/v1/clips/{clipId}/shares`

소유자 · 공개 클립만 무작위 토큰을 발급. 링크의 fragment로 전달

관련 기능　CLIP-05


위치 | 이름 | 필수 | 형식
---|---|---|---
path | clipId | 필수 | string uuid
header | Idempotency-Key | 필수 | string uuid


**성공 200**　`{ shareId string uuid, url string uri, expiresAt string date-time }`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "shareId": "00000000-0000-4000-8000-000000000704",
    "url": "https://app.example.test/clip#opaque-example-value",
    "expiresAt": "2026-12-25T09:00:00Z"
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN
404 | NOT_FOUND
409 | KEY_REUSED / PRIVATE_CLIP



## HTTP-063 · 공유철회

**유지**　`DELETE /api/v1/clips/{clipId}/shares/{shareId}`

소유자 · 철회된 링크 재사용 차단

관련 기능　CLIP-05


위치 | 이름 | 필수 | 형식
---|---|---|---
path | clipId | 필수 | string uuid
path | shareId | 필수 | string uuid


**성공 200**　`Ack`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "done": true
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN
404 | NOT_FOUND



## HTTP-064 · 외부뷰어

**변경**　`POST /api/v1/shares/resolve`

공개 · 만료·삭제·철회·비공개를 동일하게 처리. 비회원은 읽기 전용

관련 기능　CLIP-05, COMM-02


**요청 본문**　application/json 필수

필드명 뒤 ?는 선택 입력이다.

`{ token string }`

~~~json
{
  "token": "opaque-example-value"
}
~~~

**성공 200**　`Playback`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "clip": {
      "clipId": "00000000-0000-4000-8000-000000000597",
      "author": {
        "userId": "00000000-0000-4000-8000-000000000620",
        "name": "플레이어01",
        "avatarUrl": "https://media.example.test/signed-resource"
      },
      "title": "금요일 게임방",
      "thumbnailUrl": "https://media.example.test/signed-resource",
      "durationMs": 20000,
      "visibility": "public",
      "likeCount": 1,
      "commentCount": 1,
      "liked": false,
      "createdAt": "2026-12-18T09:00:00Z",
      "streamId": "00000000-0000-4000-8000-000000000913"
    },
    "playbackUrl": "https://media.example.test/signed-resource",
    "expiresAt": "2026-12-18T09:05:00Z"
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
404 | SHARE_UNAVAILABLE



## HTTP-065 · 녹화이용권

**유지**　`GET /api/v1/me/entitlements`

회원 · MVP는 free만. plus 300초는 후속이며 결제 API 미포함

관련 기능　CLIP-06


**성공 200**　`{ plan string free, replayWindowMs integer 120000 minimum=0, expiresAt? string date-time }`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "plan": "free",
    "replayWindowMs": 120000,
    "expiresAt": "2026-12-18T09:05:00Z"
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED



## HTTP-066 · 공개피드

**변경**　`GET /api/v1/feed`

회원 · 커뮤니티 탭. 팔로우 관계 없이 공개 클립 조회. 기본 최신순. 인기순은 좋아요 수, 생성시각, clipId 내림차순. 비공개·차단 제외

관련 기능　COMM-01


위치 | 이름 | 필수 | 형식
---|---|---|---
query | cursor | 선택 | string
query | limit | 선택 | integer minimum=1 maximum=50 default=20
query | sort | 선택 | string latest/popular


**성공 200**　`{ items Clip[], nextCursor string }`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "items": [
      {
        "clipId": "00000000-0000-4000-8000-000000000597",
        "author": {
          "userId": "00000000-0000-4000-8000-000000000620",
          "name": "플레이어01",
          "avatarUrl": "https://media.example.test/signed-resource"
        },
        "title": "금요일 게임방",
        "thumbnailUrl": "https://media.example.test/signed-resource",
        "durationMs": 20000,
        "visibility": "public",
        "likeCount": 1,
        "commentCount": 1,
        "liked": true,
        "createdAt": "2026-12-18T09:00:00Z",
        "streamId": "00000000-0000-4000-8000-000000000913"
      }
    ],
    "nextCursor": null
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED



## HTTP-067 · 클립뷰어

**변경**　`GET /api/v1/clips/{clipId}`

회원 · 공개 또는 소유자. 방 공유는 해당 roomId의 현 멤버 여부 확인

관련 기능　COMM-02


위치 | 이름 | 필수 | 형식
---|---|---|---
path | clipId | 필수 | string uuid
query | roomId | 선택 | string uuid


**성공 200**　`Playback`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "clip": {
      "clipId": "00000000-0000-4000-8000-000000000597",
      "author": {
        "userId": "00000000-0000-4000-8000-000000000620",
        "name": "플레이어01",
        "avatarUrl": "https://media.example.test/signed-resource"
      },
      "title": "금요일 게임방",
      "thumbnailUrl": "https://media.example.test/signed-resource",
      "durationMs": 20000,
      "visibility": "public",
      "likeCount": 1,
      "commentCount": 1,
      "liked": true,
      "createdAt": "2026-12-18T09:00:00Z",
      "streamId": "00000000-0000-4000-8000-000000000913"
    },
    "playbackUrl": "https://media.example.test/signed-resource",
    "expiresAt": "2026-12-18T09:05:00Z"
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
404 | NOT_FOUND / CLIP_UNAVAILABLE



## HTTP-068 · 좋아요설정

**유지**　`PUT /api/v1/clips/{clipId}/like`

회원 · 토글 대신 목표 값 지정. 사용자와 클립당 한 건

관련 기능　COMM-03


위치 | 이름 | 필수 | 형식
---|---|---|---
path | clipId | 필수 | string uuid


**요청 본문**　application/json 필수

필드명 뒤 ?는 선택 입력이다.

`{ liked boolean }`

~~~json
{
  "liked": true
}
~~~

**성공 200**　`{ liked boolean, likeCount integer minimum=0 }`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "liked": true,
    "likeCount": 1
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
404 | NOT_FOUND / CLIP_UNAVAILABLE



## HTTP-069 · 댓글목록

**유지**　`GET /api/v1/clips/{clipId}/comments`

회원 · 공개 클립의 미삭제 댓글만 조회

관련 기능　COMM-04


위치 | 이름 | 필수 | 형식
---|---|---|---
path | clipId | 필수 | string uuid
query | cursor | 선택 | string
query | limit | 선택 | integer minimum=1 maximum=50 default=20


**성공 200**　`{ items Comment[], nextCursor string }`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "items": [
      {
        "commentId": "00000000-0000-4000-8000-000000000928",
        "author": {
          "userId": "00000000-0000-4000-8000-000000000620",
          "name": "플레이어01",
          "avatarUrl": "https://media.example.test/signed-resource"
        },
        "text": "좋은 경기!",
        "createdAt": "2026-12-18T09:00:00Z"
      }
    ],
    "nextCursor": null
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
404 | NOT_FOUND / CLIP_UNAVAILABLE



## HTTP-070 · 댓글작성

**유지**　`POST /api/v1/clips/{clipId}/comments`

회원 · 공백·금칙어 거부. 본인이 아닌 작성자에게 한 번 알림

관련 기능　COMM-04


위치 | 이름 | 필수 | 형식
---|---|---|---
path | clipId | 필수 | string uuid
header | Idempotency-Key | 필수 | string uuid


**요청 본문**　application/json 필수

필드명 뒤 ?는 선택 입력이다.

`{ text string minLength=1 maxLength=1000 pattern=\S }`

~~~json
{
  "text": "좋은 경기!"
}
~~~

**성공 201**　`Comment`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "commentId": "00000000-0000-4000-8000-000000000928",
    "author": {
      "userId": "00000000-0000-4000-8000-000000000620",
      "name": "플레이어01",
      "avatarUrl": "https://media.example.test/signed-resource"
    },
    "text": "좋은 경기!",
    "createdAt": "2026-12-18T09:00:00Z"
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT / TEXT_REJECTED
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
404 | NOT_FOUND / CLIP_UNAVAILABLE
409 | KEY_REUSED



## HTTP-071 · 댓글삭제

**유지**　`DELETE /api/v1/comments/{commentId}`

작성자 · 자신의 댓글만 삭제

관련 기능　COMM-04


위치 | 이름 | 필수 | 형식
---|---|---|---
path | commentId | 필수 | string uuid


**성공 200**　`Ack`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "done": true
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN
404 | NOT_FOUND



## HTTP-072 · 팔로우설정

**유지**　`PUT /api/v1/users/{userId}/follow`

회원 · 신규 팔로우만 알림. 양방향이면 친구로 등록, 해제 시 DM 전송 중단

관련 기능　COMM-05


위치 | 이름 | 필수 | 형식
---|---|---|---
path | userId | 필수 | string uuid


**요청 본문**　application/json 필수

필드명 뒤 ?는 선택 입력이다.

`{ following boolean }`

~~~json
{
  "following": true
}
~~~

**성공 200**　`{ following boolean, mutual boolean }`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "following": true,
    "mutual": true
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT / SELF_FOLLOW
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
404 | NOT_FOUND
403 | BLOCKED



## HTTP-073 · 차단설정

**유지**　`PUT /api/v1/users/{userId}/block`

회원 · 차단 시 양쪽 팔로우 해제, DM·초대 차단. 해제 시 관계 자동 복원 없음

관련 기능　COMM-05, SOCIAL-03


위치 | 이름 | 필수 | 형식
---|---|---|---
path | userId | 필수 | string uuid


**요청 본문**　application/json 필수

필드명 뒤 ?는 선택 입력이다.

`{ blocked boolean }`

~~~json
{
  "blocked": true
}
~~~

**성공 200**　`{ blocked boolean }`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "blocked": true
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT / SELF_BLOCK
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
404 | NOT_FOUND



## HTTP-074 · 팔로우목록

**유지**　`GET /api/v1/me/follows`

회원 · 그룹 초대 후보는 followers 사용

관련 기능　LIVE-00, COMM-05


위치 | 이름 | 필수 | 형식
---|---|---|---
query | cursor | 선택 | string
query | limit | 선택 | integer minimum=1 maximum=50 default=20
query | direction | 필수 | string followers/following


**성공 200**　`{ items User[], nextCursor string }`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "items": [
      {
        "userId": "00000000-0000-4000-8000-000000000620",
        "name": "플레이어01",
        "avatarUrl": "https://media.example.test/signed-resource"
      }
    ],
    "nextCursor": null
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED



## HTTP-075 · 친구목록

**변경**　`GET /api/v1/friends`

회원 · 맞팔로우만. 접근할 수 없는 방의 라이브 정보는 생략 live가 있으면 친구 본인의 streamId를 함께 반환.

관련 기능　SOCIAL-01


위치 | 이름 | 필수 | 형식
---|---|---|---
query | cursor | 선택 | string
query | limit | 선택 | integer minimum=1 maximum=50 default=20


**성공 200**　`{ items Friend[], nextCursor string }`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "items": [
      {
        "user": {
          "userId": "00000000-0000-4000-8000-000000000620",
          "name": "플레이어01",
          "avatarUrl": "https://media.example.test/signed-resource"
        },
        "online": true
      }
    ],
    "nextCursor": null
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED



## HTTP-076 · 친구초대발급

**유지**　`POST /api/v1/friend-invites`

회원 · 가입 복귀 경로에 일회용 토큰을 유지하고 초대한 계정은 서버에서 결정

관련 기능　SOCIAL-02


위치 | 이름 | 필수 | 형식
---|---|---|---
header | Idempotency-Key | 필수 | string uuid


**성공 200**　`{ url string uri, expiresAt string date-time }`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "url": "https://app.example.test/friend#opaque-example-value",
    "expiresAt": "2026-12-25T09:00:00Z"
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
409 | KEY_REUSED



## HTTP-077 · 친구초대수락

**유지**　`POST /api/v1/friend-invites/accept`

회원 · 초대 경유 신규 가입자는 동의 후 초대자를 팔로우. 기존 계정은 프로필 이동만

관련 기능　SOCIAL-02


위치 | 이름 | 필수 | 형식
---|---|---|---
header | Idempotency-Key | 필수 | string uuid


**요청 본문**　application/json 필수

필드명 뒤 ?는 선택 입력이다.

`{ token string }`

~~~json
{
  "token": "opaque-example-value"
}
~~~

**성공 200**　`{ inviterId string uuid, following boolean }`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "inviterId": "00000000-0000-4000-8000-000000000942",
    "following": true
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
409 | KEY_REUSED
410 | INVITE_EXPIRED
403 | BLOCKED



## HTTP-078 · 사용자프로필

**유지**　`GET /api/v1/users/{userId}`

회원 · 이메일은 본인 정보에서만 반환

관련 기능　SOCIAL-04


위치 | 이름 | 필수 | 형식
---|---|---|---
path | userId | 필수 | string uuid


**성공 200**　`Profile`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "user": {
      "userId": "00000000-0000-4000-8000-000000000620",
      "name": "플레이어01",
      "avatarUrl": "https://media.example.test/signed-resource"
    },
    "bio": "함께 플레이해요",
    "followerCount": 1,
    "followingCount": 1,
    "following": true,
    "mutual": true,
    "blocked": true
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
404 | NOT_FOUND / PROFILE_UNAVAILABLE



## HTTP-079 · 프로필클립

**변경**　`GET /api/v1/users/{userId}/clips`

회원 · 공개 클립만 최신순

관련 기능　SOCIAL-04


위치 | 이름 | 필수 | 형식
---|---|---|---
path | userId | 필수 | string uuid
query | cursor | 선택 | string
query | limit | 선택 | integer minimum=1 maximum=50 default=20


**성공 200**　`{ items Clip[], nextCursor string }`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "items": [
      {
        "clipId": "00000000-0000-4000-8000-000000000597",
        "author": {
          "userId": "00000000-0000-4000-8000-000000000620",
          "name": "플레이어01",
          "avatarUrl": "https://media.example.test/signed-resource"
        },
        "title": "금요일 게임방",
        "thumbnailUrl": "https://media.example.test/signed-resource",
        "durationMs": 20000,
        "visibility": "public",
        "likeCount": 1,
        "commentCount": 1,
        "liked": true,
        "createdAt": "2026-12-18T09:00:00Z",
        "streamId": "00000000-0000-4000-8000-000000000913"
      }
    ],
    "nextCursor": null
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
404 | NOT_FOUND / PROFILE_UNAVAILABLE



## HTTP-080 · 프로필수정

**변경**　`PATCH /api/v1/me`

회원 · 이름 중복과 이미지 소유권 검사. 이미지 교체와 삭제 동시 지정 금지 닉네임 변경 전 082 사용 가능.

관련 기능　SOCIAL-04


**요청 본문**　application/json 필수

필드명 뒤 ?는 선택 입력이다.

`{ name? string minLength=2 maxLength=20 pattern=\S, avatarId? string uuid, bio? string maxLength=300, removeAvatar? boolean }`

~~~json
{
  "name": "플레이어01",
  "bio": "함께 플레이해요"
}
~~~

**성공 200**　`Me`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "user": {
      "userId": "00000000-0000-4000-8000-000000000620",
      "name": "플레이어01",
      "avatarUrl": "https://media.example.test/signed-resource"
    },
    "email": "user@example.test",
    "bio": "함께 플레이해요",
    "providers": [
      "email"
    ]
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
409 | NAME_TAKEN / ASSET_PENDING



## HTTP-081 · 소켓접속권

**유지**　`POST /api/v1/realtime/tickets`

회원 · 30초 이내 1회용. 발급 세션에 귀속. WebSocket 최초 프레임으로 전달

관련 기능　LIVE-06, INTER-05, SOCIAL-03


**성공 200**　`{ ticket string, expiresInSec integer minimum=0 }`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000950",
  "data": {
    "ticket": "opaque-example-value",
    "expiresInSec": 30
  },
  "ok": true
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED



## HTTP-082 · 닉네임 사용 가능 여부

**신규**　`POST /api/v1/auth/names/check`

공개 · 공백 제거·NFC·2~20자. 사용 중이면 200 available=false. 토큰이 있으면 본인 이름 제외. 계정 정보 미반환, 요청 제한 적용.

관련 기능　LOGIN-02, SOCIAL-04


**요청 본문**　application/json 필수

필드명 뒤 ?는 선택 입력이다.

`{ name string minLength=2 maxLength=20 pattern=\S }`

~~~json
{
  "name": "플레이어01"
}
~~~

**성공 200**　`{ available boolean }`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000913",
  "ok": true,
  "data": {
    "available": true
  }
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED



## HTTP-083 · 초대 미리보기

**신규**　`POST /api/v1/invites/preview`

회원 · 로그인 후 링크를 소비하지 않고 최소 정보만 조회. 025에서 수락. 멤버와 대화 내역은 제외.

관련 기능　LIVE-03


**요청 본문**　application/json 필수

필드명 뒤 ?는 선택 입력이다.

`{ token string minLength=1 }`

~~~json
{
  "token": "opaque-invite"
}
~~~

**성공 200**　`{ title string minLength=1 maxLength=80 pattern=\S, memberCount integer minimum=0, expiresAt string date-time }`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000913",
  "ok": true,
  "data": {
    "title": "오늘의 협동 플레이",
    "memberCount": 1,
    "expiresAt": "2026-12-18T09:05:00Z"
  }
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN
410 | INVITE_EXPIRED



## HTTP-084 · 친구·클립 검색

**신규**　`GET /api/v1/search`

회원 · type별 개별 요청. friends는 맞팔 닉네임, clips는 공개 클립 제목. NFC 정규화 후 대소문자 무시 부분 일치. 차단 제외 후 최신순, 동률은 ID순. 친구는 이름·ID순. 검색어와 유형 변경 시 커서 폐기.

관련 기능　HOME-01, COMM-01, SOCIAL-01


위치 | 이름 | 필수 | 형식
---|---|---|---
query | q | 필수 | string minLength=1 maxLength=80 pattern=\S
query | type | 필수 | string friends/clips
query | cursor | 선택 | string
query | limit | 선택 | integer minimum=1 maximum=50 default=20


**성공 200**　`{ items User[], nextCursor? string, type string friends } 또는 { items Clip[], nextCursor? string, type string clips }`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000913",
  "ok": true,
  "data": {
    "items": [
      {
        "userId": "00000000-0000-4000-8000-000000000620",
        "name": "플레이어01"
      }
    ],
    "type": "friends"
  }
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED



## HTTP-085 · 보낸 초대 조회

**신규**　`GET /api/v1/rooms/{roomId}/invitations`

방장 · 만료 전 pending 직접 초대만 최신순 조회. recipientId 기준 보냄 표시. 원본 토큰·링크 미반환.

관련 기능　LIVE-02


위치 | 이름 | 필수 | 형식
---|---|---|---
path | roomId | 필수 | string uuid
query | cursor | 선택 | string
query | limit | 선택 | integer minimum=1 maximum=50 default=20


**성공 200**　`{ items Invite[], nextCursor? string }`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000913",
  "ok": true,
  "data": {
    "items": [
      {
        "invitationId": "00000000-0000-4000-8000-000000001266",
        "roomId": "00000000-0000-4000-8000-000000000618",
        "expiresAt": "2026-12-18T09:05:00Z",
        "status": "pending"
      }
    ]
  }
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN
404 | NOT_FOUND



## HTTP-086 · 추가 송출 등록

**신규**　`POST /api/v1/lives/{liveId}/streams`

멤버 · 진행 중인 세션에 사용자당 하나. preparing 반환 후 036·037 호출. 제목 생략 시 방 이름, 게임명 생략 시 기타. 60초 내 미송출 시 개별 종료. 세션 상태 검사와 변경은 동일 트랜잭션에서 수행.

관련 기능　LIVE-01, LIVE-04, LIVE-05


위치 | 이름 | 필수 | 형식
---|---|---|---
path | liveId | 필수 | string uuid
header | Idempotency-Key | 필수 | string uuid


**요청 본문**　application/json 필수

필드명 뒤 ?는 선택 입력이다.

`{ title? string minLength=1 maxLength=80 pattern=\S, gameName? string minLength=1 maxLength=60 pattern=\S }`

~~~json
{}
~~~

**성공 201**　`Stream`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000913",
  "ok": true,
  "data": {
    "streamId": "00000000-0000-4000-8000-000000000913",
    "liveId": "00000000-0000-4000-8000-000000000605",
    "publisher": {
      "userId": "00000000-0000-4000-8000-000000000620",
      "name": "플레이어01"
    },
    "state": "preparing",
    "title": "오늘의 협동 플레이",
    "gameName": "게임 이름",
    "startedAt": "2026-12-18T09:00:00Z",
    "drawingEnabled": true
  }
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN
404 | NOT_FOUND
409 | STREAM_EXISTS / LIVE_ENDED / KEY_REUSED



## HTTP-087 · 내 송출 종료

**신규**　`DELETE /api/v1/lives/{liveId}/streams/{streamId}`

해당 송출자 · 본인 스트림만 제거. 다른 송출·수신 유지. 마지막이면 세션 종료. 같은 키 재시도는 최초 응답 재사용. 세션 상태 검사와 변경은 동일 트랜잭션에서 수행.

관련 기능　LIVE-09, LIVE-05


위치 | 이름 | 필수 | 형식
---|---|---|---
path | liveId | 필수 | string uuid
path | streamId | 필수 | string uuid
header | Idempotency-Key | 필수 | string uuid


**성공 200**　`{ streamId string uuid, liveEnded boolean, revision integer minimum=0 }`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000913",
  "ok": true,
  "data": {
    "streamId": "00000000-0000-4000-8000-000000000913",
    "liveEnded": false,
    "revision": 2
  }
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN
404 | STREAM_NOT_FOUND
409 | KEY_REUSED



## HTTP-088 · 효과 개별 변경

**신규**　`PATCH /api/v1/me/effects/{slot}`

회원 · cheer·win·lose 중 한 슬롯만 변경. 승인된 본인 이미지의 용도가 일치해야 함. reset=true로 기본값 복원. 나머지 두 슬롯 유지.

관련 기능　INTER-04


위치 | 이름 | 필수 | 형식
---|---|---|---
path | slot | 필수 | string cheer/win/lose
header | Idempotency-Key | 필수 | string uuid


**요청 본문**　application/json 필수

필드명 뒤 ?는 선택 입력이다.

`{ assetId string uuid } 또는 { reset boolean True }`

~~~json
{
  "assetId": "00000000-0000-4000-8000-000000000913"
}
~~~

~~~json
{
  "reset": true
}
~~~

**성공 200**　`Effects`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000913",
  "ok": true,
  "data": {
    "cheerUrl": "https://media.example.test/signed-resource",
    "winUrl": "https://media.example.test/signed-resource",
    "loseUrl": "https://media.example.test/signed-resource"
  }
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
403 | FORBIDDEN
404 | NOT_FOUND
409 | KEY_REUSED / ASSET_NOT_READY



## HTTP-089 · 계정 신고 접수

**신규**　`PUT /api/v1/users/{userId}/report`

회원 · 본인 외의 계정을 신고. 동일 대상 재접수 시 본인의 직전 신고를 갱신한다. 신고 사유나 상세 내용은 공개되지 않는다.

관련 기능　SOCIAL-01


위치 | 이름 | 필수 | 형식
---|---|---|---
path | userId | 필수 | string uuid


**요청 본문**　application/json 필수

필드명 뒤 ?는 선택 입력이다.

`{ reason string abuse/image/content/impersonation/other, detail string maxLength=500 }`

~~~json
{
  "reason": "abuse",
  "detail": "신고 내용"
}
~~~

**성공 200**　`{ received boolean }`

~~~json
{
  "requestId": "00000000-0000-4000-8000-000000000913",
  "ok": true,
  "data": {
    "received": true
  }
}
~~~

오류 | 코드
---|---
400 | INVALID_INPUT
429 | RATE_LIMITED
500 | INTERNAL_ERROR
503 | UNAVAILABLE
401 | UNAUTHORIZED
404 | NOT_FOUND



## session.auth

클라이언트 → 서버

`{ clientEventId string uuid, type string session.auth, payload { ticket string } }`

~~~json
{
  "clientEventId": "00000000-0000-4000-8000-000000001326",
  "type": "session.auth",
  "payload": {
    "ticket": "opaque-example-value"
  }
}
~~~


## session.ready

서버 → 클라이언트

`{ eventId string uuid, createdAt string date-time, type string session.ready, payload { connectionId string uuid, heartbeatSec integer minimum=0 } }`

~~~json
{
  "eventId": "00000000-0000-4000-8000-000000000719",
  "createdAt": "2026-12-18T09:00:00Z",
  "type": "session.ready",
  "payload": {
    "connectionId": "00000000-0000-4000-8000-000000001245",
    "heartbeatSec": 25
  }
}
~~~


## subscription.add

클라이언트 → 서버

`{ clientEventId string uuid, type string subscription.add, payload { topic string conversation/live/personal, resourceId string uuid, afterSeq? integer minimum=0 } }`

~~~json
{
  "clientEventId": "00000000-0000-4000-8000-000000001326",
  "type": "subscription.add",
  "payload": {
    "topic": "conversation",
    "resourceId": "00000000-0000-4000-8000-000000001045"
  }
}
~~~


## subscription.ready

서버 → 클라이언트

`{ eventId string uuid, createdAt string date-time, type string subscription.ready, payload { topic string conversation/live/personal, resourceId string uuid, lastSeq? integer minimum=0 } }`

~~~json
{
  "eventId": "00000000-0000-4000-8000-000000000719",
  "createdAt": "2026-12-18T09:00:00Z",
  "type": "subscription.ready",
  "payload": {
    "topic": "conversation",
    "resourceId": "00000000-0000-4000-8000-000000001045"
  }
}
~~~


## subscription.remove

클라이언트 → 서버

`{ clientEventId string uuid, type string subscription.remove, payload { topic string conversation/live/personal, resourceId string uuid } }`

~~~json
{
  "clientEventId": "00000000-0000-4000-8000-000000001326",
  "type": "subscription.remove",
  "payload": {
    "topic": "conversation",
    "resourceId": "00000000-0000-4000-8000-000000001045"
  }
}
~~~


## message.send

클라이언트 → 서버

`{ clientEventId string uuid, type string message.send, payload { conversationId string uuid, text string minLength=1 maxLength=1000 pattern=\S, liveId? string uuid } }`

~~~json
{
  "clientEventId": "00000000-0000-4000-8000-000000001326",
  "type": "message.send",
  "payload": {
    "conversationId": "00000000-0000-4000-8000-000000001480",
    "text": "좋은 경기!"
  }
}
~~~


## message.created

서버 → 클라이언트

`{ eventId string uuid, createdAt string date-time, type string message.created, payload Message }`

~~~json
{
  "eventId": "00000000-0000-4000-8000-000000000719",
  "createdAt": "2026-12-18T09:00:00Z",
  "type": "message.created",
  "payload": {
    "messageId": "00000000-0000-4000-8000-000000000914",
    "conversationId": "00000000-0000-4000-8000-000000001480",
    "seq": 1,
    "author": {
      "userId": "00000000-0000-4000-8000-000000000620",
      "name": "플레이어01",
      "avatarUrl": "https://media.example.test/signed-resource"
    },
    "kind": "text",
    "text": "좋은 경기!",
    "createdAt": "2026-12-18T09:00:00Z"
  }
}
~~~


## conversation.read

서버 → 클라이언트

`{ eventId string uuid, createdAt string date-time, type string conversation.read, payload { conversationId string uuid, userId string uuid, lastReadSeq integer minimum=0 } }`

~~~json
{
  "eventId": "00000000-0000-4000-8000-000000000719",
  "createdAt": "2026-12-18T09:00:00Z",
  "type": "conversation.read",
  "payload": {
    "conversationId": "00000000-0000-4000-8000-000000001480",
    "userId": "00000000-0000-4000-8000-000000000620",
    "lastReadSeq": 1
  }
}
~~~


## notification.created

서버 → 클라이언트

`{ eventId string uuid, createdAt string date-time, type string notification.created, payload Notice }`

~~~json
{
  "eventId": "00000000-0000-4000-8000-000000000719",
  "createdAt": "2026-12-18T09:00:00Z",
  "type": "notification.created",
  "payload": {
    "notificationId": "00000000-0000-4000-8000-000000001460",
    "kind": "roomInvite",
    "resourceId": "00000000-0000-4000-8000-000000001045",
    "createdAt": "2026-12-18T09:00:00Z"
  }
}
~~~


## presence.changed

서버 → 클라이언트

`{ eventId string uuid, createdAt string date-time, type string presence.changed, payload { userId string uuid, online boolean } }`

~~~json
{
  "eventId": "00000000-0000-4000-8000-000000000719",
  "createdAt": "2026-12-18T09:00:00Z",
  "type": "presence.changed",
  "payload": {
    "userId": "00000000-0000-4000-8000-000000000620",
    "online": true
  }
}
~~~


## room.member

서버 → 클라이언트

`{ eventId string uuid, createdAt string date-time, type string room.member, payload { roomId string uuid, userId string uuid, action string join/leave/kick/transfer } }`

~~~json
{
  "eventId": "00000000-0000-4000-8000-000000000719",
  "createdAt": "2026-12-18T09:00:00Z",
  "type": "room.member",
  "payload": {
    "roomId": "00000000-0000-4000-8000-000000000618",
    "userId": "00000000-0000-4000-8000-000000000620",
    "action": "join"
  }
}
~~~


## room.deleted

서버 → 클라이언트

`{ eventId string uuid, createdAt string date-time, type string room.deleted, payload { roomId string uuid, restoreUntil string date-time } }`

~~~json
{
  "eventId": "00000000-0000-4000-8000-000000000719",
  "createdAt": "2026-12-18T09:00:00Z",
  "type": "room.deleted",
  "payload": {
    "roomId": "00000000-0000-4000-8000-000000000618",
    "restoreUntil": "2026-12-25T09:00:00Z"
  }
}
~~~


## live.changed

서버 → 클라이언트

`{ eventId string uuid, createdAt string date-time, type string live.changed, payload Live }`

~~~json
{
  "eventId": "00000000-0000-4000-8000-000000000719",
  "createdAt": "2026-12-18T09:00:00Z",
  "type": "live.changed",
  "payload": {
    "liveId": "00000000-0000-4000-8000-000000000605",
    "roomId": "00000000-0000-4000-8000-000000000618",
    "publisher": {
      "userId": "00000000-0000-4000-8000-000000000620",
      "name": "플레이어01",
      "avatarUrl": "https://media.example.test/signed-resource"
    },
    "state": "live",
    "startedAt": "2026-12-18T09:00:00Z",
    "viewerCount": 1,
    "drawingEnabled": true,
    "streams": [
      {
        "streamId": "00000000-0000-4000-8000-000000000913",
        "liveId": "00000000-0000-4000-8000-000000000605",
        "publisher": {
          "userId": "00000000-0000-4000-8000-000000000620",
          "name": "플레이어01",
          "avatarUrl": "https://media.example.test/signed-resource"
        },
        "state": "live",
        "title": "오늘의 협동 플레이",
        "gameName": "게임 이름",
        "startedAt": "2026-12-18T09:00:00Z",
        "drawingEnabled": true
      }
    ],
    "revision": 1,
    "title": "오늘의 협동 플레이",
    "gameName": "게임 이름"
  }
}
~~~


## live.viewers

서버 → 클라이언트

`{ eventId string uuid, createdAt string date-time, type string live.viewers, payload { liveId string uuid, viewerCount integer minimum=0 } }`

~~~json
{
  "eventId": "00000000-0000-4000-8000-000000000719",
  "createdAt": "2026-12-18T09:00:00Z",
  "type": "live.viewers",
  "payload": {
    "liveId": "00000000-0000-4000-8000-000000000605",
    "viewerCount": 1
  }
}
~~~


## mission.changed

서버 → 클라이언트

`{ eventId string uuid, createdAt string date-time, type string mission.changed, payload Mission }`

~~~json
{
  "eventId": "00000000-0000-4000-8000-000000000719",
  "createdAt": "2026-12-18T09:00:00Z",
  "type": "mission.changed",
  "payload": {
    "missionId": "00000000-0000-4000-8000-000000000943",
    "liveId": "00000000-0000-4000-8000-000000000605",
    "author": {
      "userId": "00000000-0000-4000-8000-000000000620",
      "name": "플레이어01",
      "avatarUrl": "https://media.example.test/signed-resource"
    },
    "text": "좋은 경기!",
    "state": "pending",
    "version": 1,
    "streamId": "00000000-0000-4000-8000-000000000913"
  }
}
~~~


## effect.play

서버 → 클라이언트

`{ eventId string uuid, createdAt string date-time, type string effect.play, payload { liveId string uuid, missionId string uuid, result string success/failure, effect string ink/stone/custom, assetUrl? string uri, expiresAt string date-time, streamId string uuid } }`

~~~json
{
  "eventId": "00000000-0000-4000-8000-000000000719",
  "createdAt": "2026-12-18T09:00:00Z",
  "type": "effect.play",
  "payload": {
    "liveId": "00000000-0000-4000-8000-000000000605",
    "missionId": "00000000-0000-4000-8000-000000000943",
    "result": "success",
    "effect": "ink",
    "expiresAt": "2026-12-18T09:05:00Z",
    "streamId": "00000000-0000-4000-8000-000000000913"
  }
}
~~~


## cheer.created

서버 → 클라이언트

`{ eventId string uuid, createdAt string date-time, type string cheer.created, payload { liveId string uuid, cheerId string uuid, sender User, message? string minLength=1 maxLength=1000 pattern=\S, assetUrl string uri, streamId string uuid } }`

~~~json
{
  "eventId": "00000000-0000-4000-8000-000000000719",
  "createdAt": "2026-12-18T09:00:00Z",
  "type": "cheer.created",
  "payload": {
    "liveId": "00000000-0000-4000-8000-000000000605",
    "cheerId": "00000000-0000-4000-8000-000000000692",
    "sender": {
      "userId": "00000000-0000-4000-8000-000000000620",
      "name": "플레이어01",
      "avatarUrl": "https://media.example.test/signed-resource"
    },
    "assetUrl": "https://media.example.test/signed-resource",
    "streamId": "00000000-0000-4000-8000-000000000913"
  }
}
~~~


## drawing.settings

서버 → 클라이언트

`{ eventId string uuid, createdAt string date-time, type string drawing.settings, payload { liveId string uuid, enabled boolean, ttlSec integer minimum=0, streamId string uuid } }`

~~~json
{
  "eventId": "00000000-0000-4000-8000-000000000719",
  "createdAt": "2026-12-18T09:00:00Z",
  "type": "drawing.settings",
  "payload": {
    "liveId": "00000000-0000-4000-8000-000000000605",
    "enabled": true,
    "ttlSec": 30,
    "streamId": "00000000-0000-4000-8000-000000000913"
  }
}
~~~


## drawing.stroke

클라이언트 → 서버

`{ clientEventId string uuid, type string drawing.stroke, payload { liveId string uuid, strokeId string uuid, points Point[], color string pattern=^#[a-fA-F0-9]{6}$, width integer minimum=1 maximum=25, streamId string uuid } }`

~~~json
{
  "clientEventId": "00000000-0000-4000-8000-000000001326",
  "type": "drawing.stroke",
  "payload": {
    "liveId": "00000000-0000-4000-8000-000000000605",
    "strokeId": "00000000-0000-4000-8000-000000000837",
    "points": [
      {
        "x": 0.4,
        "y": 0.4
      }
    ],
    "color": "#52f4d0",
    "width": 5,
    "streamId": "00000000-0000-4000-8000-000000000913"
  }
}
~~~


## drawing.created

서버 → 클라이언트

`{ eventId string uuid, createdAt string date-time, type string drawing.created, payload { liveId string uuid, strokeId string uuid, authorId string uuid, points Point[], color string pattern=^#[a-fA-F0-9]{6}$, width integer minimum=1 maximum=25, expiresAt string date-time, streamId string uuid } }`

~~~json
{
  "eventId": "00000000-0000-4000-8000-000000000719",
  "createdAt": "2026-12-18T09:00:00Z",
  "type": "drawing.created",
  "payload": {
    "liveId": "00000000-0000-4000-8000-000000000605",
    "strokeId": "00000000-0000-4000-8000-000000000837",
    "authorId": "00000000-0000-4000-8000-000000000832",
    "points": [
      {
        "x": 0.4,
        "y": 0.4
      }
    ],
    "color": "#52f4d0",
    "width": 5,
    "expiresAt": "2026-12-18T09:00:30Z",
    "streamId": "00000000-0000-4000-8000-000000000913"
  }
}
~~~


## drawing.remove

클라이언트 → 서버

`{ clientEventId string uuid, type string drawing.remove, payload { liveId string uuid, strokeId string uuid, streamId string uuid } }`

~~~json
{
  "clientEventId": "00000000-0000-4000-8000-000000001326",
  "type": "drawing.remove",
  "payload": {
    "liveId": "00000000-0000-4000-8000-000000000605",
    "strokeId": "00000000-0000-4000-8000-000000000837",
    "streamId": "00000000-0000-4000-8000-000000000913"
  }
}
~~~


## drawing.removed

서버 → 클라이언트

`{ eventId string uuid, createdAt string date-time, type string drawing.removed, payload { liveId string uuid, strokeId string uuid, streamId string uuid } }`

~~~json
{
  "eventId": "00000000-0000-4000-8000-000000000719",
  "createdAt": "2026-12-18T09:00:00Z",
  "type": "drawing.removed",
  "payload": {
    "liveId": "00000000-0000-4000-8000-000000000605",
    "strokeId": "00000000-0000-4000-8000-000000000837",
    "streamId": "00000000-0000-4000-8000-000000000913"
  }
}
~~~


## drawing.clear

클라이언트 → 서버

`{ clientEventId string uuid, type string drawing.clear, payload { liveId string uuid, streamId string uuid } }`

~~~json
{
  "clientEventId": "00000000-0000-4000-8000-000000001326",
  "type": "drawing.clear",
  "payload": {
    "liveId": "00000000-0000-4000-8000-000000000605",
    "streamId": "00000000-0000-4000-8000-000000000913"
  }
}
~~~


## drawing.cleared

서버 → 클라이언트

`{ eventId string uuid, createdAt string date-time, type string drawing.cleared, payload { liveId string uuid, streamId string uuid } }`

~~~json
{
  "eventId": "00000000-0000-4000-8000-000000000719",
  "createdAt": "2026-12-18T09:00:00Z",
  "type": "drawing.cleared",
  "payload": {
    "liveId": "00000000-0000-4000-8000-000000000605",
    "streamId": "00000000-0000-4000-8000-000000000913"
  }
}
~~~


## clip.job

서버 → 클라이언트

`{ eventId string uuid, createdAt string date-time, type string clip.job, payload Job }`

~~~json
{
  "eventId": "00000000-0000-4000-8000-000000000719",
  "createdAt": "2026-12-18T09:00:00Z",
  "type": "clip.job",
  "payload": {
    "jobId": "00000000-0000-4000-8000-000000000488",
    "status": "queued"
  }
}
~~~


## ack

서버 → 클라이언트

`{ eventId string uuid, createdAt string date-time, type string ack, payload { clientEventId string uuid, resourceId? string uuid, seq? integer minimum=0 } }`

~~~json
{
  "eventId": "00000000-0000-4000-8000-000000000719",
  "createdAt": "2026-12-18T09:00:00Z",
  "type": "ack",
  "payload": {
    "clientEventId": "00000000-0000-4000-8000-000000001326"
  }
}
~~~


## error

서버 → 클라이언트

`{ eventId string uuid, createdAt string date-time, type string error, payload { clientEventId? string uuid, code string, message string, retryAfterSec? integer minimum=0 } }`

~~~json
{
  "eventId": "00000000-0000-4000-8000-000000000719",
  "createdAt": "2026-12-18T09:00:00Z",
  "type": "error",
  "payload": {
    "code": "FORBIDDEN",
    "message": "연결을 확인해 주세요."
  }
}
~~~


## stream.joined

서버 → 클라이언트

`{ eventId string uuid, createdAt string date-time, type string stream.joined, payload { liveId string uuid, revision integer minimum=0, stream Stream } }`

~~~json
{
  "eventId": "00000000-0000-4000-8000-000000000920",
  "createdAt": "2026-12-18T09:00:00Z",
  "type": "stream.joined",
  "payload": {
    "liveId": "00000000-0000-4000-8000-000000000605",
    "revision": 2,
    "stream": {
      "streamId": "00000000-0000-4000-8000-000000000913",
      "liveId": "00000000-0000-4000-8000-000000000605",
      "publisher": {
        "userId": "00000000-0000-4000-8000-000000000620",
        "name": "플레이어01"
      },
      "state": "live",
      "title": "오늘의 협동 플레이",
      "gameName": "게임 이름",
      "startedAt": "2026-12-18T09:00:00Z",
      "drawingEnabled": true
    }
  }
}
~~~


## stream.updated

서버 → 클라이언트

`{ eventId string uuid, createdAt string date-time, type string stream.updated, payload { liveId string uuid, revision integer minimum=0, stream Stream } }`

~~~json
{
  "eventId": "00000000-0000-4000-8000-000000000921",
  "createdAt": "2026-12-18T09:00:00Z",
  "type": "stream.updated",
  "payload": {
    "liveId": "00000000-0000-4000-8000-000000000605",
    "revision": 3,
    "stream": {
      "streamId": "00000000-0000-4000-8000-000000000913",
      "liveId": "00000000-0000-4000-8000-000000000605",
      "publisher": {
        "userId": "00000000-0000-4000-8000-000000000620",
        "name": "플레이어01"
      },
      "state": "live",
      "title": "오늘의 협동 플레이",
      "gameName": "게임 이름",
      "startedAt": "2026-12-18T09:00:00Z",
      "drawingEnabled": true
    }
  }
}
~~~


## stream.left

서버 → 클라이언트

`{ eventId string uuid, createdAt string date-time, type string stream.left, payload { liveId string uuid, revision integer minimum=0, streamId string uuid } }`

~~~json
{
  "eventId": "00000000-0000-4000-8000-000000000922",
  "createdAt": "2026-12-18T09:00:00Z",
  "type": "stream.left",
  "payload": {
    "liveId": "00000000-0000-4000-8000-000000000605",
    "revision": 4,
    "streamId": "00000000-0000-4000-8000-000000000913"
  }
}
~~~


## User


필드 | 필수 | 형식 | 설명
---|---|---|---
userId | 필수 | string uuid | 
name | 필수 | string minLength=2 maxLength=20 pattern=\S | 공개 닉네임
avatarUrl | 선택 | string uri | 



## Me


필드 | 필수 | 형식 | 설명
---|---|---|---
user | 필수 | User | 
email | 필수 | string email maxLength=254 | 
bio | 필수 | string maxLength=300 | 
providers | 필수 | string email/kakao/google[] | 



## Session


필드 | 필수 | 형식 | 설명
---|---|---|---
me | 필수 | Me | 
accessToken | 필수 | string | 사용 예시 전용. 다음 요청부터 Bearer로 전송
expiresIn | 필수 | integer minimum=0 | 남은 초



## Profile


필드 | 필수 | 형식 | 설명
---|---|---|---
user | 필수 | User | 
bio | 필수 | string maxLength=300 | 
followerCount | 필수 | integer minimum=0 | 
followingCount | 필수 | integer minimum=0 | 
following | 필수 | boolean | 
mutual | 필수 | boolean | 
blocked | 필수 | boolean | 
totalViews | 선택 | integer minimum=0 | 현재 공개 클립의 누적 조회수 합계



## Room


필드 | 필수 | 형식 | 설명
---|---|---|---
roomId | 필수 | string uuid | 
conversationId | 필수 | string uuid | 
title | 필수 | string minLength=1 maxLength=80 pattern=\S | 
ownerId | 필수 | string uuid | 
imageUrl | 선택 | string uri | 
memberCount | 필수 | integer minimum=0 | 
lastActivityAt | 필수 | string date-time | 
liveId | 선택 | string uuid | 
lastMessage | 선택 | string | 
unreadCount | 선택 | integer minimum=0 | 



## Member


필드 | 필수 | 형식 | 설명
---|---|---|---
user | 필수 | User | 
role | 필수 | string owner/member | 
joinedAt | 필수 | string date-time | 
online | 필수 | boolean | 



## Invite


필드 | 필수 | 형식 | 설명
---|---|---|---
invitationId | 필수 | string uuid | 
roomId | 필수 | string uuid | 
expiresAt | 필수 | string date-time | 
status | 필수 | string pending/accepted/declined/revoked/expired | 
recipientId | 선택 | string uuid | 
url | 선택 | string uri | 링크 발급 시에만 반환



## Live


필드 | 필수 | 형식 | 설명
---|---|---|---
liveId | 필수 | string uuid | 
roomId | 필수 | string uuid | 
publisher | 필수 | User | 
state | 필수 | string live/preparing/reconnecting/ended | 
startedAt | 필수 | string date-time | 
viewerCount | 필수 | integer minimum=0 | 
thumbnailUrl | 선택 | string uri | 
drawingEnabled | 필수 | boolean | 
streams | 필수 | Stream[] | 
revision | 필수 | integer minimum=0 | 
title | 필수 | string minLength=1 maxLength=80 pattern=\S | 
gameName | 필수 | string minLength=1 maxLength=60 pattern=\S | 



## Friend


필드 | 필수 | 형식 | 설명
---|---|---|---
user | 필수 | User | 
online | 필수 | boolean | 
live | 선택 | Live | 
streamId | 선택 | string uuid | 



## Notice


필드 | 필수 | 형식 | 설명
---|---|---|---
notificationId | 필수 | string uuid | 
kind | 필수 | string roomInvite/liveStarted/follow/comment/clipReady | 
actor | 선택 | User | 
resourceId | 필수 | string uuid | 알림 종류에 따른 초대, 방송, 사용자 또는 클립 ID
createdAt | 필수 | string date-time | 
readAt | 선택 | string date-time | 



## Clip


필드 | 필수 | 형식 | 설명
---|---|---|---
clipId | 필수 | string uuid | 
author | 필수 | User | 
title | 필수 | string minLength=1 maxLength=80 pattern=\S | 
thumbnailUrl | 필수 | string uri | 
durationMs | 필수 | integer minimum=0 | 
visibility | 필수 | string private/public | 
likeCount | 필수 | integer minimum=0 | 
commentCount | 필수 | integer minimum=0 | 
liked | 필수 | boolean | 
createdAt | 필수 | string date-time | 
viewCount | 선택 | integer minimum=0 | 재생 URL별 첫 MP4 응답을 1회로 집계
streamId | 선택 | string uuid | 



## Playback


필드 | 필수 | 형식 | 설명
---|---|---|---
clip | 필수 | Clip | 
playbackUrl | 필수 | string uri | 
expiresAt | 필수 | string date-time | 



## DM


필드 | 필수 | 형식 | 설명
---|---|---|---
conversationId | 필수 | string uuid | 
peer | 필수 | User | 
unreadCount | 필수 | integer minimum=0 | 
lastActivityAt | 필수 | string date-time | 



## Message


필드 | 필수 | 형식 | 설명
---|---|---|---
messageId | 필수 | string uuid | 
conversationId | 필수 | string uuid | 
seq | 필수 | integer minimum=0 | 
author | 필수 | User | 
kind | 필수 | string text/clip/result/cheer/file | text는 text 필수, clip은 clipId 필수. result와 cheer는 서버에서만 생성
text | 선택 | string minLength=1 maxLength=1000 pattern=\S | 
clipId | 선택 | string uuid | 
liveId | 선택 | string uuid | 
clientEventId | 선택 | string uuid | 
createdAt | 필수 | string date-time | 
fileId | 선택 | string uuid | 
size | 선택 | integer minimum=0 | 



## Comment


필드 | 필수 | 형식 | 설명
---|---|---|---
commentId | 필수 | string uuid | 
author | 필수 | User | 
text | 필수 | string minLength=1 maxLength=1000 pattern=\S | 
createdAt | 필수 | string date-time | 



## Range


필드 | 필수 | 형식 | 설명
---|---|---|---
startMs | 필수 | integer minimum=0 | 
endMs | 필수 | integer minimum=0 | 



## Window


필드 | 필수 | 형식 | 설명
---|---|---|---
earliestMs | 필수 | integer minimum=0 | 
latestMs | 필수 | integer minimum=0 | 
windowMs | 필수 | integer 120000 minimum=0 | 
gaps | 필수 | Range[] | 
playlistUrl | 필수 | string uri | 
expiresAt | 필수 | string date-time | 
streamId | 필수 | string uuid | 



## Edit


필드 | 필수 | 형식 | 설명
---|---|---|---
editId | 필수 | string uuid | 
liveId | 필수 | string uuid | 
originMs | 필수 | integer minimum=0 | 
anchorMs | 필수 | integer minimum=0 | 
earliestMs | 필수 | integer minimum=0 | 
windowMs | 필수 | integer 120000/300000 minimum=0 | 
playlistUrl | 필수 | string uri | 
expiresAt | 필수 | string date-time | 
streamId | 필수 | string uuid | 



## Job


필드 | 필수 | 형식 | 설명
---|---|---|---
jobId | 필수 | string uuid | 
status | 필수 | string queued/encoding/ready/failed | 
clipId | 선택 | string uuid | 
failureCode | 선택 | string | 



## Mission


필드 | 필수 | 형식 | 설명
---|---|---|---
missionId | 필수 | string uuid | 
liveId | 필수 | string uuid | 
author | 필수 | User | 
text | 필수 | string minLength=1 maxLength=100 pattern=\S | 
state | 필수 | string pending/accepted/rejected/success/failure/expired | 
winAssetId | 선택 | string uuid | 
loseAssetId | 선택 | string uuid | 
version | 필수 | integer minimum=0 | 
streamId | 필수 | string uuid | 



## Asset


필드 | 필수 | 형식 | 설명
---|---|---|---
assetId | 필수 | string uuid | 
usage | 필수 | string avatar/room/cheer/win/lose | 
status | 필수 | string pending/approved/rejected | 
url | 선택 | string uri | 



## Point


필드 | 필수 | 형식 | 설명
---|---|---|---
x | 필수 | number minimum=0 maximum=1 | 
y | 필수 | number minimum=0 maximum=1 | 



## Ack


필드 | 필수 | 형식 | 설명
---|---|---|---
done | 필수 | boolean | 



## Ice


필드 | 필수 | 형식 | 설명
---|---|---|---
urls | 필수 | string[] | 
username | 선택 | string | 
credential | 선택 | string | 



## Connection


필드 | 필수 | 형식 | 설명
---|---|---|---
connectionId | 필수 | string uuid | 
type | 필수 | string answer | 
sdp | 필수 | string | 예시는 축약. 실제로는 ICE 수집을 마친 SDP 전문
streamId | 필수 | string uuid | 



## Error


필드 | 필수 | 형식 | 설명
---|---|---|---
code | 필수 | string | 
message | 필수 | string | 
field | 선택 | string | 
retryAfterSec | 선택 | integer minimum=0 | 



## DeletedRoom


필드 | 필수 | 형식 | 설명
---|---|---|---
roomId | 필수 | string uuid | 
title | 필수 | string minLength=1 maxLength=80 | 
restoreUntil | 필수 | string date-time | 



## Effects


필드 | 필수 | 형식 | 설명
---|---|---|---
cheerUrl | 필수 | string uri | 
winUrl | 필수 | string uri | 
loseUrl | 필수 | string uri | 



## Failure


필드 | 필수 | 형식 | 설명
---|---|---|---
requestId | 필수 | string uuid | 
error | 필수 | Error | 
ok | 필수 | boolean False | 



## Stream


필드 | 필수 | 형식 | 설명
---|---|---|---
streamId | 필수 | string uuid | 
liveId | 필수 | string uuid | 
publisher | 필수 | User | 
state | 필수 | string live/preparing/reconnecting/ended | 
title | 필수 | string minLength=1 maxLength=80 pattern=\S | 
gameName | 필수 | string minLength=1 maxLength=60 pattern=\S | 
startedAt | 필수 | string date-time | 
drawingEnabled | 필수 | boolean | 
thumbnailUrl | 선택 | string uri | 

