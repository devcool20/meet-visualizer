@echo off
:: Orumi 1-Click Virtual Camera Driver Installer

echo ===================================================================
echo   [Orumi] Installing DirectShow Virtual Camera Driver...
echo ===================================================================

cd /d "%~dp0..\drivers\virtualcam"
call install.bat
