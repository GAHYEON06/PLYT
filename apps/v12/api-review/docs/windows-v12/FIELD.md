# Windows 실기기 검사와 배포 준비

## 이번 노트북에서 확인한 결과

| 검사 | 관측값 | 범위 |
|---|---|---|
| Windows 전용 게임 창 + 내장 마이크 | 영상 88프레임, 혼합 오디오 147프레임, 마이크 입력 최대 RMS 11 | 3초 메모리 내 검사 |
| 모니터 전체 + 시스템 소리 + 내장 마이크 | 영상 88프레임, 혼합 오디오 142프레임, 마이크 입력 최대 RMS 3 | 3초 메모리 내 검사 |
| 화면 전환 | 1252×706 창, 2880×1800 테두리 없는 전체 화면 | 상용 게임 독점 모드 미검증 |
| 화면과 게임음 | 테스트 창 점멸과 440Hz 펄스 차이 최대 46.7ms | 네트워크 지연은 포함하지 않음 |
| [조정 전](results/PLYT-720p60-real.json) | 트랙 60.0, 새 캡처 39.7fps, CPU 7.8%, 메모리 130MiB | 125초 |
| [조정 후](results/PLYT-720p60-tuned.json) | 트랙 59.9, 새 캡처 48.4fps, CPU 8.3%, 메모리 145.4MiB | 125초 |

720p 60 설정에서 테스트 창의 출력은 1280×718이었다. 새 캡처 수는 Windows 캡처 시각이 바뀐 프레임 수다. CPU·메모리는 테스트 Python과 화면 캡처 프로세스 기준이다. 백그라운드 작업이 달라질 수 있으며 속도 보장은 없다. 현재는 30fps 모드를 권장한다. 실제 음성의 전달 품질과 외부 관전 지연은 별도 확인이 필요하다.

## 실제 기기

[같은 Wi-Fi 연결 안내](../../backend/v12/WINDOWS_LAN.md)에 따라 현재 QR 페이지와 공개 인증서 지문을 확인한다. IP가 달라진 경우 이전 인증서를 그대로 사용할 수 없다. 다른 기기에서 시청, 채팅과 응원, 35초 뒤로가기, 클립 저장과 재생을 확인한다. 마이크 검사는 본인 기기에서 주변 동의를 받고 native/check_devices.py에 --use-microphone을 지정한다. --monitor-and-system은 전체 모니터와 시스템 소리 검사까지 추가한다.

## 14번의 현재 범위

public_site.py check는 PLYT_PUBLIC_HOST(도메인만), PLYT_PROXY_KEY(32~128자 URL 안전 난수), PLYT_TURN_URLS, PLYT_TURN_SECRET(32자 이상), 선택적인 PLYT_STUN_URLS, PostgreSQL 설정 파일 및 프론트 빌드 유무를 확인한다. 키를 저장소에 넣지 않는다. test_public_site.py는 격리 SQLite와 임시 설정으로 외부 통신 없이 요청 처리만 검사한다.

public_site.py serve는 운영 설정이 갖춰지면 127.0.0.1:18129에서 실행하는 웹 전용 진입점이다. 현재 로컬 서버와 같은 DB를 동시에 열 수 없다. Caddyfile.example은 같은 호스트 프록시 구성 예시다. 실제 도메인, 프록시 실행, 인증서, TURN 서버와의 연결은 미검증이다. 외부용 웹에서는 Windows 기기 제어를 차단한다. Windows 전용 송출기는 기존 로컬 API를 사용한다. 운영 OAuth 콜백은 등록한 HTTPS 도메인의 /auth/callback/google 및 /auth/callback/kakao다.
