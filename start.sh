#!/usr/bin/env sh
# MIRROR-MED launcher (macOS / Linux / Git Bash). Serves this folder on http://localhost:PORT.
# Usage: ./start.sh [port]      Needs ONE of: Python 3, a JDK 18+ (jwebserver), or Node.js.
PORT="${1:-8137}"
cd "$(dirname "$0")" || exit 1
echo "MIRROR-MED is running at http://localhost:$PORT   (Ctrl+C to stop)"
if command -v python3 >/dev/null 2>&1 && python3 -c "import http.server" >/dev/null 2>&1; then
  exec python3 -m http.server "$PORT" --bind 127.0.0.1
elif command -v jwebserver >/dev/null 2>&1; then
  exec jwebserver -p "$PORT" -b 127.0.0.1 -d "$(pwd -W 2>/dev/null || pwd)"
elif command -v npx >/dev/null 2>&1; then
  exec npx --yes serve -l "$PORT" .
fi
echo "No static web server found. Install Python 3, a JDK 18+ or Node.js, or serve this folder with any web server." >&2
exit 1
