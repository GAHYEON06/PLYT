@echo off
setlocal
cd /d "%~dp0"
powershell.exe -NoProfile -Command "$p=(Resolve-Path 'api-review/backend/v12/lan.ps1').Path; $a='-NoProfile -File '+[char]34+$p+[char]34+' -Action Disable'; $r=Start-Process powershell.exe -ArgumentList $a -Verb RunAs -WindowStyle Hidden -Wait -PassThru; exit $r.ExitCode"
if errorlevel 1 pause
