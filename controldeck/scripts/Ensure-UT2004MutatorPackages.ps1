param([string]$IniPath, [string]$MutatorsJson, [string[]]$ExtraPackages=@())
$ErrorActionPreference = 'Stop'
if (-not (Test-Path -LiteralPath $IniPath)) { throw "INI not found: $IniPath" }
$ids = if($MutatorsJson){[object[]](ConvertFrom-Json -InputObject $MutatorsJson)}else{@()}
if ($ids.Count -eq 0 -and $ExtraPackages.Count -eq 0) { return }
$packages = @($ExtraPackages)
foreach($package in $ExtraPackages){if($package -notmatch '^[A-Za-z0-9_-]+$'){throw "Invalid package: $package"}}
foreach ($id in $ids) {
    if ($id -notmatch '^[A-Za-z0-9_]+\.[A-Za-z0-9_]+$') { throw "Invalid mutator class: $id" }
    $package = $id.Split('.')[0]
    if ($package -notin @('UnrealGame','XGame','Engine')) { $packages += $package }
    if ($package -eq 'UC2Weapons') { $packages += @('UC2WeaponsAnims','UC2WeaponsSnd','UC2WeaponsSM','UC2WeaponsTex') }
    if ($package -eq 'ChaosGames') { $packages += 'ChaosUT' }
    if ($package -eq 'BallisticProV55') { $packages += @('BCoreProV55','BWInteractions3') }
    if ($package -eq 'UT2004RPG') { $packages += @('UTRPGTextures','UTRPGTextures2','UTRPGStatics','UTRPGStatics2') }
    if ($package -eq 'Matrix2004_v130') { $packages += @('MonkeyMatrixInterface','matrixrings') }
}
$encoding = [Text.Encoding]::GetEncoding(1252)
$text = [IO.File]::ReadAllText($IniPath, $encoding)
$start = $text.IndexOf('[Engine.GameEngine]')
$end = $text.IndexOf("`n[", $start + 19)
if ($start -lt 0 -or $end -lt 0) { throw 'Engine.GameEngine section missing' }
$block = $text.Substring($start, $end - $start)
foreach ($package in ($packages | Select-Object -Unique)) {
    if ($block -notmatch ('(?m)^ServerPackages=' + [regex]::Escape($package) + '\r?$')) {
        $block = $block.Replace('[Engine.GameEngine]', "[Engine.GameEngine]`r`nServerPackages=$package")
    }
}
$text = $text.Substring(0,$start) + $block + $text.Substring($end)
if ($ids -contains 'ChaosGames.ChaosUT') {
    foreach ($path in @('../ChaosUT2/System/*.u','../ChaosUT2/Maps/*.ut2','../ChaosUT2/Textures/*.utx','../ChaosUT2/Sounds/*.uax','../ChaosUT2/StaticMeshes/*.usx','../ChaosUT2/Animations/*.ukx')) {
        if ($text -notmatch ('(?m)^Paths=' + [regex]::Escape($path) + '\r?$')) {
            $text = $text.Replace('[Core.System]', "[Core.System]`r`nPaths=$path")
        }
        if ($ids -contains 'UnrealGame.MutGameSpeed') {
            $text = [regex]::Replace($text, '(?m)^GameSpeed=[0-9.]+(?=\r?$)', 'GameSpeed=1.150000')
            if ($text -notmatch '(?m)^\[UnrealGame\.MutGameSpeed\]') { $text += "`r`n[UnrealGame.MutGameSpeed]`r`nNewGameSpeed=1.150000`r`n" }
            else { $text = [regex]::Replace($text, '(?m)^NewGameSpeed=[0-9.]+(?=\r?$)', 'NewGameSpeed=1.150000') }
        }
    }
}
if ([IO.File]::ReadAllText($IniPath,$encoding) -cne $text) {
    if (-not ('UTMutatorPackageAccess' -as [type])) { Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; using Microsoft.Win32.SafeHandles; public class UTMutatorPackageAccess { [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)] public static extern SafeFileHandle CreateFile(string path, uint access, uint share, IntPtr security, uint creation, uint flags, IntPtr template); }' }
    $handle = [UTMutatorPackageAccess]::CreateFile($IniPath, 2, 3, [IntPtr]::Zero, 3, 128, [IntPtr]::Zero)
    if ($handle.IsInvalid) { throw [ComponentModel.Win32Exception]::new([Runtime.InteropServices.Marshal]::GetLastWin32Error()) }
    $stream = [IO.FileStream]::new($handle, [IO.FileAccess]::Write)
    try { $bytes = $encoding.GetBytes($text); $stream.SetLength(0); $stream.Write($bytes,0,$bytes.Length); $stream.Flush() } finally { $stream.Dispose() }
}
