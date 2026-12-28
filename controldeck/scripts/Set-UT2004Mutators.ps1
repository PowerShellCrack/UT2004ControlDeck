[CmdletBinding()]
param(
    [string]$Server,
    [string]$Profile,
    [string]$MutatorsJson,
    [string]$TaskName,
    [string]$IniPath,
    [switch]$Clear
)
$ErrorActionPreference = 'Stop'
$file = Join-Path $PSScriptRoot 'UT2004-Mutators.json'
if (-not ('UTMutatorStateAccess' -as [type])) { Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; using Microsoft.Win32.SafeHandles; public class UTMutatorStateAccess { [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)] public static extern SafeFileHandle CreateFile(string path, uint access, uint share, IntPtr security, uint creation, uint flags, IntPtr template); }' }
function Write-State {
    param([string]$Path, [string]$Text)
    $handle = [UTMutatorStateAccess]::CreateFile($Path, 2, 3, [IntPtr]::Zero, 4, 128, [IntPtr]::Zero)
    if ($handle.IsInvalid) { throw [ComponentModel.Win32Exception]::new([Runtime.InteropServices.Marshal]::GetLastWin32Error()) }
    $stream = [IO.FileStream]::new($handle, [IO.FileAccess]::Write)
    try { $bytes = [Text.Encoding]::UTF8.GetBytes($Text); $stream.SetLength(0); $stream.Write($bytes,0,$bytes.Length); $stream.Flush() } finally { $stream.Dispose() }
}
$state = @{}
if (Test-Path -LiteralPath $file) {
    $raw = Get-Content -LiteralPath $file -Raw | ConvertFrom-Json
    foreach ($property in $raw.PSObject.Properties) { $state[$property.Name] = $property.Value }
}
if ($state.ContainsKey('mod')) {
    $mod = @{}
    foreach ($property in $state.mod.PSObject.Properties) { $mod[$property.Name] = $property.Value }
    $state.mod = $mod
}
if ($Server -eq 'private') {
    if ($Clear) { $state.Remove('private') } else {
        $ids = [object[]](ConvertFrom-Json -InputObject $MutatorsJson)
        $state.private = @{ mutators=$ids }
    }
    $task = 'UT2004 Private Server'
    $marker = Join-Path $PSScriptRoot 'UT2004-PrivateRestart.flag'
} elseif ($Server -eq 'mod') {
    if (-not $Profile) { throw 'A profile is required for the Mod Server.' }
    if (-not $state.ContainsKey('mod')) { $state.mod = @{} }
    if ($Clear) { $state.mod.Remove($Profile) } else {
        $ids = [object[]](ConvertFrom-Json -InputObject $MutatorsJson)
        $state.mod[$Profile] = @{ mutators=$ids }
    }
    $task = 'UT2004 Mod Server'
    $marker = Join-Path $PSScriptRoot 'UT2004-ModRestart.flag'
} else {
    if (-not $Server) { throw 'A server ID is required.' }
    if ($Clear) { $state.Remove($Server) } else {
        $ids = [object[]](ConvertFrom-Json -InputObject $MutatorsJson)
        $state[$Server] = @{ mutators=$ids }
    }
    $definitions = Join-Path $PSScriptRoot 'UT2004-ControlDeck-Servers.json'
    $definition = $null
    if (Test-Path -LiteralPath $definitions) {
        $definition = @(Get-Content -LiteralPath $definitions -Raw | ConvertFrom-Json) | Where-Object { $_.id -eq $Server } | Select-Object -First 1
    }
    if (-not $TaskName -and $definition) { $TaskName = $definition.name }
    if (-not $IniPath -and $definition) { $IniPath = if ([IO.Path]::IsPathRooted($definition.ini)) { $definition.ini } else { Join-Path $PSScriptRoot $definition.ini } }
    if (-not $TaskName -or -not $IniPath) { throw 'A managed stock server task and INI are required.' }
    $task = $TaskName
    $marker = Join-Path $PSScriptRoot "UT2004-$Server-restart.flag"
}
Write-State $file ($state | ConvertTo-Json -Depth 8 -Compress)
if (-not $Clear) {
    $ini = if ($Server -eq 'private') { Join-Path $PSScriptRoot 'UT2004.ini' } elseif ($Server -eq 'mod') { Join-Path $PSScriptRoot "UT2004-Mod-$Profile.ini" } else { $IniPath }
    $ensure = Join-Path $PSScriptRoot 'Ensure-UT2004MutatorPackages.ps1'
    if (Test-Path -LiteralPath $ensure) { & $ensure -IniPath $ini -MutatorsJson $MutatorsJson }
}
Write-State $marker 'restart'
Stop-ScheduledTask -TaskName $task -ErrorAction SilentlyContinue
Start-Sleep -Seconds 2
Start-ScheduledTask -TaskName $task
