$ErrorActionPreference = 'Stop'
$work = Join-Path $PSScriptRoot 'frontend'
$python = Join-Path $PSScriptRoot 'server\.venv\Scripts\python.exe'
if (!(Test-Path -LiteralPath $python)) { $python = Join-Path $PSScriptRoot '..\PLYT-Windows\.venv\Scripts\python.exe' }
if (!(Test-Path -LiteralPath $python)) { throw 'Create server\.venv first. See README.md' }
if (!(Test-Path -LiteralPath "$work\.env.local")) { throw 'Missing frontend\.env.local' }
if (!(Test-Path -LiteralPath "$work\node_modules\vite\bin\vite.js")) { throw 'Run npm ci in frontend first' }
$node = (Get-Command node.exe).Source
$null = Get-Command ffmpeg.exe
function Test-PlytListener([int]$Port) {
    $client = [Net.Sockets.TcpClient]::new()
    try { return $client.ConnectAsync('127.0.0.1',$Port).Wait(250) -and $client.Connected }
    catch { return $false }
    finally { $client.Dispose() }
}
function Start-PlytEndpoint([int]$Port,[string]$Program,[string[]]$Arguments) {
    if (!(Test-PlytListener $Port)) {
        $process = Start-Process -FilePath $Program -ArgumentList $Arguments -WorkingDirectory $work -WindowStyle Hidden -PassThru
        for ($i=0; $i -lt 60; $i++) {
            Start-Sleep -Milliseconds 350
            if (Test-PlytListener $Port) { break }
            if ($process.HasExited) { break }
        }
        if (!(Test-PlytListener $Port)) { throw "Unable to start PLYT on port $Port. See README.md" }
    }
    Write-Output "Listening on 127.0.0.1:$Port"
}
Start-PlytEndpoint 18413 $python @('-B','../server/cloud.py')
Start-PlytEndpoint 18414 $node @('--env-file=.env.local','lab/mobile-cloud.mjs')
Start-PlytEndpoint 5193 $node @('node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','5193','--strictPort')
if ((Invoke-RestMethod -Uri 'http://127.0.0.1:18414/online' -TimeoutSec 5).service -ne 'PLYT') { throw 'Check port 18414' }
Write-Output 'Web http://127.0.0.1:5193/v1'
$adb = 'C:\AndroidStudioSDK\platform-tools\adb.exe'
if ($env:ANDROID_HOME) { $adb = Join-Path $env:ANDROID_HOME 'platform-tools\adb.exe' }
if ($env:ADB) { $adb = $env:ADB }
if (Test-Path -LiteralPath $adb) {
    $phones = @(& $adb devices | Where-Object { $_ -match '\sdevice$' })
    if ($phones.Count -eq 1) {
        & $adb reverse tcp:18414 tcp:18414
        if ($LASTEXITCODE -ne 0) { throw 'USB forwarding failed' }
        Write-Output 'Android USB connected'
    } else { Write-Output 'Connect one authorized USB device and run this script again for Android.' }
}
