@echo off
rem Double-click to publish Trailback to GitHub. Runs the PowerShell script with this window kept open.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0publish-to-github.ps1" %*
echo.
pause
