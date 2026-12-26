# Windows 소급 클립 저장

## 사용법

라이브 방에서 **클립 만들기**를 누르면 그 시점까지 저장된 최근 120초를 고정한다. 기본 선택은 마지막 20초이며 짧은 방송은 가능한 길이만 선택된다. 시작과 종료를 0.1초 단위로 조절한다. **선택 구간 재생**으로 확인하고 제목을 입력한 뒤 **클립 저장**을 누른다. 대기 및 변환 상태가 표시된다. 성공하면 내 클립에 비공개로 저장된다.

## API v1.2

| 번호 | 동작 |
|---|---|
| 53 | 편집용 원본 고정. 저장소 부족 시 507, 조각 누락 시 409 |
| 54 | 미제출 편집 종료. 이미 접수한 인코딩 작업은 유지 |
| 55 | 제목과 밀리초 범위로 1~120초 저장. 한 편집에서 서로 다른 요청은 409 |
| 56 | 소유자만 작업 상태 조회 |
| 57 | 실패한 작업에서 새 작업 ID 발급. 같은 실패 건에 재요청하면 기존 재시도 ID 반환 |

서로 다른 편집에서 같은 사용자, 같은 송출 연결, 동일한 시작·종료 시각과 제목으로 다시 제출하면 대기·처리 중이거나 결과물이 남은 기존 작업을 반환한다. 다른 사용자와 재연결된 송출의 영상은 분리한다. 다른 제목을 입력하면 별도로 저장할 수 있다.

## 운영 기본값

- 서버 한 개 기준 동시 변환은 최대 2개, 방송별 1개다. 대기와 처리 중인 작업은 전체 32개, 계정별 4개까지 받는다. 초과하면 429 CLIP_QUEUE_FULL이다.
- 저장 전 여유 공간은 최소 256 MiB, 변환 직전에는 여기에 선택 원본 크기의 2배를 더해 확인한다. 실제 용량 예측치는 코덱과 영상 특성에 따라 달라진다.
- 편집 유효시간은 5분이다. 저장 접수 후에는 편집 시간과 방송 종료에 관계없이 원본을 보호한다. 미제출 편집은 방송 종료 시 폐기한다. 성공한 작업의 원본은 다음 정리 시 회수하고 실패하면 1시간 동안 재시도를 허용한다.
- 메타데이터와 결과물을 임시 디렉터리에서 완성한 후 최종 위치로 옮긴다. 재시작 시 DB의 미완료 작업을 복구한다. 이미 완성한 같은 작업의 결과물은 다시 사용한다. 인코딩 도중 중단된 경우 해당 클립은 처음부터 다시 변환한다.
- 실패 코드는 STORAGE_FULL, SOURCE_MISSING, SOURCE_INVALID, ENCODE_TIMEOUT, ENCODE_FAILED다. 원본이 유실되거나 손상된 경우 재시도로 복구되지 않을 수 있다.

## 검증 재현

저장소 루트 PowerShell에서 실행한다. 테스트용 임시 폴더와 합성 영상만 사용한다. 손상된 파일을 의도적으로 넣는 검사에서는 FFprobe가 Invalid data를 출력할 수 있다.

```powershell
$env:PLYT_PYTHON = (Resolve-Path PLYT-Windows/.venv/Scripts/python.exe).Path
& $env:PLYT_PYTHON api-review/backend/v12/test_clip_queue.py
$env:PLYT_CLIP_SOAK = '1'
& $env:PLYT_PYTHON api-review/backend/v12/test_long_replay.py 300 outputs/PLYT-clips-latest.json
Remove-Item Env:PLYT_CLIP_SOAK
$env:PLYT_LAN_TEST = '1'
$env:PLYT_REPLAY_TEST = '1'
$env:PLYT_CLIP_TEST = '1'
Set-Location PLYT-front/frontend
npm.cmd run build
node lab/check-v12.mjs
```

반복 시험에서 savedClips는 고유 저장 건수다. 중복 요청마다 작업 ID가 같은지, 두 계정이 저장한 클립의 ID가 서로 다른지, MP4 다운로드와 썸네일이 유효한지 확인한다. 각 측정 시점은 다시보기 조회 시각이며 클립 처리와 다운로드는 다음 측정 전에 끝난다.
