# Optional current-user login shortcut. Reading the status changes nothing.
param([ValidateSet('Status','Enable','Disable')][string]$Action='Status')
$ErrorActionPreference='Stop'
$startup=[Environment]::GetFolderPath('Startup')
if (-not $startup) {throw 'Startup folder unavailable.'}
$linkPath=Join-Path $startup 'PLYT v1.2 local server.lnk'
$start=(Resolve-Path (Join-Path $PSScriptRoot 'Start-PLYT-v12.cmd')).Path
$arguments='/d /c ""'+$start+'" start"'
if(Test-Path -LiteralPath $linkPath){
    $existing=(New-Object -ComObject WScript.Shell).CreateShortcut($linkPath)
    if($existing.TargetPath -ne $env:ComSpec -or $existing.Arguments -ne $arguments){
        throw 'An unrelated shortcut exists. Left unchanged.'
    }
    if($Action -eq 'Disable'){
        Remove-Item -LiteralPath $linkPath
    }
} elseif ($Action -eq 'Enable'){
    $shortcut=(New-Object -ComObject WScript.Shell).CreateShortcut($linkPath)
    $shortcut.TargetPath=$env:ComSpec
    $shortcut.Arguments=$arguments
    $shortcut.WorkingDirectory=$PSScriptRoot
    $shortcut.WindowStyle=7
    $shortcut.Save()
}
if(Test-Path -LiteralPath $linkPath){'Enabled'}else{'Disabled'}
