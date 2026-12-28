param()
$ErrorActionPreference='Stop'
$file=Join-Path $PSScriptRoot 'UT2004-CustomProfiles.json'
$profiles=@{}
if(-not (Test-Path -LiteralPath $file)){return $profiles}
$items=[object[]](ConvertFrom-Json -InputObject (Get-Content -LiteralPath $file -Raw))
foreach($item in $items){
    if($item.id -notmatch '^Custom-[A-Za-z0-9-]+$' -or -not $item.title -or $null -eq $item.mutators){throw 'Invalid custom mod profile.'}
    $profiles[$item.id]=@{Ini="UT2004-Mod-$($item.id).ini";Map='DM-Rankin';Game='XGame.xDeathMatch';Mutators=@($item.mutators);Packages=@();Name=$item.title;Custom=$true}
}
return $profiles
