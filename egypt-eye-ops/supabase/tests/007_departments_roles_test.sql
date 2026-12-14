-- Rules test for migration 007 (departments, Inspector, Photo Editor).
--
-- Same method as the earlier rules tests: creates throwaway people and data,
-- acts AS each kind of user, and finishes with an intentional error so EVERYTHING
-- it created is rolled back. The error text is the report:
--   "DEPARTMENTS/ROLES RULES TEST: N checks, 0 failed".
-- Run after 001-007 are applied. It never keeps anything.

do $do$
declare
  rep text := '';
  fails int;
  total int;
begin
  create function pg_temp.t(p_n int, p_who text, p_sql text, p_exp text)
  returns text language plpgsql as $f$
  declare
    v text;
    uid text;
    q text := p_sql;
  begin
    q := replace(q, '{c1}', '00000000-0000-4000-8000-0000000000c1');
    q := replace(q, '{c2}', '00000000-0000-4000-8000-0000000000c2');
    q := replace(q, '{c3}', '00000000-0000-4000-8000-0000000000c3');
    q := replace(q, '{b1}', '00000000-0000-4000-8000-0000000000b1');
    q := replace(q, '{b3}', '00000000-0000-4000-8000-0000000000b3');
    q := replace(q, '{l1}', '00000000-0000-4000-8000-0000000000e1');
    q := replace(q, '{l2}', '00000000-0000-4000-8000-0000000000e2');
    q := replace(q, '{l3}', '00000000-0000-4000-8000-0000000000e3');
    q := replace(q, '{l4}', '00000000-0000-4000-8000-0000000000e4');
    q := replace(q, '{a6}', '00000000-0000-4000-8000-0000000000a6');
    q := replace(q, '{a7}', '00000000-0000-4000-8000-0000000000a7');
    q := replace(q, '{nobody}', '00000000-0000-4000-8000-0000000000ff');
    uid := case p_who
      when 'admin' then '00000000-0000-4000-8000-0000000000a1'
      when 'res'   then '00000000-0000-4000-8000-0000000000a2'
      when 'ops'   then '00000000-0000-4000-8000-0000000000a3'
      when 'inact' then '00000000-0000-4000-8000-0000000000a4'
      when 'cust'  then '00000000-0000-4000-8000-0000000000a5'
      when 'mkt'   then '00000000-0000-4000-8000-0000000000a6'
      when 'insp'  then '00000000-0000-4000-8000-0000000000a7'
      when 'photo' then '00000000-0000-4000-8000-0000000000a8'
      else null end;
    reset role;
    if p_who = 'anon' then
      perform set_config('request.jwt.claims', '{"role":"anon"}', true);
      perform set_config('request.jwt.claim.sub', '', true);
      set local role anon;
    else
      perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
      perform set_config('request.jwt.claim.sub', uid, true);
      set local role authenticated;
    end if;
    begin
      if lower(btrim(q)) like 'truncate%' then
        execute q; v := 'done';
      else
        execute q into v;
      end if;
      reset role;
      if p_exp = 'ERROR' or p_exp like 'ERROR:%' then
        return format('FAIL #%s expected an error, got %s', p_n, coalesce(v, 'NULL'));
      elsif p_exp like 'VAL:%' then
        if v is not distinct from substr(p_exp, 5) then return format('ok   #%s', p_n); end if;
        return format('FAIL #%s expected %L, got %L', p_n, substr(p_exp, 5), v);
      elsif p_exp like 'NOT:%' then
        if v is distinct from substr(p_exp, 5) then return format('ok   #%s', p_n); end if;
        return format('FAIL #%s value must not be %L', p_n, substr(p_exp, 5));
      elsif p_exp like 'MATCH:%' then
        if v ~ substr(p_exp, 7) then return format('ok   #%s (%s)', p_n, v); end if;
        return format('FAIL #%s %L does not match %s', p_n, v, substr(p_exp, 7));
      elsif p_exp like 'GE:%' then
        if v::int >= substr(p_exp, 4)::int then return format('ok   #%s (%s)', p_n, v); end if;
        return format('FAIL #%s expected at least %s, got %s', p_n, substr(p_exp, 4), v);
      end if;
      return format('FAIL #%s unknown expectation %s', p_n, p_exp);
    exception when others then
      reset role;
      if p_exp = 'ERROR' or (p_exp like 'ERROR:%' and sqlerrm ilike '%' || substr(p_exp, 7) || '%') then
        return format('ok   #%s (%s)', p_n, left(sqlerrm, 70));
      end if;
      return format('FAIL #%s unexpected error: %s', p_n, sqlerrm);
    end;
  end $f$;

  -- The sweep: as the current role, try a no-op UPDATE and a DELETE on every ee_ table
  -- and add up the rows that actually changed. Created here, rolled back with the rest.
  create function public.zz_sweep(p_delete boolean) returns text language plpgsql as $s$
  declare r record; col text; n int; tot int := 0; hit text := '';
  begin
    for r in select tablename from pg_tables where schemaname = 'public' and tablename like 'ee\_%' order by 1 loop
      select column_name into col from information_schema.columns
       where table_schema = 'public' and table_name = r.tablename order by ordinal_position limit 1;
      begin
        execute format('update public.%I set %I = %I', r.tablename, col, col);
        get diagnostics n = row_count;
        if n > 0 then tot := tot + n; hit := hit || r.tablename || '(u' || n || ') '; end if;
      exception when others then null;
      end;
      if p_delete then
        begin
          execute format('delete from public.%I', r.tablename);
          get diagnostics n = row_count;
          if n > 0 then tot := tot + n; hit := hit || r.tablename || '(d' || n || ') '; end if;
        exception when others then null;
        end;
      end if;
    end loop;
    return tot::text || case when tot > 0 then ' ' || hit else '' end;
  end $s$;

  -- Throwaway people and data (created as the database owner; all rolled back).
  insert into auth.users (id, email) values
    ('00000000-0000-4000-8000-0000000000a1', 'dr-admin@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a2', 'dr-res@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a3', 'dr-ops@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a5', 'dr-customer@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a6', 'dr-mkt@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a7', 'dr-insp@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a8', 'dr-photo@example.invalid');
  insert into public.ee_staff (user_id, email, role, active) values
    ('00000000-0000-4000-8000-0000000000a1', 'dr-admin@example.invalid', 'admin', true),
    ('00000000-0000-4000-8000-0000000000a2', 'dr-res@example.invalid', 'reservations', true),
    ('00000000-0000-4000-8000-0000000000a3', 'dr-ops@example.invalid', 'operations', true),
    ('00000000-0000-4000-8000-0000000000a6', 'dr-mkt@example.invalid', 'marketing', true),
    ('00000000-0000-4000-8000-0000000000a7', 'dr-insp@example.invalid', 'inspector', true),
    ('00000000-0000-4000-8000-0000000000a8', 'dr-photo@example.invalid', 'photo_editor', true);
  insert into public.ee_clients (id, name, phone) values ('00000000-0000-4000-8000-0000000000c1', 'DR Client One', '+201000000001');
  insert into public.ee_bookings (id, client_id, status, total_cents, deposit_cents)
    values ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000c1', 'confirmed', 50000, 10000);
  insert into public.ee_booking_days (booking_id, service_date, location)
    values ('00000000-0000-4000-8000-0000000000b1', '2026-12-20', 'Giza');
  insert into public.ee_leads (id, name, platform, client_id)
    values ('00000000-0000-4000-8000-0000000000e1', 'DR Lead One', 'WhatsApp', '00000000-0000-4000-8000-0000000000c1');
  insert into public.ee_lead_followups (lead_id, kind, done_on, note)
    values ('00000000-0000-4000-8000-0000000000e1', 'followup', '2026-12-10', 'called');
  insert into public.ee_customer_notes (customer_id, category, body)
    values ('00000000-0000-4000-8000-0000000000c1', 'on_ground', 'a note');

  -- Departments --------------------------------------------------------------
  rep := rep || pg_temp.t(1, 'admin', $q$select string_agg(role || '=' || coalesce(department, 'none'), ',' order by role) from public.ee_staff where email like 'dr-%'$q$,
        'VAL:admin=none,inspector=none,marketing=marketing,operations=operations,photo_editor=none,reservations=reservations') || E'\n';
  rep := rep || pg_temp.t(2, 'admin', $q$select public.ee_set_staff_department('00000000-0000-4000-8000-0000000000a2', 'sales')::text$q$, 'VAL:') || E'\n';
  rep := rep || pg_temp.t(3, 'admin', $q$select department from public.ee_staff where user_id = '00000000-0000-4000-8000-0000000000a2'$q$, 'VAL:sales') || E'\n';
  rep := rep || pg_temp.t(4, 'admin', $q$select public.ee_set_staff_department('00000000-0000-4000-8000-0000000000a2', 'finance')::text$q$, 'ERROR:Unknown department') || E'\n';
  rep := rep || pg_temp.t(5, 'res', $q$select public.ee_set_staff_department('00000000-0000-4000-8000-0000000000a2', 'operations')::text$q$, 'ERROR:Only an admin') || E'\n';
  rep := rep || pg_temp.t(6, 'insp', $q$select public.ee_set_staff_department('00000000-0000-4000-8000-0000000000a2', 'operations')::text$q$, 'ERROR:Only an admin') || E'\n';
  rep := rep || pg_temp.t(7, 'admin', $q$select public.ee_set_staff('00000000-0000-4000-8000-0000000000a2', 'bogus', true)::text$q$, 'ERROR:Unknown role') || E'\n';
  rep := rep || pg_temp.t(8, 'admin', $q$select public.ee_set_staff('00000000-0000-4000-8000-0000000000a2', 'reservations', true)::text$q$, 'VAL:') || E'\n';

  -- Inspector: reads everything the audit needs ------------------------------
  rep := rep || pg_temp.t(10, 'insp', $q$select count(*)::text from public.ee_clients$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(11, 'insp', $q$select count(*)::text from public.ee_customers_v$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(12, 'insp', $q$select count(*)::text from public.ee_bookings$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(13, 'insp', $q$select count(*)::text from public.ee_booking_days$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(14, 'insp', $q$select count(*)::text from public.ee_leads$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(15, 'insp', $q$select count(*)::text from public.ee_lead_followups$q$, 'GE:1') || E'\n';
  rep := rep || pg_temp.t(16, 'insp', $q$select count(*)::text from public.ee_customer_notes$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(17, 'insp', $q$select count(*)::text from public.ee_staff$q$, 'GE:6') || E'\n';
  rep := rep || pg_temp.t(18, 'insp', $q$select count(*)::text from public.ee_register$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(19, 'insp', $q$select count(*)::text from public.ee_customer_bookings('{c1}')$q$, 'VAL:1') || E'\n';

  -- Inspector: can change nothing -------------------------------------------
  rep := rep || pg_temp.t(20, 'insp', $q$insert into public.ee_clients (name) values ('x') returning id::text$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(21, 'insp', $q$insert into public.ee_leads (name) values ('x') returning id::text$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(22, 'insp', $q$insert into public.ee_bookings (client_id) values ('{c1}') returning id::text$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(23, 'insp', $q$insert into public.ee_customer_notes (customer_id, category, body) values ('{c1}', 'on_ground', 'x') returning id::text$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(24, 'insp', $q$insert into public.ee_events (title, starts_on) values ('x', '2026-12-30') returning id::text$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(25, 'insp', $q$select public.ee_create_booking('{c1}', 'quoted', 'x', 1, 0, 0, '2026-12-25', null, null, null, null)$q$, 'ERROR:Only reservations') || E'\n';
  rep := rep || pg_temp.t(26, 'insp', $q$select public.ee_log_followup('{l1}', '2026-12-10', 'x', null, null)::text$q$, 'ERROR:Only reservations') || E'\n';
  rep := rep || pg_temp.t(27, 'insp', $q$select public.ee_close_lead('{l1}', 'no')::text$q$, 'ERROR:Only reservations') || E'\n';
  rep := rep || pg_temp.t(28, 'insp', $q$select public.ee_add_staff('x@example.invalid', 'x', 'admin')::text$q$, 'ERROR:Only an admin') || E'\n';
  rep := rep || pg_temp.t(29, 'insp', $q$select public.ee_set_staff('{a7}', 'admin', true)::text$q$, 'ERROR:Only an admin') || E'\n';
  rep := rep || pg_temp.t(30, 'insp', $q$select public.ee_set_my_avatar('x/y.png')::text$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(31, 'insp', $q$select public.ee_set_objective_done('{nobody}', true)::text$q$, 'ERROR:not on the team') || E'\n';
  rep := rep || pg_temp.t(32, 'insp', $q$select public.ee_mission_claim('{nobody}', 'claim')::text$q$, 'ERROR:not on the team') || E'\n';
  -- The sweep proves it for every ee_ table, including ones added later.
  rep := rep || pg_temp.t(33, 'insp', $q$select public.zz_sweep(true)$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(34, 'admin', $q$select (public.zz_sweep(false) ~ '^[1-9]')::text$q$, 'VAL:true') || E'\n';

  -- Photo Editor: nothing at all yet -----------------------------------------
  rep := rep || pg_temp.t(40, 'photo', $q$select count(*)::text from public.ee_clients$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(41, 'photo', $q$select count(*)::text from public.ee_customers_v$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(42, 'photo', $q$select count(*)::text from public.ee_bookings$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(43, 'photo', $q$select count(*)::text from public.ee_booking_days$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(44, 'photo', $q$select count(*)::text from public.ee_leads$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(45, 'photo', $q$select count(*)::text from public.ee_lead_followups$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(46, 'photo', $q$select count(*)::text from public.ee_customer_notes$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(47, 'photo', $q$select count(*)::text from public.ee_customer_changes$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(48, 'photo', $q$select count(*)::text from public.ee_register$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(49, 'photo', $q$select count(*)::text from public.ee_customer_bookings('{c1}')$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(50, 'photo', $q$select count(*)::text from public.ee_find_customer_matches('+201000000001', null, null, null, null)$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(51, 'photo', $q$select count(*)::text from public.ee_staff$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(52, 'photo', $q$insert into public.ee_clients (name) values ('x') returning id::text$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(53, 'photo', $q$insert into public.ee_customer_notes (customer_id, category, body) values ('{c1}', 'on_ground', 'x') returning id::text$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(54, 'photo', $q$select public.ee_create_booking('{c1}', 'quoted', 'x', 1, 0, 0, '2026-12-25', null, null, null, null)$q$, 'ERROR:Only reservations') || E'\n';
  rep := rep || pg_temp.t(55, 'photo', $q$select public.zz_sweep(true)$q$, 'VAL:0') || E'\n';

  -- Everyone else is exactly as before ---------------------------------------
  rep := rep || pg_temp.t(60, 'res', $q$select (select count(*) from public.ee_clients) || '/' || (select count(*) from public.ee_bookings) || '/' || (select count(*) from public.ee_leads)$q$, 'VAL:1/1/1') || E'\n';
  rep := rep || pg_temp.t(61, 'ops', $q$select (select count(*) from public.ee_clients) || '/' || (select count(*) from public.ee_bookings) || '/' || (select count(*) from public.ee_leads)$q$, 'VAL:1/1/0') || E'\n';
  rep := rep || pg_temp.t(62, 'mkt', $q$select (select count(*) from public.ee_clients) || '/' || (select count(*) from public.ee_bookings) || '/' || (select count(*) from public.ee_leads)$q$, 'VAL:1/0/0') || E'\n';
  rep := rep || pg_temp.t(63, 'mkt', $q$select count(*)::text from public.ee_customers_v$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(64, 'ops', $q$insert into public.ee_customer_notes (customer_id, category, body) values ('{c1}', 'on_ground', 'ok') returning 'in'$q$, 'VAL:in') || E'\n';
  rep := rep || pg_temp.t(65, 'mkt', $q$insert into public.ee_customer_notes (customer_id, category, body) values ('{c1}', 'marketing', 'ok') returning 'in'$q$, 'VAL:in') || E'\n';
  rep := rep || pg_temp.t(66, 'res', $q$select public.ee_create_booking('{c1}', 'quoted', 'Tour', 2, 1000, 0, '2026-12-26', null, null, null, null) is not null$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(67, 'cust', $q$select (select count(*) from public.ee_clients) || '/' || (select count(*) from public.ee_customers_v) || '/' || (select count(*) from public.ee_staff)$q$, 'VAL:0/0/0') || E'\n';
  rep := rep || pg_temp.t(68, 'anon', $q$select count(*)::text from public.ee_clients$q$, 'ERROR') || E'\n';
  -- No write policy anywhere is still open to "any staff" or names the new roles.
  rep := rep || pg_temp.t(69, 'admin', $q$select count(*)::text from pg_policies where schemaname in ('public', 'storage') and (tablename like 'ee\_%' or policyname like 'ee\_%') and cmd <> 'SELECT' and (coalesce(qual, '') || coalesce(with_check, '')) ~* 'IS NOT NULL|inspector'$q$, 'VAL:0') || E'\n';

  reset role;
  total := array_length(string_to_array(btrim(rep, E'\n'), E'\n'), 1);
  fails := (select count(*) from regexp_matches(rep, 'FAIL', 'g'));
  raise exception E'DEPARTMENTS/ROLES RULES TEST: % checks, % failed\n%', total, fails, rep;
end
$do$;
