-- Rules test for migration 017 (Customers are Admin only, in the database).
-- Same method as the earlier rules tests: throwaway people and data, acts AS each
-- kind of user, ends with an intentional error so everything is rolled back.
-- The error text is the report: "CUSTOMERS RULES TEST: N checks, 0 failed".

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
    q := replace(q, '{adm}', '00000000-0000-4000-8000-0000000000a1');
    q := replace(q, '{res}', '00000000-0000-4000-8000-0000000000a2');
    q := replace(q, '{ops}', '00000000-0000-4000-8000-0000000000a3');
    q := replace(q, '{cust}', '00000000-0000-4000-8000-0000000000a5');
    q := replace(q, '{insp}', '00000000-0000-4000-8000-0000000000a7');
    q := replace(q, '{photo}', '00000000-0000-4000-8000-0000000000a8');
    q := replace(q, '{today}', '(now() at time zone ''Africa/Cairo'')::date');
    q := replace(q, '{nobody}', '00000000-0000-4000-8000-0000000000ff');
    uid := case p_who
      when 'admin' then '00000000-0000-4000-8000-0000000000a1'
      when 'res'   then '00000000-0000-4000-8000-0000000000a2'
      when 'ops'   then '00000000-0000-4000-8000-0000000000a3'
      when 'ops2'  then '00000000-0000-4000-8000-0000000000a4'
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
  insert into auth.users (id, email) values
    ('00000000-0000-4000-8000-0000000000a1', 't-admin@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a2', 't-res@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a3', 't-ops@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a4', 't-ops2@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a5', 't-customer@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a6', 't-mkt@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a7', 't-insp@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a8', 't-photo@example.invalid');
  insert into public.ee_staff (user_id, email, role, active) values
    ('00000000-0000-4000-8000-0000000000a1', 't-admin@example.invalid', 'admin', true),
    ('00000000-0000-4000-8000-0000000000a2', 't-res@example.invalid', 'reservations', true),
    ('00000000-0000-4000-8000-0000000000a3', 't-ops@example.invalid', 'operations', true),
    ('00000000-0000-4000-8000-0000000000a4', 't-ops2@example.invalid', 'operations', true),
    ('00000000-0000-4000-8000-0000000000a6', 't-mkt@example.invalid', 'marketing', true),
    ('00000000-0000-4000-8000-0000000000a7', 't-insp@example.invalid', 'inspector', true),
    ('00000000-0000-4000-8000-0000000000a8', 't-photo@example.invalid', 'photo_editor', true);

  -- Data (made by the admin): c1 has a booking, c2 has a lead, c3 has neither.
  rep := rep || pg_temp.t(1, 'admin', $q$with i as (insert into public.ee_clients (name, phone, email, birth_date) values ('T017 Booked', '+20 100 555 0101', 't017a@example.invalid', null), ('T017 Lead', '+20 100 555 0102', 't017b@example.invalid', date '1990-05-05'), ('T017 Orphan', '+20 100 555 0199', 't017c@example.invalid', date '1985-03-03') returning 1) select count(*)::text from i$q$, 'VAL:3') || E'\n';
  rep := rep || pg_temp.t(2, 'admin', $q$select public.ee_create_booking((select id from public.ee_clients where name = 'T017 Booked'), 'inquiry', 'Test', 2, 0, 0, {today} + 5, {today} + 5, 'Giza', null, null)$q$, 'MATCH:^EE-') || E'\n';
  -- Leads are created by the intake function in the app; here the owner of the test inserts one directly.
  insert into public.ee_leads (name, client_id) values ('T017 Lead', (select id from public.ee_clients where name = 'T017 Lead'));

  -- Who can read which customer rows
  rep := rep || pg_temp.t(10, 'admin', $q$select count(*)::text from public.ee_clients where name like 'T017%'$q$, 'VAL:3') || E'\n';
  rep := rep || pg_temp.t(11, 'res', $q$select count(*)::text from public.ee_clients where name like 'T017%'$q$, 'VAL:2') || E'\n';
  rep := rep || pg_temp.t(12, 'res', $q$select count(*)::text from public.ee_clients where name = 'T017 Orphan'$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(13, 'ops', $q$select string_agg(name, ',' order by name) from public.ee_clients where name like 'T017%'$q$, 'VAL:T017 Booked') || E'\n';
  rep := rep || pg_temp.t(14, 'insp', $q$select count(*)::text from public.ee_clients where name like 'T017%'$q$, 'VAL:2') || E'\n';
  rep := rep || pg_temp.t(15, 'mkt', $q$select count(*)::text from public.ee_clients$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(16, 'photo', $q$select count(*)::text from public.ee_clients$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(17, 'anon', $q$select count(*)::text from public.ee_clients$q$, 'ERROR') || E'\n';

  -- The list view and trip summary (not row-policy protected) are locked too
  rep := rep || pg_temp.t(20, 'admin', $q$select count(*)::text from public.ee_customers_v where name like 'T017%'$q$, 'VAL:3') || E'\n';
  rep := rep || pg_temp.t(21, 'res', $q$select count(*)::text from public.ee_customers_v$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(22, 'ops', $q$select count(*)::text from public.ee_customers_v$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(23, 'mkt', $q$select count(*)::text from public.ee_customers_v$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(24, 'insp', $q$select count(*)::text from public.ee_customers_v$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(25, 'admin', $q$select count(*)::text from public.ee_customer_bookings((select id from public.ee_clients where name = 'T017 Booked'))$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(26, 'res', $q$select count(*)::text from public.ee_customer_bookings((select id from public.ee_clients where name = 'T017 Booked'))$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(27, 'mkt', $q$select count(*)::text from public.ee_customer_bookings((select id from public.ee_clients where name = 'T017 Booked'))$q$, 'VAL:0') || E'\n';

  -- Writes
  rep := rep || pg_temp.t(30, 'res', $q$with i as (insert into public.ee_clients (name) values ('T017 Sneaky') returning 1) select count(*)::text from i$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(31, 'res', $q$with u as (update public.ee_clients set phone = '+20 100 000 0000' where name = 'T017 Booked' returning 1) select count(*)::text from u$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(32, 'ops', $q$with u as (update public.ee_clients set phone = '+20 100 000 0000' where name = 'T017 Booked' returning 1) select count(*)::text from u$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(33, 'mkt', $q$with u as (update public.ee_clients set phone = '+20 100 000 0000' where name = 'T017 Booked' returning 1) select count(*)::text from u$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(34, 'insp', $q$with u as (update public.ee_clients set phone = '+20 100 000 0000' where name = 'T017 Booked' returning 1) select count(*)::text from u$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(35, 'admin', $q$with u as (update public.ee_clients set country = 'Testland' where name = 'T017 Booked' returning 1) select count(*)::text from u$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(36, 'res', $q$with d as (delete from public.ee_clients where name like 'T017%' returning 1) select count(*)::text from d$q$, 'ERROR') || E'\n';

  -- Notes and history
  rep := rep || pg_temp.t(40, 'admin', $q$with i as (insert into public.ee_customer_notes (customer_id, category, body) values ((select id from public.ee_clients where name = 'T017 Booked'), 'general', 'admin note') returning 1) select count(*)::text from i$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(41, 'res', $q$with i as (insert into public.ee_customer_notes (customer_id, category, body) values ((select id from public.ee_clients where name = 'T017 Booked'), 'general', 'res note') returning 1) select count(*)::text from i$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(42, 'mkt', $q$with i as (insert into public.ee_customer_notes (customer_id, category, body) values ((select id from public.ee_clients where name = 'T017 Booked'), 'general', 'mkt note') returning 1) select count(*)::text from i$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(43, 'admin', $q$select count(*)::text from public.ee_customer_notes$q$, 'GE:1') || E'\n';
  rep := rep || pg_temp.t(44, 'res', $q$select count(*)::text from public.ee_customer_notes$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(45, 'ops', $q$select count(*)::text from public.ee_customer_notes$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(46, 'admin', $q$select count(*)::text from public.ee_customer_changes$q$, 'GE:1') || E'\n';
  rep := rep || pg_temp.t(47, 'res', $q$select count(*)::text from public.ee_customer_changes$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(48, 'mkt', $q$select count(*)::text from public.ee_customer_changes$q$, 'VAL:0') || E'\n';

  -- Duplicate detection still sees every customer for the people who enter them
  rep := rep || pg_temp.t(50, 'res', $q$select count(*)::text from public.ee_find_customer_matches('+20 100 555 0199', null, null, null, null)$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(51, 'admin', $q$select count(*)::text from public.ee_find_customer_matches('+20 100 555 0199', null, null, null, null)$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(52, 'ops', $q$select count(*)::text from public.ee_find_customer_matches('+20 100 555 0199', null, null, null, null)$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(53, 'mkt', $q$select count(*)::text from public.ee_find_customer_matches('+20 100 555 0199', null, null, null, null)$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(54, 'insp', $q$select count(*)::text from public.ee_find_customer_matches('+20 100 555 0199', null, null, null, null)$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(55, 'res', $q$select count(*)::text from public.ee_find_customer_matches(null, null, null, null, null)$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(56, 'anon', $q$select count(*)::text from public.ee_find_customer_matches('+20 100 555 0199', null, null, null, null)$q$, 'ERROR') || E'\n';

  -- Birthdays: a name and a date only, for the roles that see the calendar birthday layer
  rep := rep || pg_temp.t(60, 'admin', $q$select count(*)::text from public.ee_birthdays() where name like 'T017%'$q$, 'VAL:2') || E'\n';
  rep := rep || pg_temp.t(61, 'mkt', $q$select count(*)::text from public.ee_birthdays() where name like 'T017%'$q$, 'VAL:2') || E'\n';
  rep := rep || pg_temp.t(62, 'res', $q$select count(*)::text from public.ee_birthdays() where name like 'T017%'$q$, 'VAL:2') || E'\n';
  rep := rep || pg_temp.t(63, 'insp', $q$select count(*)::text from public.ee_birthdays() where name like 'T017%'$q$, 'VAL:2') || E'\n';
  rep := rep || pg_temp.t(64, 'ops', $q$select count(*)::text from public.ee_birthdays()$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(65, 'photo', $q$select count(*)::text from public.ee_birthdays()$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(66, 'anon', $q$select count(*)::text from public.ee_birthdays()$q$, 'ERROR') || E'\n';

  -- Merging is Admin only
  rep := rep || pg_temp.t(70, 'res', $q$select public.ee_merge_customers((select id from public.ee_clients where name = 'T017 Booked'), (select id from public.ee_clients where name = 'T017 Lead'))$q$, 'ERROR:Only an admin') || E'\n';
  rep := rep || pg_temp.t(71, 'mkt', $q$select public.ee_merge_customers((select id from public.ee_clients where name = 'T017 Booked'), (select id from public.ee_clients where name = 'T017 Lead'))$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(72, 'admin', $q$with m as (select public.ee_merge_customers((select id from public.ee_clients where name = 'T017 Orphan'), (select id from public.ee_clients where name = 'T017 Lead'))) select 'merged' from m$q$, 'VAL:merged') || E'\n';

  -- What a lead or booking still shows its own people: the linked customer is readable
  rep := rep || pg_temp.t(80, 'res', $q$select count(*)::text from public.ee_bookings b join public.ee_clients c on c.id = b.client_id where c.name = 'T017 Booked'$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(81, 'ops', $q$select count(*)::text from public.ee_bookings b join public.ee_clients c on c.id = b.client_id where c.name = 'T017 Booked'$q$, 'VAL:1') || E'\n';

  reset role;
  total := array_length(string_to_array(btrim(rep, E'\n'), E'\n'), 1);
  fails := (select count(*) from regexp_matches(rep, 'FAIL', 'g'));
  raise exception E'CUSTOMERS RULES TEST: % checks, % failed\n%', total, fails, rep;
end
$do$;
