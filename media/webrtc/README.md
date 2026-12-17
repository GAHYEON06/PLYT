# PLYT 로컬 WebRTC 방송실

Ubuntu 24.04, Python 3.12 기준이다. 한 번에 송출자 1명과 관전자 최대 4개 연결을 받는 개발용 중계기다. C++ HTTP 서버(18082), 채팅 서버(18084)와 별도로 실행한다. 개발 PC의 브라우저와 로컬 프로세스를 신뢰하는 환경에서만 사용한다.

## 준비 및 실행

저장소 루트에서 실행한다. pyOpenSSL은 로컬에서 DTLS 미완료를 재현한 조합을 피하기 위해 검증한 버전으로 고정했다.

```sh
sudo apt-get install python3-venv ffmpeg
python3 -m venv build/rtc
build/rtc/bin/pip install --only-binary=:all: -r media/webrtc/requirements.txt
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
