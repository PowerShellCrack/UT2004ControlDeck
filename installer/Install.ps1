[CmdletBinding()]
param([switch]$NoElevate,[switch]$ValidateOnly)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName PresentationFramework,PresentationCore,WindowsBase,System.Windows.Forms
Import-Module (Join-Path $PSScriptRoot 'InstallerEngine.psm1') -Force -DisableNameChecking
$identity=[Security.Principal.WindowsIdentity]::GetCurrent()
$admin=[Security.Principal.WindowsPrincipal]::new($identity).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin -and -not $NoElevate -and -not $ValidateOnly) {
    try {
        $arguments="-NoProfile -STA -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$PSCommandPath`" -NoElevate"
        Start-Process powershell.exe -Verb RunAs -WindowStyle Hidden -ArgumentList $arguments -ErrorAction Stop
        return
    } catch { Write-Warning 'Elevation was not granted. The installer will open, but scheduled-task registration requires administrator access.' }
}
$xaml = [xml](Get-Content -LiteralPath (Join-Path $PSScriptRoot 'Installer.xaml') -Raw -Encoding UTF8)
$reader = [Xml.XmlNodeReader]::new($xaml)
$window = [Windows.Markup.XamlReader]::Load($reader)
$ui = @{}
foreach ($name in @('TitleBar','BtnMinimize','BtnClose','PageWelcome','PageConfig','PageReview','PrereqList','BtnElevate','BtnReinstall','BtnGitHub','GamePath','DashboardPath','BtnGame','BtnDashboard','ExistingTasks','NewServers','BtnDetect','BtnAddServer','BtnRemoveServer','BtnNextPorts','ServerName','ServerMap','ServerGame','ServerMod','ServerPort','ServerQuery','ServerWeb','ServerOptions','DashboardTask','LogonMode','Account','AccountPassword','StartupTrigger','ReinstallDashboard','UpdateScripts','ReplaceTasks','StartServers','StartDashboard','MapImages','MapImagesArchive','BtnMapImages','EnableWebAdmin','WebAdminPassword','NodeArchive','BtnNode','Summary','InstallLog','Status','BtnBack','BtnNext','BtnInstall','BtnOpen')) { $ui[$name] = $window.FindName($name) }
if ($ui.Values -contains $null) { throw 'Installer XAML contains a missing control.' }
if ($ui.BtnMinimize.Content -ne [string][char]0x2014) { throw 'Installer minimize glyph did not decode correctly.' }
$script:Page = 0
$script:Busy = $false
$script:NewServers = @()
$script:ExistingServers = @()
$script:PrereqError = $false
$script:PrereqJob = $null
$script:PrereqPending = $false
$script:PrereqDiscoveryPending = $false
$script:PrereqReady = $false
$script:PrereqTimer = $null
$script:EnginePath = Join-Path $PSScriptRoot 'InstallerEngine.psm1'
$script:PositionPath = Join-Path $env:LOCALAPPDATA 'UT2004ControlDeck\installer-window.json'

function Add-Log {
    param([string]$Text)
    $ui.InstallLog.Text += "$Text`n"
    $ui.Status.Text = $Text
    $window.Dispatcher.Invoke([Windows.Threading.DispatcherPriority]::Render,[Action]{})
}

function Get-SelectedServers {
    return @($script:NewServers)
}

function Get-MonitorTasks {
    return @($ui.ExistingTasks.SelectedItems)
}

function Get-AllSelectedServers {
    $servers=@()
    $servers += @(Get-SelectedServers)
    $servers += @(Get-MonitorTasks)
    return @($servers | Where-Object {$_})
}

function Refresh-Existing {
    Refresh-Prereqs -IncludeDiscovery
}

function Refresh-Ports {
    Refresh-Prereqs -IncludeDiscovery
}

