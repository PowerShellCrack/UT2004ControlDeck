[CmdletBinding()]
param(
    [string]$Profile,
    [switch]$Apply,
    [switch]$List
)

$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$stateFile = Join-Path $PSScriptRoot 'UT2004-ModProfile.txt'
$baseFile = Join-Path $PSScriptRoot 'UT2004-Mod.ini'
$encoding = [Text.Encoding]::GetEncoding(1252)
$privateIni = Join-Path $PSScriptRoot 'UT2004.ini'
$adminPassword = ''
if (Test-Path -LiteralPath $privateIni) {
    $privateText = [IO.File]::ReadAllText($privateIni, $encoding)
    $adminMatch = [regex]::Match($privateText, '(?m)^\[Engine\.AccessControl\]\r?\n(?:[^\r\n]*\r?\n)*?^AdminPassword=([^\r\n]*)')
    if ($adminMatch.Success) { $adminPassword = $adminMatch.Groups[1].Value }
}
$profiles = @{
    Stock = @{ Ini='UT2004-Mod-Stock.ini'; Map='DM-Rankin'; Game='XGame.xDeathMatch'; Packages=@(); Name='UT2004 Mod Server' }
    Chaos = @{ Ini='UT2004-Mod-Chaos.ini'; Map='DM-Rankin'; Game='XGame.xDeathMatch'; Mutators='ChaosGames.ChaosUT,UC2Weapons.MutUC2Weapons,GibableCorpsesVSE.MutGibCorpses,XGame.MutQuadJump'; Packages='ChaosGames','ChaosUT','UC2Weapons','UC2WeaponsAnims','UC2WeaponsSnd','UC2WeaponsSM','UC2WeaponsTex','GibableCorpsesVSE'; Name="Tricky's Chaos Garage" }
    UC2 = @{ Ini='UT2004-Mod-UC2.ini'; Map='DM-Rankin'; Game='XGame.xDeathMatch'; Mutators='UC2Weapons.MutUC2Weapons,GibableCorpsesVSE.MutGibCorpses,XGame.MutQuadJump'; Packages='UC2Weapons','UC2WeaponsAnims','UC2WeaponsSnd','UC2WeaponsSM','UC2WeaponsTex','GibableCorpsesVSE'; Name="Tricky's Hot Rods" }
    Ballistic = @{ Ini='UT2004-Mod-Ballistic.ini'; Map='DM-Rankin'; Game='XGame.xDeathMatch'; Mutators='BallisticProV55.Mut_BallisticPro'; Packages='BCoreProV55','BallisticProV55','BWInteractions3'; Name="Tricky's Brass & Beer" }
    RPG = @{ Ini='UT2004-Mod-RPG.ini'; Map='DM-Rankin'; Game='XGame.xDeathMatch'; Mutators='UT2004RPG.MutUT2004RPG'; Packages='UT2004RPG','UTRPGTextures','UTRPGTextures2','UTRPGStatics','UTRPGStatics2'; Name='UT2004 RPG' }
    Matrix = @{ Ini='UT2004-Mod-Matrix.ini'; Map='DM-Rankin'; Game='XGame.xDeathMatch'; Mutators='Matrix2004_v130.MutMonkeyMatrixMoves'; Packages='Matrix2004_v130','MonkeyMatrixInterface','matrixrings'; Name='Monkey Matrix Moves' }
    Jailbreak = @{ Ini='UT2004-Mod-Jailbreak.ini'; Map='JB-CastleBreak-Gold'; Game='Jailbreak.Jailbreak'; Packages='Jailbreak','JBAddonAvenger','JBAddonCelebration','JBAddonJailFightTally','JBAddonLlama','JBAddonProtection','JBAddonTeleport','JBScreen','JBToolbox','JBToolbox2'; Name="Tricky's Brig Break" }
    Carball = @{ Ini='UT2004-Mod-Carball.ini'; Map='CB-CarballStadium'; Game='CBall.CB_Game'; Packages='CBall'; Name="Tricky's Demolition Derby" }
    Deathball = @{ Mod='deathball'; Ini='deathball\System\deathball.ini'; Map='DB-Cube'; Game='Deathball.DB_DeathBall'; Name="Tricky's No Pads League" }
    FragOps = @{ Mod='FragOps'; Shim='FragOps-mod'; Ini='FragOps-mod\System\FragOps-mod.ini'; Map='MIS-Undertake'; Game='FragOps.FragOpsMission'; Name='FragOps' }
    AlienSwarm = @{ Mod='AlienSwarm'; Ini='AlienSwarm\System\AlienSwarm.ini'; Map='AO-Aspirant'; Game='AoPrototype.AoGameInfo'; Name="Tricky's Bug Hunt" }
    KillingFloor = @{ Mod='KFMod253'; Ini='KFMod253\System\KFMod253.ini'; Map='KF-Offices'; Game='KFMod.KFGameType'; Name="Tricky's Last Stand" }
    ChaosStandalone = @{ Mod='ChaosUT2'; Ini='ChaosUT2\System\ChaosUT2.ini'; Map='DM-CE-Bloodlust'; Game='ChaosGames.ChaosxDeathMatch'; Name="Tricky's Full Throttle" }
    SpecialUnit = @{ Mod='SpecialUnit'; Ini='SpecialUnit\System\SpecialUnit.ini'; Map='SU-Asgard[Medium]'; Game='SpecialUnit.SUGameInfo'; Name="Tricky's Gate Patrol" }
    TOCrossfire = @{ Mod='TOCrossfire'; Ini='TOCrossfire\System\TOCrossfire.ini'; Map='OBJ-Anvil.to2'; Game='TO2_Objective.TO2_ObjectiveGame'; Name="Tricky's Crossfire" }
    UETF = @{ Mod='UETFComplete'; Ini='UETFComplete\System\UETFComplete.ini'; Map='UETF-HighOrbit'; Game='UETFComplete.UETFBaseInvasion'; Name="Tricky's Tin Can Alley" }
}
$settingsPath = Join-Path $PSScriptRoot 'UT2004-InstallerSettings.json'
$generic = (Test-Path -LiteralPath $settingsPath) -and (Get-Content -LiteralPath $settingsPath -Raw | ConvertFrom-Json).generic
$labels=@{Stock='Stock Deathmatch';Chaos='Chaos mod';UC2='UC2 mod';Ballistic='Ballistic mod';RPG='RPG mod';Matrix='Monkey Matrix mod';Jailbreak='Jailbreak mod';Carball='Carball mod';Deathball='Deathball mod';FragOps='FragOps mod';AlienSwarm='Alien Swarm mod';KillingFloor='Killing Floor mod';ChaosStandalone='ChaosUT2 mod';SpecialUnit='Special Unit mod';TOCrossfire='Crossfire mod';UETF='UETF Chronicles mod'}
$discoveryHelper = Join-Path $PSScriptRoot 'Get-UT2004DiscoveredProfiles.ps1'
if (Test-Path -LiteralPath $discoveryHelper) {
    $discovered = & $discoveryHelper
    foreach ($key in $discovered.Keys) {
        if (-not $profiles.ContainsKey($key)) { $profiles[$key] = $discovered[$key] }
        elseif ($profiles[$key].Mod) { $profiles[$key].Map = $discovered[$key].Map; $profiles[$key].Game = $discovered[$key].Game }
    }
    $customHelper=Join-Path $PSScriptRoot 'Get-UT2004CustomProfiles.ps1'
    if(Test-Path -LiteralPath $customHelper){
        $custom=& $customHelper
        foreach($key in $custom.Keys){if(-not $profiles.ContainsKey($key)){$profiles[$key]=$custom[$key]}}
    }
}

