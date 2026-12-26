param([string]$Server, [string]$Profile)
$ErrorActionPreference = 'Stop'
$file = Join-Path $PSScriptRoot 'UT2004-Mutators.json'
if (-not (Test-Path -LiteralPath $file)) { return [pscustomobject]@{ configured=$false; mutators=@() } }
$state = Get-Content -LiteralPath $file -Raw | ConvertFrom-Json
$entry = if ($Server -eq 'mod') { $state.mod.$Profile } else { $state.$Server }
if ($null -eq $entry -or $null -eq $entry.mutators) { return [pscustomobject]@{ configured=$false; mutators=@() } }
return [pscustomobject]@{ configured=$true; mutators=@($entry.mutators) }
