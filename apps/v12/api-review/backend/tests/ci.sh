#!/usr/bin/env bash
# Run inside pg_virtualenv. Never reuse an existing database.
set -euo pipefail
createdb plyt_ci
export PGDATABASE=plyt_ci
psql -X -v ON_ERROR_STOP=1 \
  -f database/migrations/001_up.sql \
  -f database/tests/001.sql \
  -f database/migrations/001_down.sql \
  -f database/migrations/001_up.sql
./build/pg-check

qa=$(mktemp -d)
PORT=18081 PLYT_HOST=127.0.0.1 ./build/plyt-server "$qa" >"$qa/server.log" 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true' EXIT
base=http://127.0.0.1:18081
curl -fsS --retry 5 --retry-connrefused --retry-delay 1 --max-time 10 \
  "$base/api/health/postgres" -o "$qa/health.json"
kill -0 "$pid"
python3 - "$qa/health.json" <<'PY'
import json, sys
with open(sys.argv[1]) as f:
    result = json.load(f)
assert result["ok"] and result["data"]["service"] == "postgresql", result
PY
pwsh -NoProfile -File backend/tests/integration-test.ps1 -BaseUrl "$base" -DataRoot "$qa"
