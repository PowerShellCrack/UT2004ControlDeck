param([string]$Server, [string]$Profile)
$ErrorActionPreference = 'Stop'
$file = Join-Path $PSScriptRoot 'UT2004-Mutators.json'
if (-not (Test-Path -LiteralPath $file)) { return [pscustomobject]@{ configured=$false; mutators=@() } }
$state = Get-Content -LiteralPath $file -Raw | ConvertFrom-Json
$entry = if ($Server -eq 'mod') { $state.mod.$Profile } else { $state.$Server }
if ($null -eq $entry) { return [pscustomobject]@{ configured=$false; mutators=@() } }
$value=if($entry -is [array]){$entry}else{$entry.mutators}
if ($null -eq $value) { return [pscustomobject]@{ configured=$false; mutators=@() } }
function Expand-Mutators {
    param($Value)
    if($null -eq $Value){return}
    if($Value -is [array]){foreach($item in $Value){Expand-Mutators $item};return}
    if($Value -is [string]){return $Value}
    if($Value.PSObject.Properties['value'] -and $Value.value -is [array]){Expand-Mutators $Value.value;return}
    throw 'Invalid saved mutator selection. Refresh the dashboard and select mutators again.'
}
return [pscustomobject]@{ configured=$true; mutators=@(Expand-Mutators $value) }
