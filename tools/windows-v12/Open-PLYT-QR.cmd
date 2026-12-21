@echo off
setlocal
if not defined PLYT_DATA set "PLYT_DATA=%LOCALAPPDATA%\PLYT\v12"
if not exist "%PLYT_DATA%\lan\join.html" (
    echo Start Start-PLYT-LAN.cmd and wait for READY.
    pause
    exit /b 1
)
start "" "%PLYT_DATA%\lan\join.html"
