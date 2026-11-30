@echo off
setlocal
cd /d "%~dp0"
title Finora V6.0 - Private Desktop
 echo.
 echo ===== Finora V6.0 - Private Desktop =====
if not exist ".venv313\Scripts\python.exe" (
  echo Python environment .venv313 not found. Copy this launcher into your existing finora folder.
  goto fail
)
if not exist "node_modules\.bin\vite.cmd" (
  echo Vite not installed. Use your existing finora folder with node_modules.
  goto fail
)
if not exist ".env.local" (
  echo Missing .env.local. Restore your existing Google configuration before launching.
  goto fail
)
if not exist "index.html" (
  echo Missing index.html. Copy the update into the existing finora project root.
  goto fail
)
 echo Building local frontend...
call "node_modules\.bin\vite.cmd" build --base /
if errorlevel 1 goto fail
 echo Starting the private desktop server...
".venv313\Scripts\python.exe" launch_finora.py
if errorlevel 1 goto fail
exit /b 0
:fail
 echo.
 echo Finora could not start. Review the error above.
pause
exit /b 1
