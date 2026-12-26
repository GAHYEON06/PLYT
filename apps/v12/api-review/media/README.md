# PLYT 영상 처리 워커 v0.1

Ubuntu에서 Python 표준 라이브러리와 FFmpeg CLI로 실행한다. 저장소 루트에서 sudo apt-get install ffmpeg로 FFmpeg와 ffprobe를 준비한다. API-031~035의 파일 처리 부분이며 HTTP 인증, PostgreSQL 작업 큐, 자동 배포는 포함하지 않는다. [로컬 WebRTC 수신기](webrtc/README.md)는 이 워커의 표준 입력에 연결된다.

## 실행 예시

입력 파일은 로컬의 신뢰할 수 있는 일반 영상으로 제한한다. 방송마다 새 작업 경로가 필요하다. 아래 예시는 180초 이상인 입력을 가정한다.

```bash
root="data/media/$(python3 -c 'import uuid; print(uuid.uuid4())')"
python3 media/pipeline.py "$root" record /path/to/game.mp4 --realtime
```

--realtime을 생략하면 파일을 최대 속도로 처리한다. 파일 경로 대신 - 를 주면 표준 입력을 받는다. 예를 들어 송출 측에서 MPEG-TS를 파이프로 연결할 수 있다. 열린 녹화 중에도 같은 root를 지정한 다른 터미널에서 다음 명령을 사용할 수 있다.

```bash
python3 media/pipeline.py "$root" status
session=$(python3 media/pipeline.py "$root" begin --ttl 300)
echo "$session"
edit=$(echo "$session" | python3 -c 'import json,sys;print(json.load(sys.stdin)["editId"])')
anchor=$(echo "$session" | python3 -c 'import json,sys;print(json.load(sys.stdin)["anchorMs"])')
request=$(python3 -c 'import uuid;print(uuid.uuid4())')
python3 media/pipeline.py "$root" extract "$edit" "$request" "$((anchor-35000))" "$((anchor-15000))"
python3 media/pipeline.py "$root" cancel "$edit"
```

- record는 첫 영상과 선택적 첫 음성을 30fps H.264 및 AAC로 변환한다. 2초 단위 완성 조각만 live/index.m3u8과 live/segments.json에 게시한다. 마지막 미완성 구간은 정상 종료 시 짧은 조각으로 반영된다.
- status의 earliestMs 이상 latestMs 이하가 편집 가능 범위다. 방송 시작 기준 밀리초이며 끝은 포함하지 않는다. 120초가 지난 조각은 지운다. 끝 조각 길이가 2초 미만이면 경계에 걸친 첫 조각이 물리적으로 2초 미만 더 남을 수 있다. 편집 범위는 120초로 제한한다. 진행 중인 조각은 아직 조회되지 않는다.
- begin은 현재 조각을 edits/{editId} 아래 하드 링크로 보호한다. 동일한 Linux 파일시스템이 필요하다. expiresAt은 워커 내부 Unix 초다. 기본 300초는 편집 세션 수명이며 영상 보관 범위와 다르다. 원본 누락 시 편집 시작을 거절한다.
- extract는 편집 기준 시각을 고정하고 필요한 조각만 임시 재생 목록으로 만들어 재인코딩한다. 길이 검증 후 clips/{clipId}/clip.mp4, thumbnail.jpg, clip.json을 한 디렉터리로 게시한다. JPEG는 중간 부근 프레임이며 폭 480px이다. 구간은 프레임 단위 정밀도로 반영된다. 같은 편집과 요청 UUID는 같은 결과를 반환하고 다른 구간으로 재사용하면 거절한다.
- cancel은 편집 보호를 해제하고 완성 클립은 유지한다. 추출 중인 세션은 잠금으로 보호한다. 만료된 편집은 녹화 조각 발행, status, begin에서 정리한다. 종료 후 호출이 없으면 즉시 삭제되지 않으므로 운영 시 정리 스케줄러가 필요하다. 방송 종료 후 마지막 재생 구간과 완성 파일은 별도 삭제 정책이 필요하다.
- 작업 디렉터리는 웹 루트 밖에서 관리한다. 이 CLI는 동기 실행이며 방송당 추출을 직렬화한다. 원본 영상의 변동 프레임레이트, 긴 타임스탬프 단절, 실제 송출 PC 부하는 별도 검증 대상이다.

## 검증

python3 media/test_pipeline.py -v 를 실행한다. 임시 파일로 302초 분량의 색상 패턴·초당 섬광·음성 펄스를 생성하고 180초 시점에 편집을 연다. 302초에 145~165초 구간을 추출하고 600프레임과 소리, 중복 저장, 만료와 누락을 확인한다. 무음과 마지막 0.5초 조각도 별도로 검사한다.
