@echo off
:: ═══════════════════════════════════════════════════════════════
:: BlackOctal AI OS — Start Script (Windows)
:: ═══════════════════════════════════════════════════════════════

echo.
echo ╔══════════════════════════════════════════════════════════╗
echo ║          BLACKOCTAL AI OPERATING SYSTEM v2.0             ║
echo ║     Local + Cloud AI ^| Voice ^| Automation ^| Search       ║
echo ╚══════════════════════════════════════════════════════════╝
echo.

SET SCRIPT_DIR=%~dp0
SET BACKEND_DIR=%SCRIPT_DIR%backend
SET VENV_DIR=%BACKEND_DIR%\venv

:: Check Python
python --version >nul 2>&1
IF ERRORLEVEL 1 (
    echo [ERROR] Python not found. Install from https://python.org
    pause
    exit /b 1
)
echo [OK] Python found

:: Create venv if needed
IF NOT EXIST "%VENV_DIR%" (
    echo [INFO] Creating virtual environment...
    python -m venv "%VENV_DIR%"
    echo [OK] Virtual environment created
)

:: Activate
call "%VENV_DIR%\Scripts\activate.bat"
echo [OK] Virtual environment activated

:: Install deps
echo [INFO] Installing dependencies...
pip install -q --upgrade pip
pip install -q -r "%BACKEND_DIR%\requirements.txt"
echo [OK] Dependencies installed

:: Copy .env if needed
IF NOT EXIST "%BACKEND_DIR%\.env" (
    copy "%BACKEND_DIR%\.env.example" "%BACKEND_DIR%\.env" >nul
    echo [OK] Created .env from template
)

:: Create data dir
IF NOT EXIST "%SCRIPT_DIR%data" mkdir "%SCRIPT_DIR%data"

:: Start Ollama if available
where ollama >nul 2>&1
IF NOT ERRORLEVEL 1 (
    echo [INFO] Starting Ollama...
    start /min "" ollama serve
    timeout /t 3 /nobreak >nul
    echo [OK] Ollama started
)

:: Start server
echo.
echo [INFO] Starting BlackOctal AI OS...
echo       Open: http://localhost:8000
echo.
cd "%BACKEND_DIR%"
python main.py
pause
