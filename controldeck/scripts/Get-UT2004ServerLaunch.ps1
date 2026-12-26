param([Parameter(Mandatory=$true)][string]$ServerId)
$ErrorActionPreference='Stop'
$assignments=Join-Path $PSScriptRoot 'UT2004-ServerProfiles.json'
$inventory=Join-Path $PSScriptRoot 'UT2004-ModInventory.json'
if(-not (Test-Path -LiteralPath $assignments)){return $null}
$state=Get-Content -LiteralPath $assignments -Raw | ConvertFrom-Json
$active=$state.$ServerId.active
if(-not $active){return $null}
$profile=if(Test-Path -LiteralPath $inventory){@(Get-Content -LiteralPath $inventory -Raw | ConvertFrom-Json) | Where-Object {$_.id -eq $active} | Select-Object -First 1}else{$null}
if($profile -and $profile.mod){
    $shim="$($profile.mod)-$ServerId"
    $ini=Join-Path (Split-Path $PSScriptRoot -Parent) "$shim\System\$shim.ini"
    if(-not (Test-Path -LiteralPath $ini)){throw "Server mod INI not found. Redeploy $($profile.name): $ini"}
    return [pscustomobject]@{mod=$shim;ini='';map=$profile.map;game=$profile.game}
}
if($active -in @('Jailbreak','Carball')){
    $ini=Join-Path $PSScriptRoot "UT2004-$ServerId-$active.ini"
    if(-not (Test-Path -LiteralPath $ini)){throw "Server profile INI not found. Redeploy ${active}: $ini"}
    $map=if($active -eq 'Jailbreak'){'JB-CastleBreak-Gold'}else{'CB-CarballStadium'}
    $game=if($active -eq 'Jailbreak'){'Jailbreak.Jailbreak'}else{'CBall.CB_Game'}
    return [pscustomobject]@{mod='';ini=$ini;map=$map;game=$game}
}
return $null
