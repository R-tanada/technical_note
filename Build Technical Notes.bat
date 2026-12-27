@echo off
setlocal
cd /d "%~dp0"
node -e "if (parseInt(process.versions.node) < 24) process.exit(1)" || goto failed
call npm ci --prefix tools\editor --ignore-scripts --no-audit --no-fund || goto failed
node tools\editor\build.cjs || goto failed
set "buildpy=.venv-desktop\Scripts\python.exe"
if "%~1"=="--local" (
  set "buildpy=%TN_PYTHON%"
  goto build
)
if not exist ".venv-desktop\Scripts\python.exe" (
  py -3.12 -m venv .venv-desktop || python -m venv .venv-desktop || goto failed
)
:build
"%buildpy%" -m pip install -r tools\requirements-desktop.txt || goto failed
"%buildpy%" tools\build_desktop.py || goto failed
exit /b 0
:failed
echo Build failed. Close Technical Notes and check Python 3.12, Node.js 24 and npm.
if not "%~1"=="--local" pause
exit /b 1
