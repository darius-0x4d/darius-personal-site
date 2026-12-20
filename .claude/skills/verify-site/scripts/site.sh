#!/usr/bin/env bash
# Launch, check, and stop a production build of the site for verification.
# Usage: site.sh launch | doctor | stop
set -euo pipefail

ROOT="$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
cd "$ROOT"

PORT="${VERIFY_PORT:-3000}"
PNPM="${PNPM:-pnpm}"
RUN_DIR="$ROOT/.verify/run"
PID_FILE="$RUN_DIR/server.pid"
LOG_FILE="$RUN_DIR/server.log"
BUILD_LOG="$RUN_DIR/build.log"

# Public values: they ship to every browser that loads the site.
export NEXT_PUBLIC_SANITY_PROJECT_ID="${NEXT_PUBLIC_SANITY_PROJECT_ID:-6bgd3hc5}"
export NEXT_PUBLIC_SANITY_DATASET="${NEXT_PUBLIC_SANITY_DATASET:-production}"
# lib/setup.mjs deletes lib/info.tsx and public/images unless this is "false".
export IS_TEMPLATE=false
export NEXT_TELEMETRY_DISABLED=1
# Node's http client ignores HTTPS_PROXY unless asked (Node >= 22.21).
if [ -n "${HTTPS_PROXY:-}${https_proxy:-}" ]; then export NODE_USE_ENV_PROXY=1; fi

# Guestbook and agent counters. VERIFY_DATABASE_URL points at a throwaway
# Postgres; never a production database. Without it the guestbook shows
# "unavailable" and the agents journey fails.
if [ -n "${VERIFY_DATABASE_URL:-}" ]; then
  export POSTGRES_URL="$VERIFY_DATABASE_URL"
  # Local-only values so sessions and visit hashing work under next start.
  export NEXTAUTH_SECRET="${NEXTAUTH_SECRET:-verify-site-local-only}"
  export NEXTAUTH_URL="http://localhost:$PORT"
fi

server_alive() { [ -f "$PID_FILE" ] && kill -0 "$(cat "$PID_FILE")" 2>/dev/null; }

content_guard() {
  if ! git diff --quiet -- lib/info.tsx public/images; then
    echo "FAIL: lib/info.tsx or public/images changed during the build (template reset ran). Restore with: git checkout -- lib/info.tsx public/images" >&2
    exit 1
  fi
}

launch() {
  mkdir -p "$RUN_DIR"
  if server_alive; then echo "already running: pid $(cat "$PID_FILE") on port $PORT"; return 0; fi
  if curl -s -o /dev/null "http://localhost:$PORT/"; then
    echo "FAIL: port $PORT is in use by a process this skill did not start. Set VERIFY_PORT." >&2; exit 1
  fi
  echo "node $(node -v), $PNPM $($PNPM -v)"
  $PNPM install --frozen-lockfile > "$RUN_DIR/install.log" 2>&1 || { tail -30 "$RUN_DIR/install.log"; exit 1; }
  if ! $PNPM run build > "$BUILD_LOG" 2>&1; then tail -40 "$BUILD_LOG"; content_guard; exit 1; fi
  content_guard
  if [ -n "${POSTGRES_URL:-}" ]; then node scripts/db-migrate.mjs > "$RUN_DIR/migrate.log" 2>&1 || { cat "$RUN_DIR/migrate.log"; exit 1; }; fi
  setsid $PNPM exec next start -p "$PORT" > "$LOG_FILE" 2>&1 < /dev/null &
  echo $! > "$PID_FILE"
  for _ in $(seq 1 60); do
    if [ "$(curl -s -o /dev/null -w '%{http_code}' "http://localhost:$PORT/")" = "200" ]; then
      echo "ready: http://localhost:$PORT (pid $(cat "$PID_FILE"))"; return 0
    fi
    server_alive || { echo "FAIL: server exited"; tail -30 "$LOG_FILE"; exit 1; }
    sleep 1
  done
  echo "FAIL: not ready after 60s"; tail -30 "$LOG_FILE"; exit 1
}

doctor() {
  local ok=1
  if server_alive; then echo "ok   server pid $(cat "$PID_FILE")"; else echo "FAIL server not running (run launch)"; ok=0; fi
  local code; code="$(curl -s -o "$RUN_DIR/doctor-home.html" -w '%{http_code}' "http://localhost:$PORT/" || true)"
  if [ "$code" = "200" ] && grep -q "Darius McFarland" "$RUN_DIR/doctor-home.html"; then echo "ok   GET / -> 200 with site identity"; else echo "FAIL GET / -> $code"; ok=0; fi
  echo "info commit $(git rev-parse --short HEAD)$(git diff --quiet || echo ' (dirty)')"
  echo "info node $(node -v), next $(node -p "require('./node_modules/next/package.json').version" 2>/dev/null || echo '?'), react $(node -p "require('./node_modules/react/package.json').version" 2>/dev/null || echo '?')"
  local q='count(*[_type=="post" && isArchived==false])'
  local count; count="$(curl -s --max-time 10 -G "https://$NEXT_PUBLIC_SANITY_PROJECT_ID.api.sanity.io/v2023-11-11/data/query/$NEXT_PUBLIC_SANITY_DATASET" --data-urlencode "query=$q" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{console.log(JSON.parse(s).result)}catch{console.log("")}})')"
  if [ -n "$count" ]; then echo "ok   Sanity reachable, $count published posts"; else echo "FAIL Sanity API unreachable (network allowlist?)"; ok=0; fi
  if [ -n "${POSTGRES_URL:-}" ]; then
    if node -e 'const c=new (require("pg").Client)({connectionString:process.env.POSTGRES_URL});c.connect().then(()=>c.query("select count(*) from guestbook")).then(()=>process.exit(0),()=>process.exit(1))' 2>/dev/null; then
      echo "ok   database reachable and migrated"; else echo "FAIL database unreachable or not migrated (VERIFY_DATABASE_URL)"; ok=0; fi
  else
    echo "info no VERIFY_DATABASE_URL: guestbook shows unavailable, agents journey will fail"
  fi
  # lib/setup.mjs deletes the personal content unless dotenv reads IS_TEMPLATE=false
  # from .env. launch forces it, so check what a real build would see.
  local tmpl
  tmpl=$(env -u IS_TEMPLATE node --input-type=module -e 'import d from "dotenv"; d.config({ quiet: true }); process.stdout.write(String(process.env.IS_TEMPLATE))' 2>/dev/null)
  if [ "$tmpl" = "false" ]; then echo "ok   .env keeps setup.mjs from deleting content (IS_TEMPLATE=false)"; else echo "FAIL dotenv read IS_TEMPLATE=$tmpl from .env; a real build would delete lib/info.tsx and public/images"; ok=0; fi
  [ "$ok" = 1 ]
}

stop() {
  if server_alive; then
    kill -- -"$(cat "$PID_FILE")" 2>/dev/null || kill "$(cat "$PID_FILE")"
    echo "stopped pid $(cat "$PID_FILE")"
  else
    echo "nothing to stop"
  fi
  rm -f "$PID_FILE"
}

case "${1:-}" in
  launch) launch ;;
  doctor) doctor ;;
  stop) stop ;;
  *) echo "usage: $0 launch|doctor|stop" >&2; exit 2 ;;
esac
