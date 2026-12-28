@echo off
rem Starts the built Welsh Code desktop app. Pass "build" to rebuild it first.
setlocal
cd /d "%~dp0"
title Welsh Code
if not defined T3CODE_HOME set "T3CODE_HOME=%USERPROFILE%\.welsh-code"
if /i "%~1"=="build" goto build
if not exist "apps\desktop\dist-electron\main.cjs" goto build
goto start

:build
echo Building Welsh Code. This takes a few minutes...
call node_modules\.bin\vp.cmd run build:desktop
if errorlevel 1 (
  echo.
  echo The build failed. The messages above say why.
  pause
  exit /b 1
)

:start
echo Welsh Code is running. Closing this window also closes the app.
node apps\desktop\scripts\start-electron.mjs
if errorlevel 1 pause
