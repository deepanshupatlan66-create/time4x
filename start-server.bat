@echo off
title Smart Virtual Queue — Local Server
color 0A
echo.
echo  ╔══════════════════════════════════════════╗
echo  ║     Smart Virtual Queue  -  SmartVQ      ║
echo  ║     Starting local development server    ║
echo  ╚══════════════════════════════════════════╝
echo.

:: Try Python 3 first
python --version >nul 2>&1
if %errorlevel% == 0 (
    echo  [OK] Python found! Starting server on http://localhost:8080
    echo  [>>] Press Ctrl+C to stop.
    echo.
    start "" "http://localhost:8080"
    python -m http.server 8080
    goto :end
)

:: Try py launcher
py --version >nul 2>&1
if %errorlevel% == 0 (
    echo  [OK] Python (py) found! Starting server on http://localhost:8080
    echo  [>>] Press Ctrl+C to stop.
    echo.
    start "" "http://localhost:8080"
    py -m http.server 8080
    goto :end
)

:: No Python — open file directly
echo  [!!] Python not found. Opening app directly in browser...
echo  [!!] Note: Some features (notifications, cross-tab sync) work
echo       best when served over HTTP. Install Python from python.org
echo.
start "" "%~dp0index.html"

:end
pause
