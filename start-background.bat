@echo off
cd /d "%~dp0"
start "NWS Winter Outlook" /min cmd /c "node winter.js --serve >> winter.log 2>&1"
echo Started in the background. Open http://localhost:3000/api/winter
