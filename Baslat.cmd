@echo off
rem Starts the game on this PC and opens it in the browser. Close this window to stop it.
rem The port is fixed because the browser keeps the saves per address.
cd /d "%~dp0"
call npm.cmd run dev -- --port 5199 --strictPort --open
if errorlevel 1 pause
