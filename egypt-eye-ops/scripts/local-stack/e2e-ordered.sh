#!/usr/bin/env bash
# The full browser run in its intended order, against the LOCAL stack only.
# Suites that depend on records another suite leaves behind run together with no reset in between;
# every other suite starts from empty data. Avatar upload (home) cannot run here: no file storage.
set -uo pipefail
cd "$(dirname "$0")"
run() { ./e2e-all.sh "$@"; }
echo "== group 1: inquiries, then analytics and workload (need those inquiries)"
./reset-data.sh 2>/dev/null; NO_RESET=1 run phase1b analytics workload
echo "== group 2: day-to-day data, then search (needs it)"
./reset-data.sh 2>/dev/null; NO_RESET=1 run desk services search
echo "== group 3: everything else, each from empty data"
run assignments attendance creator culture customers followups home messages nav pdf phase1 phase3 phase4 phase5 phase6 phase7 run searchsmart theme waiting
