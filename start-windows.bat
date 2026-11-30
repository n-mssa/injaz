@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js 22.13+ is required: https://nodejs.org & pause & exit /b 1)
if not exist node_modules (echo Installing... & call npm install || (pause & exit /b 1))
echo Building...
call npm run build || (pause & exit /b 1)
start "" http://localhost:3001
call npm start
pause
