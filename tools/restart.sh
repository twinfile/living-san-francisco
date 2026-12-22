#!/bin/sh
# restart the local API server by port
cd "$(dirname "$0")/.." || exit 1
P=${PORT:-8787}
pid=$(ss -ltnpH "sport = :$P" | sed -n 's/.*pid=\([0-9]*\).*/\1/p' | head -1)
[ -n "$pid" ] && kill "$pid" && sleep 2
NODE_ENV=production nohup npx tsx server/src/main.ts > "${LOG:-data/server.log}" 2>&1 &
