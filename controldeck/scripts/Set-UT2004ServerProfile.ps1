[CmdletBinding()]
param(
    [Parameter(Mandatory=$true)][string]$ServerId,
    [Parameter(Mandatory=$true)][string]$ProfileId,
    [Parameter(Mandatory=$true)][string]$IniPath,
    [string]$Mod,
    [string]$Map,
    [string]$Game,
    [string]$Name,
    [int]$Port,
    [int]$Query,
    [int]$Web=-1,
    [string[]]$Packages=@()
)
$ErrorActionPreference='Stop'
if($ServerId -notmatch '^[A-Za-z0-9_-]+$' -or $ProfileId -notmatch '^[A-Za-z0-9_-]+$'){throw 'Invalid server or profile ID.'}
if($Mod -and $Mod -notmatch '^[A-Za-z0-9_.-]+$'){throw 'Invalid mod folder.'}
$system=$PSScriptRoot
$root=Split-Path $system -Parent
$encoding=[Text.Encoding]::GetEncoding(1252)
if(-not [IO.Path]::IsPathRooted($IniPath)){$IniPath=Join-Path $system $IniPath}
if(-not (Test-Path -LiteralPath $IniPath)){throw "Server base INI not found: $IniPath"}
$base=[IO.File]::ReadAllText($IniPath,$encoding)

function Get-Value {
    param([string]$Text,[string]$Section,[string]$Key)
    $match=[regex]::Match($Text,'(?ms)^\['+[regex]::Escape($Section)+'\]\r?\n(.*?)(?=^\[|\z)')
    if(-not $match.Success){return ''}
    $value=[regex]::Match($match.Groups[1].Value,'(?m)^'+[regex]::Escape($Key)+'=([^\r\n]*)')
    if($value.Success){return $value.Groups[1].Value}
    return ''
}
function Set-Value {
    param([string]$Text,[string]$Section,[string]$Key,[string]$Value)
    $header="[$Section]";$start=$Text.IndexOf($header)
    if($start -lt 0){return $Text+"`r`n$header`r`n$Key=$Value`r`n"}
    $end=$Text.IndexOf("`n[",$start+$header.Length);if($end -lt 0){$end=$Text.Length}
    $block=$Text.Substring($start,$end-$start)
    $pattern='(?m)^'+[regex]::Escape($Key)+'=[^\r\n]*(?=\r?$)'
    if([regex]::IsMatch($block,$pattern)){$block=[regex]::Replace($block,$pattern,[Text.RegularExpressions.MatchEvaluator]{param($m) return "$Key=$Value"})}
    else{$block=$block.Replace($header,"$header`r`n$Key=$Value")}
    return $Text.Substring(0,$start)+$block+$Text.Substring($end)
}
function Apply-Defaults {
    param([string]$Text,[string]$Path)
    $section=''
    foreach($line in (Get-Content -LiteralPath $Path)){
        if($line -match '^\s*\[([^]]+)\]'){$section=$Matches[1];continue}
        if($line -match '^\s*([+-])?([^=;]+)=(.*)$'){
            $op=$Matches[1];$key=$Matches[2].Trim();$value=$Matches[3]
            if($op -eq '-'){ $Text=[regex]::Replace($Text,'(?m)^'+[regex]::Escape($key)+'='+[regex]::Escape($value)+'\r?\n','') }
            elseif($op -eq '+'){
                if($Text -notmatch ('(?m)^'+[regex]::Escape($key)+'='+[regex]::Escape($value)+'\r?$')){
                    $header="[$section]";if($Text.IndexOf($header) -lt 0){$Text+="`r`n$header`r`n$key=$value`r`n"}else{$Text=$Text.Replace($header,"$header`r`n$key=$value")}
                }
            }else{$Text=Set-Value $Text $section $key $value}
        }
    }
    return $Text
}