function Render-Prereqs {
    param($Items)
    $ui.PrereqList.Children.Clear()
    $items = @($Items)
    foreach ($item in $items) {
        $row = New-Object Windows.Controls.TextBlock
        $row.Margin = '0,3,0,3'
        $row.Text = "[$($item.Status)] $($item.Name): $($item.Detail)"
        $color = switch ($item.Status) { 'OK' { '#68eead' } 'WARN' { '#ffb454' } default { '#ff526d' } }
        $row.Foreground = [Windows.Media.BrushConverter]::new().ConvertFromString($color)
        $ui.PrereqList.Children.Add($row) | Out-Null
    }
    $errors = @($items | Where-Object {$_.Status -eq 'ERROR'})
    $script:PrereqReady = -not $script:PrereqError -and $errors.Count -eq 0
    $ui.Status.Text = if ($errors.Count) { "$($errors.Count) prerequisite(s) need attention." } else { 'Prerequisites ready. Node.js can be installed automatically if missing.' }
    if ($script:Page -eq 2) { $ui.BtnInstall.IsEnabled = $script:PrereqReady -and -not $script:Busy }
    return $script:PrereqReady
}

function Stop-PrereqJob {
    if (-not $script:PrereqJob) { return }
    $job=$script:PrereqJob
    if (-not $job.Handle.IsCompleted) { try { $job.PowerShell.Stop() } catch { Write-Warning $_.Exception.Message } }
    $job.PowerShell.Dispose()
    $job.Runspace.Close()
    $job.Runspace.Dispose()
    $script:PrereqJob=$null
}

function Poll-Prereqs {
    if (-not $script:PrereqJob -or -not $script:PrereqJob.Handle.IsCompleted) { return }
    $job=$script:PrereqJob
    $script:PrereqJob=$null
    try {
        $output=@($job.PowerShell.EndInvoke($job.Handle))
        if($job.PowerShell.Streams.Error.Count){throw $job.PowerShell.Streams.Error[0]}
        $script:PrereqError=$false
        if($output.Count -eq 1 -and $output[0].PSObject.Properties.Name -contains 'Prereqs'){
            $null=Render-Prereqs $output[0].Prereqs
            if($output[0].PSObject.Properties.Name -contains 'Existing'){
                $selected=@($ui.ExistingTasks.SelectedItems | ForEach-Object {$_.Name})
                $script:ExistingServers=@($output[0].Existing)
                $ui.ExistingTasks.Items.Clear()
                foreach($server in $script:ExistingServers){
                    $ui.ExistingTasks.Items.Add($server)|Out-Null
                    if($selected -contains $server.Name){$ui.ExistingTasks.SelectedItems.Add($server)}
                }
            }
            if($output[0].Ports){
                $ui.ServerPort.Text=[string]$output[0].Ports.Port
                $ui.ServerQuery.Text=[string]$output[0].Ports.Query
                $ui.ServerWeb.Text=[string]$output[0].Ports.Web
            }
            if($output[0].DiscoveryError){$ui.Status.Text += " Discovery: $($output[0].DiscoveryError)"}
        } else { $null=Render-Prereqs $output }
    } catch {
        $script:PrereqError=$true
        $null=Render-Prereqs @([pscustomobject]@{Name='Prerequisite scan';Status='ERROR';Detail=$_.Exception.Message})
    } finally {
        $job.PowerShell.Dispose()
        $job.Runspace.Close()
        $job.Runspace.Dispose()
    }
    if($script:PrereqPending){$script:PrereqPending=$false; $discover=$script:PrereqDiscoveryPending; $script:PrereqDiscoveryPending=$false; Refresh-Prereqs -IncludeDiscovery:$discover}
}

