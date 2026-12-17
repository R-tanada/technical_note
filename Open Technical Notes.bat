@echo off
cd /d "%~dp0"
where python >nul 2>nul
if errorlevel 1 goto use_py
python tools\note_server.py --open
goto finished
:use_py
where py >nul 2>nul
if errorlevel 1 goto missing
py -3 tools\note_server.py --open
goto finished
:missing
echo Python was not found. Install Python 3 and add it to PATH.
pause
exit /b 1
:finished
if errorlevel 1 pause