@echo off
rem caraOkay no Windows: duplo clique (ou ".\start.cmd dev | setup | gerador" no terminal).
rem Instala o Bun se faltar; o resto (atualizar, yt-dlp, ffmpeg, build, atalho) fica em scripts\run.ts.
setlocal
cd /d "%~dp0"
if not exist "scripts\run.ts" (
  echo.
  echo  Extraia o ZIP primeiro: clique com o botao direito no arquivo .zip, "Extrair tudo",
  echo  e de dois cliques no start.cmd que fica dentro da pasta extraida.
  echo.
  pause
  exit /b 1
)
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
