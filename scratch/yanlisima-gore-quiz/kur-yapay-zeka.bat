@echo off
chcp 65001 >nul
title Stawa - Yapay zeka kurulumu
echo.
echo Bu dosya Stawa'nin yapay zeka ozelliklerini (Hatami acikla, Asistan) kurar.
echo Bir kez internet gerekir; yaklasik 3 GB indirilir. Sonra internetsiz calisir.
echo.
set "OLLAMA=%LOCALAPPDATA%\Programs\Ollama\ollama.exe"
where ollama >nul 2>nul && set "OLLAMA=ollama"
if exist "%OLLAMA%" goto :model
if "%OLLAMA%"=="ollama" goto :model
echo [1/2] Ollama kuruluyor...
winget install --id Ollama.Ollama -e --accept-package-agreements --accept-source-agreements
if errorlevel 1 (
  echo.
  echo Ollama otomatik kurulamadi. https://ollama.com/download adresinden indirip kurun,
  echo sonra bu dosyayi yeniden calistirin.
  pause
  exit /b 1
)
set "OLLAMA=%LOCALAPPDATA%\Programs\Ollama\ollama.exe"
:model
echo [2/2] Hizli Turkce model indiriliyor (qwen3:4b-instruct)...
"%OLLAMA%" pull qwen3:4b-instruct-2507-q4_K_M
if errorlevel 1 (
  echo Model indirilemedi. Internet baglantisini kontrol edip tekrar deneyin.
  pause
  exit /b 1
)
echo.
echo Kurulum tamam. Simdi baslat.bat ile Stawa'yi acabilirsiniz.
pause
