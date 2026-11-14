@echo off
rem MIRROR-MED launcher (Windows). Serves this folder on http://localhost:PORT and opens the browser.
rem Usage: start.cmd [port]      Needs ONE of: a JDK 18+ (jwebserver), Python 3, or Node.js.
setlocal
set PORT=8137
if not "%~1"=="" set PORT=%~1
cd /d "%~dp0"

where jwebserver >nul 2>nul
if %errorlevel%==0 (
  echo MIRROR-MED is running at http://localhost:%PORT%   ^(Ctrl+C to stop^)
  start "" "http://localhost:%PORT%"
  jwebserver -p %PORT% -b 127.0.0.1 -d "%CD%"
  goto :eof
)
where py >nul 2>nul
if %errorlevel%==0 (
  echo MIRROR-MED is running at http://localhost:%PORT%   ^(Ctrl+C to stop^)
  start "" "http://localhost:%PORT%"
  py -3 -m http.server %PORT% --bind 127.0.0.1
  goto :eof
)
where npx >nul 2>nul
if %errorlevel%==0 (
  echo MIRROR-MED is running at http://localhost:%PORT%   ^(Ctrl+C to stop^)
  start "" "http://localhost:%PORT%"
  npx --yes serve -l %PORT% .
  goto :eof
)
echo No static web server found. Install a JDK 18+, Python 3 or Node.js, or serve this folder with any web server.
exit /b 1
