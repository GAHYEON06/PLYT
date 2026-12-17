# PLYT 로컬 WebRTC 방송실

Ubuntu 24.04, Python 3.12 기준이다. 한 번에 송출자 1명과 관전자 최대 4개 연결을 받는 개발용 중계기다. C++ HTTP 서버(18082), 채팅 서버(18084)와 별도로 실행한다. 개발 PC의 브라우저와 로컬 프로세스를 신뢰하는 환경에서만 사용한다.

## 준비 및 실행

저장소 루트에서 실행한다. pyOpenSSL은 로컬에서 DTLS 미완료를 재현한 조합을 피하기 위해 검증한 버전으로 고정했다.

```sh
sudo apt-get install python3-venv ffmpeg
python3 -m venv build/rtc
build/rtc/bin/pip install --only-binary=:all: -r media/webrtc/requirements.txt
python3 media/webrtc/install_player.py
build/rtc/bin/python media/webrtc/server.py
```

1. Chrome에서 http://127.0.0.1:18085 를 연다. PLYT_RTC_PORT로 포트를 변경할 수 있다.
2. 화면 공유 시작을 누르고 대상 탭이나 창을 직접 선택한다. 소리가 필요하면 공유 창의 오디오 공유 옵션을 켠다. 마이크는 요청하지 않는다.
3. 새 탭 열기 → 방송 시청을 누른다. 같은 PC에서는 소리 되먹임 방지를 위해 시청 탭 음소거를 권장한다. 자동 재생이 막히면 영상 재생 버튼을 누른다.
4. 송출 탭의 연결 종료를 누르고 녹화 종료를 확인한다. 녹화는 송출에 자동으로 따라오므로 민감한 화면을 선택하지 않는다. 종료 후에도 녹화 파일은 로컬에 남는다.

## 통신과 저장

- POST /offer/publish와 /offer/view에 ICE 수집을 마친 SDP offer를 JSON의 sdp로 보낸다. 응답은 type, sdp, key다. POST /leave에는 해당 연결의 key를 보낸다. 키와 SDP를 로그에 남기지 않는다.
- GET /status는 live, viewers, recording, streamId, audio, segments를 반환한다. recording은 idle, starting, recording, finished, failed 중 하나다. segments는 쓰는 중인 파일도 포함할 수 있어 재생 인덱스로 쓰지 않는다.
- aiortc가 수신한 트랙을 MediaRelay로 관전자와 녹화 작업자에게 전달한다. 별도 스레드에서 NUT 영상과 PCM 오디오를 FFmpeg 파이프라인의 표준 입력으로 공급한다. 큐 초과나 인코딩 오류 시 녹화 상태가 failed가 되며 방송 상태와 별도로 확인한다.
- 저장 루트는 data/media/{streamId}다. [영상 워커](../README.md)의 status, begin, extract, cancel을 동일 경로에서 사용한다. HLS는 live/index.m3u8과 live/segments.json에 기록한다. 2초 단위, 최근 120초 기준이며 보호한 조각은 별도로 유지한다.
- 각 트랙의 첫 타임스탬프를 기준으로 맞춘다. 실제 장시간 게임 방송의 A/V 지연, 고해상도 부하와 패킷 손실은 별도 측정이 필요하다. 재인코딩하는 개발용 서버로 SFU가 아니다.
- 시그널링은 루프백 전용이며 원격 접속, TURN, 운영 HTTPS, 회원·방 인증, DB 연결과 자동 정리는 미포함이다. 같은 PC의 다른 사용자가 접근할 수 있으므로 공유 PC에서 사용하지 않는다. 화면 공유를 허용한 방송만 녹화한다.

## 테스트

```sh
build/rtc/bin/python media/webrtc/test_e2e.py
python3 media/test_pipeline.py -v
```

첫 검사는 임시 저장 경로와 실제 두 WebRTC 연결을 사용한다. 빈 방송 시청 거절, 중복 송출 거절, 색상 변화와 음성 신호, 시청자 퇴장 후 송출 유지, 방송 중 HLS 생성 및 종료 후 3초 MP4와 JPEG 생성을 검사한다. 두 번째 검사는 302초 테스트 소스로 120초 순환 보관과 보호 구간 복구를 확인한다.

## HLS 다시보기와 클립

서버 루트의 방송실 또는 /replay/ 에서 이용한다. 설치 스크립트는 SHA-512를 확인한 hls.js 1.6.13과 라이선스를 build/player에 설치한다. HLS는 2초 조각을 읽으므로 WebRTC보다 수 초 늦다. 되감기를 누르면 최근 10초부터 재생한다. 재생 위치, 시작, 종료는 편집 시작 시점 기준 상대 초다. 작은 화면은 페이지 안의 음소거된 HLS 방송이며 실시간 복귀는 HLS 라이브 위치로 이동한다. 저장된 영상은 방송과 별개로 다시 열 수 있다.

경로는 /replay/ 기준이고 ID는 소문자 UUID다. POST에는 application/json을 사용한다.

| 요청 | 설명 |
| --- | --- |
| GET status, GET {stream}/window | 방송 상태, earliestMs와 latestMs로 표시한 유효 범위 |
| GET {stream}/live/index.m3u8 | 변하는 재생목록과 같은 경로의 8자리 ts 파일 |
| POST {stream}/begin | 빈 객체를 보내면 editId, originMs, earliestMs, anchorMs, windowMs, expiresAt(Unix 초)를 반환 |
| GET {stream}/{editId}/index.m3u8 | 고정된 편집 영상. 재생 초는 (방송 시각 ms − originMs) / 1000 |
| POST {stream}/save | editId, requestId, startMs, endMs. 방송 시작 기준 정수 ms. 같은 요청 ID로 재시도 가능 |
| POST {stream}/cancel | editId로 보호 해제. 저장한 클립은 유지 |
| GET clips | 이 PC의 모든 방송에서 저장한 클립을 최신순으로 반환 |
| GET {stream}/clips/{clipId}/clip.mp4 또는 thumbnail.jpg | 범위 요청 가능한 MP4와 JPEG |

잘못된 구간은 400, 누락 파일은 404, 방송 변경이나 추출 중 충돌은 409다. 편집 보호는 5분이며 만료 시 410 또는 정리 후 404다. 저장 목록은 로컬 파일 기반이며 계정 구분이 없다.

### React 개발 서버

front 커밋 9f4e0b5 기준, 프론트 저장소 루트에서 git apply로 이 폴더의 front.patch를 한 번 적용한 뒤 frontend에서 npm ci와 npm run dev를 실행한다. 패치는 로컬 Vite 프록시와 Linux 방송실의 동일 출처 iframe을 추가한다. 이미 적용된 경우 재적용할 필요가 없다. CI는 해당 커밋을 별도 폴더에 받아 빌드하고 두 Chrome 페이지를 사용한다. 실제 모니터 대신 캔버스와 합성 오디오를 사용한다.
