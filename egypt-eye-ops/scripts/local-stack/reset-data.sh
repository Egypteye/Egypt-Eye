#!/usr/bin/env bash
# LOCAL TEST STACK ONLY: empties the test data between suites (keeps the staff logins).
# Hard-wired to 127.0.0.1:54322 (the Docker database started by up.sh). It cannot reach the live project.
set -euo pipefail
export PGPASSWORD=postgres
psql -h 127.0.0.1 -p 54322 -U postgres -d postgres -v ON_ERROR_STOP=1 -q <<'SQL'
do $$ declare r record; begin
  if not exists (select 1 from auth.users where email like 'e2e-%@example.invalid') then
    raise exception 'not the local test database';
  end if;
  for r in select tablename from pg_tables where schemaname='public' and tablename like 'ee\_%' and tablename not in ('ee_staff') loop
    execute format('truncate table public.%I restart identity cascade', r.tablename);
  end loop;
  insert into public.ee_vision (id) values (1) on conflict (id) do nothing;  -- the one seeded row
end $$;
SQL
