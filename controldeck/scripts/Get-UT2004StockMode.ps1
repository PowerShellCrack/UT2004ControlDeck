param([string]$Server)
$ErrorActionPreference='Stop'
$file=Join-Path $PSScriptRoot 'UT2004-StockModes.json'
$state=@{}
if(Test-Path -LiteralPath $file){$state=Get-Content -LiteralPath $file -Raw | ConvertFrom-Json}
$entry=$state.$Server
if($entry){return $entry}
if($Server -eq 'private'){return [pscustomobject]@{mode='deathmatch';game='XGame.xDeathMatch';map='DM-Rankin';minutes=10}}
return $null
