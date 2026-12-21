@echo off
setlocal
cd /d "%~dp0"
set "PYTHONUTF8=1"
set "PY=PLYT-Windows\.venv\Scripts\python.exe"
if not exist "%PY%" set "PY=python"
set "CAP=api-review\backend\v12\native"
if not exist "%CAP%\bin\capture.exe" (
    pushd "%CAP%"
    call build.cmd
    if errorlevel 1 (
        popd
        pause
        exit /b 1
    )
    popd
)
"%PY%" "%CAP%\app.py"
if errorlevel 1 pause
