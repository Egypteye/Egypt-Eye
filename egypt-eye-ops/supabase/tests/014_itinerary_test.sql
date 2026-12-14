-- Rules test for migration 014 (itinerary activities and the supplier directory).
-- Same method as the earlier rules tests: throwaway people and data, acts AS each
-- kind of user, ends with an intentional error so everything is rolled back.
-- The error text is the report: "ITINERARY RULES TEST: N checks, 0 failed".

do $do$
declare
  rep text := '';
  fails int;
  total int;
begin
  create function pg_temp.t(p_n int, p_who text, p_sql text, p_exp text)
  returns text language plpgsql as $f$
  declare v text; uid text; q text := p_sql;
  begin
    q := replace(q, '{cl}', 'current_setting(''t.cl'')::uuid');
    q := replace(q, '{ld}', 'current_setting(''t.ld'')::uuid');
    q := replace(q, '{bk}', 'current_setting(''t.bk'')::uuid');
    q := replace(q, '{d1}', 'current_setting(''t.d1'')::uuid');
    q := replace(q, '{d2}', 'current_setting(''t.d2'')::uuid');
    q := replace(q, '{g}', 'current_setting(''t.g'')::uuid');
    q := replace(q, '{dv}', 'current_setting(''t.dv'')::uuid');
    q := replace(q, '{v}', 'current_setting(''t.v'')::uuid');
    q := replace(q, '{it}', 'current_setting(''t.it'')::uuid');
    uid := case p_who
      when 'admin' then '00000000-0000-4000-8000-0000000000a1'
      when 'res'   then '00000000-0000-4000-8000-0000000000a2'
      when 'ops'   then '00000000-0000-4000-8000-0000000000a3'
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
      execute q into v;
      reset role;
      if p_exp = 'ERROR' or p_exp like 'ERROR:%' then
        return format('FAIL #%s expected an error, got %s', p_n, coalesce(v, 'NULL'));
      elsif p_exp like 'VAL:%' then
        if v is not distinct from substr(p_exp, 5) then return format('ok   #%s', p_n); end if;
        return format('FAIL #%s expected %L, got %L', p_n, substr(p_exp, 5), v);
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
    ('00000000-0000-4000-8000-0000000000a1', 'i-admin@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a2', 'i-res@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a3', 'i-ops@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a5', 'i-customer@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a6', 'i-mkt@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a7', 'i-insp@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a8', 'i-photo@example.invalid');
  insert into public.ee_staff (user_id, email, name, role, active) values
    ('00000000-0000-4000-8000-0000000000a1', 'i-admin@example.invalid', 'Ada Admin', 'admin', true),
    ('00000000-0000-4000-8000-0000000000a2', 'i-res@example.invalid', 'Rita Res', 'reservations', true),
    ('00000000-0000-4000-8000-0000000000a3', 'i-ops@example.invalid', 'Omar Ops', 'operations', true),
    ('00000000-0000-4000-8000-0000000000a6', 'i-mkt@example.invalid', 'Mona Mkt', 'marketing', true),
    ('00000000-0000-4000-8000-0000000000a7', 'i-insp@example.invalid', 'Ines Insp', 'inspector', true),
    ('00000000-0000-4000-8000-0000000000a8', 'i-photo@example.invalid', 'Pia Photo', 'photo_editor', true);


  -- Setup: Rita makes a two-day booking (2999-03-01 and 2999-03-02).
  rep := rep || pg_temp.t(1, 'res', $q$select (public.ee_intake('{"name":"Itin One","email":"itin-one@example.invalid","platform":"WhatsApp","pax":2,"booking":{"service_type":"Photoshoot","total_cents":50000,"deposit_cents":0,"start":"2999-03-01","end":"2999-03-02"}}'::jsonb)) ->> 'booking_ref' is not null$q$, 'VAL:true') || E'\n';
  reset role;
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('t.bk', (select b.id::text from public.ee_bookings b join public.ee_clients c on c.id = b.client_id where c.name = 'Itin One'), true);
  perform set_config('t.d1', (select id::text from public.ee_booking_days where booking_id = current_setting('t.bk')::uuid order by service_date limit 1), true);
  perform set_config('t.d2', (select id::text from public.ee_booking_days where booking_id = current_setting('t.bk')::uuid order by service_date desc limit 1), true);
  rep := rep || pg_temp.t(2, 'admin', $q$select count(*)::text from public.ee_booking_days where booking_id = {bk}$q$, 'VAL:2') || E'\n';

  -- Suppliers: Operations and Admin write; Reservations and the Inspector only read; others see nothing.
  rep := rep || pg_temp.t(10, 'ops', $q$with i as (insert into public.ee_suppliers (name, kind, phone, created_by) values ('Guide Gamal', 'guide', '+20 100 000 0001', '00000000-0000-4000-8000-0000000000a1') returning id, (created_by = '00000000-0000-4000-8000-0000000000a3')::text as s) select s from i$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(11, 'admin', $q$insert into public.ee_suppliers (name, kind) values ('Driver Dina', 'driver') returning 'ok'$q$, 'VAL:ok') || E'\n';
  rep := rep || pg_temp.t(12, 'ops', $q$insert into public.ee_suppliers (name, kind) values ('Van One', 'vehicle') returning 'ok'$q$, 'VAL:ok') || E'\n';
  rep := rep || pg_temp.t(13, 'ops', $q$insert into public.ee_suppliers (name, kind) values ('Camel Co', 'operator') returning 'ok'$q$, 'VAL:ok') || E'\n';
  rep := rep || pg_temp.t(14, 'res', $q$insert into public.ee_suppliers (name, kind) values ('Nope', 'guide') returning 'ok'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(15, 'mkt', $q$insert into public.ee_suppliers (name, kind) values ('Nope', 'guide') returning 'ok'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(16, 'insp', $q$insert into public.ee_suppliers (name, kind) values ('Nope', 'guide') returning 'ok'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(17, 'photo', $q$insert into public.ee_suppliers (name, kind) values ('Nope', 'guide') returning 'ok'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(18, 'anon', $q$select count(*)::text from public.ee_suppliers$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(19, 'ops', $q$insert into public.ee_suppliers (name, kind) values ('  guide gamal ', 'guide') returning 'ok'$q$, 'ERROR:duplicate') || E'\n';
  rep := rep || pg_temp.t(20, 'ops', $q$insert into public.ee_suppliers (name, kind) values ('Guide Gamal', 'driver') returning 'ok'$q$, 'VAL:ok') || E'\n';
  rep := rep || pg_temp.t(21, 'ops', $q$insert into public.ee_suppliers (name, kind) values ('   ', 'guide') returning 'ok'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(22, 'ops', $q$insert into public.ee_suppliers (name, kind) values ('Bad Kind', 'spy') returning 'ok'$q$, 'ERROR') || E'\n';
  perform set_config('t.g', (select id::text from public.ee_suppliers where name = 'Guide Gamal' and kind = 'guide'), true);
  perform set_config('t.dv', (select id::text from public.ee_suppliers where name = 'Driver Dina'), true);
  perform set_config('t.v', (select id::text from public.ee_suppliers where name = 'Van One'), true);
  rep := rep || pg_temp.t(23, 'res', $q$select count(*)::text from public.ee_suppliers$q$, 'VAL:5') || E'\n';
  rep := rep || pg_temp.t(24, 'insp', $q$select count(*)::text from public.ee_suppliers$q$, 'VAL:5') || E'\n';
  rep := rep || pg_temp.t(25, 'ops', $q$select count(*)::text from public.ee_suppliers$q$, 'VAL:5') || E'\n';
  rep := rep || pg_temp.t(26, 'mkt', $q$select count(*)::text from public.ee_suppliers$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(27, 'photo', $q$select count(*)::text from public.ee_suppliers$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(28, 'res', $q$with u as (update public.ee_suppliers set phone = '1' where id = {g} returning 1) select count(*)::text from u$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(29, 'insp', $q$with u as (update public.ee_suppliers set phone = '1' where id = {g} returning 1) select count(*)::text from u$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(30, 'ops', $q$with u as (update public.ee_suppliers set phone = '+20 100 000 0002', created_by = '00000000-0000-4000-8000-0000000000a1' where id = {g} returning (created_by = '00000000-0000-4000-8000-0000000000a3')::text as s) select s from u$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(31, 'admin', $q$with d as (delete from public.ee_suppliers where id = {g} returning 1) select count(*)::text from d$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(32, 'ops', $q$with d as (delete from public.ee_suppliers where id = {g} returning 1) select count(*)::text from d$q$, 'ERROR') || E'\n';

  -- Activities: Admin, Reservations and Operations work them; the Inspector reads; others see nothing.
  rep := rep || pg_temp.t(40, 'ops', $q$with i as (insert into public.ee_day_items (day_id, title, start_time, guide_id, driver_id, vehicle_id) values ({d1}, 'Pyramids at sunrise', '06:00', {g}, {dv}, {v}) returning (booking_id = {bk})::text as s) select s from i$q$, 'VAL:true') || E'\n';
  perform set_config('t.it', (select id::text from public.ee_day_items where title = 'Pyramids at sunrise'), true);
  rep := rep || pg_temp.t(41, 'res', $q$insert into public.ee_day_items (day_id, title) values ({d1}, 'Hotel pickup') returning 'ok'$q$, 'VAL:ok') || E'\n';
  rep := rep || pg_temp.t(42, 'admin', $q$insert into public.ee_day_items (day_id, title) values ({d2}, 'Dinner cruise') returning 'ok'$q$, 'VAL:ok') || E'\n';
  rep := rep || pg_temp.t(43, 'insp', $q$insert into public.ee_day_items (day_id, title) values ({d1}, 'No') returning 'ok'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(44, 'mkt', $q$insert into public.ee_day_items (day_id, title) values ({d1}, 'No') returning 'ok'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(45, 'photo', $q$insert into public.ee_day_items (day_id, title) values ({d1}, 'No') returning 'ok'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(46, 'anon', $q$select count(*)::text from public.ee_day_items$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(47, 'insp', $q$select count(*)::text from public.ee_day_items$q$, 'VAL:3') || E'\n';
  rep := rep || pg_temp.t(48, 'res', $q$select count(*)::text from public.ee_day_items$q$, 'VAL:3') || E'\n';
  rep := rep || pg_temp.t(49, 'ops', $q$select count(*)::text from public.ee_day_items$q$, 'VAL:3') || E'\n';
  rep := rep || pg_temp.t(50, 'mkt', $q$select count(*)::text from public.ee_day_items$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(51, 'photo', $q$select count(*)::text from public.ee_day_items$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(52, 'insp', $q$with u as (update public.ee_day_items set title = 'Hacked' returning 1) select count(*)::text from u$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(53, 'insp', $q$with d as (delete from public.ee_day_items returning 1) select count(*)::text from d$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(54, 'mkt', $q$with u as (update public.ee_day_items set title = 'Hacked' returning 1) select count(*)::text from u$q$, 'VAL:0') || E'\n';

  -- Data rules the screen cannot be trusted with.
  rep := rep || pg_temp.t(60, 'ops', $q$insert into public.ee_day_items (day_id, title, guide_id) values ({d1}, 'Wrong', {dv}) returning 'ok'$q$, 'ERROR:listed as a guide') || E'\n';
  rep := rep || pg_temp.t(61, 'ops', $q$insert into public.ee_day_items (day_id, title, driver_id) values ({d1}, 'Wrong', {g}) returning 'ok'$q$, 'ERROR:listed as a driver') || E'\n';
  rep := rep || pg_temp.t(62, 'ops', $q$insert into public.ee_day_items (day_id, title, vehicle_id) values ({d1}, 'Wrong', {dv}) returning 'ok'$q$, 'ERROR:listed as a vehicle') || E'\n';
  rep := rep || pg_temp.t(63, 'ops', $q$insert into public.ee_day_items (day_id, title) values ({d1}, '   ') returning 'ok'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(64, 'ops', $q$insert into public.ee_day_items (day_id, title, status) values ({d1}, 'x', 'maybe') returning 'ok'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(65, 'ops', $q$insert into public.ee_day_items (day_id, title) values ('00000000-0000-4000-8000-00000000ffff', 'x') returning 'ok'$q$, 'ERROR:does not exist') || E'\n';
  -- the booking always comes from the day, even if the caller names another
  rep := rep || pg_temp.t(66, 'ops', $q$with i as (insert into public.ee_day_items (day_id, booking_id, title) values ({d2}, '00000000-0000-4000-8000-00000000ffff', 'Booking from day') returning (booking_id = {bk})::text as s) select s from i$q$, 'VAL:true') || E'\n';
  -- day and creator cannot be moved or rewritten
  rep := rep || pg_temp.t(67, 'admin', $q$with u as (update public.ee_day_items set day_id = {d2}, created_by = '00000000-0000-4000-8000-0000000000a1', created_at = '2000-01-01' where id = {it} returning (day_id = {d1})::text || '|' || (created_by = '00000000-0000-4000-8000-0000000000a3')::text || '|' || (created_at > '2020-01-01')::text as s) select s from u$q$, 'VAL:true|true|true') || E'\n';
  -- a supplier can be archived; an archived one cannot be newly picked, but stays where it already is
  rep := rep || pg_temp.t(68, 'ops', $q$with u as (update public.ee_suppliers set active = false where id = {g} returning 1) select count(*)::text from u$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(69, 'ops', $q$insert into public.ee_day_items (day_id, title, guide_id) values ({d1}, 'Archived guide', {g}) returning 'ok'$q$, 'ERROR:archived') || E'\n';
  rep := rep || pg_temp.t(70, 'ops', $q$with u as (update public.ee_day_items set title = 'Pyramids at dawn' where id = {it} returning (guide_id = {g})::text as s) select s from u$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(71, 'ops', $q$with u as (update public.ee_suppliers set active = true where id = {g} returning 1) select count(*)::text from u$q$, 'VAL:1') || E'\n';

  -- The older free-text fields on the day still work exactly as before.
  rep := rep || pg_temp.t(75, 'ops', $q$with u as (update public.ee_booking_days set guide = 'Free text guide', driver = 'Free text driver' where id = {d1} returning guide as s) select s from u$q$, 'VAL:Free text guide') || E'\n';

  -- History: who, what, old value, new value, when. Suppliers shown by name.
  rep := rep || pg_temp.t(80, 'ops', $q$with u as (update public.ee_day_items set status = 'ready' where id = {it} returning 1) select count(*)::text from u$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(81, 'insp', $q$select count(*)::text from public.ee_changes where entity = 'activity' and booking_id = {bk} and kind = 'created' and by_name = 'Omar Ops' and new_value = 'Pyramids at sunrise'$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(82, 'insp', $q$select old_value || '>' || new_value || '|' || by_name || '|' || kind from public.ee_changes where entity = 'activity' and field = 'status' and booking_id = {bk}$q$, 'VAL:planned>ready|Omar Ops|status') || E'\n';
  rep := rep || pg_temp.t(83, 'insp', $q$select old_value || '>' || new_value from public.ee_changes where entity = 'activity' and field = 'title' and kind = 'changed' and booking_id = {bk}$q$, 'VAL:Pyramids at sunrise>Pyramids at dawn') || E'\n';
  rep := rep || pg_temp.t(84, 'ops', $q$with u as (update public.ee_day_items set guide_id = null where id = {it} returning 1) select count(*)::text from u$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(85, 'insp', $q$select old_value || '>' || coalesce(new_value, 'none') from public.ee_changes where entity = 'activity' and field = 'guide_id' and booking_id = {bk}$q$, 'VAL:Guide Gamal>none') || E'\n';
  rep := rep || pg_temp.t(86, 'ops', $q$select count(*)::text from public.ee_changes where entity = 'activity' and booking_id = {bk}$q$, 'VAL:7') || E'\n';
  rep := rep || pg_temp.t(87, 'mkt', $q$select count(*)::text from public.ee_changes where entity = 'activity'$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(88, 'photo', $q$select count(*)::text from public.ee_changes where entity = 'activity'$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(89, 'ops', $q$select (count(*) > 0)::text from public.ee_recent_changes where entity = 'activity'$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(90, 'mkt', $q$select count(*)::text from public.ee_recent_changes$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(91, 'admin', $q$with u as (update public.ee_changes set by_name = 'Someone Else' returning 1) select count(*)::text from u$q$, 'ERROR') || E'\n';
  -- removing an activity is allowed to the three working roles and is remembered
  rep := rep || pg_temp.t(92, 'res', $q$with d as (delete from public.ee_day_items where title = 'Hotel pickup' returning 1) select count(*)::text from d$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(93, 'insp', $q$select count(*)::text from public.ee_changes where entity = 'activity' and kind = 'removed' and old_value = 'Hotel pickup' and by_name = 'Rita Res'$q$, 'VAL:1') || E'\n';
  -- removing a day takes its activities with it; the booking and the other day stay
  rep := rep || pg_temp.t(94, 'admin', $q$with d as (delete from public.ee_booking_days where id = {d2} returning 1) select count(*)::text from d$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(95, 'insp', $q$select (select count(*) from public.ee_day_items where day_id = {d2})::text || '|' || (select count(*) from public.ee_day_items where day_id = {d1})::text$q$, 'VAL:0|1') || E'\n';

  reset role;
  total := array_length(string_to_array(btrim(rep, E'\n'), E'\n'), 1);
  fails := (select count(*) from regexp_matches(rep, 'FAIL', 'g'));
  raise exception E'ITINERARY RULES TEST: % checks, % failed\n%', total, fails, rep;
end
$do$;
