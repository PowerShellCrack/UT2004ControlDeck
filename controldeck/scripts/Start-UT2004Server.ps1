$ErrorActionPreference = 'Stop'
$serverExe = Join-Path $PSScriptRoot 'UCC.exe'
$taskLog = Join-Path $PSScriptRoot 'UT2004-task.log'
$privateUrl = 'DM-Rankin?game=XGame.xDeathMatch?TimeLimit=10?GameSpeed=1.15?DMTeam=XGame.DMRosterConfigured?MinPlayers=6?Mutator=UC2Weapons.MutUC2Weapons,GibableCorpsesVSE.MutGibCorpses,XGame.MutQuadJump,UnrealGame.MutBigHead,UnrealGame.MutLowGrav,UnrealGame.MutGameSpeed'
$stockHelper=Join-Path $PSScriptRoot 'Get-UT2004StockMode.ps1'
$stock=if(Test-Path -LiteralPath $stockHelper){& $stockHelper -Server 'private'}else{$null}
$botHelper=Join-Path $PSScriptRoot 'Get-UT2004Bots.ps1'
$installerSettings = Join-Path $PSScriptRoot 'UT2004-InstallerSettings.json'
if ((Test-Path -LiteralPath $installerSettings) -and (Get-Content -LiteralPath $installerSettings -Raw | ConvertFrom-Json).generic) {
    $privateUrl = 'DM-Rankin?game=XGame.xDeathMatch?TimeLimit=10'
}
if(Test-Path -LiteralPath $botHelper){
    $bots=& $botHelper -Server 'private'
    $minimum=if($bots.enabled){'6'}else{'0'}
    if($privateUrl -match '\?MinPlayers=\d+'){$privateUrl=[regex]::Replace($privateUrl,'\?MinPlayers=\d+','?MinPlayers='+$minimum)}
    else{$privateUrl += '?MinPlayers='+$minimum}
    if(-not $bots.enabled){$privateUrl=[regex]::Replace($privateUrl,'\?DMTeam=[^? ]+','')}
}
$mutatorHelper = Join-Path $PSScriptRoot 'Get-UT2004Mutators.ps1'
if (Test-Path -LiteralPath $mutatorHelper) {
    $override = & $mutatorHelper -Server 'private'
    if ($override.configured) {
        $privateUrl = [regex]::Replace($privateUrl, '\?Mutator=[^? ]+', '')
        if ($override.mutators.Count) { $privateUrl += '?Mutator=' + ($override.mutators -join ',') }
        $speed = if ($override.mutators -contains 'UnrealGame.MutGameSpeed') { '1.15' } else { '1.0' }
        $privateUrl = [regex]::Replace($privateUrl, '\?GameSpeed=[^? ]+', ('?GameSpeed=' + $speed))
    }
    if($stock){
        $privateUrl=[regex]::Replace($privateUrl,'^[^?]+',$stock.map)
        $privateUrl=[regex]::Replace($privateUrl,'(?i)\?game=[^? ]+','?game='+$stock.game)
        $privateUrl=[regex]::Replace($privateUrl,'(?i)\?TimeLimit=\d+','?TimeLimit='+$stock.minutes)
        if($stock.mode -ne 'deathmatch'){$privateUrl=[regex]::Replace($privateUrl,'(?i)\?DMTeam=[^? ]+','')}
    }
}
$serverArguments = @(
    'server'
    $privateUrl
    'ini=UT2004.ini'
    'log=server.log'
)
$launchHelper=Join-Path $PSScriptRoot 'Get-UT2004ServerLaunch.ps1'
$launch=if(Test-Path -LiteralPath $launchHelper){& $launchHelper -ServerId 'private'}else{$null}
if($launch){
    $privateUrl="$($launch.map)?game=$($launch.game)?TimeLimit=10"
    $serverArguments=@('server',$privateUrl)
    if($launch.mod){$serverArguments += "-mod=$($launch.mod)"}elseif($launch.ini){$serverArguments += "ini=$($launch.ini)"}
    $serverArguments += 'log=server.log'
}

function Write-TaskLog {
    param([string]$Message)
    $entry = '[{0}] {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Message
    Add-Content -LiteralPath $taskLog -Value $entry
}

if (-not (Test-Path -LiteralPath $serverExe)) {
    throw "UT2004 server executable not found: $serverExe"
}

while ($true) {
    try {
        $existing = Get-CimInstance -ClassName Win32_Process -Filter "Name = 'UCC.exe'" |
            Where-Object {
                $_.ExecutablePath -ieq $serverExe -and $_.CommandLine -match '\bserver\b' -and
                $_.CommandLine -match '(?i)(?:^|\s)-?log=server\.log(?:\s|$)'
            } |
            Select-Object -First 1

        $restartMarker = Join-Path $PSScriptRoot 'UT2004-PrivateRestart.flag'
        if (Test-Path -LiteralPath $restartMarker) {
            if ($existing) { Stop-Process -Id $existing.ProcessId -Force }
            $existing = $null
            Remove-Item -LiteralPath $restartMarker -Force
        }
        # Ensure the existing process has the current timer before reusing it.
        if ($existing -and $existing.CommandLine -notmatch [regex]::Escape($privateUrl)) {
            Stop-Process -Id $existing.ProcessId -Force
            $existing = $null
        }
        if (-not $existing -and -not $launch) {
            $section=if($stock){$stock.game}else{'XGame.xDeathMatch'}
            $minutes=if($stock){$stock.minutes}else{10}
            & (Join-Path $PSScriptRoot 'Set-UT2004MatchTimer.ps1') -IniName 'UT2004.ini' -Section $section -Minutes $minutes
        }
        if ($existing) {
            $server = Get-Process -Id $existing.ProcessId
            Write-TaskLog "Found an existing UT2004 server (PID $($server.Id))."
        } else {
            $server = Start-Process -FilePath $serverExe -ArgumentList $serverArguments `
                -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -PassThru
            Write-TaskLog "Started UT2004 server (PID $($server.Id))."
        }

        $server.WaitForExit()
        $exitCode = $server.ExitCode
        Write-TaskLog "UT2004 server exited (code $exitCode). Restarting in 10 seconds."
    } catch {
        Write-TaskLog "Could not start or monitor UT2004: $($_.Exception.Message). Retrying in 10 seconds."
    }

    Start-Sleep -Seconds 10
}
