@echo off
setlocal
cd /d "%~dp0"

echo ============================================
echo Hearthstone: Ugaдай legendu - catalog builder
echo ============================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed or is not on PATH.
  echo Install Node.js LTS, then run this file again.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Installing project dependencies...
  call npm install --no-audit --no-fund
  if errorlevel 1 goto failed
)

echo.
echo Downloading the Russian legendary pilot catalog and card art...
call npm run prepare:catalog
if errorlevel 1 goto failed

echo.
echo Finished. Files are in the catalog-output folder:
echo   cards.json
echo   cards.zip
echo Import cards.zip in the game's Catalog section.
pause
exit /b 0

:failed
echo.
echo Catalog preparation failed. Check the message above and try again.
pause
exit /b 1
