@echo off
cd /d "%~dp0"
node -e "if (parseInt(process.versions.node) < 24) process.exit(1)" || goto failed
call npm ci --prefix tools\editor --ignore-scripts --no-audit --no-fund || goto failed
node tools\editor\build.cjs || goto failed
if not exist ".venv-desktop\Scripts\python.exe" (
  py -3.12 -m venv .venv-desktop || python -m venv .venv-desktop || goto failed
)
".venv-desktop\Scripts\python.exe" -m pip install -r tools\requirements-desktop.txt || goto failed
".venv-desktop\Scripts\python.exe" tools\build_desktop.py || goto failed
exit /b 0
:failed
echo Build failed. Close Technical Notes and check Python 3.12, Node.js 24 and npm.
pause
exit /b 1
