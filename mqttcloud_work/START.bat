@echo off
setlocal
set "ROOT=%~dp0"
cd /d "%ROOT%"
title MS Cloud - One Click Start
cls
echo ============================================================
echo          MS CLOUD - LOCALHOST STARTER
echo ============================================================
echo.
where py >nul 2>&1
if errorlevel 1 goto NO_PY
py -3.12 --version >nul 2>&1
if errorlevel 1 goto NO_PY312
where node >nul 2>&1
if errorlevel 1 goto NO_NODE
where npm >nul 2>&1
if errorlevel 1 goto NO_NPM
if not exist "%ROOT%backend\.env" copy "%ROOT%backend\.env.example" "%ROOT%backend\.env"
if not exist "%ROOT%frontend\.env.local" copy "%ROOT%frontend\.env.example" "%ROOT%frontend\.env.local"
if not exist "%ROOT%backend\.venv\Scripts\python.exe" py -3.12 -m venv "%ROOT%backend\.venv"
if errorlevel 1 goto FAILED
"%ROOT%backend\.venv\Scripts\python.exe" -m pip install --disable-pip-version-check -r "%ROOT%backend\requirements.txt"
if errorlevel 1 goto FAILED
if not exist "%ROOT%frontend\node_modules\next\package.json" goto INSTALL_FRONTEND
 goto START_SERVERS
:INSTALL_FRONTEND
cd /d "%ROOT%frontend"
call npm install
if errorlevel 1 goto FAILED
cd /d "%ROOT%"
:START_SERVERS
echo.
echo Starting Backend and Frontend. Keep both new windows open.
start "MS Cloud Backend" /D "%ROOT%backend" cmd /k ""%ROOT%backend\.venv\Scripts\python.exe" -m uvicorn app.main:app --host 0.0.0.0 --port 8000"
start "MS Cloud Frontend" /D "%ROOT%frontend" cmd /k "npm run dev -- --hostname 0.0.0.0"
echo Backend:  http://127.0.0.1:8000/docs
echo Admin:    http://localhost:3000
echo Customer: http://localhost:3000/portal
echo For another device on same Wi-Fi, use this laptop's LAN IP with ports 3000 and 8000.
echo Keep the two server windows open.
pause
exit /b 0
:NO_PY
echo Python launcher not found. Install Python 3.12 x64.
goto STOP
:NO_PY312
echo Python 3.12 not detected. Run: py -3.12 --version
goto STOP
:NO_NODE
echo Node.js not found. Install Node.js LTS.
goto STOP
:NO_NPM
echo npm not found. Repair Node.js installation.
goto STOP
:FAILED
echo Setup or dependency installation failed. Screenshot this window.
:STOP
echo.
pause
exit /b 1
