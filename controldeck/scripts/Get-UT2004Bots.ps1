param([string]$Server,[string]$Profile)
$ErrorActionPreference='Stop'
$file=Join-Path $PSScriptRoot 'UT2004-Bots.json'
$state=@{}
if(Test-Path -LiteralPath $file){$state=Get-Content -LiteralPath $file -Raw | ConvertFrom-Json}
$supported=@('Stock','Chaos','UC2','Ballistic','RPG','Matrix','Jailbreak','Deathball','FragOps','ChaosStandalone','TOCrossfire')
$enabled=if($Server -eq 'private'){$true}elseif($Server -eq 'mod' -and $Profile -eq 'TOCrossfire'){$true}else{$false}
if($Server -eq 'mod'){$entry=$state.mod.$Profile}else{$entry=$state.$Server}
if($null -ne $entry -and $null -ne $entry.enabled){$enabled=[bool]$entry.enabled}
[pscustomobject]@{enabled=$enabled;total=6;supported=($Server -in @('private','fragops') -or ($Server -eq 'mod' -and ($Profile -in $supported -or $Profile -match '^Custom-[A-Za-z0-9-]+$')))}
