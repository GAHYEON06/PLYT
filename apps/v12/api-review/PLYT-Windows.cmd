@echo off
setlocal
cd /d "%~dp0"
set PYTHONUTF8=1
for %%P in (git node npm.cmd ffmpeg ffprobe) do where /q %%P || goto fail
if not exist .venv\Scripts\python.exe (
  python -m venv .venv || goto fail
)
.venv\Scripts\python.exe windows\studio.py %* || goto fail
exit /b 0
:fail
echo Check Python 3.10-3.12, Git, Node 24, FFmpeg and ffprobe in PATH.
if "%~1"=="" pause
exit /b 1
