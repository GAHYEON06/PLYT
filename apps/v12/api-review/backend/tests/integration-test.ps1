param([string]$BaseUrl='http://127.0.0.1:18081',[string]$DataRoot=(Join-Path $PSScriptRoot 'qa-server'))
$ErrorActionPreference='Stop'
$script:Checks=0
function CallApi([string]$Method,[string]$Path,$Body=$null,[string]$Token='', [int]$Expected=200) {
    $headers=@{}
    if($Token){$headers.Authorization="Bearer $Token"}
    $params=@{Uri="$BaseUrl$Path";Method=$Method;Headers=$headers;SkipHttpErrorCheck=$true}
    if($null -ne $Body){$params.Body=ConvertTo-Json -InputObject $Body -Depth 10 -Compress;$params.ContentType='application/json; charset=utf-8'}
    $r=Invoke-WebRequest @params
    if([int]$r.StatusCode -ne $Expected){throw "$Method $Path expected $Expected got $($r.StatusCode): $($r.Content)"}
    $script:Checks++
    return ($r.Content | ConvertFrom-Json)
}
function Check($Value,[string]$Message){if(-not $Value){throw $Message};$script:Checks++}
$suffix=[guid]::NewGuid().ToString('N').Substring(0,8)
$password='Test-Only!123'
$health=CallApi GET /api/health
Check ($health.ok -eq $true) 'health failed'
$email="player-$suffix@example.test"
$account=CallApi POST /api/auth/register @{email=$email;password=$password;name='Player'}
Check ($account.data.user.role -eq 'member') 'unexpected account role'
$null=CallApi POST /api/auth/register @{email=$email;password=$password;name='Duplicate'} '' 409
$null=CallApi POST /api/auth/login @{email=$email;password='invalid'} '' 401
$login=CallApi POST /api/auth/login @{email=$email;password=$password}
Check ($login.data.user.id -eq $account.data.user.id) 'account mismatch'
$me=CallApi GET /api/me $null $login.data.token
Check ($me.data.role -eq 'member' -and $me.data.email -eq $email) 'profile mismatch'
$null=CallApi POST /api/auth/logout @{} $login.data.token
$null=CallApi GET /api/me $null $login.data.token 401
$null=CallApi GET /api/me $null $account.data.token
$null=CallApi POST /api/auth/logout @{} $account.data.token
Write-Output "PASS: $script:Checks account and session checks"