function Refresh-Prereqs {
    param([switch]$Synchronous,[switch]$IncludeDiscovery)
    if($script:PrereqJob){$script:PrereqPending=$true;if($IncludeDiscovery){$script:PrereqDiscoveryPending=$true};return}
    $script:PrereqReady=$false
    $script:PrereqError=$false
    $ui.Status.Text='Checking prerequisites...'
    if($script:Page -eq 2){$ui.BtnInstall.IsEnabled=$false}
    $game=$ui.GamePath.Text
    $dashboard=$ui.DashboardPath.Text
    $servers=@(Get-AllSelectedServers)
    $serverJson=if($servers.Count){ConvertTo-Json -InputObject $servers -Depth 6 -Compress}else{'[]'}
    $dashboardTask=[bool]$ui.DashboardTask.IsChecked
    $reinstall=[bool]$ui.ReinstallDashboard.IsChecked
    $mapImages=[bool]$ui.MapImages.IsChecked
    if($Synchronous){
        try {
            $items=Get-UTInstallerPrerequisites -GameRoot $game -DashboardPath $dashboard -Servers $servers -DashboardTask:$dashboardTask -ReinstallDashboard:$reinstall -MapImages:$mapImages
            return Render-Prereqs $items
        } catch {
            $script:PrereqError=$true
            return Render-Prereqs @([pscustomobject]@{Name='Prerequisite scan';Status='ERROR';Detail=$_.Exception.Message})
        }
    }
    try {
        $runspace=[runspacefactory]::CreateRunspace()
        $runspace.Open()
        $ps=[powershell]::Create()
        $ps.Runspace=$runspace
        $null=$ps.AddScript({
            param($module,$game,$dashboard,$serverJson,$dashboardTask,$reinstall,$discover,$mapImages)
            $ErrorActionPreference='Stop'
            Import-Module $module -Force -DisableNameChecking
            $servers=@()
            if($serverJson -and $serverJson -ne '[]'){$servers=@($serverJson | ConvertFrom-Json)}
            $prereqs=@(Get-UTInstallerPrerequisites -GameRoot $game -DashboardPath $dashboard -Servers $servers -DashboardTask:$dashboardTask -ReinstallDashboard:$reinstall -MapImages:$mapImages)
            if($discover){
                $existing=@();$ports=$null;$discoveryError=''
                try{$existing=@(Get-UTExistingServers -GameRoot $game);$ports=Get-UTNextServerPorts -Servers @($existing + $servers)}
                catch{$discoveryError=$_.Exception.Message}
                [pscustomobject]@{Prereqs=$prereqs;Existing=$existing;Ports=$ports;DiscoveryError=$discoveryError}
            } else { $prereqs }
        }).AddArgument($script:EnginePath).AddArgument($game).AddArgument($dashboard).AddArgument($serverJson).AddArgument($dashboardTask).AddArgument($reinstall).AddArgument([bool]$IncludeDiscovery).AddArgument($mapImages)
        $handle=$ps.BeginInvoke()
        $script:PrereqJob=[pscustomobject]@{PowerShell=$ps;Runspace=$runspace;Handle=$handle}
    } catch {
        $script:PrereqError=$true
        $null=Render-Prereqs @([pscustomobject]@{Name='Prerequisite scan';Status='ERROR';Detail=$_.Exception.Message})
    }
}

function Show-Page {
    param([int]$Page)
    $script:Page = $Page
    $ui.PageWelcome.Visibility = if ($Page -eq 0) { 'Visible' } else { 'Collapsed' }
    $ui.PageConfig.Visibility = if ($Page -eq 1) { 'Visible' } else { 'Collapsed' }
    $ui.PageReview.Visibility = if ($Page -eq 2) { 'Visible' } else { 'Collapsed' }
    $ui.BtnBack.IsEnabled = $Page -gt 0 -and -not $script:Busy
    $ui.BtnNext.Visibility = if ($Page -lt 2) { 'Visible' } else { 'Collapsed' }
    $ui.BtnInstall.Visibility = if ($Page -eq 2) { 'Visible' } else { 'Collapsed' }
    if ($Page -eq 2) {
        $names=@((Get-SelectedServers) | ForEach-Object {$_.Name})
        $monitor=@((Get-MonitorTasks) | ForEach-Object {$_.Name})
        $ui.Summary.Text = "Game: $($ui.GamePath.Text)`nDashboard: $($ui.DashboardPath.Text)`nNew servers: $($names -join ', ')`nMonitor existing: $($monitor -join ', ')`nDashboard task: $($ui.DashboardTask.IsChecked)`nStart dashboard: $($ui.StartDashboard.IsChecked)`nMap screenshots: $($ui.MapImages.IsChecked)"
        $ui.BtnInstall.IsEnabled=$false
        Refresh-Prereqs
    }
}