function Get-ModServerName {
    param([string]$Id,$Entry)
    $base=if($generic){'UT2004 Mod Server'}else{"Tricky's Motor Pool"}
    $label=if($labels.ContainsKey($Id)){$labels[$Id]}elseif($Entry.Name){$Entry.Name}else{$Id}
    $label=[regex]::Replace($label,'(?i)\s*\(with bots\)\s*$','').Trim()
    if($Id -ne 'Stock' -and $label -notmatch '(?i)\bmod$'){$label += ' mod'}
    return "$base | $label"
}

Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; using Microsoft.Win32.SafeHandles; public class UTModProfileAccess { [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)] public static extern SafeFileHandle CreateFile(string path, uint access, uint share, IntPtr security, uint creation, uint flags, IntPtr template); }'
function Write-ProfileFile {
    param([string]$Path, [string]$Text)
    $handle = [UTModProfileAccess]::CreateFile($Path, 2, 3, [IntPtr]::Zero, 4, 128, [IntPtr]::Zero)
    if ($handle.IsInvalid) { throw [ComponentModel.Win32Exception]::new([Runtime.InteropServices.Marshal]::GetLastWin32Error()) }
    $stream = [IO.FileStream]::new($handle, [IO.FileAccess]::Write)
    try {
        $bytes = $encoding.GetBytes($Text)
        $stream.SetLength(0)
        $stream.Write($bytes, 0, $bytes.Length)
        $stream.Flush()
    } finally { $stream.Dispose() }
}
function Set-SectionValue {
    param([string]$Text, [string]$Section, [string]$Key, [string]$Value)
    $header = "[$Section]"
    $start = $Text.IndexOf($header)
    if ($start -lt 0) { return $Text + "`r`n$header`r`n$Key=$Value`r`n" }
    $end = $Text.IndexOf("`n[", $start + $header.Length)
    if ($end -lt 0) { $end = $Text.Length }
    $block = $Text.Substring($start, $end - $start)
    $pattern = '(?m)^' + [regex]::Escape($Key) + '=[^\r\n]*(?=\r?$)'
    if ([regex]::IsMatch($block, $pattern)) { $block = [regex]::Replace($block, $pattern, [System.Text.RegularExpressions.MatchEvaluator]{ param($match) return "$Key=$Value" }) }
    else { $block = $block.Replace($header, "$header`r`n$Key=$Value") }
    return $Text.Substring(0, $start) + $block + $Text.Substring($end)
}
function Copy-MasterServers {
    param([string]$Text,[string]$Base)
    $header='[IpDrv.MasterServerLink]'
    $sourceStart=$Base.IndexOf($header)
    $start=$Text.IndexOf($header)
    if($sourceStart -lt 0 -or $start -lt 0){return $Text}
    $sourceEnd=$Base.IndexOf("`n[",$sourceStart+$header.Length)
    $end=$Text.IndexOf("`n[",$start+$header.Length)
    if($sourceEnd -lt 0){$sourceEnd=$Base.Length}
    if($end -lt 0){$end=$Text.Length}
    $source=$Base.Substring($sourceStart,$sourceEnd-$sourceStart)
    $servers=[regex]::Matches($source,'(?m)^MasterServerList=[^\r\n]*')
    if(-not $servers.Count){return $Text}
    $block=$Text.Substring($start,$end-$start)
    $block=[regex]::Replace($block,'(?m)^MasterServerList=[^\r\n]*\r?\n','')
    $block=$block.Replace($header,$header+"`r`n"+(($servers | ForEach-Object {$_.Value}) -join "`r`n"))
    return $Text.Substring(0,$start)+$block+$Text.Substring($end)
}
function Set-Packages {
    param([string]$Text, [string[]]$Packages)
    $start = $Text.IndexOf('[Engine.GameEngine]')
    $end = $Text.IndexOf("`n[", $start + 19)
    if ($start -lt 0 -or $end -lt 0) { throw 'Engine.GameEngine section not found' }
    $block = $Text.Substring($start, $end - $start)
    $remove = 'OverloadCTF|UTDuel_v125|OddballMode|OneFlagCTF|OLTeamGames|OLTeamGamesTex|OLTeamSkins|OLTeamGamesAnnouncer|OLTeamGamesUnrealGrrl|OLTeamGamesLoadScreens|MultiOverload|OddballMultiMode|BR4|EliteWeapons2K4|GibableCorpsesVSE|UC2Weapons|UC2WeaponsAnims|UC2WeaponsSnd|UC2WeaponsSM|UC2WeaponsTex|ChaosGames|ChaosUT|BallisticProV55|BCoreProV55|BWInteractions3|UT2004RPG|UTRPGTextures2?|UTRPGStatics2?|Matrix2004_v130|MonkeyMatrixInterface|matrixrings|Jailbreak|JBAddonAvenger|JBAddonCelebration|JBAddonJailFightTally|JBAddonLlama|JBAddonProtection|JBAddonTeleport|JBScreen|JBToolbox|JBToolbox2|CBall'
    $block = [regex]::Replace($block, '(?m)^ServerPackages=(' + $remove + ')\r?\n', '')
    $newPackages = @()
    foreach ($package in $Packages) {
        if ($block -notmatch ('(?m)^ServerPackages=' + [regex]::Escape($package) + '\r?$')) { $newPackages += "ServerPackages=$package" }
    }
    if ($newPackages.Count -gt 0) {
        $block = $block.Replace('ServerPackages=AssaultBP', "ServerPackages=AssaultBP`r`n" + ($newPackages -join "`r`n"))
    }
    return $Text.Substring(0, $start) + $block + $Text.Substring($end)
}
function Apply-ModDefaults {
    param([string]$Text, [string]$Path)
    $section = ''
    foreach ($line in (Get-Content -LiteralPath $Path)) {
        if ($line -match '^\s*\[([^]]+)\]') { $section = $Matches[1]; continue }
        if ($line -match '^\s*([+-])?([^=;]+)=(.*)$') {
            $op = $Matches[1]; $key = $Matches[2].Trim(); $value = $Matches[3]
            if ($op -eq '-') {
                $Text = [regex]::Replace($Text, '(?m)^' + [regex]::Escape($key) + '=' + [regex]::Escape($value) + '\r?\n', '')
            } elseif ($op -eq '+') {
                if ($Text -notmatch ('(?m)^' + [regex]::Escape($key) + '=' + [regex]::Escape($value) + '\r?$')) {
                    $header = "[$section]"; $start = $Text.IndexOf($header)
                    if ($start -lt 0) { $Text += "`r`n$header`r`n$key=$value`r`n" }
                    else { $Text = $Text.Replace($header, "$header`r`n$key=$value") }
                }
            } else { $Text = Set-SectionValue $Text $section $key $value }
        }
    }
    return $Text
}

