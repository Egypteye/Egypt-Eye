#!/usr/bin/env bash
# Creates one local test login per role (local stack only). Needs E2E_PASSWORD in the environment.
# Safe to re-run: existing logins are reused.
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
: "${E2E_PASSWORD:?set E2E_PASSWORD}"
SVC="$(python3 "$DIR/keys.py" service)"
export PGPASSWORD=postgres
PSQL="psql -h 127.0.0.1 -p 54322 -U postgres -d postgres -v ON_ERROR_STOP=1 -q"
mk() { # email role name dept
  curl -s -o /dev/null -X POST http://127.0.0.1:54321/auth/v1/admin/users \
    -H "apikey: $SVC" -H "Authorization: Bearer $SVC" -H 'Content-Type: application/json' \
    -d "{\"email\":\"$1\",\"password\":\"$E2E_PASSWORD\",\"email_confirm\":true}" || true
  $PSQL -c "insert into public.ee_staff (user_id, email, name, role, active)
            select id, email, '$3', '$2', true from auth.users where email='$1'
            on conflict (user_id) do update set role=excluded.role, active=true, name=excluded.name"
}
mk e2e-admin@example.invalid admin "E2E Admin"
mk e2e-res@example.invalid reservations "E2E Res"
mk e2e-res2@example.invalid reservations "E2E Res Two"
mk e2e-ops@example.invalid operations "E2E Ops"
mk e2e-mkt@example.invalid marketing "E2E Mkt"
mk e2e-photo@example.invalid photo_editor "E2E Photo"
mk e2e-insp@example.invalid inspector "E2E Insp"
$PSQL -c "create extension if not exists pgcrypto" -c "update auth.users set encrypted_password = crypt('$E2E_PASSWORD', gen_salt('bf')), role='authenticated', aud='authenticated' where email like 'e2e-%@example.invalid'"
$PSQL -c "select email, role, active from public.ee_staff order by role"
