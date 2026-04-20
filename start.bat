@echo off
echo Starting WhatsApp Auto Messenger...
echo Opening your web browser to http://localhost:3000...
start http://localhost:3000
echo.
echo Please wait for the server to spin up and load the web page.
echo Keep this window open while you are using the messenger!
echo.
node server.js
pause
