@echo off
rem Doppelklick startet das Spiel und oeffnet den Browser.
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js fehlt. Bitte die LTS-Version von https://nodejs.org installieren.
  pause
  exit /b 1
)
if not exist node_modules call npm install
start "" /b cmd /c "timeout /t 4 /nobreak >nul & start http://localhost:3000"
call npm start
pause
