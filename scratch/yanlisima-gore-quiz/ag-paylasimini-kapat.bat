@echo off
chcp 65001 >nul
net session >nul 2>&1
if errorlevel 1 (
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
if "%STAWA_PORT%"=="" set STAWA_PORT=8765
netsh http delete urlacl url=http://+:%STAWA_PORT%/ >nul 2>&1
netsh advfirewall firewall delete rule name="Stawa %STAWA_PORT%" >nul 2>&1
echo Ag paylasimi kapatildi. Stawa artik yalnizca bu bilgisayarda acilir.
pause