function Restore-WindowPosition {
    if(-not (Test-Path -LiteralPath $script:PositionPath)){return}
    try {
        $position=Get-Content -LiteralPath $script:PositionPath -Raw | ConvertFrom-Json
        $visible=[Windows.Forms.Screen]::AllScreens | Where-Object {$position.Left -ge $_.WorkingArea.Left -and $position.Top -ge $_.WorkingArea.Top -and $position.Left -lt $_.WorkingArea.Right -and $position.Top -lt $_.WorkingArea.Bottom}
        if($visible){$window.WindowStartupLocation='Manual';$window.Left=[double]$position.Left;$window.Top=[double]$position.Top}
    } catch { Write-Warning "Could not restore installer window position: $($_.Exception.Message)" }
}

function Save-WindowPosition {
    if($window.WindowState -eq 'Minimized'){return}
    try {
        $parent=Split-Path $script:PositionPath -Parent
        if(-not (Test-Path -LiteralPath $parent)){$null=New-Item -ItemType Directory -Path $parent -Force}
        [IO.File]::WriteAllText($script:PositionPath,(@{Left=$window.Left;Top=$window.Top}|ConvertTo-Json -Compress))
    } catch { Write-Warning "Could not save installer window position: $($_.Exception.Message)" }
}

function Browse-Folder {
    param([string]$Current)
    $dialog = New-Object Windows.Forms.FolderBrowserDialog
    $dialog.Description = 'Choose a folder'
    if ($Current -and (Test-Path -LiteralPath $Current)) { $dialog.SelectedPath = $Current }
    if ($dialog.ShowDialog() -eq 'OK') { return $dialog.SelectedPath }
    return $Current
}

