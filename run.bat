@echo off
:: ============================================================
:: GitHub Pusher - Launch Script
:: Double-click this file to start the application.
:: ============================================================

:: Ensure Electron runs in GUI mode even if launched from inside an IDE terminal
set "ELECTRON_RUN_AS_NODE="

echo Starting GitHub Pusher...
cd /d "%~dp0"

:: Check if node_modules exists; install if not
if not exist "node_modules" (
    echo First run detected. Installing dependencies...
    npm install
    echo.
)

:: Launch the Electron app
npm start
