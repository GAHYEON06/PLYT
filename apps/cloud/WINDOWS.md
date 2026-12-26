# Windows 한 대에서 PLYT 실행하기

프로젝트 루트의 Start-PLYT.cmd를 실행하거나 frontend에서 npm run windows를 실행한다. 실행 중에는 터미널을 열어 두고 종료할 때 Ctrl+C를 누른다. 프론트는 http://127.0.0.1:5190/ 에서, 로컬 미디어 서버는 127.0.0.1의 18285 포트에서 실행된다. 한 번만 실행한다.

## 이 PC에서 준비된 구성

- Node.js와 frontend의 npm 의존성, PATH에 등록한 FFmpeg 및 FFprobe
- 프로젝트와 나란히 있는 PLYT-Windows 폴더의 .venv/Scripts/python.exe 및 media/webrtc/portable.py
- 위치가 다르면 PowerShell에서 $env:PLYT_WINDOWS_ROOT에 해당 폴더의 절대 경로를 지정한다.
- 기존 Windows Studio의 %LOCALAPPDATA%\PLYT\studio 폴더를 공유한다. 같은 데이터로 기존 Studio와 동시에 실행하지 않는다. 채팅은 메모리에만 남는다.

## 두 계정으로 확인하기

1. Chrome과 Edge에서 동일한 127.0.0.1 주소를 연다. 서로 다른 로컬 계정으로 로그인한다.
2. 방장이 방 만들기와 초대 링크 복사를 누른다. 다른 브라우저에 링크를 붙여 넣고 초대로 입장을 누른다.
3. 방장이 공유할 화면을 선택하고 서버 송출 및 녹화를 누른다. 녹화가 저장되므로 테스트용 창을 고른다.
4. 시청자는 서버 방송 시청을 누른다. 채팅, 그림, 미션을 확인한다.
5. 서버 녹화 구간을 불러와 구간을 지정하고 서버 클립 생성을 누른다. 필요하면 끝 1초 줄이기로 마지막 구간을 제외한다.

## 자동 검사

frontend에서 npm test, npm run build, npm run test:windows를 실행한다. Windows E2E는 임시 저장소와 포트 5198, 18385를 사용한다. 설치된 Chrome을 화면 없이 실행하고 합성 영상과 오디오를 사용한다. 별도 LAN 테스트는 Linux 게이트웨이용이며 기본 실행에서 제외된다.

이 구성은 로컬 실험용 API와 방 WebSocket을 사용한다. 정식 v1.2 서버와 데이터가 동기화되지 않는다.