$text=$base
$destination=Join-Path $system "UT2004-$ServerId-$ProfileId.ini"
$launchMod=''
if($Mod){
    $source=Join-Path $root $Mod
    $sourceSystem=Join-Path $source 'System'
    if(-not (Test-Path -LiteralPath $sourceSystem)){throw "Installed mod system folder not found: $sourceSystem"}
    $launchMod="$Mod-$ServerId"
    $shim=Join-Path $root $launchMod
    $shimSystem=Join-Path $shim 'System'
    foreach($dir in @($shim,$shimSystem)){if(-not (Test-Path -LiteralPath $dir)){$null=New-Item -ItemType Directory -Path $dir -Force}}
    $descriptor=Join-Path $source 'UT2K4Mod.ini'
    if(Test-Path -LiteralPath $descriptor){Copy-Item -LiteralPath $descriptor -Destination (Join-Path $shim 'UT2K4Mod.ini') -Force}
    foreach($dir in (Get-ChildItem -LiteralPath $source -Directory)){
        if($dir.Name -ieq 'System'){continue}
        $link=Join-Path $shim $dir.Name
        if(-not (Test-Path -LiteralPath $link)){$null=New-Item -ItemType Junction -Path $link -Target $dir.FullName}
    }
    foreach($file in (Get-ChildItem -LiteralPath $sourceSystem -File)){
        if($file.Extension -in @('.ini','.log')){continue}
        $link=Join-Path $shimSystem $file.Name
        if(-not (Test-Path -LiteralPath $link)){Copy-Item -LiteralPath $file.FullName -Destination $link -Force}
    }
    $own=Get-ChildItem -LiteralPath $sourceSystem -File | Where-Object {$_.Name -ieq "$Mod.ini"} | Select-Object -First 1
    if($own){$text=[IO.File]::ReadAllText($own.FullName,$encoding)}
    else{
        $defaults=Get-ChildItem -LiteralPath $sourceSystem -File | Where-Object {$_.Name -ieq 'default.ini'} | Select-Object -First 1
        if(-not $defaults){throw "Mod defaults not found for $Mod"}
        $stockDefaults=Join-Path $system 'Default.ini'
        if(Test-Path -LiteralPath $stockDefaults){$text=[IO.File]::ReadAllText($stockDefaults,$encoding)}
        $text=Apply-Defaults $text $defaults.FullName
    }
    $destination=Join-Path $shimSystem "$launchMod.ini"
}
if($Port){$text=Set-Value $text 'URL' 'Port' $Port}
if($Query){$text=Set-Value $text 'URL' 'QueryPort' $Query}
if($Name){$text=Set-Value $text 'Engine.GameReplicationInfo' 'ServerName' $Name}
if($Game){$text=Set-Value $text $Game 'TimeLimit' '10'}
foreach($key in @('AdminPassword','GamePassword')){
    $value=Get-Value $base 'Engine.AccessControl' $key
    if($value){$text=Set-Value $text 'Engine.AccessControl' $key $value}
    if($value -and $text.Contains('[TO2_AdvAdmin.TO2_AccessControlIni]') -and $key -eq 'AdminPassword'){$text=Set-Value $text 'TO2_AdvAdmin.TO2_AccessControlIni' $key $value}
}
if($Web -ge 0){
    $text=Set-Value $text 'UWeb.WebServer' 'bEnabled' $(if($Web){'True'}else{'False'})
    if($Web){$text=Set-Value $text 'UWeb.WebServer' 'ListenPort' $Web}
    if($text.Contains('[TO2_WebAdmin.TO2_WebServer]')){
        $text=Set-Value $text 'TO2_WebAdmin.TO2_WebServer' 'bEnabled' $(if($Web){'True'}else{'False'})
        if($Web){$text=Set-Value $text 'TO2_WebAdmin.TO2_WebServer' 'ListenPort' $Web}
    }
}
if($Packages.Count){
    $start=$text.IndexOf('[Engine.GameEngine]');$end=$text.IndexOf("`n[",$start+19)
    if($start -lt 0 -or $end -lt 0){throw 'Engine.GameEngine section missing'}
    $block=$Text.Substring($start,$end-$start)
    foreach($package in $Packages){if($block -notmatch ('(?m)^ServerPackages='+[regex]::Escape($package)+'\r?$')){$block=$block.Replace('[Engine.GameEngine]',"[Engine.GameEngine]`r`nServerPackages=$package")}}
    $text=$text.Substring(0,$start)+$block+$text.Substring($end)
}
[IO.File]::WriteAllText($destination,$text,$encoding)
[pscustomobject]@{mod=$launchMod;ini=$destination;map=$Map;game=$Game}
