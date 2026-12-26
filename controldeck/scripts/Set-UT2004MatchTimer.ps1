param(
    [Parameter(Mandatory = $true)][string]$IniName,
    [Parameter(Mandatory = $true)][string]$Section,
    [ValidateRange(1,120)][int]$Minutes=10
)

$ErrorActionPreference = 'Stop'
$path = Join-Path $PSScriptRoot $IniName
$encoding = [Text.Encoding]::GetEncoding(1252)
$settingsPath = Join-Path $PSScriptRoot 'UT2004-InstallerSettings.json'
$generic = (Test-Path -LiteralPath $settingsPath) -and (Get-Content -LiteralPath $settingsPath -Raw | ConvertFrom-Json).generic
$text = [IO.File]::ReadAllText($path, $encoding)
$botHelper=Join-Path $PSScriptRoot 'Get-UT2004Bots.ps1'
$botServer=if($IniName -eq 'UT2004.ini'){'private'}elseif($IniName -like '*FragOps.ini'){'fragops'}else{''}
$bots=if($botServer -and (Test-Path -LiteralPath $botHelper)){& $botHelper -Server $botServer}else{$null}
$header = "[$Section]"
$start = $text.IndexOf($header)
if ($start -lt 0) {
    $marker = '[FragOps.MapListFragOps]'
    if ($Section -eq 'FragOps.FragOpsMission' -and $text.Contains($marker)) { $text = $text.Replace($marker, "$header`r`nTimeLimit=$Minutes`r`n`r`n$marker") }
    elseif ($IniName -eq 'UT2004.ini') { $text += "`r`n$header`r`nTimeLimit=$Minutes`r`n" }
    else { throw "INI section not found: $Section" }
} else {
    $end = $text.IndexOf("`n[", $start + $header.Length)
    if ($end -lt 0) { $end = $text.Length }
    $block = $text.Substring($start, $end - $start)
    if ($block -match '(?m)^TimeLimit=\d+\r?$') {
        $block = [regex]::Replace($block, '(?m)^TimeLimit=\d+(?=\r?$)', "TimeLimit=$Minutes")
    } else {
        $block = $block.Replace($header, "$header`r`nTimeLimit=$Minutes")
    }
    $text = $text.Substring(0, $start) + $block + $text.Substring($end)
}
if ($IniName -eq 'UT2004.ini' -and -not $generic) {
    $start = $text.IndexOf('[Engine.GameReplicationInfo]')
    $end = $text.IndexOf("`n[", $start + 28)
    if ($start -ge 0 -and $end -gt $start) {
        $block = $text.Substring($start, $end - $start)
        $block = [regex]::Replace($block, '(?m)^ServerName=[^\r\n]*(?=\r?$)', "ServerName=Tricky's Firepit")
        $block = [regex]::Replace($block, '(?m)^ShortName=[^\r\n]*(?=\r?$)', 'ShortName=Tricky Firepit')
        $text = $text.Substring(0, $start) + $block + $text.Substring($end)
    }
}
if ($IniName -like '*FragOps.ini' -and -not $generic) {
    $start = $text.IndexOf('[Engine.GameReplicationInfo]')
    $end = $text.IndexOf("`n[", $start + 28)
    if ($start -ge 0 -and $end -gt $start) {
        $block = $text.Substring($start, $end - $start)
        $block = [regex]::Replace($block, '(?m)^ServerName=[^\r\n]*(?=\r?$)', "ServerName=Tricky's Last Patrol")
        $block = [regex]::Replace($block, '(?m)^ShortName=[^\r\n]*(?=\r?$)', 'ShortName=Tricky Patrol')
        $text = $text.Substring(0, $start) + $block + $text.Substring($end)
    }
}
if($botServer -and $bots){
    $start=$text.IndexOf('[Engine.GameReplicationInfo]')
    $end=if($start -ge 0){$text.IndexOf("`n[",$start+28)}else{-1}
    if($start -ge 0 -and $end -lt 0){$end=$text.Length}
    if($start -ge 0 -and $end -gt $start){
        $block=$text.Substring($start,$end-$start)
        $nameMatch=[regex]::Match($block,'(?m)^ServerName=([^\r\n]*)')
        if($nameMatch.Success){
            $name=[regex]::Replace($nameMatch.Groups[1].Value,'(?i)\s*\(with bots\)\s*$','')
            if($bots.enabled){$name += ' (with bots)'}
            $block=[regex]::Replace($block,'(?m)^ServerName=[^\r\n]*(?=\r?$)',[Text.RegularExpressions.MatchEvaluator]{param($m) return "ServerName=$name"})
            $text=$text.Substring(0,$start)+$block+$text.Substring($end)
        }
    }
}
if ($IniName -eq 'UT2004.ini' -and -not $generic) {
    $speed = '1.150000'
    $mutatorHelper = Join-Path $PSScriptRoot 'Get-UT2004Mutators.ps1'
    if (Test-Path -LiteralPath $mutatorHelper) {
        $override = & $mutatorHelper -Server 'private'
        if ($override.configured -and $override.mutators -notcontains 'UnrealGame.MutGameSpeed') { $speed = '1.000000' }
    }
    $text = [regex]::Replace($text, '(?m)^GameSpeed=[0-9.]+(?=\r?$)', "GameSpeed=$speed")
    if ($text -match '(?m)^\[UnrealGame\.MutGameSpeed\]') {
        $start = $text.IndexOf('[UnrealGame.MutGameSpeed]')
        $end = $text.IndexOf("`n[", $start + 26)
        if ($end -lt 0) { $end = $text.Length }
        $block = $text.Substring($start, $end - $start)
        if ($block -match '(?m)^NewGameSpeed=') {
            $block = [regex]::Replace($block, '(?m)^NewGameSpeed=[0-9.]+(?=\r?$)', "NewGameSpeed=$speed")
        } else {
            $block = $block.Replace('[UnrealGame.MutGameSpeed]', "[UnrealGame.MutGameSpeed]`r`nNewGameSpeed=$speed")
        }
        $text = $text.Substring(0, $start) + $block + $text.Substring($end)
    } else {
        $text += "`r`n[UnrealGame.MutGameSpeed]`r`nNewGameSpeed=$speed`r`n"
    }
}
if ($IniName -eq 'UT2004.ini' -and -not $generic) {
    $packages = @('UC2Weapons', 'UC2WeaponsAnims', 'UC2WeaponsSnd', 'UC2WeaponsSM', 'UC2WeaponsTex', 'GibableCorpsesVSE')
    $marker = 'ServerPackages=AssaultBP'
    if (-not $text.Contains($marker)) { throw 'Private server package insertion point missing' }
    foreach ($package in $packages) {
        if ($text -notmatch ("(?m)^ServerPackages=" + [regex]::Escape($package) + "\r?$")) {
            $text = $text.Replace($marker, $marker + "`r`nServerPackages=$package")
        }
    }
}
if ($IniName -like '*FragOps.ini') {
    $text = $text.Replace('FlushLog=False', 'FlushLog=True')
    if (-not $generic) {
        $text = [regex]::Replace($text, '(?m)^bEnabled=False(?=\r?$)', 'bEnabled=True')
        $text = [regex]::Replace($text, '(?m)^ListenPort=\d+(?=\r?$)', 'ListenPort=8082')
        $privateIni = Join-Path $PSScriptRoot 'UT2004.ini'
        if (Test-Path -LiteralPath $privateIni) {
            $privateText = [IO.File]::ReadAllText($privateIni, $encoding)
            $adminMatch = [regex]::Match($privateText, '(?m)^\[Engine\.AccessControl\]\r?\n(?:[^\r\n]*\r?\n)*?^AdminPassword=([^\r\n]*)')
            if ($adminMatch.Success -and $adminMatch.Groups[1].Value) {
                $text = [regex]::Replace($text, '(?m)^AdminPassword=[^\r\n]*(?=\r?$)', [System.Text.RegularExpressions.MatchEvaluator]{ param($m) return 'AdminPassword=' + $adminMatch.Groups[1].Value })
            }
        }
    }
}
if ($IniName -eq 'UT2004.ini' -and -not $generic) {
    $start = $text.IndexOf('[UnrealGame.UnrealMPGameInfo]')
    $end = $text.IndexOf("`n[", $start + 30)
    if ($start -ge 0 -and $end -gt $start) {
        $block = $text.Substring($start, $end - $start)
        $min=if($bots -and -not $bots.enabled){'0'}else{'6'}
        $block = [regex]::Replace($block, '(?m)^MinPlayers=\d+(?=\r?$)', "MinPlayers=$min")
        $text = $text.Substring(0, $start) + $block + $text.Substring($end)
    }
    $names = @('Rusty','PitBoss','Wrench','SmokeCheck','LastCall','MotorSgt')
    $start = $text.IndexOf('[XGame.DMRosterConfigured]')
    if ($start -lt 0) { $text += "`r`n[XGame.DMRosterConfigured]`r`n" }
    $start = $text.IndexOf('[XGame.DMRosterConfigured]')
    $end = $text.IndexOf("`n[", $start + 25)
    if ($end -lt 0) { $end = $text.Length }
    $block = $text.Substring($start, $end - $start)
    $block = [regex]::Replace($block, '(?m)^Characters\[[0-9]+\]=[^\r\n]*\r?\n', '')
    $block = $block.TrimEnd() + "`r`n"
    for ($i = 0; $i -lt $names.Count; $i++) { $block += "Characters[$i]=$($names[$i])`r`n" }
    $text = $text.Substring(0, $start) + $block + $text.Substring($end)
}
[IO.File]::WriteAllText($path, $text, $encoding)
if ($IniName -eq 'UT2004.ini' -and -not $generic) {
    $mutatorHelper = Join-Path $PSScriptRoot 'Get-UT2004Mutators.ps1'
    $packageHelper = Join-Path $PSScriptRoot 'Ensure-UT2004MutatorPackages.ps1'
    if ((Test-Path -LiteralPath $mutatorHelper) -and (Test-Path -LiteralPath $packageHelper)) {
        $override = & $mutatorHelper -Server 'private'
        if ($override.configured -and $override.mutators.Count) { & $packageHelper -IniPath $path -MutatorsJson ($override.mutators | ConvertTo-Json -Compress) }
        elseif ($override.configured) {
            $text = [IO.File]::ReadAllText($path,$encoding)
            $remove = 'EliteWeapons2K4|GibableCorpsesVSE|UC2Weapons|UC2WeaponsAnims|UC2WeaponsSnd|UC2WeaponsSM|UC2WeaponsTex|ChaosGames|ChaosUT|BallisticProV55|BCoreProV55|BWInteractions3'
            $text = [regex]::Replace($text, '(?m)^ServerPackages=(' + $remove + ')\r?\n', '')
            [IO.File]::WriteAllText($path,$text,$encoding)
        }
    }
}
