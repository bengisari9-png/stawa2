@echo off
chcp 65001 >nul
title Stawa - Ag paylasimi
net session >nul 2>&1
if errorlevel 1 (
  echo Yonetici izni isteniyor...
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
if "%STAWA_PORT%"=="" set STAWA_PORT=8765
echo Ayni Wi-Fi agindaki telefon ve bilgisayarlarin Stawa'yi acabilmesi icin izin veriliyor...
netsh http add urlacl url=http://+:%STAWA_PORT%/ sddl=D:(A;;GX;;;WD) >nul 2>&1
netsh advfirewall firewall delete rule name="Stawa %STAWA_PORT%" >nul 2>&1
netsh advfirewall firewall add rule name="Stawa %STAWA_PORT%" dir=in action=allow protocol=TCP localport=%STAWA_PORT%
echo.
echo Tamam. baslat.bat ile Stawa'yi acinca ekranda telefon adresi yazacak.
echo Kapatmak icin: ag-paylasimini-kapat.bat
pause
