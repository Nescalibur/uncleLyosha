@echo off
cd /d "%~dp0"
where py >nul 2>nul
if %errorlevel%==0 goto use_py
where python >nul 2>nul
if %errorlevel%==0 goto use_python
echo Python 3 is not found.
echo Install Python 3 or start a local static HTTP server in this folder.
pause
exit /b 1
:use_py
py -m http.server 8080
pause
exit /b
:use_python
python -m http.server 8080
pause
