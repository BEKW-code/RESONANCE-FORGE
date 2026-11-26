@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
 echo Node.js 22 or newer is required for this local testing edition.
 echo Install Node.js from https://nodejs.org/ or use the hosted version.
 pause
 exit /b 1
)
node -e "if(Number(process.versions.node.split('.')[0]) < 22) process.exit(1)"
if errorlevel 1 (
 echo Node.js 22 or newer is required.
 pause
 exit /b 1
)
node server.mjs --open
pause
