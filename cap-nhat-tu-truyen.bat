@echo off
chcp 65001 >nul
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\scan-library.ps1"
echo.
echo Xong! Ban co the upload len GitHub Pages hoac Cloudflare ngay bay gio.
pause