$candidates = @('D:\UnrealTournament2004','C:\UT2004','C:\Games\UT2004','D:\Games\UT2004',(Join-Path $env:ProgramFiles 'Unreal Tournament 2004'))
foreach ($candidate in $candidates) { $root = Get-UTGameRoot -Path $candidate; if ($root) { $ui.GamePath.Text = $root; $ui.DashboardPath.Text = Join-Path $root 'Dashboard'; break } }
if (-not $ui.GamePath.Text) { $ui.GamePath.Text = ''; $ui.DashboardPath.Text = '' }
if ($ui.DashboardPath.Text -and (Test-Path -LiteralPath (Join-Path $ui.DashboardPath.Text 'config.json'))) { $ui.ReinstallDashboard.IsChecked=$true; $ui.UpdateScripts.IsChecked=$false; $ui.DashboardTask.IsChecked=$false }
$ui.Account.Text = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$window.Add_MouseLeftButtonDown({
    param($sender,$e)
    if($e.ChangedButton -ne 'Left'){return}
    $source=$e.OriginalSource
    while($source -and $source -isnot [Windows.Window]){
        if($source -is [Windows.Controls.Button] -or $source -is [Windows.Controls.CheckBox] -or $source -is [Windows.Controls.TextBox] -or $source -is [Windows.Controls.PasswordBox] -or $source -is [Windows.Controls.ComboBox] -or $source -is [Windows.Controls.ListBox] -or $source -is [Windows.Controls.Primitives.ScrollBar]){return}
        if($source -is [Windows.Media.Visual]){$source=[Windows.Media.VisualTreeHelper]::GetParent($source)}
        elseif($source -is [Windows.FrameworkContentElement]){$source=$source.Parent}
        else{break}
    }
    $window.DragMove()
})
$window.Add_Closed({ Save-WindowPosition; Stop-PrereqJob; if($script:PrereqTimer){$script:PrereqTimer.Stop()} })
$ui.BtnMinimize.Add_Click({ $window.WindowState='Minimized' })
$ui.BtnClose.Add_Click({ $window.Close() })
$ui.BtnReinstall.Add_Click({ $ui.ReinstallDashboard.IsChecked=$true; $ui.UpdateScripts.IsChecked=$false; $ui.DashboardTask.IsChecked=$false; $ui.ReplaceTasks.IsChecked=$false; $ui.StartServers.IsChecked=$false; $ui.StartDashboard.IsChecked=$true; Show-Page 1 })
$ui.BtnGitHub.Add_Click({ Start-Process 'https://github.com/PowerShellCrack/UT2004ControlDeck' })
$ui.BtnGame.Add_Click({ $ui.GamePath.Text = Browse-Folder $ui.GamePath.Text; $root=Get-UTGameRoot $ui.GamePath.Text; if($root -and -not $ui.DashboardPath.Text){$ui.DashboardPath.Text=Join-Path $root 'Dashboard'}; Refresh-Existing; Refresh-Ports; $null=Refresh-Prereqs })
$ui.BtnDashboard.Add_Click({ $ui.DashboardPath.Text = Browse-Folder $ui.DashboardPath.Text; if(Test-Path -LiteralPath (Join-Path $ui.DashboardPath.Text 'config.json')){$ui.ReinstallDashboard.IsChecked=$true;$ui.UpdateScripts.IsChecked=$false;$ui.DashboardTask.IsChecked=$false}; $null=Refresh-Prereqs })
$ui.BtnDetect.Add_Click({ Refresh-Existing; Refresh-Ports })
$ui.BtnNextPorts.Add_Click({ Refresh-Ports })
$ui.BtnAddServer.Add_Click({
    try {
        $server=New-UTServerDefinition -Name $ui.ServerName.Text -Map $ui.ServerMap.Text -Game $ui.ServerGame.Text -Mod $ui.ServerMod.Text -Port ([int]$ui.ServerPort.Text) -Query ([int]$ui.ServerQuery.Text) -Web ([int]$ui.ServerWeb.Text) -Options $ui.ServerOptions.Text
        if($script:NewServers | Where-Object {$_.Id -eq $server.Id -or $_.Name -eq $server.Name}){throw 'A new server with that name already exists.'}
        if(($script:ExistingServers | Where-Object {$_.Name -eq $server.Name}) -and -not $ui.ReplaceTasks.IsChecked){throw 'That task already exists. Select it under Existing scheduled tasks, choose another name, or enable Replace existing tasks.'}
        $script:NewServers += $server
        $ui.NewServers.Items.Add($server)|Out-Null
        $ui.ServerName.Text='UT2004 Server '+($script:NewServers.Count+1)
        Refresh-Ports
        $ui.Status.Text="Added $($server.Name)."
    } catch {$ui.Status.Text=$_.Exception.Message}
})
$ui.BtnRemoveServer.Add_Click({
    $selected=$ui.NewServers.SelectedItem
    if(-not $selected){return}
    $script:NewServers=@($script:NewServers | Where-Object {$_.Id -ne $selected.Id})
    $ui.NewServers.Items.Remove($selected)
    Refresh-Ports
})
$ui.BtnNode.Add_Click({ $dialog=New-Object Windows.Forms.OpenFileDialog; $dialog.Filter='Node.js ZIP|*.zip'; if($dialog.ShowDialog() -eq 'OK'){$ui.NodeArchive.Text=$dialog.FileName} })
$ui.BtnMapImages.Add_Click({ $dialog=New-Object Windows.Forms.OpenFileDialog; $dialog.Filter='UEViewer ZIP|*.zip'; if($dialog.ShowDialog() -eq 'OK'){$ui.MapImagesArchive.Text=$dialog.FileName} })
$ui.MapImages.Add_Click({ $null=Refresh-Prereqs })
$ui.BtnElevate.Add_Click({ $arguments="-NoProfile -STA -ExecutionPolicy Bypass -File `"$PSCommandPath`""; Start-Process powershell.exe -Verb RunAs -ArgumentList $arguments; $window.Close() })
$ui.BtnBack.Add_Click({ if($script:Page -gt 0){Show-Page ($script:Page-1)} })
$ui.BtnNext.Add_Click({
    if ($script:Page -eq 0) { Show-Page 1; return }
    if (-not (Get-UTGameRoot $ui.GamePath.Text)) { $ui.Status.Text='Choose a valid UT2004 folder.'; return }
    if (-not $ui.DashboardPath.Text) { $ui.Status.Text='Choose a dashboard folder.'; return }
    if ($ui.LogonMode.SelectedIndex -eq 0 -and $ui.StartupTrigger.IsChecked) { $ui.Status.Text='Startup tasks require password mode.'; return }
    if ($ui.LogonMode.SelectedIndex -eq 1 -and (-not $ui.Account.Text -or -not $ui.AccountPassword.Password)) { $ui.Status.Text='Enter the task account and password.'; return }
    Show-Page 2
})
$ui.BtnInstall.Add_Click({
    if ($script:Busy) { return }
    $script:Busy=$true; $ui.BtnInstall.IsEnabled=$false; $ui.BtnBack.IsEnabled=$false
    try {
        $params=@{
            GameRoot=$ui.GamePath.Text;DashboardPath=$ui.DashboardPath.Text;Servers=(Get-SelectedServers);MonitorTasks=(Get-MonitorTasks);DashboardTask=$ui.DashboardTask.IsChecked;
            StartDashboard=$ui.StartDashboard.IsChecked;StartServers=$ui.StartServers.IsChecked;UpdateScripts=$ui.UpdateScripts.IsChecked;ReplaceTasks=$ui.ReplaceTasks.IsChecked;ReinstallDashboard=$ui.ReinstallDashboard.IsChecked;
            EnableWebAdmin=$ui.EnableWebAdmin.IsChecked;WebAdminPassword=$ui.WebAdminPassword.Password;NodeArchive=$ui.NodeArchive.Text;MapImages=$ui.MapImages.IsChecked;MapImagesArchive=$ui.MapImagesArchive.Text;
            Account=$ui.Account.Text;Password=$ui.AccountPassword.Password;LogonType=$(if($ui.LogonMode.SelectedIndex -eq 1){'Password'}else{'InteractiveToken'});
            Trigger=$(if($ui.StartupTrigger.IsChecked){'Startup'}else{'Logon'});Progress={param($message) Add-Log $message}
        }
        $result=Install-UTControlDeck @params
        $ui.Status.Text=if($result.MapImages.Error){'Installation complete; map screenshots unavailable. See log.'}else{'Installation complete.'}
        $ui.BtnOpen.Visibility='Visible'
        $ui.AccountPassword.Clear(); $ui.WebAdminPassword.Clear()
    } catch { $ui.Status.Text=$_.Exception.Message; Add-Log "ERROR: $($_.Exception.Message)" }
    finally { $script:Busy=$false; $ui.BtnBack.IsEnabled=$true }
})
$ui.BtnOpen.Add_Click({
    $ui.BtnOpen.IsEnabled=$false
    try { Start-UTDashboard -DashboardPath $ui.DashboardPath.Text -Open }
    catch { $ui.Status.Text=$_.Exception.Message; Add-Log "ERROR: $($_.Exception.Message)" }
    finally { $ui.BtnOpen.IsEnabled=$true }
})
Show-Page 0
Restore-WindowPosition
if ($ValidateOnly) {
    Refresh-Prereqs
    $deadline=(Get-Date).AddSeconds(30)
    while($script:PrereqJob -and (Get-Date) -lt $deadline){Start-Sleep -Milliseconds 100;Poll-Prereqs}
    if($script:PrereqJob){Stop-PrereqJob;throw 'Prerequisite runspace timed out.'}
    if ($script:PrereqError -or -not $ui.PrereqList.Children.Count) { throw 'Prerequisite scan failed.' }
    'Installer XAML controls and prerequisite scan validated.'
    return
}
$ui.Status.Text='Checking prerequisites...'
$script:PrereqTimer=[Windows.Threading.DispatcherTimer]::new()
$script:PrereqTimer.Interval=[TimeSpan]::FromMilliseconds(150)
$script:PrereqTimer.Add_Tick({ Poll-Prereqs })
$script:PrereqTimer.Start()
$window.Add_Loaded({ $null=[Windows.Threading.Dispatcher]::CurrentDispatcher.BeginInvoke([Windows.Threading.DispatcherPriority]::ApplicationIdle,[Action]{ Refresh-Prereqs -IncludeDiscovery }) })
$null=$window.ShowDialog()
