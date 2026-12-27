@echo off
setlocal
cd /d "%~dp0" || exit /b 1
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\setup.ps1"
if errorlevel 1 (
  echo Setup failed. Check the error above and retry.
  pause
  exit /b 1
)
echo Ready. Open "app\Technical Notes.exe" to start.
pause
