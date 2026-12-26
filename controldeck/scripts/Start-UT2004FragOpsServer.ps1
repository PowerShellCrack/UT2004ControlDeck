$ErrorActionPreference = 'Stop'
$definitions=Join-Path $PSScriptRoot 'UT2004-ControlDeck-Servers.json'
if(Test-Path -LiteralPath $definitions){
    $definition=@(Get-Content -LiteralPath $definitions -Raw | ConvertFrom-Json) | Where-Object {$_.id -eq 'fragops'} | Select-Object -First 1
    if($definition -and -not $definition.mod){
        & (Join-Path $PSScriptRoot 'Start-UT2004ManagedServer.ps1') -ServerId 'fragops'
        return
    }
}
$serverExe = Join-Path $PSScriptRoot 'UCC.exe'
$taskLog = Join-Path $PSScriptRoot 'UT2004-FragOps-task.log'
$serverArguments = @(
    'server'
    'MIS-Undertake?game=FragOps.FragOpsMission?TimeLimit=10'
    '-mod=FragOps'
    '-log=fragops-server.log'
)
$botHelper=Join-Path $PSScriptRoot 'Get-UT2004Bots.ps1'
if(Test-Path -LiteralPath $botHelper){
    $bots=& $botHelper -Server 'fragops'
    if($bots.enabled){$serverArguments[1] += '?minplayers=6'}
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
                $_.CommandLine -match '(?i)(?:^|\s)-mod=FragOps(?:\s|$)'
            } |
            Select-Object -First 1

        $restartMarker = Join-Path $PSScriptRoot '..\FragOps\restart-server.flag'
        if (Test-Path -LiteralPath $restartMarker) {
            if ($existing) { Stop-Process -Id $existing.ProcessId -Force }
            $existing = $null
            Remove-Item -LiteralPath $restartMarker -Force
        }
        # Ensure the existing process has the current timer before reusing it.
        if ($existing -and $existing.CommandLine -notmatch [regex]::Escape($serverArguments[1])) {
            Stop-Process -Id $existing.ProcessId -Force
            $existing = $null
        }
        if (-not $existing) {
            & (Join-Path $PSScriptRoot 'Set-UT2004MatchTimer.ps1') -IniName '..\FragOps\System\FragOps.ini' -Section 'FragOps.FragOpsMission'
        }
        if ($existing) {
            $server = Get-Process -Id $existing.ProcessId
            Write-TaskLog "Found an existing UT2004 FragOps server (PID $($server.Id))."
        } else {
            $server = Start-Process -FilePath $serverExe -ArgumentList $serverArguments `
                -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -PassThru
            Write-TaskLog "Started UT2004 FragOps server (PID $($server.Id))."
        }

        $server.WaitForExit()
        $exitCode = $server.ExitCode
        Write-TaskLog "UT2004 FragOps server exited (code $exitCode). Restarting in 10 seconds."
    } catch {
        Write-TaskLog "Could not start or monitor UT2004 FragOps server: $($_.Exception.Message). Retrying in 10 seconds."
    }

    Start-Sleep -Seconds 10
}
