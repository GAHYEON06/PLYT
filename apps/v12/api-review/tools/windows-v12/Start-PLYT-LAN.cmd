@echo off
setlocal
cd /d "%~dp0"
powershell.exe -NoProfile -File "api-review\backend\v12\lan.ps1" -Action Start
if errorlevel 1 pause
