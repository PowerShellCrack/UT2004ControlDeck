param([string]$IniPath,[string]$BaseName,[string]$ProfileName,[bool]$Bots)
$ErrorActionPreference='Stop'
if(-not (Test-Path -LiteralPath $IniPath)){throw "Server INI not found: $IniPath"}
$encoding=[Text.Encoding]::GetEncoding(1252)
$text=[IO.File]::ReadAllText($IniPath,$encoding)
$header='[Engine.GameReplicationInfo]'
$start=$text.IndexOf($header)
if($start -lt 0){throw 'Engine.GameReplicationInfo section missing'}
$end=$text.IndexOf("`n[",$start+$header.Length)
if($end -lt 0){$end=$text.Length}
$block=$text.Substring($start,$end-$start)
$current=[regex]::Match($block,'(?m)^ServerName=([^\r\n]*)').Groups[1].Value
if(-not $BaseName){$BaseName=$current}
$BaseName=($BaseName -split ' \| ')[0]
$BaseName=[regex]::Replace($BaseName,'(?i)\s*\(with bots\)\s*$','').Trim()
if(-not $BaseName){throw 'A base server name is required.'}
$label=[regex]::Replace($ProfileName,'(?i)\s*\(with bots\)\s*$','').Trim()
if($label -and $label -ne 'Stock Deathmatch' -and $label -notmatch '(?i)\bmod$'){$label+=' mod'}
$name=if($label){"$BaseName | $label"}else{$BaseName}
if($Bots -and $label){$name+=' (with bots)'}
$pattern='(?m)^ServerName=[^\r\n]*(?=\r?$)'
if([regex]::IsMatch($block,$pattern)){$block=[regex]::Replace($block,$pattern,[Text.RegularExpressions.MatchEvaluator]{param($m) return "ServerName=$name"})}
else{$block=$block.Replace($header,"$header`r`nServerName=$name")}
$updated=$text.Substring(0,$start)+$block+$text.Substring($end)
if($updated -cne $text){
    if(-not ('UTManagedNameAccess' -as [type])){Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; using Microsoft.Win32.SafeHandles; public class UTManagedNameAccess { [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)] public static extern SafeFileHandle CreateFile(string path, uint access, uint share, IntPtr security, uint creation, uint flags, IntPtr template); }'}
    $handle=[UTManagedNameAccess]::CreateFile($IniPath,2,3,[IntPtr]::Zero,3,128,[IntPtr]::Zero)
    if($handle.IsInvalid){throw [ComponentModel.Win32Exception]::new([Runtime.InteropServices.Marshal]::GetLastWin32Error())}
    $stream=[IO.FileStream]::new($handle,[IO.FileAccess]::Write)
    try{$bytes=$encoding.GetBytes($updated);$stream.SetLength(0);$stream.Write($bytes,0,$bytes.Length);$stream.Flush()}finally{$stream.Dispose()}
}
Write-Output $name
