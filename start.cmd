@echo off
rem caraOkay no Windows: duplo clique ou ".\start.cmd" (start.cmd dev | setup | gerador).
rem Instala o Bun se faltar; o resto (yt-dlp, ffmpeg, build) fica em scripts\run.ts.
setlocal
cd /d "%~dp0"
set "BUN=bun"
where bun >nul 2>&1
if errorlevel 1 (
  set "BUN=%USERPROFILE%\.bun\bin\bun.exe"
  if not exist "%USERPROFILE%\.bun\bin\bun.exe" (
    echo Instalando o Bun...
    powershell -NoProfile -ExecutionPolicy Bypass -Command "irm bun.sh/install.ps1 | iex"
  )
)
"%BUN%" scripts\run.ts %*
if errorlevel 1 pause
