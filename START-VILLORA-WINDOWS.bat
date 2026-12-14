@echo off
echo Starting Villora API and web app in separate windows...
start "Villora API" cmd /k "cd /d %~dp0server && npm install && npm run dev"
start "Villora Web" cmd /k "cd /d %~dp0client && npm install && npm run dev"
echo Wait for both windows to finish installing. Then open http://localhost:5173
pause
