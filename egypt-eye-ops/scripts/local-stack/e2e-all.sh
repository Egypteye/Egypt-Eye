#!/usr/bin/env bash
# Runs every e2e suite against the LOCAL stack, one at a time, resetting local data before each.
# Usage: E2E_PASSWORD=... E2E_ENV_FILE=/path/local.env scripts/local-stack/e2e-all.sh [suite ...]
set -uo pipefail
cd "$(dirname "$0")/../.."
: "${E2E_PASSWORD:?}"; : "${E2E_ENV_FILE:?}"
export BASE_URL="${BASE_URL:-http://127.0.0.1:3100}"
grep -q "127.0.0.1:54321" "$E2E_ENV_FILE" || { echo "refusing: env file is not the local stack"; exit 2; }
suites=("$@"); [ ${#suites[@]} -eq 0 ] && suites=($(ls e2e/*.mts | xargs -n1 basename | sed 's/.mts//'))
for s in "${suites[@]}"; do
  [ "${NO_RESET:-}" = "1" ] || scripts/local-stack/reset-data.sh
  out=$(timeout 280 npx tsx "e2e/$s.mts" < /dev/null 2>&1); code=$?
  line=$(echo "$out" | grep -E "[0-9]+ passed" | tail -1)
  echo "$s exit=$code ${line:-no summary}"
  echo "$out" | grep -E "^\s+FAIL" | head -8
done
