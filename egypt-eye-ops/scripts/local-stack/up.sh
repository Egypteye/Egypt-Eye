#!/usr/bin/env bash
# Starts an isolated, Supabase-compatible stack on this machine for browser and rules tests:
# Postgres 15 + the real Supabase auth service (GoTrue) + PostgREST + a small gateway on :54321.
# It never touches the live project. Re-running it rebuilds the local database from the migration files.
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"; SQL="$DIR/../../supabase"
PY=python3; SECRET="$($PY "$DIR/keys.py" secret)"
export PGPASSWORD=postgres
docker rm -f ee-pg ee-auth ee-rest ee-gw >/dev/null 2>&1 || true
docker run -d --name ee-pg --network host -e POSTGRES_PASSWORD=postgres mirror.gcr.io/library/postgres:15 -c port=54322 >/dev/null
for i in $(seq 1 40); do docker exec ee-pg pg_isready -p 54322 -q && break; sleep 1; done
sleep 2
PSQL="psql -h 127.0.0.1 -p 54322 -U postgres -d postgres -v ON_ERROR_STOP=1 -q"
$PSQL -f "$DIR/init.sql"
docker run -d --name ee-auth --network host \
  -e GOTRUE_API_HOST=0.0.0.0 -e PORT=9999 -e API_EXTERNAL_URL=http://127.0.0.1:54321 \
  -e GOTRUE_DB_DRIVER=postgres -e GOTRUE_DB_NAMESPACE=auth \
  -e DATABASE_URL="postgres://supabase_auth_admin:postgres@127.0.0.1:54322/postgres?search_path=auth" \
  -e GOTRUE_SITE_URL=http://localhost:3100 -e GOTRUE_JWT_SECRET="$SECRET" -e GOTRUE_JWT_EXP=3600 \
  -e GOTRUE_JWT_AUD=authenticated -e GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated -e GOTRUE_MAILER_AUTOCONFIRM=true -e GOTRUE_DISABLE_SIGNUP=false -e GOTRUE_EXTERNAL_EMAIL_ENABLED=true \
  mirror.gcr.io/supabase/gotrue:v2.174.0 >/dev/null
for i in $(seq 1 60); do $PSQL -tAc "select to_regclass('auth.users')" | grep -q users && break; sleep 1; done
for i in $(seq 1 60); do curl -sf http://127.0.0.1:9999/health >/dev/null && break; sleep 1; done
$PSQL -f "$DIR/auth_fns.sql"
for f in $(ls "$SQL"/0*.sql | sort); do echo "applying $(basename "$f")"; $PSQL -f "$f"; done
docker run -d --name ee-rest --network host \
  -e PGRST_DB_URI="postgres://authenticator:postgres@127.0.0.1:54322/postgres" -e PGRST_DB_SCHEMAS=public \
  -e PGRST_DB_ANON_ROLE=anon -e PGRST_JWT_SECRET="$SECRET" -e PGRST_SERVER_PORT=3000 \
  mirror.gcr.io/postgrest/postgrest:v12.2.12 >/dev/null
docker run -d --name ee-gw --network host -v "$DIR/nginx.conf:/etc/nginx/nginx.conf:ro" nginx:1.27-alpine >/dev/null
for i in $(seq 1 30); do curl -sf "http://127.0.0.1:54321/auth/v1/health" >/dev/null && break; sleep 1; done
echo "local stack ready: http://127.0.0.1:54321  (db on :54322)"
