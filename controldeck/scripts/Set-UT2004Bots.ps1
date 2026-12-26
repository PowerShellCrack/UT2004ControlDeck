[CmdletBinding()]
param([Parameter(Mandatory=$true)][string]$Server,[string]$Profile,[bool]$Enabled,[string]$TaskName,[switch]$Restart)
$ErrorActionPreference='Stop'
if($Server -notin @('private','mod','fragops')){throw 'Unknown server.'}
$helper=Join-Path $PSScriptRoot 'Get-UT2004Bots.ps1'
$current=& $helper -Server $Server -Profile $Profile
if(-not $current.supported){throw 'This mode does not support player bots.'}
$file=Join-Path $PSScriptRoot 'UT2004-Bots.json'
$state=@{}
if(Test-Path -LiteralPath $file){
    $raw=Get-Content -LiteralPath $file -Raw | ConvertFrom-Json
    foreach($property in $raw.PSObject.Properties){$state[$property.Name]=$property.Value}
    if($state.mod){
        $mod=@{}
        foreach($property in $state.mod.PSObject.Properties){$mod[$property.Name]=$property.Value}
        $state.mod=$mod
    }
}
if($Server -eq 'mod'){
    if(-not $Profile){throw 'A Mod Server profile is required.'}
    if(-not $state.ContainsKey('mod')){$state.mod=@{}}
    $state.mod[$Profile]=@{enabled=$Enabled;total=6}
}else{$state[$Server]=@{enabled=$Enabled;total=6}}
if(-not ('UTBotsStateAccess' -as [type])){
    Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; using Microsoft.Win32.SafeHandles; public class UTBotsStateAccess { [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)] public static extern SafeFileHandle CreateFile(string path, uint access, uint share, IntPtr security, uint creation, uint flags, IntPtr template); }'
}
$handle=[UTBotsStateAccess]::CreateFile($file,2,3,[IntPtr]::Zero,4,128,[IntPtr]::Zero)
if($handle.IsInvalid){throw [ComponentModel.Win32Exception]::new([Runtime.InteropServices.Marshal]::GetLastWin32Error())}
$stream=[IO.FileStream]::new($handle,[IO.FileAccess]::Write)
try{$bytes=[Text.Encoding]::UTF8.GetBytes(($state|ConvertTo-Json -Depth 8 -Compress));$stream.SetLength(0);$stream.Write($bytes,0,$bytes.Length);$stream.Flush()}finally{$stream.Dispose()}
if($Restart){
    if(-not $TaskName){$TaskName=switch($Server){'private'{'UT2004 Private Server'}'mod'{'UT2004 Mod Server'}'fragops'{'UT2004 FragOps Server'}}}
    Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 2
    Start-ScheduledTask -TaskName $TaskName
}
