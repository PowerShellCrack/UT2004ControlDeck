[CmdletBinding()]
param([Parameter(Mandatory=$true)][string]$Server,[Parameter(Mandatory=$true)][string]$Mode,[Parameter(Mandatory=$true)][string]$Map,[int]$Minutes=10,[string]$TaskName,[switch]$Restart)
$ErrorActionPreference='Stop'
$modes=@{deathmatch='XGame.xDeathMatch';team='XGame.xTeamGame';ctf='XGame.xCTFGame';onslaught='Onslaught.ONSOnslaughtGame';bombing='XGame.xBombingRun';domination='XGame.xDoubleDom';assault='UT2k4Assault.ASGameInfo';halo='Haloscript.HaloInvasion'}
if(-not $modes.ContainsKey($Mode)){throw 'Unknown stock game type.'}
if($Mode -eq 'halo' -and ($Server -ne 'private' -or -not (Test-Path -LiteralPath (Join-Path $PSScriptRoot 'Haloscript.u')))){throw 'Halo Invasion is only available on the Private Server when Haloscript is installed.'}
$Map=$Map -replace '\.ut2$',''
if($Map -notmatch '^[A-Za-z0-9_.-]+$'){throw 'Invalid map name.'}
if($Minutes -lt 1 -or $Minutes -gt 120){throw 'Match time must be from 1 to 120 minutes.'}
$root=Split-Path $PSScriptRoot -Parent
if(-not (Test-Path -LiteralPath (Join-Path $root "Maps\$Map.ut2"))){throw "Map not found: $Map"}
$file=Join-Path $PSScriptRoot 'UT2004-StockModes.json'
$state=@{}
if(Test-Path -LiteralPath $file){
    $raw=Get-Content -LiteralPath $file -Raw | ConvertFrom-Json
    foreach($property in $raw.PSObject.Properties){$state[$property.Name]=$property.Value}
}
$state[$Server]=@{mode=$Mode;game=$modes[$Mode];map=$Map;minutes=$Minutes}
if(-not ('UTStockModeAccess' -as [type])){
    Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; using Microsoft.Win32.SafeHandles; public class UTStockModeAccess { [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)] public static extern SafeFileHandle CreateFile(string path, uint access, uint share, IntPtr security, uint creation, uint flags, IntPtr template); }'
}
$handle=[UTStockModeAccess]::CreateFile($file,2,3,[IntPtr]::Zero,4,128,[IntPtr]::Zero)
if($handle.IsInvalid){throw [ComponentModel.Win32Exception]::new([Runtime.InteropServices.Marshal]::GetLastWin32Error())}
$stream=[IO.FileStream]::new($handle,[IO.FileAccess]::Write)
try{$bytes=[Text.Encoding]::UTF8.GetBytes(($state|ConvertTo-Json -Depth 6 -Compress));$stream.SetLength(0);$stream.Write($bytes,0,$bytes.Length);$stream.Flush()}finally{$stream.Dispose()}
if($Restart){
    if(-not $TaskName){throw 'A scheduled task name is required to restart the server.'}
    Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 2
    Start-ScheduledTask -TaskName $TaskName
}
