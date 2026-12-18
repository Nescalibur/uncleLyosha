@echo off
cd /d "%~dp0"
where py >nul 2>nul
if %errorlevel%==0 (
  start "AirT local server" /B py -m http.server 8765 --bind 127.0.0.1
  timeout /t 2 >nul
  start "" http://localhost:8765
  echo AirT is available at http://localhost:8765
  echo Close this window or press Ctrl+C to stop the local server.
  pause
  exit /b
)
where python >nul 2>nul
if %errorlevel%==0 (
  start "AirT local server" /B python -m http.server 8765 --bind 127.0.0.1
  timeout /t 2 >nul
  start "" http://localhost:8765
  echo AirT is available at http://localhost:8765
  echo Close this window or press Ctrl+C to stop the local server.
  pause
  exit /b
)
echo Python 3 is not installed or not on PATH.
echo Install Python 3, then run start.bat again.
pause
