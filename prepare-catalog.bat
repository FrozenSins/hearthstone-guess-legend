@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

echo ============================================
echo Подготовка каталога Hearthstone: Угадай легенду
echo ============================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js не установлен или не найден в PATH.
  echo Установи Node.js LTS и запусти этот файл снова.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Установка зависимостей проекта...
  call npm install --no-audit --no-fund
  if errorlevel 1 goto failed
)

echo.
echo Загрузка русских легендарных карт и иллюстраций...
call npm run prepare:catalog
if errorlevel 1 goto failed

echo.
echo Готово. Файлы находятся в папке catalog-output:
echo   cards.json
echo   cards.zip
echo Импортируй cards.zip в разделе «Каталог карт» игры.
pause
exit /b 0

:failed
echo.
echo Не удалось подготовить каталог. Проверь сообщение выше и повтори попытку.
pause
exit /b 1
