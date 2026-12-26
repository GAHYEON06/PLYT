@echo off
setlocal
cd /d "%~dp0"
set "PYTHONUTF8=1"
if not exist "outputs" mkdir "outputs"
"PLYT-Windows\.venv\Scripts\python.exe" -u api-review\media\benchmark.py outputs\PLYT-performance-latest.json
pause
