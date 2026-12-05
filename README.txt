NWS Winter Outlook (command prompt app)
1. Install Node.js 18 or newer from nodejs.org
2. Open Command Prompt in this folder
3. Run:  node winter.js               (national winter alerts + 8-day outlook for 15 cities)
         node winter.js 44.98,-93.27  (any US latitude,longitude)
         node winter.js --alerts      (only active winter alerts)
No installs or API keys needed. Edit the CITIES list in winter.js to change cities.

RUN CONTINUOUSLY IN THE BACKGROUND
  Double-click start-background.bat (or run: node winter.js --serve)
  It refreshes NWS data every 30 minutes, saves latest.json, logs to winter.log,
  and serves it at http://localhost:3000/api/winter. Close the minimized window to stop.
  To start it automatically at login: press Win+R, type shell:startup, and put a shortcut to start-background.bat there.

PUBLIC WEB LINK (works from anywhere, no computer needed)
  https://<your-published-site>/api/public/winter              all cities + alerts
  https://<your-published-site>/api/public/winter?lat=44.98&lon=-93.27
  https://<your-published-site>/api/public/winter?only=alerts
