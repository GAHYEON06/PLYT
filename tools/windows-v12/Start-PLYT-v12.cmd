@echo off
setlocal
cd /d "%~dp0"
if not defined PLYT_DATA set "PLYT_DATA=%LOCALAPPDATA%\PLYT\v12"
set "PYTHONUTF8=1"
set "PLYT_PYTHON=%CD%\PLYT-Windows\.venv\Scripts\python.exe"
if not exist "%PLYT_PYTHON%" set "PLYT_PYTHON=python"
"%PLYT_PYTHON%" -u api-review\backend\v12\launch.py %1
set "result=%errorlevel%"
if "%~1"=="" if not "%result%"=="0" pause
exit /b %result%
