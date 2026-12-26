@echo off
set "UT2004_INSTALLER=%~dp0installer\Install.ps1"
set "UT2004_INSTALLER_ARGS=%*"
powershell.exe -NoLogo -NoProfile -WindowStyle Hidden -Command "$p=$env:UT2004_INSTALLER; $q=[char]34; $a='-NoLogo -NoProfile -STA -WindowStyle Hidden -ExecutionPolicy Bypass -File '+$q+$p+$q; if($env:UT2004_INSTALLER_ARGS){$a+=' '+$env:UT2004_INSTALLER_ARGS}; try { Start-Process -FilePath (Join-Path $PSHOME 'powershell.exe') -Verb RunAs -WindowStyle Hidden -ArgumentList $a -ErrorAction Stop } catch { Add-Type -AssemblyName System.Windows.Forms; [Windows.Forms.MessageBox]::Show('Administrator permission is required to run the installer.','UT2004 Control Deck') | Out-Null }"