if ($List) {
    $profiles.Keys | Sort-Object | ForEach-Object { '{0}: {1}' -f $_,(Get-ModServerName $_ $profiles[$_]) }
    return
}
if ($Profile -and -not $profiles.ContainsKey($Profile)) { throw "Unknown Mod Server profile: $Profile" }
if ($Profile -and -not $Apply) {
    Write-ProfileFile $stateFile $Profile
    Stop-ScheduledTask -TaskName 'UT2004 Mod Server' -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 2
    Start-ScheduledTask -TaskName 'UT2004 Mod Server'
    Write-Host "Mod Server profile set to $Profile; restart requested."
    return
}
if (-not (Test-Path -LiteralPath $stateFile)) { Write-ProfileFile $stateFile 'Chaos' }
$current = if ($Profile) { $Profile } else { (Get-Content -LiteralPath $stateFile -Raw).Trim() }
if (-not $profiles.ContainsKey($current)) { throw "Unknown Mod Server profile: $current" }
if (-not $Apply) { Write-Output $current; return }
$p = $profiles[$current]
$destination = if ($p.Mod) { Join-Path $root $p.Ini } else { Join-Path $PSScriptRoot $p.Ini }
if ($p.Shim -and -not (Test-Path -LiteralPath $destination)) {
    $serverProfileHelper=Join-Path $PSScriptRoot 'Set-UT2004ServerProfile.ps1'
    if(-not (Test-Path -LiteralPath $serverProfileHelper)){throw 'Server profile generation is unavailable.'}
    $web=if($generic){0}else{8081}
    $null=& $serverProfileHelper -ServerId 'mod' -ProfileId $current -IniPath $baseFile -Mod $p.Mod -Map $p.Map -Game $p.Game -Port 7779 -Query 7780 -Web $web
}
if ($p.Mod -and (Test-Path -LiteralPath $destination)) { $text = [IO.File]::ReadAllText($destination, $encoding) }
elseif ($p.Mod) {
    $text = [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'Default.ini'), $encoding)
    $modSystem = Join-Path $root "$($p.Mod)\System"
    $defaults = Get-ChildItem -LiteralPath $modSystem -File | Where-Object { $_.Name -ieq 'default.ini' } | Select-Object -First 1
    if (-not $defaults) { throw "Mod defaults not found for $current in $modSystem" }
    $text = Apply-ModDefaults $text $defaults.FullName
} else { $text = [IO.File]::ReadAllText($baseFile, $encoding); $text = Set-Packages $text $p.Packages }
if ($current -eq 'Chaos') {
    foreach ($path in @('../ChaosUT2/System/*.u','../ChaosUT2/Maps/*.ut2','../ChaosUT2/Textures/*.utx','../ChaosUT2/Sounds/*.uax','../ChaosUT2/StaticMeshes/*.usx','../ChaosUT2/Animations/*.ukx')) {
        if ($text -notmatch ('(?m)^Paths=' + [regex]::Escape($path) + '\r?$')) {
            $text = $text.Replace('[Core.System]', "[Core.System]`r`nPaths=$path")
        }
    }
}
$text = Set-SectionValue $text 'URL' 'Port' '7779'
$text = Set-SectionValue $text 'URL' 'QueryPort' '7780'
$name=Get-ModServerName $current $p
$botHelper=Join-Path $PSScriptRoot 'Get-UT2004Bots.ps1'
if(Test-Path -LiteralPath $botHelper){
    $bots=& $botHelper -Server 'mod' -Profile $current
    $name=[regex]::Replace($name,'(?i)\s*\(with bots\)\s*$','')
    if($bots.supported -and $bots.enabled){$name += ' (with bots)'}
}
$text = Set-SectionValue $text 'Engine.GameReplicationInfo' 'ServerName' $name
$text = Set-SectionValue $text 'Engine.GameReplicationInfo' 'AdminName' $(if($generic){'UT2004'}else{'Tricky'})
$text = Set-SectionValue $text 'Engine.GameReplicationInfo' 'MessageOfTheDay' $(if($generic){'UT2004 Control Deck'}else{'Cold drinks. Hot barrels. Bring better aim.'})
$text = Set-SectionValue $text 'Engine.AccessControl' 'GamePassword' ''
if ($current -ne 'TOCrossfire' -and -not $p.Discovered) { $text = Set-SectionValue $text 'Engine.GameInfo' 'AccessControlClass' 'Engine.AccessControl' }
if ($adminPassword) { $text = Set-SectionValue $text 'Engine.AccessControl' 'AdminPassword' $adminPassword }
$text = Set-SectionValue $text 'IpDrv.MasterServerUplink' 'DoUplink' 'True'
$text = Set-SectionValue $text 'IpDrv.MasterServerUplink' 'DoLANBroadcast' 'False'
if (-not $generic) {
    $text = Set-SectionValue $text 'UWeb.WebServer' 'bEnabled' 'True'
    $text = Set-SectionValue $text 'UWeb.WebServer' 'ListenPort' '8081'
}
if ($current -in @('SpecialUnit','TOCrossfire','UETF')) { $text = Set-SectionValue $text 'Core.System' 'FlushLog' 'True' }
if ($current -eq 'TOCrossfire') {
    if ($adminPassword) { $text = Set-SectionValue $text 'TO2_AdvAdmin.TO2_AccessControlIni' 'AdminPassword' $adminPassword }
    $text = Set-SectionValue $text 'TO2_System.TO2_MasterServerUplink' 'DoUplink' 'True'
    $text = Set-SectionValue $text 'TO2_System.TO2_MasterServerUplink' 'DoLANBroadcast' 'False'
    $text = Set-SectionValue $text 'TO2_WebAdmin.TO2_WebServer' 'bEnabled' 'True'
    $text = Set-SectionValue $text 'TO2_WebAdmin.TO2_WebServer' 'ListenPort' '8081'
    $text = Set-SectionValue $text 'TO2_WebAdmin.TO2_WebServer' 'Applications[0]' 'TO2_WebAdmin.TO2_ServerAdmin'
    $text = Set-SectionValue $text 'TO2_WebAdmin.TO2_WebServer' 'ApplicationPaths[0]' '/ServerAdmin'
}
if ($current -in @('SpecialUnit','UETF')) {
    $text = Set-SectionValue $text 'IpDrv.UdpGamespyQuery' 'bRestartServerOnPortSwap' 'False'
}
if ($current -eq 'UETF') {
    $text = $text.Replace('ServerActors=IpDrv.MasterServerUplink','ServerActors=IpDrv.MasterServerLauncher')
    $text = Copy-MasterServers $text ([IO.File]::ReadAllText($baseFile,$encoding))
}
if (-not $p.Mod) { $text = Set-SectionValue $text 'XGame.xDeathMatch' 'TimeLimit' '10' }
if ($current -eq 'ChaosStandalone') { $text = Set-SectionValue $text 'Engine.Engine' 'DefaultGame' 'ChaosGames.ChaosxDeathMatch'; $text = Set-SectionValue $text 'Engine.Engine' 'DefaultServerGame' 'ChaosGames.ChaosxDeathMatch' }
if ($current -eq 'AlienSwarm' -or $current -eq 'KillingFloor') { $text = Set-SectionValue $text 'Engine.Engine' 'RenderDevice' 'D3D11Drv.D3D11RenderDevice' }
$mutatorHelper = Join-Path $PSScriptRoot 'Get-UT2004Mutators.ps1'
$packageHelper = Join-Path $PSScriptRoot 'Ensure-UT2004MutatorPackages.ps1'
if ((Test-Path -LiteralPath $mutatorHelper) -and (Test-Path -LiteralPath $packageHelper)) {
    $override = & $mutatorHelper -Server 'mod' -Profile $current
    if ($override.configured -and -not $override.mutators.Count -and -not $p.Mod) { $text = Set-Packages $text @() }
}
if (-not (Test-Path -LiteralPath $destination) -or [IO.File]::ReadAllText($destination, $encoding) -cne $text) { Write-ProfileFile $destination $text }
$effectiveMutators=if($override -and $override.configured){$override.mutators}elseif($p.Custom){$p.Mutators}else{@()}
if ($effectiveMutators.Count) { & $packageHelper -IniPath $destination -MutatorsJson ($effectiveMutators | ConvertTo-Json -Compress) }
Write-Output $current
