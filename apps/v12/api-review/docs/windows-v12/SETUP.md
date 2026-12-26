# Windows 개발판 받기

두 브랜치는 같은 저장소에 있다. 새 빈 작업 폴더에서 아래 명령을 실행한다. 두 폴더를 나란히 두면 API 실행기가 프론트 소스를 찾을 수 있다.

```powershell
git clone --single-branch --branch back https://github.com/GAHYEON06/PLYT.git api-review
git clone --single-branch --branch front-v12-integration https://github.com/GAHYEON06/PLYT.git PLYT-front
Copy-Item -Path .\api-review\tools\windows-v12\* -Destination .
py -3.10 -m venv .\PLYT-Windows\.venv
.\PLYT-Windows\.venv\Scripts\python.exe -m pip install -r .\api-review\backend\v12\requirements.txt
npm.cmd ci --prefix .\PLYT-front\frontend
.\Check-PLYT-v12.cmd
.\Start-PLYT-v12.cmd
```

- 검증한 프론트 버전은 [e170c4c](https://github.com/GAHYEON06/PLYT/commit/e170c4c9c1a10bcfd398d6fccd2c60539b6ea8bc)이다. Node.js 24와 FFmpeg 및 FFprobe를 PATH에서 실행할 수 있어야 한다.
- READY가 표시되면 [로컬 서비스](http://localhost:5218/v1)를 연다. 처음 시작할 때 기본 저장소는 SQLite다. PostgreSQL 18 사용 시 [데이터 이전 안내](../../backend/v12/README.md)를 참고한다.
- [소셜 로그인](../../backend/v12/WINDOWS_OAUTH.md)은 개인 키를 별도로 등록해야 한다. [LAN 실행](../../backend/v12/WINDOWS_LAN.md)은 신뢰하는 네트워크에서만 사용한다.
- 키와 로컬 DB, 인증서, 녹화 파일, 가상환경, 빌드 결과물은 배포하지 않는다. [네이티브 캡처](../../backend/v12/native/README.md)는 별도의 Windows 빌드 도구가 필요하다.
