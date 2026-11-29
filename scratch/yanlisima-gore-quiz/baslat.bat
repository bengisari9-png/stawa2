@echo off
chcp 65001 >nul
title Stawa
cd /d "%~dp0"
if "%STAWA_PORT%"=="" set STAWA_PORT=8765
echo Stawa baslatiliyor...
start "" /min cmd /c "ping -n 4 127.0.0.1 >nul & start http://localhost:%STAWA_PORT%"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0server.ps1"
