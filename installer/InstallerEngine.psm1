$ErrorActionPreference = 'Stop'
$script:ProjectRoot = Split-Path $PSScriptRoot -Parent
$script:RuntimeRoot = Join-Path $script:ProjectRoot 'controldeck'
$script:NodeVersion = '22.15.0'
$script:NodeZipHash = '06067D4F0D463F90ED803D5ECA5B039A05DEC5D70FC7B7CC254803A59BD0E27C'
$script:MapToolZipHash = '2CEAD261B360DBCC3E703F091837B415F868250DD6A73A154F4232D09E226EF8'

if (-not ('UTInstallerFileAccess' -as [type])) {
    Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; using Microsoft.Win32.SafeHandles; public class UTInstallerFileAccess { [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)] public static extern SafeFileHandle CreateFile(string path, uint access, uint share, IntPtr security, uint creation, uint flags, IntPtr template); }'
}

function Write-UTFile {
    param([string]$Path,[byte[]]$Bytes)
    $parent = Split-Path $Path -Parent
    if (-not (Test-Path -LiteralPath $parent)) { $null = New-Item -ItemType Directory -Path $parent -Force }
    $handle = [UTInstallerFileAccess]::CreateFile($Path,2,3,[IntPtr]::Zero,4,128,[IntPtr]::Zero)
    if ($handle.IsInvalid) { throw [ComponentModel.Win32Exception]::new([Runtime.InteropServices.Marshal]::GetLastWin32Error()) }
    $stream = [IO.FileStream]::new($handle,[IO.FileAccess]::Write)
    try { $stream.SetLength(0); $stream.Write($Bytes,0,$Bytes.Length); $stream.Flush() } finally { $stream.Dispose() }
}

function Get-UTGameRoot {
    param([string]$Path)
    if (-not $Path) { return '' }
    try { $candidate = [IO.Path]::GetFullPath($Path) } catch { return '' }
    if (Test-Path -LiteralPath (Join-Path $candidate 'UCC.exe')) { return (Split-Path $candidate -Parent) }
    if (Test-Path -LiteralPath (Join-Path $candidate 'System\UCC.exe')) { return $candidate }
    return ''
}

function Get-UTNodeRuntime {
    param([string]$DashboardPath)
    $candidates = @()
    if ($DashboardPath) { $candidates += Join-Path $DashboardPath 'runtime\node.exe' }
    $command = Get-Command node.exe -ErrorAction SilentlyContinue
    if ($command) { $candidates += $command.Source }
    $candidates += (Join-Path $env:ProgramFiles 'nodejs\node.exe')
    foreach ($candidate in ($candidates | Select-Object -Unique)) {
        if (-not (Test-Path -LiteralPath $candidate)) { continue }
        $version = (& $candidate --version 2>$null | Out-String).Trim().TrimStart('v')
        if ($version -match '^(\d+)\.') { return [pscustomobject]@{ Path=$candidate; Version=$version; Major=[int]$Matches[1] } }
    }
    return $null
}

