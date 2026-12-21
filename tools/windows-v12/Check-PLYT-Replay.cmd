@echo off
setlocal
cd /d "%~dp0"
set "PYTHONUTF8=1"
if not exist "outputs" mkdir "outputs"
echo Checking the 120-second replay window with a 30-minute synthetic broadcast...
"PLYT-Windows\.venv\Scripts\python.exe" -u api-review\backend\v12\test_long_replay.py 1800 outputs\PLYT-replay-latest.json
set "RESULT=%ERRORLEVEL%"
if "%RESULT%"=="0" (echo PASS - outputs\PLYT-replay-latest.json) else (echo FAILED - see messages above)
pause
exit /b %RESULT%
