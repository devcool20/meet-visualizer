@echo off
:: Orumi 1-Click Virtual Camera Broadcaster Runner

echo ===================================================================
echo   🎥 ORUMI VIRTUAL CAMERA (DIRECT WEBCAM OVERLAY)
echo ===================================================================
echo Starting Virtual Camera Bridge at 60fps...
echo In Google Meet, select 'Orumi Camera' under Settings -> Video -> Camera.
echo -------------------------------------------------------------------

cd /d "%~dp0..\virtualcam-bridge"
python app.py
pause
