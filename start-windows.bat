@echo off
chcp 65001 >nul
title 卡券货源导航站 - 一键启动
cd /d "%~dp0"

echo ============================================================
echo   卡券货源导航站  www.4g6.cn
echo ============================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [提示] 未检测到 Node.js，正在打开官网下载页，请安装 Node.js 22 或更高版本...
  start https://nodejs.org/
  pause
  exit /b 1
)

for /f "tokens=1 delims=." %%a in ('node -p "process.versions.node"') do set NODE_MAJOR=%%a
if %NODE_MAJOR% LSS 22 (
  echo [错误] 当前 Node.js 版本过低，需要 >= 22.5，请升级后重试。
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo [1/2] 首次运行，正在安装依赖...
  call npm ci --omit=dev
  if errorlevel 1 (
    echo [错误] 依赖安装失败，请检查网络连接。
    pause
    exit /b 1
  )
)

echo [2/2] 正在启动服务...
echo   前台地址：http://localhost:3000
echo   管理后台：http://localhost:3000/admin.html
echo   默认账号：admin / admin123（建议通过环境变量修改）
echo   按 Ctrl+C 停止服务
echo.
start "" http://localhost:3000
node src/server.js
pause