function Install-UTNodeRuntime {
    param([Parameter(Mandatory=$true)][string]$DashboardPath,[string]$Archive)
    $runtime = Join-Path $DashboardPath 'runtime'
    $null = New-Item -ItemType Directory -Path $runtime -Force
    $temp = Join-Path ([IO.Path]::GetTempPath()) ("ut2004-node-" + [guid]::NewGuid().ToString('N'))
    $null = New-Item -ItemType Directory -Path $temp -Force
    try {
        $name = "node-v$script:NodeVersion-win-x64.zip"
        $zip = if ($Archive) { $Archive } else { Join-Path $temp $name }
        if (-not $Archive) {
            [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
            $base = "https://nodejs.org/dist/v$script:NodeVersion"
            Invoke-WebRequest -UseBasicParsing -Uri "$base/$name" -OutFile $zip
        }
        $actual = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash
        if ($actual -ine $script:NodeZipHash) { throw 'Node.js archive checksum did not match the official release.' }
        Expand-Archive -LiteralPath $zip -DestinationPath $temp -Force
        $node = Get-ChildItem -LiteralPath $temp -Filter node.exe -Recurse -File | Select-Object -First 1
        if (-not $node) { throw 'The Node.js archive does not contain node.exe.' }
        Write-UTFile (Join-Path $runtime 'node.exe') ([IO.File]::ReadAllBytes($node.FullName))
        return Get-UTNodeRuntime -DashboardPath $DashboardPath
    } finally { if (Test-Path -LiteralPath $temp) { Remove-Item -LiteralPath $temp -Recurse -Force } }
}

function Get-UTMapImageTool {
    param([string]$DashboardPath,[string]$GameRoot)
    $candidates=@()
    if($DashboardPath){$candidates += Join-Path $DashboardPath 'Tools\umodel.exe'}
    if($GameRoot){$candidates += Join-Path $GameRoot 'Tools\umodel.exe';$candidates += Join-Path $GameRoot 'Dashboard\Tools\umodel.exe'}
    $command=Get-Command umodel.exe -ErrorAction SilentlyContinue
    if($command){$candidates += $command.Source}
    foreach($candidate in ($candidates | Where-Object {$_} | Select-Object -Unique)){
        if(Test-Path -LiteralPath $candidate){return [pscustomobject]@{Path=$candidate;Directory=(Split-Path $candidate -Parent)}}
    }
    return $null
}

function Install-UTMapImageTool {
    param([Parameter(Mandatory=$true)][string]$DashboardPath,[string]$Archive)
    $tools=Join-Path $DashboardPath 'Tools'
    $temp=Join-Path ([IO.Path]::GetTempPath()) ('ut2004-map-tool-'+[guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $temp -Force|Out-Null
    try{
        $zip=if($Archive){$Archive}else{Join-Path $temp 'umodel_win32.zip'}
        if(-not $Archive){Invoke-WebRequest -UseBasicParsing -Uri 'https://www.gildor.org/files/umodel/umodel_win32.zip' -OutFile $zip}
        if(-not (Test-Path -LiteralPath $zip)){throw "UEViewer archive not found: $zip"}
        if((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ine $script:MapToolZipHash){throw 'UEViewer archive checksum did not match the official release.'}
        Expand-Archive -LiteralPath $zip -DestinationPath $temp -Force
        $exe=Get-ChildItem -LiteralPath $temp -Filter umodel.exe -Recurse -File | Select-Object -First 1
        if(-not $exe){throw 'UEViewer archive does not contain umodel.exe.'}
        foreach($name in @('umodel.exe','SDL2.dll','LICENSE.txt')){
            $file=Get-ChildItem -LiteralPath $temp -Filter $name -Recurse -File | Select-Object -First 1
            if(-not $file){throw "UEViewer archive is missing $name."}
            Write-UTFile (Join-Path $tools $name) ([IO.File]::ReadAllBytes($file.FullName))
        }
        return Get-UTMapImageTool -DashboardPath $DashboardPath
    }finally{if(Test-Path -LiteralPath $temp){Remove-Item -LiteralPath $temp -Recurse -Force}}
}

function Get-UTInstallerServers {
    @(
        [pscustomobject]@{ Id='private'; Name='UT2004 Private Server'; Port=7777; Query=7778; Web=8080; Mod=''; Map='DM-Rankin'; Game='XGame.xDeathMatch' },
        [pscustomobject]@{ Id='mod'; Name='UT2004 Mod Server'; Port=7779; Query=7780; Web=8081; Mod=''; Map='DM-Rankin'; Game='XGame.xDeathMatch' },
        [pscustomobject]@{ Id='fragops'; Name='UT2004 Last Patrol Server'; Port=7781; Query=7782; Web=8082; Mod=''; Map='DM-Rankin'; Game='XGame.xDeathMatch' }
    )
}

function New-UTServerDefinition {
    param([Parameter(Mandatory=$true)][string]$Name,[string]$Id,[string]$Map='DM-Rankin',[string]$Game='XGame.xDeathMatch',[string]$Mod,[int]$Port,[int]$Query,[int]$Web,[string]$Ini,[string]$Options)
    if(-not $Name.Trim()){throw 'Enter a server/task name.'}
    if(-not $Id){$Id=$Name.ToLowerInvariant() -replace '[^a-z0-9]+','-' -replace '^-|-$',''}
    if($Id -notmatch '^[a-z0-9][a-z0-9_-]*$'){throw 'Server ID may contain only letters, numbers, hyphens and underscores.'}
    if(-not $Map -or -not $Game){throw 'Enter a map and game type.'}
    if($Port -lt 1 -or $Port -gt 65535 -or $Query -lt 1 -or $Query -gt 65535 -or $Port -eq $Query){throw 'Game and query ports must be different values from 1 to 65535.'}
    if($Web -and ($Web -lt 1 -or $Web -gt 65535 -or $Web -eq $Port -or $Web -eq $Query)){throw 'WebAdmin port must be unique and from 1 to 65535.'}
    if(-not $Ini){$Ini=if($Mod){"..\$Mod\System\$Mod-$Id.ini"}else{"UT2004-$Id.ini"}}
    [pscustomobject]@{Id=$Id;Name=$Name;Title=$Name;Map=$Map;Game=$Game;Mod=$Mod;Port=$Port;Query=$Query;Web=$Web;Ini=$Ini;Options=$Options;Existing=$false;CreateTask=$true}
}

function Resolve-UTServerDefinitions {
    param([object[]]$Servers)
    $result=@()
    foreach($server in $Servers){
        if($null -eq $server){continue}
        if($server -is [string]){
            $preset=Get-UTInstallerServers | Where-Object {$_.Id -eq $server}
            if(-not $preset){throw "Unknown server preset: $server"}
            $result+=New-UTServerDefinition -Name $preset.Name -Id $preset.Id -Map $preset.Map -Game $preset.Game -Mod $preset.Mod -Port $preset.Port -Query $preset.Query -Web $preset.Web
        } elseif($server.Existing){$result+=$server}
        else {$result+=New-UTServerDefinition -Name $server.Name -Id $server.Id -Map $server.Map -Game $server.Game -Mod $server.Mod -Port $server.Port -Query $server.Query -Web $server.Web -Ini $server.Ini -Options $server.Options}
    }
    return $result
}

function Get-UTExistingServers {
    param([string]$GameRoot)
    $root=Get-UTGameRoot -Path $GameRoot
    if(-not $root){return @()}
    $system=Join-Path $root 'System'
    $result=@()
    foreach($task in (Get-ScheduledTask -ErrorAction SilentlyContinue)){
        $command=($task.Actions | ForEach-Object {"$($_.Execute) $($_.Arguments)"}) -join ' '
        if($command -match 'node\.exe|server\.mjs'){continue}
        if($command -notmatch 'UCC\.exe|Start-UT2004|Run-UT2004' -and $task.TaskName -notin @('UT2004 Private Server','UT2004 Mod Server','UT2004 FragOps Server','UT2004 Last Patrol Server')){continue}
        $id=$task.TaskName.ToLowerInvariant() -replace '[^a-z0-9]+','-' -replace '^-|-$',''
        if($task.TaskName -eq 'UT2004 Private Server'){$id='private'}
        if($task.TaskName -eq 'UT2004 Mod Server'){$id='mod'}
        if($task.TaskName -in @('UT2004 FragOps Server','UT2004 Last Patrol Server')){$id='fragops'}
        $ini=''
        if($command -match '(?i)(?:^|\s)-?ini="?([^"\s]+)'){ $ini=$Matches[1] }
        $mod=''
        if($command -match '(?i)(?:^|\s)-mod="?([^"\s]+)'){ $mod=$Matches[1] }
        if(-not $ini -and $id -eq 'private'){$ini='UT2004.ini'}
        if(-not $ini -and $id -eq 'mod'){$ini='UT2004-Mod.ini'}
        if(-not $ini -and $id -eq 'fragops'){$ini=if($task.TaskName -eq 'UT2004 FragOps Server' -and $command -match 'Start-UT2004FragOpsServer\.ps1'){'..\FragOps\System\FragOps.ini'}else{'UT2004-fragops.ini'}}
        $path=if($ini){if([IO.Path]::IsPathRooted($ini)){$ini}else{Join-Path $system $ini}}else{''}
        $text=if($path -and (Test-Path -LiteralPath $path)){[IO.File]::ReadAllText($path,[Text.Encoding]::GetEncoding(1252))}else{''}
        $port=[int](Get-UTIniValue $text 'URL' 'Port')
        $query=[int](Get-UTIniValue $text 'URL' 'QueryPort')
        $web=[int](Get-UTIniValue $text 'UWeb.WebServer' 'ListenPort')
        $enabled=(Get-UTIniValue $text 'UWeb.WebServer' 'bEnabled') -ieq 'True'
        $title=Get-UTIniValue $text 'Engine.GameReplicationInfo' 'ServerName'
        $result += [pscustomobject]@{Id=$id;Name=$task.TaskName;Title=$(if($title){$title}else{$task.TaskName});Port=$port;Query=$query;Web=$(if($enabled){$web}else{0});Ini=$ini;Mod=$mod;Existing=$true;CreateTask=$false;Managed=$true}
    }
    return $result
}

function Get-UTNextServerPorts {
    param([object[]]$Servers=@())
    $used=@($Servers | ForEach-Object {$_.Port;$_.Query;$_.Web})
    $udp=@(Get-NetUDPEndpoint -ErrorAction SilentlyContinue | ForEach-Object {$_.LocalPort})
    $tcp=@(Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | ForEach-Object {$_.LocalPort})
    $used += $udp + $tcp
    $port=7777
    while($used -contains $port -or $used -contains ($port+1)){$port+=2}
    $web=8080
    while($used -contains $web){$web++}
    [pscustomobject]@{Port=$port;Query=$port+1;Web=$web}
}

function Test-UTWritable {
    param([string]$Path)
    $target = $Path
    while ($target -and -not (Test-Path -LiteralPath $target)) { $target = Split-Path $target -Parent }
    if (-not $target) { return $false }
    $probe = Join-Path $target ("ut2004-write-" + [guid]::NewGuid().ToString('N'))
    try { [IO.File]::WriteAllText($probe,'test'); Remove-Item -LiteralPath $probe -Force; return $true } catch { return $false }
}

function Get-UTInstallerPrerequisites {
    param([string]$GameRoot,[string]$DashboardPath,[object[]]$Servers,[switch]$DashboardTask,[switch]$ReinstallDashboard,[switch]$MapImages)
    $items = @()
    $items += [pscustomobject]@{ Name='Windows PowerShell'; Status=$(if($PSVersionTable.PSVersion.Major -ge 5){'OK'}else{'ERROR'}); Detail="PowerShell $($PSVersionTable.PSVersion)" }
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
    $admin = [Security.Principal.WindowsPrincipal]::new($identity).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
    $selected=@(Resolve-UTServerDefinitions $Servers)
    $existingDashboard = if($ReinstallDashboard){Get-ScheduledTask -TaskName 'UT2004 Control Deck' -ErrorAction SilentlyContinue}else{$null}
    $needsAdmin = @($selected | Where-Object {$_.CreateTask}).Count -gt 0 -or ($DashboardTask -and -not $existingDashboard)
    $items += [pscustomobject]@{ Name='Task Scheduler permission'; Status=$(if(-not $needsAdmin -or $admin){'OK'}else{'ERROR'}); Detail=$(if($admin){'Administrator access available'}else{'Run the installer as administrator to register tasks'}) }
    $service = Get-Service -Name Schedule -ErrorAction SilentlyContinue
    $items += [pscustomobject]@{ Name='Task Scheduler service'; Status=$(if($service -and $service.Status -eq 'Running'){'OK'}else{'ERROR'}); Detail=$(if($service){[string]$service.Status}else{'Service not found'}) }
    $root = Get-UTGameRoot -Path $GameRoot
    $items += [pscustomobject]@{ Name='UT2004 installation'; Status=$(if($root){'OK'}else{'ERROR'}); Detail=$(if($root){$root}else{'Choose the folder containing System\UCC.exe'}) }
    if ($root) {
        $items += [pscustomobject]@{ Name='Game System writable'; Status=$(if(Test-UTWritable (Join-Path $root 'System')){'OK'}else{'ERROR'}); Detail='Management scripts and server INIs are stored here' }
        if ($selected | Where-Object {$_.Mod -eq 'FragOps'}) {
            $frag = Test-Path -LiteralPath (Join-Path $root 'FragOps\System\FragOps.ini')
            $items += [pscustomobject]@{ Name='FragOps mod'; Status=$(if($frag){'OK'}else{'ERROR'}); Detail='Install FragOps before selecting its server' }
        }
    }
    if ($DashboardPath) {
        $items += [pscustomobject]@{ Name='Dashboard folder writable'; Status=$(if(Test-UTWritable $DashboardPath){'OK'}else{'ERROR'}); Detail=$DashboardPath }
    }
    $node = Get-UTNodeRuntime -DashboardPath $DashboardPath
    $items += [pscustomobject]@{ Name='Node.js 18 or newer'; Status=$(if($node -and $node.Major -ge 18){'OK'}else{'WARN'}); Detail=$(if($node){"$($node.Version) at $($node.Path)"}else{'The installer can download and verify a local Node.js runtime'}) }
    if($MapImages){
        $tool=Get-UTMapImageTool -DashboardPath $DashboardPath -GameRoot $root
        $items += [pscustomobject]@{Name='Map screenshots';Status=$(if($tool){'OK'}else{'WARN'});Detail=$(if($tool){"UEViewer found at $($tool.Path)"}else{'The installer can download and verify UEViewer; existing images are kept'})}
    }
    $ports=@($selected | ForEach-Object {$_.Port;$_.Query})
    $listeners=@(if($ports.Count){Get-NetUDPEndpoint -ErrorAction SilentlyContinue | Where-Object {$_.LocalPort -in $ports}})
    foreach ($server in $selected) {
        foreach ($port in @($server.Port,$server.Query)) {
            $listener = $listeners | Where-Object {$_.LocalPort -eq $port} | Select-Object -First 1
            if ($listener) {
                $process = Get-Process -Id $listener.OwningProcess -ErrorAction SilentlyContinue
                $items += [pscustomobject]@{ Name="UDP $port"; Status=$(if($server.Existing){'WARN'}else{'ERROR'}); Detail=$(if($process){"In use by $($process.ProcessName)"}else{'Already in use'}) }
            }
        }
    }
    return $items
}

function Start-UTTaskIfNeeded {
    param([string]$Name)
    $task=Get-ScheduledTask -TaskName $Name -ErrorAction Stop
    if($task.State -ne 'Running'){Start-ScheduledTask -TaskName $Name}
}

function Get-UTDashboardUrl {
    param([string]$DashboardPath)
    $port=8877
    $config=Join-Path $DashboardPath 'config.json'
    if(Test-Path -LiteralPath $config){
        $data=Get-Content -LiteralPath $config -Raw | ConvertFrom-Json
        if($data.port -match '^\d+$' -and [int]$data.port -ge 1 -and [int]$data.port -le 65535){$port=[int]$data.port}
    }
    if($env:PORT -match '^\d+$' -and [int]$env:PORT -ge 1 -and [int]$env:PORT -le 65535){$port=[int]$env:PORT}
    return "http://127.0.0.1:$port"
}

function Test-UTDashboard {
    param([string]$Url)
    try {
        $page=Invoke-WebRequest -Uri "$Url/" -UseBasicParsing -TimeoutSec 3 -ErrorAction Stop
        return $page.StatusCode -eq 200 -and $page.Content.Contains('id="servers"') -and $page.Content.Contains('id="profiles"')
    } catch [Net.WebException] { return $false }
}

function Start-UTDashboard {
    param([Parameter(Mandatory=$true)][string]$DashboardPath,[switch]$Open)
    $url=Get-UTDashboardUrl $DashboardPath
    if(-not (Test-UTDashboard $url)){
        $task=Get-ScheduledTask -TaskName 'UT2004 Control Deck' -ErrorAction SilentlyContinue
        if($task){Start-UTTaskIfNeeded $task.TaskName}
        else{
            $node=Get-UTNodeRuntime -DashboardPath $DashboardPath
            if(-not $node -or $node.Major -lt 18){throw 'Node.js 18 or newer is required to start the dashboard.'}
            $server=Join-Path $DashboardPath 'server.mjs'
            if(-not (Test-Path -LiteralPath $server)){throw "Dashboard runtime not found: $server"}
            $port=([uri]$url).Port
            if(-not (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)){
                Start-Process -FilePath $node.Path -ArgumentList @("`"$server`"") -WorkingDirectory $DashboardPath -WindowStyle Hidden | Out-Null
            }
        }
        $deadline=(Get-Date).AddSeconds(15)
        do{
            if(Test-UTDashboard $url){break}
            Start-Sleep -Milliseconds 250
        }while((Get-Date) -lt $deadline)
        if(-not (Test-UTDashboard $url)){throw "Dashboard did not start at $url."}
    }
    if($Open){Start-Process $url | Out-Null}
}

function New-UTTaskXml {
    param([string]$Name,[string]$Command,[string]$Arguments,[string]$WorkingDirectory,[string]$User,[ValidateSet('InteractiveToken','Password')][string]$LogonType='InteractiveToken',[ValidateSet('HighestAvailable','LeastPrivilege')][string]$RunLevel='HighestAvailable',[ValidateSet('Logon','Startup')][string]$Trigger='Logon')
    $template = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'TaskTemplate.xml') -Raw
    $triggerXml = if ($Trigger -eq 'Startup') { '<BootTrigger><Enabled>true</Enabled></BootTrigger>' } else { '<LogonTrigger><Enabled>true</Enabled></LogonTrigger>' }
    $values = @{ __NAME__=$Name; __USER__=$User; __LOGON__=$LogonType; __LEVEL__=$RunLevel; __TRIGGER__=$triggerXml; __COMMAND__=$Command; __ARGUMENTS__=$Arguments; __WORKING_DIRECTORY__=$WorkingDirectory }
    foreach ($key in $values.Keys) {
        $value = if ($key -eq '__TRIGGER__') { $values[$key] } else { [Security.SecurityElement]::Escape([string]$values[$key]) }
        $template = $template.Replace($key,$value)
    }
    $xml = [xml]$template
    if (-not $xml.Task) { throw 'Task XML is invalid.' }
    return $template
}

function Copy-UTTree {
    param([string]$Source,[string]$Destination,[switch]$PreserveExisting,[string]$BackupDir)
    if (-not (Test-Path -LiteralPath $Source)) { throw "Missing installer source: $Source" }
    foreach ($file in (Get-ChildItem -LiteralPath $Source -Recurse -File)) {
        $relative = $file.FullName.Substring($Source.Length).TrimStart('\','/')
        $target = Join-Path $Destination $relative
        if ((Test-Path -LiteralPath $target) -and $PreserveExisting) { continue }
        if ((Test-Path -LiteralPath $target) -and $BackupDir) {
            Write-UTFile (Join-Path $BackupDir $relative) ([IO.File]::ReadAllBytes($target))
        }
        Write-UTFile $target ([IO.File]::ReadAllBytes($file.FullName))
    }
}

function Set-UTIniValue {
    param([string]$Text,[string]$Section,[string]$Key,[string]$Value)
    $header = "[$Section]"; $start = $Text.IndexOf($header)
    if ($start -lt 0) { return $Text + "`r`n$header`r`n$Key=$Value`r`n" }
    $end = $Text.IndexOf("`n[",$start+$header.Length); if ($end -lt 0) { $end=$Text.Length }
    $block=$Text.Substring($start,$end-$start)
    $pattern='(?m)^'+[regex]::Escape($Key)+'=[^\r\n]*(?=\r?$)'
    if ([regex]::IsMatch($block,$pattern)) { $block=[regex]::Replace($block,$pattern,[Text.RegularExpressions.MatchEvaluator]{param($m) return "$Key=$Value"}) }
    else { $block=$block.Replace($header,"$header`r`n$Key=$Value") }
    return $Text.Substring(0,$start)+$block+$Text.Substring($end)
}

function Get-UTIniValue {
    param([string]$Text,[string]$Section,[string]$Key)
    $header="[$Section]";$start=$Text.IndexOf($header);if($start -lt 0){return ''}
    $end=$Text.IndexOf("`n[",$start+$header.Length);if($end -lt 0){$end=$Text.Length}
    $block=$Text.Substring($start,$end-$start)
    return [regex]::Match($block,'(?m)^'+[regex]::Escape($Key)+'=([^\r\n]*)').Groups[1].Value
}

function Apply-UTModDefaults {
    param([string]$Text,[string]$Path)
    $section=''
    foreach($line in (Get-Content -LiteralPath $Path)){
        if($line -match '^\s*\[([^]]+)\]'){$section=$Matches[1];continue}
        if($line -match '^\s*([+-])?([^=;]+)=(.*)$'){
            $op=$Matches[1];$key=$Matches[2].Trim();$value=$Matches[3]
            if($op -eq '-'){
                $Text=[regex]::Replace($Text,'(?m)^'+[regex]::Escape($key)+'='+[regex]::Escape($value)+'\r?\n','')
            } elseif($op -eq '+'){
                if($Text -notmatch ('(?m)^'+[regex]::Escape($key)+'='+[regex]::Escape($value)+'\r?$')){
                    $header="[$section]";$start=$Text.IndexOf($header)
                    if($start -lt 0){$Text+="`r`n$header`r`n$key=$value`r`n"}
                    else{$Text=$Text.Replace($header,"$header`r`n$key=$value")}
                }
            } else {$Text=Set-UTIniValue $Text $section $key $value}
        }
    }
    return $Text
}

function Install-UTControlDeck {
    param(
        [Parameter(Mandatory=$true)][string]$GameRoot,
        [Parameter(Mandatory=$true)][string]$DashboardPath,
        [object[]]$Servers=@(),
        [object[]]$MonitorTasks=@(),
        [switch]$DashboardTask,
        [switch]$StartDashboard,
        [switch]$StartServers,
        [switch]$UpdateScripts,
        [switch]$ReplaceTasks,
        [switch]$ReinstallDashboard,
        [switch]$EnableWebAdmin,
        [string]$WebAdminPassword,
        [string]$NodeArchive,
        [switch]$MapImages,
        [string]$MapImagesArchive,
        [string]$Account,
        [string]$Password,
        [ValidateSet('InteractiveToken','Password')][string]$LogonType='InteractiveToken',
        [ValidateSet('Logon','Startup')][string]$Trigger='Logon',
        [scriptblock]$Progress
    )
    $root=Get-UTGameRoot -Path $GameRoot
    if(-not $root){throw 'Choose a UT2004 folder containing System\UCC.exe.'}
    $system=Join-Path $root 'System'
    $selected=@(Resolve-UTServerDefinitions $Servers)
    $monitored=@($MonitorTasks | Where-Object {$_.Existing})
    $all=@($monitored + $selected)
    foreach($server in $selected){
        if(-not $ReplaceTasks -and (Get-ScheduledTask -TaskName $server.Name -ErrorAction SilentlyContinue)){throw "Task already exists: $($server.Name). Choose another name or enable Replace existing tasks."}
    }
    if($EnableWebAdmin -and ($selected | Where-Object {-not $_.Web})){throw 'Choose a WebAdmin port for each new server or leave WebAdmin disabled.'}
    $names=@($all | ForEach-Object {$_.Name.ToLowerInvariant()})
    $ids=@($all | ForEach-Object {$_.Id.ToLowerInvariant()})
    if(($names | Select-Object -Unique).Count -ne $names.Count -or ($ids | Select-Object -Unique).Count -ne $ids.Count){throw 'Server names and IDs must be unique.'}
    $ports=@($all | ForEach-Object {if($_.Port){$_.Port};if($_.Query){$_.Query};if($_.Web){$_.Web}})
    if(($ports | Select-Object -Unique).Count -ne $ports.Count){throw 'Server game, query and WebAdmin ports must be unique.'}
    $prereqs=Get-UTInstallerPrerequisites -GameRoot $root -DashboardPath $DashboardPath -Servers $selected -DashboardTask:$DashboardTask -ReinstallDashboard:$ReinstallDashboard -MapImages:$MapImages
    $errors=@($prereqs | Where-Object {$_.Status -eq 'ERROR'})
    if($errors.Count){throw ($errors | ForEach-Object {"$($_.Name): $($_.Detail)"} | Out-String)}
    if($EnableWebAdmin -and $selected.Count -and -not $WebAdminPassword){
        $private=Join-Path $system 'UT2004.ini'
        if(Test-Path -LiteralPath $private){
            $text=[IO.File]::ReadAllText($private,[Text.Encoding]::GetEncoding(1252))
            $WebAdminPassword=Get-UTIniValue $text 'Engine.AccessControl' 'AdminPassword'
        }
        if(-not $WebAdminPassword){throw 'Enter a WebAdmin password or leave WebAdmin disabled.'}
    }
    if($LogonType -eq 'Password' -and (-not $Account -or -not $Password)){throw 'An account and password are required for password-based scheduled tasks.'}
    $accountName=if($Account){$Account}else{[Security.Principal.WindowsIdentity]::GetCurrent().Name}
    $backup=Join-Path $DashboardPath ("InstallerBackup\"+(Get-Date -Format 'yyyyMMdd-HHmmss'))
    if($Progress){& $Progress 'Copying dashboard files...'}
    foreach($file in @('server.mjs','config.mjs','profiles.mjs','mutators.mjs','webadmin.mjs','discovery.mjs','bots.mjs','gamebots.mjs','stock.mjs','package.json','Start-Dashboard.bat')){
        $source=if($file -eq 'package.json'){Join-Path $script:ProjectRoot $file}else{Join-Path $script:RuntimeRoot $file}
        $destination=Join-Path $DashboardPath $file
        if($source -ine $destination){
            if($file -eq 'package.json'){
                $manifest=Get-Content -LiteralPath $source -Raw | ConvertFrom-Json
                $manifest.scripts.start='node server.mjs'
                Write-UTFile $destination ([Text.Encoding]::UTF8.GetBytes(($manifest|ConvertTo-Json -Depth 8)))
            } else { Write-UTFile $destination ([IO.File]::ReadAllBytes($source)) }
        }
    }
    Write-UTFile (Join-Path $DashboardPath 'config.example.json') ([IO.File]::ReadAllBytes((Join-Path $script:RuntimeRoot 'config.example.json')))
    $publicSource=Join-Path $script:RuntimeRoot 'public'
    $publicDestination=Join-Path $DashboardPath 'public'
    if($publicSource -ine $publicDestination){Copy-UTTree $publicSource $publicDestination}
    $scriptSource=Join-Path $script:RuntimeRoot 'scripts'
    $imageScripts=Join-Path $DashboardPath 'scripts'
    foreach($name in @('Export-UT2004MapImages.ps1','Convert-UT2004TgaToPng.ps1')){
        Write-UTFile (Join-Path $imageScripts $name) ([IO.File]::ReadAllBytes((Join-Path $scriptSource $name)))
    }
    if($UpdateScripts){Copy-UTTree $scriptSource $system -BackupDir (Join-Path $backup 'System')}
    elseif(-not $ReinstallDashboard){Copy-UTTree $scriptSource $system -PreserveExisting}
    $node=Get-UTNodeRuntime -DashboardPath $DashboardPath
    if(-not $node -or $node.Major -lt 18){
        if($Progress){& $Progress 'Installing a verified local Node.js runtime...'}
        $node=Install-UTNodeRuntime -DashboardPath $DashboardPath -Archive $NodeArchive
    }
    if(-not $node -or $node.Major -lt 18){throw 'Node.js 18 or newer is required.'}
    $localNode=Join-Path $DashboardPath 'runtime\node.exe'
    if($node.Path -ine $localNode){
        Write-UTFile $localNode ([IO.File]::ReadAllBytes($node.Path))
        $node=Get-UTNodeRuntime -DashboardPath $DashboardPath
    }
    $mapResult=[pscustomobject]@{Enabled=[bool]$MapImages;Tool='';Exported=0;Skipped=0;Missing=0;Error=''}
    if($MapImages){
        if($Progress){& $Progress 'Preparing map screenshots...'}
        try{
            $tool=Get-UTMapImageTool -DashboardPath $DashboardPath -GameRoot $root
            if(-not $tool){$tool=Install-UTMapImageTool -DashboardPath $DashboardPath -Archive $MapImagesArchive}
            $mapResult.Tool=$tool.Path
            & (Join-Path $imageScripts 'Export-UT2004MapImages.ps1') -GameRoot $root -OutputDir (Join-Path $publicDestination 'images\maps') -UEViewer $tool.Path -WarningVariable mapWarnings -WarningAction SilentlyContinue | ForEach-Object {
                if($_ -match '^Exported |^Copied '){$mapResult.Exported++;if($Progress -and $mapResult.Exported % 10 -eq 0){& $Progress "Map screenshots: $($mapResult.Exported) generated..."}}
                elseif($_ -match '^Skipped '){$mapResult.Skipped++}
            }
            $mapResult.Missing=@($mapWarnings | Where-Object {$_ -match 'No embedded screenshot|did not export'}).Count
            if($Progress){& $Progress "Map screenshots: $($mapResult.Exported) generated, $($mapResult.Skipped) kept, $($mapResult.Missing) without embedded screenshots."}
        }catch{
            $mapResult.Error=$_.Exception.Message
            if($Progress){& $Progress "Map screenshots unavailable: $($mapResult.Error)"}
        }
    }
    if($Progress){& $Progress 'Preparing server configuration...'}
    $settings=Join-Path $system 'UT2004-InstallerSettings.json'
    $config=Join-Path $DashboardPath 'config.json'
    if(-not (Test-Path -LiteralPath $settings) -and -not (Test-Path -LiteralPath $config)){Write-UTFile $settings ([Text.Encoding]::UTF8.GetBytes('{"generic":true}'))}
    $encoding=[Text.Encoding]::GetEncoding(1252)
    $privateIni=Join-Path $system 'UT2004.ini'
    foreach($server in $selected){
        $ini=if([IO.Path]::IsPathRooted($server.Ini)){$server.Ini}else{Join-Path $system $server.Ini}
        $source=$privateIni
        if($server.Mod){
            $modIni=Join-Path $root "$($server.Mod)\System\$($server.Mod).ini"
            if(Test-Path -LiteralPath $modIni){$source=$modIni}
        }
        if(-not (Test-Path -LiteralPath $ini)){
            if(-not (Test-Path -LiteralPath $source)){throw "Server base INI not found: $source"}
            Write-UTFile $ini ([IO.File]::ReadAllBytes($source))
        }
        $text=[IO.File]::ReadAllText($ini,$encoding)
        if($server.Mod -and $source -eq $privateIni){
            $defaults=Get-ChildItem -LiteralPath (Join-Path $root "$($server.Mod)\System") -File -ErrorAction SilentlyContinue | Where-Object {$_.Name -ieq 'default.ini'} | Select-Object -First 1
            if($defaults){$text=Apply-UTModDefaults $text $defaults.FullName}
        }
        $text=Set-UTIniValue $text 'URL' 'Port' $server.Port
        $text=Set-UTIniValue $text 'URL' 'QueryPort' $server.Query
        $text=Set-UTIniValue $text 'Engine.GameReplicationInfo' 'ServerName' $server.Name
        if($EnableWebAdmin){
            $text=Set-UTIniValue $text 'UWeb.WebServer' 'bEnabled' 'True'
            $text=Set-UTIniValue $text 'UWeb.WebServer' 'ListenPort' $server.Web
            $text=Set-UTIniValue $text 'Engine.AccessControl' 'AdminPassword' $WebAdminPassword
        } else { $text=Set-UTIniValue $text 'UWeb.WebServer' 'bEnabled' 'False' }
        Write-UTFile $ini ($encoding.GetBytes($text))
    }
    $state=Join-Path $system 'UT2004-ControlDeck-Servers.json'
    $previous=@()
    if(Test-Path -LiteralPath $state){$previous=@(Get-Content -LiteralPath $state -Raw | ConvertFrom-Json)}
    $stateData=@($selected | ForEach-Object {
        [ordered]@{id=$_.Id;name=$_.Name;ini=$_.Ini;map=$_.Map;game=$_.Game;mod=$_.Mod;port=$_.Port;query=$_.Query;web=$(if($EnableWebAdmin){$_.Web}else{0});options=$_.Options}
    })
    if($stateData.Count){
        $merged=@($previous | Where-Object {$old=$_.id; -not ($stateData | Where-Object {$_.id -eq $old})}) + $stateData
        Write-UTFile $state ([Text.Encoding]::UTF8.GetBytes(($merged|ConvertTo-Json -Depth 6)))
    }
    if(-not ($ReinstallDashboard -and -not $selected.Count -and -not $monitored.Count -and (Test-Path -LiteralPath $config))){
        $data=[ordered]@{host='127.0.0.1';port=8877;systemDir=$system;setupComplete=$false;modTask='';branding=[ordered]@{title='UT2004 Control Deck';name='UT2004';subtitle='UT2004 / CONTROL DECK';headingPrefix='UT2004';heading='CONTROL';headingAccent='DECK'}}
        if(Test-Path -LiteralPath $config){
            $raw=Get-Content -LiteralPath $config -Raw | ConvertFrom-Json
            $data=[ordered]@{}
            foreach($property in $raw.PSObject.Properties){$data[$property.Name]=$property.Value}
        }
        $oldServers=@($data.servers | Where-Object {$_})
        $serverConfig=@($all | ForEach-Object {
            $web=if($_.Web -and ($_.Existing -or $EnableWebAdmin)){"http://127.0.0.1:$($_.Web)/ServerAdmin/"}else{$null}
            $id=$_.Id
            $old=$oldServers | Where-Object {$_.id -eq $id} | Select-Object -First 1
            [ordered]@{id=$_.Id;task=$_.Name;title=$(if($_.Existing -and $old){$old.title}else{$_.Title});port=$_.Port;query=$_.Query;mod=$_.Mod;description=$(if($_.Existing -and $old){$old.description}else{'Installed by UT2004 Control Deck'});webAdminUrl=$(if($web){$web}elseif($_.Existing -and $old){$old.webAdminUrl}else{$null})}
        })
        $data.servers=@($oldServers | Where-Object {$old=$_.id; -not ($serverConfig | Where-Object {$_.id -eq $old})}) + $serverConfig
        $modTask=($all | Where-Object {$_.Name -eq 'UT2004 Mod Server'} | Select-Object -First 1).Name
        if($modTask){$data.modTask=$modTask}
        Write-UTFile $config ([Text.Encoding]::UTF8.GetBytes(($data|ConvertTo-Json -Depth 8)))
    }
    $tasks=@()
    foreach($server in $selected){
        $wrapper=Join-Path $system 'Start-UT2004ManagedServer.ps1'
        $tasks += [pscustomobject]@{Name=$server.Name;Command=(Join-Path $PSHOME 'powershell.exe');Arguments="-NoLogo -NonInteractive -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$wrapper`" -ServerId `"$($server.Id)`"";Directory=$system}
    }
    if($DashboardTask){
        $tasks += [pscustomobject]@{Name='UT2004 Control Deck';Command=$node.Path;Arguments='"server.mjs"';Directory=$DashboardPath}
    }
    foreach($task in $tasks){
        if($Progress){& $Progress "Registering $($task.Name)..."}
        $existing=Get-ScheduledTask -TaskName $task.Name -ErrorAction SilentlyContinue
        if($existing -and $ReinstallDashboard -and $task.Name -eq 'UT2004 Control Deck' -and -not $ReplaceTasks){
            if($Progress){& $Progress 'Kept existing dashboard task.'}
            continue
        }
        if($existing -and -not $ReplaceTasks){throw "Task already exists: $($task.Name). Choose another name or enable Replace existing tasks."}
        if($existing){
            $xml=(Export-ScheduledTask -TaskName $task.Name | Out-String)
            Write-UTFile (Join-Path $backup "$($task.Name).xml") ([Text.Encoding]::Unicode.GetBytes($xml))
            if($existing.State -eq 'Running'){Stop-ScheduledTask -TaskName $task.Name}
            Unregister-ScheduledTask -TaskName $task.Name -Confirm:$false
        }
        $xml=New-UTTaskXml -Name $task.Name -Command $task.Command -Arguments $task.Arguments -WorkingDirectory $task.Directory -User $accountName -LogonType $LogonType -Trigger $Trigger
        $params=@{TaskName=$task.Name;Xml=$xml;Force=$true}
        if($LogonType -eq 'Password'){$params.User=$accountName;$params.Password=$Password}
        Register-ScheduledTask @params | Out-Null
        if($StartServers -and $task.Name -ne 'UT2004 Control Deck'){Start-UTTaskIfNeeded $task.Name}
    }
    if($StartDashboard){Start-UTDashboard -DashboardPath $DashboardPath}
    if($Progress){& $Progress 'Installation complete.'}
    return [pscustomobject]@{Dashboard=$DashboardPath;Node=$node.Path;Tasks=@($tasks|ForEach-Object {$_.Name});Reinstalled=[bool]$ReinstallDashboard;MapImages=$mapResult}
}

Export-ModuleMember -Function Get-UTGameRoot,Get-UTNodeRuntime,Install-UTNodeRuntime,Get-UTMapImageTool,Install-UTMapImageTool,Get-UTInstallerServers,New-UTServerDefinition,Get-UTExistingServers,Get-UTNextServerPorts,Get-UTInstallerPrerequisites,New-UTTaskXml,Install-UTControlDeck,Start-UTDashboard
