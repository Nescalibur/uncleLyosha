@echo off
setlocal
cd /d "%~dp0"
echo.
echo  AirT v5 - local preview
echo  Starting the built-in Windows PowerShell server...
start "AirT v5 server" powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Start-AirT.ps1"
for /L %%i in (1,1,20) do (
  powershell.exe -NoProfile -Command "$c=New-Object Net.Sockets.TcpClient; try { $c.Connect('127.0.0.1',8765); exit 0 } catch { exit 1 } finally { $c.Close() }" >nul 2>&1
  if not errorlevel 1 goto server_ready
  timeout /t 1 /nobreak >nul
)
echo.
echo The local server did not start. Check the PowerShell window for an error.
pause
exit /b 1
:server_ready
start "" "http://127.0.0.1:8765/"
echo.
echo Keep the PowerShell server window open while viewing the site.
echo Press Ctrl+C in that window to stop the server.
endlocal
