[CmdletBinding()]
param(
    [string]$Profile,
    [string]$Mode,
    [string]$Map,
    [switch]$UseUC2,
    [switch]$UseElite,
    [switch]$NoMutators
)

$ErrorActionPreference = 'Stop'
$serverExe = Join-Path $PSScriptRoot 'UCC.exe'
$taskLog = Join-Path $PSScriptRoot 'UT2004-Mod-task.log'
$profileScript = Join-Path $PSScriptRoot 'Set-UT2004ModProfile.ps1'

function Write-TaskLog {
    param([string]$Message)
    $entry = '[{0}] {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Message
    Add-Content -LiteralPath $taskLog -Value $entry
}

function Get-ProfileCommand {
    param([string]$Current)
    $profiles = @{
        Stock = @{ Map='DM-Rankin'; Game='XGame.xDeathMatch' }
        Chaos = @{ Map='DM-Rankin'; Game='XGame.xDeathMatch'; Mutators='ChaosGames.ChaosUT,UC2Weapons.MutUC2Weapons,GibableCorpsesVSE.MutGibCorpses,XGame.MutQuadJump' }
        UC2 = @{ Map='DM-Rankin'; Game='XGame.xDeathMatch'; Mutators='UC2Weapons.MutUC2Weapons,GibableCorpsesVSE.MutGibCorpses,XGame.MutQuadJump' }
        Ballistic = @{ Map='DM-Rankin'; Game='XGame.xDeathMatch'; Mutators='BallisticProV55.Mut_BallisticPro' }
        RPG = @{ Map='DM-Rankin'; Game='XGame.xDeathMatch'; Mutators='UT2004RPG.MutUT2004RPG' }
        Matrix = @{ Map='DM-Rankin'; Game='XGame.xDeathMatch'; Mutators='Matrix2004_v130.MutMonkeyMatrixMoves' }
        Jailbreak = @{ Map='JB-CastleBreak-Gold'; Game='Jailbreak.Jailbreak' }
        Carball = @{ Map='CB-CarballStadium'; Game='CBall.CB_Game' }
        Deathball = @{ Mod='deathball'; Map='DB-Cube'; Game='Deathball.DB_DeathBall' }
        FragOps = @{ Mod='FragOps'; Shim='FragOps-mod'; Map='MIS-Undertake'; Game='FragOps.FragOpsMission' }
        AlienSwarm = @{ Mod='AlienSwarm'; Map='AO-Aspirant'; Game='AoPrototype.AoGameInfo' }
        KillingFloor = @{ Mod='KFMod253'; Map='KF-Offices'; Game='KFMod.KFGameType' }
        ChaosStandalone = @{ Mod='ChaosUT2'; Map='DM-CE-Bloodlust'; Game='ChaosGames.ChaosxDeathMatch' }
        SpecialUnit = @{ Mod='SpecialUnit'; Map='SU-Asgard[Medium]'; Game='SpecialUnit.SUGameInfo' }
        TOCrossfire = @{ Mod='TOCrossfire'; Map='OBJ-Anvil.to2'; Game='TO2_Objective.TO2_ObjectiveGame'; Options='minplayers=6' }
        UETF = @{ Mod='UETFComplete'; Map='UETF-HighOrbit'; Game='UETFComplete.UETFBaseInvasion' }
    }
    $discoveryHelper = Join-Path $PSScriptRoot 'Get-UT2004DiscoveredProfiles.ps1'
    if (Test-Path -LiteralPath $discoveryHelper) {
        $discovered = & $discoveryHelper
        foreach ($key in $discovered.Keys) {
            if (-not $profiles.ContainsKey($key)) { $profiles[$key] = $discovered[$key] }
            elseif ($profiles[$key].Mod) { $profiles[$key].Map = $discovered[$key].Map; $profiles[$key].Game = $discovered[$key].Game }
        }
    }
    $customHelper=Join-Path $PSScriptRoot 'Get-UT2004CustomProfiles.ps1'
    if(Test-Path -LiteralPath $customHelper){
        $custom=& $customHelper
        foreach($key in $custom.Keys){if(-not $profiles.ContainsKey($key)){$profiles[$key]=$custom[$key]}}
    }
    if (-not $profiles.ContainsKey($Current)) { throw "Unknown Mod Server profile: $Current" }
    $p = $profiles[$Current]
    $mapName = if ($Map) { $Map } else { $p.Map }
    $url = '{0}?game={1}?TimeLimit=10' -f $mapName,$p.Game
    if ($p.Mutators -and -not $NoMutators) { $url += '?Mutator={0}' -f $p.Mutators }
    if ($p.Options) { $url += '?' + $p.Options }
    $botHelper=Join-Path $PSScriptRoot 'Get-UT2004Bots.ps1'
    if(Test-Path -LiteralPath $botHelper){
        $bots=& $botHelper -Server 'mod' -Profile $Current
        if($bots.supported){
            $url=[regex]::Replace($url,'(?i)\?minplayers=\d+','')
            $url += '?MinPlayers=' + $(if($bots.enabled){'6'}else{'0'})
        }
    }
    $args = @('server', $url)
    if ($p.Mod) { $args += "-mod=$(if($p.Shim){$p.Shim}else{$p.Mod})" }
    else { $args += "ini=UT2004-Mod-$Current.ini" }
    $args += '-log=mod-server.log'
    return $args
}

