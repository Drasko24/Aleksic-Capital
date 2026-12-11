#!/bin/sh
# Production build into .next-perf and start on :3200 (does not touch the dev server's .next).
# usage: scripts/perf/serve.sh <logfile>
pkill -f "next start -p 3200" 2>/dev/null
NEXT_DIST_DIR=.next-perf npx next build > "$1.build" 2>&1 || { tail -30 "$1.build"; exit 1; }
NEXT_DIST_DIR=.next-perf AC_ALLOW_LOCAL_SMTP=1 TRUSTED_PROXIES=127.0.0.1 nohup npx next start -p 3200 > "$1" 2>&1 &
sleep 5
curl -s -o /dev/null -w "ready %{http_code}\n" localhost:3200/health
