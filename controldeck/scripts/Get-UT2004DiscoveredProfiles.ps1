$ErrorActionPreference = 'Stop'
$file = Join-Path $PSScriptRoot 'UT2004-DiscoveredProfiles.json'
$profiles = @{}
if (-not (Test-Path -LiteralPath $file)) { return $profiles }
$items = Get-Content -LiteralPath $file -Raw | ConvertFrom-Json
foreach ($item in $items) {
    if (-not $item.id -or -not $item.mod -or -not $item.map -or -not $item.game -or $item.switchable -eq $false) { continue }
    $profiles[$item.id] = @{
        Mod=$item.mod; Ini=($item.ini -or "$($item.mod)\System\$($item.mod).ini"); Map=$item.map; Game=$item.game; Name=$item.name; Discovered=$true
    }
}
return $profiles
