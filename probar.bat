@echo off
chcp 65001 >nul
cd /d "%~dp0"
set PY=..\app-rias\.venv\Scripts\python.exe
if not exist "%PY%" set PY=py
start "" http://localhost:8010/
"%PY%" servidor.py 8010
echo.
echo Si la ventana se ha cerrado sola, puede que la app ya estuviera abierta en otra ventana.
pause