if ($UseUC2 -and $UseElite) { throw 'Use either -UseUC2 or -UseElite, not both.' }
if (($UseUC2 -or $UseElite) -and $NoMutators) { throw 'Use either -NoMutators or a weapon mutator, not both.' }
if ($UseUC2) { $Profile = 'UC2' }
if ($UseElite) { $Profile = 'UC2'; Write-Warning 'Elite is installed but no longer the default; select UC2 or use the Mod Server profile selector.' }
if ($Mode -and $Mode -ne 'Deathmatch') {
    $legacy = @{ Oddball='OddballMode.OddballFFAGame'; TeamOddball='OddballMode.OddballGame'; MultiOddball='OddballMultiMode.MultiOddballGame'; Overload='OverloadCTF.OLGame'; MultiOverload='MultiOverload.MTOGame'; OneFlag='OneFlagCTF.OneFlagGame'; Duel='UTDuel_v125.DuelGame' }
    if (-not $legacy.ContainsKey($Mode)) { throw "Unknown legacy mode: $Mode" }
}

while ($true) {
    try {
        $current = if ($Profile) { & $profileScript -Profile $Profile -Apply } else { & $profileScript -Apply }
        $serverArguments = if ($Mode -and $Mode -ne 'Deathmatch') {
            $mapName = if ($Map) { $Map } elseif ($Mode -eq 'Overload' -or $Mode -eq 'OneFlag') { 'CTF-Face3' } elseif ($Mode -eq 'MultiOverload') { 'CTF4-FaceClassic' } else { 'DM-Rankin' }
            $url = '{0}?game={1}?TimeLimit=10' -f $mapName,$legacy[$Mode]
            if ($Mode -eq 'MultiOverload') { $url += '?NumTeams=4' }
            @('server',$url,'ini=UT2004-Mod.ini','-log=mod-server.log')
        } else { Get-ProfileCommand $current }
        $mutatorHelper = Join-Path $PSScriptRoot 'Get-UT2004Mutators.ps1'
        if ((Test-Path -LiteralPath $mutatorHelper) -and (-not $Mode -or $Mode -eq 'Deathmatch')) {
            $override = & $mutatorHelper -Server 'mod' -Profile $current
            if ($override.configured) {
                $serverArguments[1] = [regex]::Replace($serverArguments[1], '\?Mutator=[^? ]+', '')
                if ($override.mutators.Count) { $serverArguments[1] += '?Mutator=' + ($override.mutators -join ',') }
                if ($override.mutators -contains 'UnrealGame.MutGameSpeed') { $serverArguments[1] += '?GameSpeed=1.15' }
            }
        }
        $expected = $serverArguments[1]
        $expectedIni = $serverArguments | Where-Object { $_ -match '^ini=' } | Select-Object -First 1
        $expectedMod = $serverArguments | Where-Object { $_ -match '^-mod=' } | Select-Object -First 1
        $existing = Get-CimInstance -ClassName Win32_Process -Filter "Name = 'UCC.exe'" |
            Where-Object { $_.ExecutablePath -ieq $serverExe -and $_.CommandLine -match 'mod-server\.log' } |
            Select-Object -First 1
        $restartMarker = Join-Path $PSScriptRoot 'UT2004-ModRestart.flag'
        if (Test-Path -LiteralPath $restartMarker) {
            if ($existing) { Stop-Process -Id $existing.ProcessId -Force }
            $existing = $null
            Remove-Item -LiteralPath $restartMarker -Force
        }
        $stopMarker = Join-Path $PSScriptRoot 'UT2004-ModStop.flag'
        if (Test-Path -LiteralPath $stopMarker) {
            if ($existing) { Stop-Process -Id $existing.ProcessId -Force }
            Remove-Item -LiteralPath $stopMarker -Force
            exit
        }
        if ($existing) {
            $matches = $existing.CommandLine -match [regex]::Escape($expected)
            if ($expectedIni) { $matches = $matches -and $existing.CommandLine -match [regex]::Escape($expectedIni) }
            if ($expectedMod) { $matches = $matches -and $existing.CommandLine -match [regex]::Escape($expectedMod) }
            if (-not $matches) { Stop-Process -Id $existing.ProcessId -Force; $existing = $null }
        }
        if ($existing) {
            $server = Get-Process -Id $existing.ProcessId
        } else {
            $server = Start-Process -FilePath $serverExe -ArgumentList $serverArguments -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -PassThru
            Write-TaskLog "Started UT2004 mod server profile $current (PID $($server.Id))."
        }
        $server.WaitForExit()
        Write-TaskLog "UT2004 mod server profile $current exited (code $($server.ExitCode)). Restarting in 10 seconds."
    } catch {
        Write-TaskLog "Could not run UT2004 mod profile: $($_.Exception.Message). Retrying in 10 seconds."
    }
    Start-Sleep -Seconds 10
}
