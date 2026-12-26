@echo off
cd /d "%~dp0"
if exist "%~dp0runtime\node.exe" (
  start "" /min "%~dp0runtime\node.exe" "%~dp0server.mjs" --open
) else (
  start "" /min cmd /c "node server.mjs --open"
)
