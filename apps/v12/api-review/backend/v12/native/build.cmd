@echo off
setlocal
cd /d "%~dp0"
for /f "usebackq tokens=*" %%v in (`"%ProgramFiles(x86)%\Microsoft Visual Studio\Installer\vswhere.exe" -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath`) do set "VSROOT=%%v"
if not defined VSROOT set "VSROOT=%ProgramFiles%\Microsoft Visual Studio\18\Community"
call "%VSROOT%\VC\Auxiliary\Build\vcvars64.bat" || exit /b 1
if not exist bin mkdir bin
cd bin
cl /nologo /std:c++20 /utf-8 /EHsc /O2 /MT /DUNICODE /D_UNICODE ..\capture.cpp /link windowsapp.lib d3d11.lib ole32.lib user32.lib mmdevapi.lib propsys.lib || exit /b 1
cl /nologo /std:c++20 /utf-8 /EHsc /O2 /MT /DUNICODE /D_UNICODE ..\arcade.cpp /link user32.lib gdi32.lib winmm.lib /SUBSYSTEM:WINDOWS
