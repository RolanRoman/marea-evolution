@echo off
chcp 65001 >nul
cd /d "%~dp0"
set PYTHONIOENCODING=utf8
set PY=..\app-rias\.venv\Scripts\python.exe
if not exist "%PY%" set PY=py
echo Turbidez del agua vista por satelite...
"%PY%" herramientas\agua.py 120
pause
