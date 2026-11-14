@echo off
rem Runs the in-browser test suite in headless Chrome and prints the results.
rem Needs: the app served on http://127.0.0.1:8137 (run start.cmd first), a JDK 11+, and Chrome.
rem If Chrome is elsewhere: set CHROME=C:\path\to\chrome.exe
setlocal
set PORT=8137
if not "%~1"=="" set PORT=%~1
cd /d "%~dp0\.."
java tools\Cdp.java nav "http://127.0.0.1:%PORT%/tests/index.html" waitfor "window.__tests && window.__tests.done" eval "window.__tests.results.map(r => (r.pass ? 'PASS ' : 'FAIL ') + r.name).join(' | ') + ' || failed: ' + window.__tests.failed"
