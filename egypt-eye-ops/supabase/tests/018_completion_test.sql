-- Rules test for migration 018 (completion is recorded per service day).
-- Same method as the earlier rules tests: throwaway people and data, acts AS each
-- kind of user, ends with an intentional error so everything is rolled back.
-- The error text is the report: "COMPLETION RULES TEST: N checks, 0 failed".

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
  -- Data: A = confirmed, two past days; B = confirmed, today and two future days;
  --       C = inquiry with a past day; D = confirmed with one past day (closed the old way).
  rep := rep || pg_temp.t(1, 'admin', $q$insert into public.ee_clients (name, phone) values ('T018 Guest', '+20 100 555 0188') returning 'ok'$q$, 'VAL:ok') || E'\n';
  rep := rep || pg_temp.t(2, 'admin', $q$select public.ee_create_booking((select id from public.ee_clients where name = 'T018 Guest'), 'confirmed', 'Tour', 2, 10000, 5000, {today} - 2, {today} - 1, 'Giza', null, 'T018 A')$q$, 'MATCH:^EE-') || E'\n';
  rep := rep || pg_temp.t(3, 'admin', $q$select public.ee_create_booking((select id from public.ee_clients where name = 'T018 Guest'), 'confirmed', 'Tour', 2, 10000, 5000, {today}, {today} + 2, 'Luxor', null, 'T018 B')$q$, 'MATCH:^EE-') || E'\n';
  rep := rep || pg_temp.t(4, 'admin', $q$select public.ee_create_booking((select id from public.ee_clients where name = 'T018 Guest'), 'inquiry', 'Tour', 2, 10000, 0, {today} - 3, {today} - 3, 'Giza', null, 'T018 C')$q$, 'MATCH:^EE-') || E'\n';
  rep := rep || pg_temp.t(5, 'admin', $q$select public.ee_create_booking((select id from public.ee_clients where name = 'T018 Guest'), 'confirmed', 'Tour', 2, 10000, 5000, {today} - 5, {today} - 5, 'Giza', null, 'T018 D')$q$, 'MATCH:^EE-') || E'\n';

  -- Completing days
  rep := rep || pg_temp.t(10, 'ops', $q$select public.ee_complete_service_day((select d.id from public.ee_booking_days d join public.ee_bookings b on b.id = d.booking_id where b.notes = 'T018 A' order by d.service_date limit 1))$q$, 'VAL:day') || E'\n';
  rep := rep || pg_temp.t(11, 'ops', $q$select public.ee_complete_service_day((select d.id from public.ee_booking_days d join public.ee_bookings b on b.id = d.booking_id where b.notes = 'T018 A' order by d.service_date limit 1))$q$, 'ERROR:already') || E'\n';
  rep := rep || pg_temp.t(12, 'ops', $q$select status from public.ee_bookings where notes = 'T018 A'$q$, 'VAL:confirmed') || E'\n';
  rep := rep || pg_temp.t(13, 'ops', $q$select (d.completed_by = '{ops}' and d.completed_by_name is not null and d.completed_at is not null)::text from public.ee_booking_days d join public.ee_bookings b on b.id = d.booking_id where b.notes = 'T018 A' and d.completed_at is not null$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(14, 'res', $q$select public.ee_complete_service_day((select d.id from public.ee_booking_days d join public.ee_bookings b on b.id = d.booking_id where b.notes = 'T018 A' and d.completed_at is null))$q$, 'VAL:booking') || E'\n';
  rep := rep || pg_temp.t(15, 'ops', $q$select status from public.ee_bookings where notes = 'T018 A'$q$, 'VAL:completed') || E'\n';
  rep := rep || pg_temp.t(16, 'admin', $q$select count(*)::text from public.ee_booking_days d join public.ee_bookings b on b.id = d.booking_id where b.notes = 'T018 A' and d.completed_at is not null$q$, 'VAL:2') || E'\n';

  -- Not yet, and not by the wrong people or for the wrong booking
  rep := rep || pg_temp.t(20, 'ops', $q$select public.ee_complete_service_day((select d.id from public.ee_booking_days d join public.ee_bookings b on b.id = d.booking_id where b.notes = 'T018 B' order by d.service_date desc limit 1))$q$, 'ERROR:not happened') || E'\n';
  rep := rep || pg_temp.t(21, 'ops', $q$select public.ee_complete_service_day((select d.id from public.ee_booking_days d join public.ee_bookings b on b.id = d.booking_id where b.notes = 'T018 B' order by d.service_date limit 1))$q$, 'VAL:day') || E'\n';
  rep := rep || pg_temp.t(22, 'ops', $q$select status from public.ee_bookings where notes = 'T018 B'$q$, 'VAL:confirmed') || E'\n';
  rep := rep || pg_temp.t(23, 'ops', $q$select public.ee_complete_service_day((select d.id from public.ee_booking_days d join public.ee_bookings b on b.id = d.booking_id where b.notes = 'T018 C'))$q$, 'ERROR:confirmed booking') || E'\n';
  rep := rep || pg_temp.t(24, 'mkt', $q$select public.ee_complete_service_day((select d.id from public.ee_booking_days d))$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(25, 'insp', $q$select public.ee_complete_service_day((select d.id from public.ee_booking_days d join public.ee_bookings b on b.id = d.booking_id where b.notes = 'T018 D'))$q$, 'ERROR:Only operations') || E'\n';
  rep := rep || pg_temp.t(26, 'photo', $q$select public.ee_complete_service_day('00000000-0000-4000-8000-000000000000')$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(27, 'anon', $q$select public.ee_complete_service_day('00000000-0000-4000-8000-000000000000')$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(28, 'ops', $q$with u as (update public.ee_bookings set status = 'completed' where notes = 'T018 B' returning 1) select count(*)::text from u$q$, 'ERROR:have not happened yet') || E'\n';
  rep := rep || pg_temp.t(29, 'admin', $q$with u as (update public.ee_bookings set status = 'completed' where notes = 'T018 B' returning 1) select count(*)::text from u$q$, 'ERROR:have not happened yet') || E'\n';

  -- The completion record cannot be written, moved or deleted by hand
  rep := rep || pg_temp.t(30, 'admin', $q$with u as (update public.ee_booking_days set completed_at = now() where booking_id = (select id from public.ee_bookings where notes = 'T018 C') returning 1) select count(*)::text from u$q$, 'ERROR:Mark this day completed') || E'\n';
  rep := rep || pg_temp.t(31, 'ops', $q$with u as (update public.ee_booking_days set completed_by_name = 'Someone Else' where booking_id = (select id from public.ee_bookings where notes = 'T018 A') returning 1) select count(*)::text from u$q$, 'ERROR:Mark this day completed') || E'\n';
  rep := rep || pg_temp.t(32, 'admin', $q$with u as (update public.ee_booking_days set completed_at = null where booking_id = (select id from public.ee_bookings where notes = 'T018 A') returning 1) select count(*)::text from u$q$, 'ERROR:Mark this day completed') || E'\n';
  rep := rep || pg_temp.t(33, 'admin', $q$with i as (insert into public.ee_booking_days (booking_id, service_date, completed_at) values ((select id from public.ee_bookings where notes = 'T018 C'), {today} - 9, now()) returning 1) select count(*)::text from i$q$, 'ERROR:start out completed') || E'\n';
  rep := rep || pg_temp.t(34, 'admin', $q$with u as (update public.ee_booking_days set service_date = service_date + 30 where booking_id = (select id from public.ee_bookings where notes = 'T018 A') returning 1) select count(*)::text from u$q$, 'ERROR:cannot be moved') || E'\n';
  rep := rep || pg_temp.t(35, 'admin', $q$with d as (delete from public.ee_booking_days where booking_id = (select id from public.ee_bookings where notes = 'T018 A') returning 1) select count(*)::text from d$q$, 'ERROR:cannot be deleted') || E'\n';
  rep := rep || pg_temp.t(36, 'admin', $q$with u as (update public.ee_booking_days set guide = 'Corrected Guide' where booking_id = (select id from public.ee_bookings where notes = 'T018 A') returning 1) select count(*)::text from u$q$, 'VAL:2') || E'\n';
  rep := rep || pg_temp.t(37, 'res', $q$with u as (update public.ee_booking_days set service_date = service_date + 1 where booking_id = (select id from public.ee_bookings where notes = 'T018 C') returning 1) select count(*)::text from u$q$, 'VAL:1') || E'\n';

  -- Reopening: Admin only, with a reason, and it re-opens the booking too
  rep := rep || pg_temp.t(40, 'res', $q$select public.ee_reopen_service_day((select d.id from public.ee_booking_days d join public.ee_bookings b on b.id = d.booking_id where b.notes = 'T018 A' order by d.service_date desc limit 1), 'x')$q$, 'ERROR:Only an admin') || E'\n';
  rep := rep || pg_temp.t(41, 'admin', $q$select public.ee_reopen_service_day((select d.id from public.ee_booking_days d join public.ee_bookings b on b.id = d.booking_id where b.notes = 'T018 A' order by d.service_date desc limit 1), '  ')$q$, 'ERROR:reason') || E'\n';
  rep := rep || pg_temp.t(42, 'admin', $q$with r as (select public.ee_reopen_service_day((select d.id from public.ee_booking_days d join public.ee_bookings b on b.id = d.booking_id where b.notes = 'T018 A' order by d.service_date desc limit 1), 'Marked by mistake')) select 'reopened' from r$q$, 'VAL:reopened') || E'\n';
  rep := rep || pg_temp.t(43, 'admin', $q$select status from public.ee_bookings where notes = 'T018 A'$q$, 'VAL:confirmed') || E'\n';
  rep := rep || pg_temp.t(44, 'admin', $q$select count(*)::text from public.ee_booking_days d join public.ee_bookings b on b.id = d.booking_id where b.notes = 'T018 A' and d.completed_at is not null$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(45, 'admin', $q$select count(*)::text from public.ee_changes where field = 'completion reopened' and new_value = 'Marked by mistake'$q$, 'VAL:1') || E'\n';

  -- The old way of closing a booking still works, and stamps its days
  rep := rep || pg_temp.t(50, 'ops', $q$with u as (update public.ee_bookings set status = 'completed' where notes = 'T018 D' returning 1) select count(*)::text from u$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(51, 'admin', $q$select count(*)::text from public.ee_booking_days d join public.ee_bookings b on b.id = d.booking_id where b.notes = 'T018 D' and d.completed_at is not null$q$, 'VAL:1') || E'\n';

  -- History
  rep := rep || pg_temp.t(60, 'admin', $q$select (count(*) >= 1)::text from public.ee_changes where entity = 'day' and field = 'completed_at'$q$, 'VAL:true') || E'\n';

  -- Completed Services for people with no booking access: finished work only, first name only
  rep := rep || pg_temp.t(70, 'mkt', $q$select count(*)::text from public.ee_booking_days$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(71, 'mkt', $q$select count(*)::text from public.ee_bookings$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(72, 'mkt', $q$select (count(*) >= 2 and bool_and(first_name = 'T018'))::text from public.ee_completed_services({today} - 30, {today})$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(73, 'photo', $q$select (count(*) >= 2 and bool_and(first_name = 'T018'))::text from public.ee_completed_services({today} - 30, {today})$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(74, 'ops', $q$select (count(*) filter (where ref is not null) >= 2)::text from public.ee_completed_services({today} - 30, {today})$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(76, 'admin', $q$select count(*)::text from public.ee_completed_services() where service_date > {today}$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(77, 'anon', $q$select count(*)::text from public.ee_completed_services()$q$, 'ERROR') || E'\n';

  reset role;
  total := array_length(string_to_array(btrim(rep, E'\n'), E'\n'), 1);
  fails := (select count(*) from regexp_matches(rep, 'FAIL', 'g'));
  raise exception E'COMPLETION RULES TEST: % checks, % failed\n%', total, fails, rep;
end
$do$;
