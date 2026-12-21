param(
 [ValidateSet('Plan','Start','Enable','Disable')][string]$Action='Plan',
 [int]$InterfaceIndex=0
)
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
function Get-PlytWifiId($index){
    $current=Get-NetConnectionProfile -InterfaceIndex $index
    $sha=[Security.Cryptography.SHA256]::Create()
    try {return [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($current.Name))).Replace('-','')} finally {$sha.Dispose()}
}
$homeDir=(Resolve-Path "$PSScriptRoot\..\..\..").Path
Set-Location $homeDir
$py=Join-Path $homeDir 'PLYT-Windows\.venv\Scripts\python.exe'
$env:PYTHONUTF8='1'
$group="PLYT-v12-LAN-5443"
function Remove-PlytLanRules {
    foreach($name in @("$group-TCP","$group-UDP")){
        Get-NetFirewallRule -Name $name -ErrorAction SilentlyContinue | Where-Object Group -eq $group | Remove-NetFirewallRule
    }
}
if($Action -in @('Enable','Disable')){
    $identity=[Security.Principal.WindowsIdentity]::GetCurrent()
    if(-not ([Security.Principal.WindowsPrincipal]::new($identity)).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)){
        throw 'Use administrator PowerShell for firewall changes only.'
    }
    if($Action -eq 'Disable'){Remove-PlytLanRules; Write-Output 'PLYT LAN rules removed';exit 0}
}
$adapters=@(Get-NetAdapter -Physical | Where-Object Status -eq 'Up')
$choices=@(foreach($net in Get-NetConnectionProfile){
    if($net.InterfaceIndex -notin $adapters.ifIndex){continue}
    if($InterfaceIndex -and $net.InterfaceIndex -ne $InterfaceIndex){continue}
    foreach($ip in Get-NetIPAddress -InterfaceIndex $net.InterfaceIndex -AddressFamily IPv4 -AddressState Preferred){
        if($ip.IPAddress -notmatch '^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)' -or $ip.PrefixLength -gt 30){continue}
        [pscustomobject]@{Index=$net.InterfaceIndex;Alias=$net.InterfaceAlias;Category=[string]$net.NetworkCategory;IP=$ip.IPAddress;CIDR="$($ip.IPAddress)/$($ip.PrefixLength)"}
    }
})
if(!$choices.Count){throw 'No active physical adapter with private IPv4 address'}
$choices | Format-Table | Out-Host
if($choices.Count -gt 1){
    $private=@($choices | Where-Object Category -eq 'Private')
    if($private.Count -ne 1){throw 'Select a network with -InterfaceIndex NUMBER'}
    $choices=$private
}
$n=$choices[0]
$wifi=Get-PlytWifiId $n.Index
$trusted=Join-Path $env:LOCALAPPDATA 'PLYT\v12\lan\trusted.id'
$subnet=& $py -c "import ipaddress,sys;print(ipaddress.IPv4Interface(sys.argv[1]).network)" $n.CIDR
if($LASTEXITCODE -or !$subnet){throw 'Invalid LAN configuration'}
$program=& $py -c "import sys;print(sys._base_executable)"
if($LASTEXITCODE -or !(Test-Path -LiteralPath $program)){throw 'Python runtime missing'}
Write-Output "HTTPS https://$($n.IP):5443/v1 | TCP 5443 | WebRTC UDP 49152-65535 | peers $subnet"
if($Action -eq 'Plan'){
    & $py "$PSScriptRoot\lan_check.py" $n.CIDR
    if($LASTEXITCODE){exit 1}
    Get-NetFirewallRule -Group $group -ErrorAction SilentlyContinue | Select-Object Name,Profile,Enabled
    exit 0
}
if($n.Category -ne 'Private' -and (!(Test-Path $trusted) -or (Get-Content $trusted) -ne "$wifi $($n.Index) $($n.CIDR)")){throw 'Unapproved network blocked.'}
if($Action -eq 'Enable'){
    $settings=@{Group=$group;Direction='Inbound';Action='Allow';Profile=$n.Category;InterfaceAlias=$n.Alias;LocalAddress=$n.IP;RemoteAddress=$subnet;Program=$program;EdgeTraversalPolicy='Block'}
    Remove-PlytLanRules
    try{
        New-NetFirewallRule @settings -Name "$group-TCP" -DisplayName 'PLYT v1.2 HTTPS' -Protocol TCP -LocalPort 5443 | Out-Null
        New-NetFirewallRule @settings -Name "$group-UDP" -DisplayName 'PLYT v1.2 WebRTC' -Protocol UDP -LocalPort '49152-65535' | Out-Null
        Get-NetFirewallRule -Group $group | Select-Object Name,Profile,Enabled
    }catch{Remove-PlytLanRules;throw}
    exit 0
}
if(@(Get-NetFirewallRule -Group $group -PolicyStore ActiveStore -ErrorAction SilentlyContinue | Where-Object Enabled -eq True).Count -lt 2){
    Write-Warning 'Rules not detected. Run lan.ps1 -Action Enable in administrator PowerShell if peers cannot connect.'
}
Push-Location "$homeDir\PLYT-front\frontend"
try { & npm.cmd run build; if($LASTEXITCODE){throw 'Frontend build failed'} } finally {Pop-Location}
$env:PLYT_LAN_ADDRESS=$n.CIDR
$env:PLYT_LAN_PORT='5443'
$env:PLYT_LAN_WIFI=$wifi
$env:PLYT_LAN_INDEX=$n.Index
if(!$env:PLYT_DATA){$env:PLYT_DATA=Join-Path $env:LOCALAPPDATA 'PLYT\v12'}
Write-Output "When READY open $env:PLYT_DATA\lan\join.html"
& $py -u "$PSScriptRoot\launch.py" start
exit $LASTEXITCODE
