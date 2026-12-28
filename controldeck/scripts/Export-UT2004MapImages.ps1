[CmdletBinding()]
param([string]$GameRoot,[string]$OutputDir,[string]$UEViewer,[string[]]$Maps,[switch]$Force)
$ErrorActionPreference='Stop'
if(-not $GameRoot){$GameRoot=if(Test-Path (Join-Path $PSScriptRoot 'UCC.exe')){Split-Path $PSScriptRoot -Parent}else{(Get-Location).Path}}
if(-not (Test-Path -LiteralPath (Join-Path $GameRoot 'System\UCC.exe'))){throw "UT2004 game folder not found: $GameRoot"}
if(-not $OutputDir){$OutputDir=Join-Path $GameRoot 'Dashboard\public\images\maps'}
if(-not $UEViewer){
    $candidates=@((Join-Path $GameRoot 'Dashboard\Tools\umodel.exe'),(Join-Path $GameRoot 'Tools\umodel.exe'),(Get-Command umodel.exe -ErrorAction SilentlyContinue).Source)
    $UEViewer=$candidates | Where-Object {$_ -and (Test-Path -LiteralPath $_)} | Select-Object -First 1
}
if(-not $UEViewer -or -not (Test-Path -LiteralPath $UEViewer)){throw 'UEViewer (umodel.exe) was not found. Pass -UEViewer with its path.'}
$converter=Join-Path $PSScriptRoot 'Convert-UT2004TgaToPng.ps1'
if(-not(Test-Path -LiteralPath $converter)){throw "TGA converter not found: $converter"}
if(-not(Test-Path -LiteralPath $OutputDir)){New-Item -ItemType Directory -Path $OutputDir -Force|Out-Null}
$mapsDir=Join-Path $GameRoot 'Maps'
if(-not(Test-Path -LiteralPath $mapsDir)){Write-Warning 'No Maps folder found; no screenshots were generated.';return}
$cache=Join-Path $GameRoot 'System\CacheRecords.ucl'
$thumbnailMap=@{}
if(Test-Path -LiteralPath $cache){
    foreach($line in (Get-Content -LiteralPath $cache)){
        if($line -match 'MapName="([^"]+)".*?ScreenShot=MapThumbnails\.([^,]+)'){$thumbnailMap[$Matches[1]]=$Matches[2]}
    }
}
$temp=Join-Path ([IO.Path]::GetTempPath()) ("ut2004-map-images-"+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $temp -Force|Out-Null
try{
    $installed=@(Get-ChildItem $mapsDir -File | Where-Object {$_.Extension -ieq '.ut2' -and $_.BaseName -match '^(DM|CTF|BR|DOM|ONS|AS)-'} | Select-Object -ExpandProperty BaseName)
    $selected=if($Maps.Count){@($Maps)}else{$installed}
    $selected=@($selected | Sort-Object {$_ -match '-BU$'}, {$_})
    foreach($map in $selected){
        $map=$map -replace '\.ut2$',''
        if($installed -notcontains $map){Write-Warning "Map not installed: $map";continue}
        $destination=Join-Path $OutputDir ($map.ToLowerInvariant()+'.png')
        if((Test-Path -LiteralPath $destination) -and -not $Force){Write-Output "Skipped $map (image exists)";continue}
        if($map -match '-BU$'){
            $baseImage=Join-Path $OutputDir (($map -replace '-BU$','').ToLowerInvariant()+'.png')
            if(Test-Path -LiteralPath $baseImage){Copy-Item -LiteralPath $baseImage -Destination $destination -Force;Write-Output "Copied $map from original";continue}
        }
        $sourceMap=$map
        $object=''
        foreach($candidate in @($map,($map -replace '-BU$','')) | Select-Object -Unique){
            if($installed -notcontains $candidate){continue}
            $lines=@(& $UEViewer "-path=$GameRoot" -game=ut2 -list $candidate 2>&1)
            $textures=@($lines | ForEach-Object {if($_ -match '^\s*\d+\s+[0-9A-F]+\s+[0-9A-F]+\s+Texture\s+(\S+)'){$Matches[1]}})
            $object=$textures | Where-Object {$_ -ieq 'Screenshot'} | Select-Object -First 1
            if(-not $object){$object=$textures | Where-Object {$_ -ieq 'Shot1' -or $_ -ieq 'Screenshot1'} | Select-Object -First 1}
            if($object){$sourceMap=$candidate;break}
        }
        if(-not $object){
            foreach($candidate in @($map,($map -replace '-BU$','')) | Select-Object -Unique){
                if($thumbnailMap.ContainsKey($candidate)){$sourceMap='MapThumbnails';$object=$thumbnailMap[$candidate];break}
            }
        }
        if(-not $object){Write-Warning "No embedded screenshot found: $map";continue}
        $mapOut=Join-Path $temp $map
        New-Item -ItemType Directory -Path $mapOut -Force|Out-Null
        $null=& $UEViewer "-path=$GameRoot" -game=ut2 -export "-out=$mapOut" $sourceMap $object 2>&1
        $tga=Get-ChildItem $mapOut -Recurse -File | Where-Object {$_.Extension -ieq '.tga' -and $_.BaseName -ieq $object} | Select-Object -First 1
        if(-not $tga){Write-Warning "UEViewer did not export $map";continue}
        & $converter -Source $tga.FullName -Destination $destination
        Write-Output "Exported $map"
    }
}finally{if(Test-Path -LiteralPath $temp){Remove-Item -LiteralPath $temp -Recurse -Force}}
