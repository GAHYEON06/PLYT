@echo off
cd /d "%~dp0frontend"
if errorlevel 1 exit /b 1
echo PLYT Windows - http://127.0.0.1:5190/
call npm.cmd run windows
if errorlevel 1 pause
