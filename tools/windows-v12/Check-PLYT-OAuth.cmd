@echo off
setlocal
cd /d "%~dp0"
if not defined PLYT_DATA set "PLYT_DATA=%LOCALAPPDATA%\PLYT\v12"
"PLYT-Windows\.venv\Scripts\python.exe" api-review\backend\v12\oauth_keys.py status
pause
