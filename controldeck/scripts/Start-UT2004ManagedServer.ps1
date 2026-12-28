[CmdletBinding()]
param([Parameter(Mandatory=$true)][string]$ServerId)

$ErrorActionPreference = 'Stop'
$system = $PSScriptRoot
$root = Split-Path $system -Parent
$exe = Join-Path $system 'UCC.exe'
$state = Join-Path $system 'UT2004-ControlDeck-Servers.json'
if (-not (Test-Path -LiteralPath $exe)) { throw "UT2004 server executable not found: $exe" }
if (-not (Test-Path -LiteralPath $state)) { throw "Managed server configuration not found: $state" }
$definitions = @(Get-Content -LiteralPath $state -Raw | ConvertFrom-Json)
$server = $definitions | Where-Object { $_.id -eq $ServerId } | Select-Object -First 1
if (-not $server) { throw "Unknown managed server: $ServerId" }
$map=$server.map;$game=$server.game;$minutes=if($server.minutes){$server.minutes}else{10}
$stockHelper=Join-Path $system 'Get-UT2004StockMode.ps1'
if(-not $server.mod -and (Test-Path -LiteralPath $stockHelper)){
    $stock=& $stockHelper -Server $ServerId
    if($stock){$map=$stock.map;$game=$stock.game;$minutes=$stock.minutes}
}
$log = Join-Path $system "UT2004-$ServerId-task.log"
$marker = Join-Path $system "UT2004-$ServerId-restart.flag"
$stopMarker = Join-Path $system "UT2004-$ServerId-stop.flag"
$ini = if ([IO.Path]::IsPathRooted($server.ini)) { $server.ini } else { Join-Path $system $server.ini }
if (-not (Test-Path -LiteralPath $ini)) { throw "Server INI not found: $ini" }
$launchHelper=Join-Path $system 'Get-UT2004ServerLaunch.ps1'
$launch=if(Test-Path -LiteralPath $launchHelper){& $launchHelper -ServerId $ServerId}else{$null}
if($launch){$map=$launch.map;$game=$launch.game;if($launch.mod){$server.mod=$launch.mod};if($launch.ini){$ini=$launch.ini}}
$url = '{0}?game={1}?TimeLimit={2}' -f $map,$game,$minutes
if ($server.options) { $url += '?' + $server.options.TrimStart('?') }
$botHelper=Join-Path $system 'Get-UT2004Bots.ps1'
if($ServerId -eq 'fragops' -and -not $server.mod -and (Test-Path -LiteralPath $botHelper)){
    $bots=& $botHelper -Server $ServerId
    $url=[regex]::Replace($url,'(?i)\?MinPlayers=\d+','')
    $url += '?MinPlayers=' + $(if($bots.enabled){'6'}else{'0'})
}
$assignments=Join-Path $system 'UT2004-ServerProfiles.json'
$customHelper=Join-Path $system 'Get-UT2004CustomProfiles.ps1'
$nameHelper=Join-Path $system 'Set-UT2004ManagedServerName.ps1'
if(-not $server.mod -and (Test-Path -LiteralPath $assignments) -and (Test-Path -LiteralPath $customHelper) -and (Test-Path -LiteralPath $nameHelper)){
    $state=Get-Content -LiteralPath $assignments -Raw | ConvertFrom-Json
    $active=$state.$ServerId.active
    $custom=& $customHelper
    $labels=@{Stock='Stock Deathmatch';Chaos='Chaos mod';UC2='UC2 mod';Ballistic='Ballistic mod';RPG='RPG mod';Matrix='Monkey Matrix mod';Jailbreak='Jailbreak mod';Carball='Carball mod'}
    if($active -and $custom.ContainsKey($active)){
        $null=& $nameHelper -IniPath $ini -BaseName $server.title -ProfileName $custom[$active].Name -Bots ([bool]($bots -and $bots.supported -and $bots.enabled))
    }elseif($active -and $labels.ContainsKey($active)){
        $null=& $nameHelper -IniPath $ini -BaseName $server.title -ProfileName $labels[$active] -Bots ([bool]($bots -and $bots.supported -and $bots.enabled))
    }
}
$mutatorHelper=Join-Path $system 'Get-UT2004Mutators.ps1'
$packageHelper=Join-Path $system 'Ensure-UT2004MutatorPackages.ps1'
if(-not $server.mod -and -not $launch -and (Test-Path -LiteralPath $mutatorHelper)){
    $mutators=& $mutatorHelper -Server $ServerId
    if($mutators.configured -and $mutators.mutators.Count){
        $url += '?Mutator=' + ($mutators.mutators -join ',')
        if($mutators.mutators -contains 'UnrealGame.MutGameSpeed'){$url += '?GameSpeed=1.15'}
    }
}
$arguments = @('server',$url)
if ($server.mod) { $arguments += "-mod=$($server.mod)" }
if(-not $launch -or -not $launch.mod){$arguments += "ini=$ini"}
$arguments += "-log=UT2004-$ServerId-server.log"

function Write-TaskLog {
    param([string]$Message)
    Add-Content -LiteralPath $log -Value ('[{0}] {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'),$Message)
}

while ($true) {
    try {
        $existing = Get-CimInstance -ClassName Win32_Process -Filter "Name = 'UCC.exe'" |
            Where-Object { $_.ExecutablePath -ieq $exe -and $_.CommandLine -match [regex]::Escape("UT2004-$ServerId-server.log") } |
            Select-Object -First 1
        if (Test-Path -LiteralPath $stopMarker) {
            if ($existing) { Stop-Process -Id $existing.ProcessId -Force }
            Remove-Item -LiteralPath $stopMarker -Force
            return
        }
        if (Test-Path -LiteralPath $marker) {
            if ($existing) { Stop-Process -Id $existing.ProcessId -Force }
            $existing = $null
            Remove-Item -LiteralPath $marker -Force
        }
        if ($existing) { $process = Get-Process -Id $existing.ProcessId }
        else {
            if(-not $server.mod -and $mutators.configured -and $mutators.mutators.Count -and (Test-Path -LiteralPath $packageHelper)){
                & $packageHelper -IniPath $ini -MutatorsJson (ConvertTo-Json -InputObject $mutators.mutators -Compress)
            }
            $process = Start-Process -FilePath $exe -ArgumentList $arguments -WorkingDirectory $system -WindowStyle Hidden -PassThru
            Write-TaskLog "Started managed server $ServerId (PID $($process.Id))."
        }
        $process.WaitForExit()
        Write-TaskLog "Managed server $ServerId exited (code $($process.ExitCode)). Restarting in 10 seconds."
    } catch {
        Write-TaskLog "Could not run managed server $ServerId`: $($_.Exception.Message). Retrying in 10 seconds."
    }
    Start-Sleep -Seconds 10
}
