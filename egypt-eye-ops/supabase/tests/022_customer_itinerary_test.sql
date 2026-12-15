-- Rules test for migration 022 (customer itinerary source).
-- Same method as the earlier rules tests: throwaway people and data, acts AS each
-- kind of user, ends with an intentional error so everything is rolled back.
-- The error text is the report: "CUSTOMER ITINERARY RULES TEST: N checks, 0 failed".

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
    q := replace(q, '{adm}', '00000000-0000-4000-8000-0000000000b1');
    q := replace(q, '{res}', '00000000-0000-4000-8000-0000000000b2');
    q := replace(q, '{ops}', '00000000-0000-4000-8000-0000000000b3');
    q := replace(q, '{mkt}', '00000000-0000-4000-8000-0000000000b4');
    q := replace(q, '{photo}', '00000000-0000-4000-8000-0000000000b5');
    q := replace(q, '{insp}', '00000000-0000-4000-8000-0000000000b6');
    q := replace(q, '{cust}', '00000000-0000-4000-8000-0000000000b7');
    q := replace(q, '{old}', '00000000-0000-4000-8000-0000000000b8');
    q := replace(q, '{bk2}', 'current_setting(''t022.bk2'')::uuid');
    q := replace(q, '{bk}', 'current_setting(''t022.bk'')::uuid');
    q := replace(q, '{it}', 'public.ee_customer_itinerary(current_setting(''t022.bk'')::uuid)');
    q := replace(q, '{today}', '(now() at time zone ''Africa/Cairo'')::date');
    uid := case p_who
      when 'admin' then '00000000-0000-4000-8000-0000000000b1'
      when 'res'   then '00000000-0000-4000-8000-0000000000b2'
      when 'ops'   then '00000000-0000-4000-8000-0000000000b3'
      when 'mkt'   then '00000000-0000-4000-8000-0000000000b4'
      when 'photo' then '00000000-0000-4000-8000-0000000000b5'
      when 'insp'  then '00000000-0000-4000-8000-0000000000b6'
      when 'cust'  then '00000000-0000-4000-8000-0000000000b7'
      when 'old'   then '00000000-0000-4000-8000-0000000000b8'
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
    ('00000000-0000-4000-8000-0000000000b1', 't-admin@example.invalid'),
    ('00000000-0000-4000-8000-0000000000b2', 't-res@example.invalid'),
    ('00000000-0000-4000-8000-0000000000b3', 't-ops@example.invalid'),
    ('00000000-0000-4000-8000-0000000000b4', 't-mkt@example.invalid'),
    ('00000000-0000-4000-8000-0000000000b5', 't-photo@example.invalid'),
    ('00000000-0000-4000-8000-0000000000b6', 't-insp@example.invalid'),
    ('00000000-0000-4000-8000-0000000000b7', 't-customer@example.invalid'),
    ('00000000-0000-4000-8000-0000000000b8', 't-old@example.invalid');
  insert into public.ee_staff (user_id, email, role, active) values
    ('00000000-0000-4000-8000-0000000000b1', 't-admin@example.invalid', 'admin', true),
    ('00000000-0000-4000-8000-0000000000b2', 't-res@example.invalid', 'reservations', true),
    ('00000000-0000-4000-8000-0000000000b3', 't-ops@example.invalid', 'operations', true),
    ('00000000-0000-4000-8000-0000000000b4', 't-mkt@example.invalid', 'marketing', true),
    ('00000000-0000-4000-8000-0000000000b5', 't-photo@example.invalid', 'photo_editor', true),
    ('00000000-0000-4000-8000-0000000000b6', 't-insp@example.invalid', 'inspector', true),
    ('00000000-0000-4000-8000-0000000000b8', 't-old@example.invalid', 'reservations', false);

  -- Setup (as the database owner: this is not the rule under test). One booking full of things that must
  -- never reach a customer, and one cancelled booking.
  insert into public.ee_clients (name, phone, email) values ('T022 Guest', '+20 100 555 0222', 'secret-t022@example.invalid');
  insert into public.ee_suppliers (name, kind, phone, notes) values ('T022-SECRET-SUPPLIER', 'driver', '+20 111 000 2222', 'T022-SECRET-SUPPLIERNOTE');
  rep := rep || pg_temp.t(901, 'admin', $q$select public.ee_create_booking((select id from public.ee_clients where name = 'T022 Guest'), 'confirmed', 'Tour', 2, 987654, 123456, {today} + 3, {today} + 4, 'Giza', 'https://secret-t022.example/itinerary', 'T022-SECRET-NOTES')$q$, 'MATCH:^EE-') || E'\n';
  rep := rep || pg_temp.t(902, 'admin', $q$select public.ee_create_booking((select id from public.ee_clients where name = 'T022 Guest'), 'inquiry', 'Tour', 2, 1000, 0, {today} + 8, {today} + 8, 'Giza', null, 'T022 second')$q$, 'MATCH:^EE-') || E'\n';
  perform set_config('t022.bk', (select id::text from public.ee_bookings where notes = 'T022-SECRET-NOTES'), true);
  perform set_config('t022.bk2', (select id::text from public.ee_bookings where notes = 'T022 second'), true);
  update public.ee_bookings set ops_notes = 'T022-SECRET-OPS' where id = current_setting('t022.bk')::uuid;
  update public.ee_booking_days set guide = 'T022-SECRET-GUIDE', driver = 'T022-SECRET-DRIVER', assigned_to = 'T022-SECRET-ASSIGNED', notes = 'T022-SECRET-DAYNOTE',
         itinerary = 'Visit the Pyramids and the Sphinx', pickup_time = '08:30', pickup_location = 'Hotel lobby'
   where booking_id = current_setting('t022.bk')::uuid and service_date = (select min(service_date) from public.ee_booking_days where booking_id = current_setting('t022.bk')::uuid);
  insert into public.ee_day_items (day_id, booking_id, title, start_time, location, description, instructions, pickup_time, pickup_location, status, driver_id, supplier_id)
    select d.id, d.booking_id, 'Pyramids visit', '09:00', 'Giza Plateau', 'See the Great Pyramid', 'T022-SECRET-INSTR', '08:30', 'Hotel lobby', 'planned',
           (select id from public.ee_suppliers where name = 'T022-SECRET-SUPPLIER'), (select id from public.ee_suppliers where name = 'T022-SECRET-SUPPLIER')
      from public.ee_booking_days d where d.booking_id = current_setting('t022.bk')::uuid order by d.service_date limit 1;
  insert into public.ee_day_items (day_id, booking_id, title, status)
    select d.id, d.booking_id, 'T022-CANCELLED-ITEM', 'cancelled'
      from public.ee_booking_days d where d.booking_id = current_setting('t022.bk')::uuid order by d.service_date limit 1;
  update public.ee_bookings set status = 'cancelled', cancellation_reason = 'T022 setup' where id = current_setting('t022.bk2')::uuid;

  -- who may call it
  rep := rep || pg_temp.t(1, 'admin', $q$select ({it} ->> 'ref')$q$, 'MATCH:^EE-') || E'\n';
  rep := rep || pg_temp.t(2, 'res', $q$select ({it} ->> 'ref')$q$, 'MATCH:^EE-') || E'\n';
  rep := rep || pg_temp.t(3, 'ops', $q$select ({it} ->> 'ref')$q$, 'MATCH:^EE-') || E'\n';
  rep := rep || pg_temp.t(4, 'mkt', $q$select ({it} ->> 'ref')$q$, 'ERROR:Only reservations') || E'\n';
  rep := rep || pg_temp.t(5, 'photo', $q$select ({it} ->> 'ref')$q$, 'ERROR:Only reservations') || E'\n';
  rep := rep || pg_temp.t(6, 'insp', $q$select ({it} ->> 'ref')$q$, 'ERROR:Only reservations') || E'\n';
  rep := rep || pg_temp.t(7, 'cust', $q$select ({it} ->> 'ref')$q$, 'ERROR:Only reservations') || E'\n';
  rep := rep || pg_temp.t(8, 'old', $q$select ({it} ->> 'ref')$q$, 'ERROR:Only reservations') || E'\n';
  rep := rep || pg_temp.t(9, 'anon', $q$select ({it} ->> 'ref')$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(10, 'res', $q$select (public.ee_customer_itinerary(null) ->> 'ref')$q$, 'ERROR:Choose a booking') || E'\n';
  rep := rep || pg_temp.t(11, 'res', $q$select (public.ee_customer_itinerary('00000000-0000-4000-8000-000000000000') ->> 'ref')$q$, 'ERROR:does not exist') || E'\n';
  rep := rep || pg_temp.t(12, 'res', $q$select (public.ee_customer_itinerary({bk2}) ->> 'ref')$q$, 'ERROR:cancelled') || E'\n';
  rep := rep || pg_temp.t(13, 'admin', $q$select (public.ee_customer_itinerary({bk2}) ->> 'ref')$q$, 'ERROR:cancelled') || E'\n';

  -- what comes back: exactly the whitelist
  rep := rep || pg_temp.t(14, 'res', $q$select string_agg(k, ',' order by k) from jsonb_object_keys({it}) k$q$, 'VAL:days,guest_name,guests,ref,service_type') || E'\n';
  rep := rep || pg_temp.t(15, 'res', $q$select string_agg(k, ',' order by k) from jsonb_object_keys({it} -> 'days' -> 0) k$q$, 'VAL:activities,date,pickup_place,pickup_time,place,plan') || E'\n';
  rep := rep || pg_temp.t(16, 'res', $q$select string_agg(k, ',' order by k) from jsonb_object_keys({it} -> 'days' -> 0 -> 'activities' -> 0) k$q$, 'VAL:description,pickup_place,pickup_time,place,start_time,title') || E'\n';
  rep := rep || pg_temp.t(17, 'res', $q$select {it} ->> 'guest_name'$q$, 'VAL:T022 Guest') || E'\n';
  rep := rep || pg_temp.t(18, 'ops', $q$select ({it} ->> 'guests') || '/' || ({it} ->> 'service_type')$q$, 'VAL:2/Tour') || E'\n';
  rep := rep || pg_temp.t(19, 'res', $q$select jsonb_array_length({it} -> 'days')::text$q$, 'VAL:2') || E'\n';
  rep := rep || pg_temp.t(20, 'res', $q$select {it} -> 'days' -> 0 ->> 'plan'$q$, 'VAL:Visit the Pyramids and the Sphinx') || E'\n';
  rep := rep || pg_temp.t(21, 'res', $q$select ({it} -> 'days' -> 0 ->> 'pickup_time') || ' ' || ({it} -> 'days' -> 0 ->> 'pickup_place') || ' / ' || ({it} -> 'days' -> 0 ->> 'place')$q$, 'VAL:08:30 Hotel lobby / Giza') || E'\n';
  rep := rep || pg_temp.t(22, 'res', $q$select jsonb_array_length({it} -> 'days' -> 0 -> 'activities')::text$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(23, 'res', $q$select ({it} -> 'days' -> 0 -> 'activities' -> 0 ->> 'title') || ' @ ' || ({it} -> 'days' -> 0 -> 'activities' -> 0 ->> 'start_time') || ' / ' || ({it} -> 'days' -> 0 -> 'activities' -> 0 ->> 'description')$q$, 'VAL:Pyramids visit @ 09:00 / See the Great Pyramid') || E'\n';
  rep := rep || pg_temp.t(24, 'res', $q$select jsonb_array_length({it} -> 'days' -> 1 -> 'activities')::text$q$, 'VAL:0') || E'\n';

  -- what must never come back, anywhere in the text (one check per kind of secret, for a clear failure)
  rep := rep || pg_temp.t(25, 'res', $q$select ({it}::text ~ 'T022-SECRET')::text$q$, 'VAL:false') || E'\n';
  rep := rep || pg_temp.t(26, 'res', $q$select ({it}::text ~ '987654|123456')::text$q$, 'VAL:false') || E'\n';
  rep := rep || pg_temp.t(27, 'res', $q$select ({it}::text ~* 'secret-t022|example\.invalid|555 0222|5550222')::text$q$, 'VAL:false') || E'\n';
  rep := rep || pg_temp.t(28, 'res', $q$select ({it}::text ~ '000 2222|0002222')::text$q$, 'VAL:false') || E'\n';
  rep := rep || pg_temp.t(29, 'res', $q$select ({it}::text ~ 'T022-CANCELLED')::text$q$, 'VAL:false') || E'\n';
  rep := rep || pg_temp.t(30, 'ops', $q$select ({it}::text ~* 'T022-SECRET|987654|secret-t022|T022-CANCELLED')::text$q$, 'VAL:false') || E'\n';
  rep := rep || pg_temp.t(31, 'admin', $q$select ({it}::text ~* 'T022-SECRET|987654|secret-t022|T022-CANCELLED')::text$q$, 'VAL:false') || E'\n';
  rep := rep || pg_temp.t(32, 'res', $q$select ({it}::text ~* 'deposit|balance|total|cost|profit|price|notes|driver|guide|supplier|instructions|assigned|status')::text$q$, 'VAL:false') || E'\n';

  -- the function itself
  rep := rep || pg_temp.t(33, 'admin', $q$select (prosecdef and proconfig @> array['search_path=public, pg_temp'] and provolatile = 's')::text from pg_proc where proname = 'ee_customer_itinerary'$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(34, 'admin', $q$select count(*)::text from pg_proc where proname = 'ee_customer_itinerary'$q$, 'VAL:1') || E'\n';

  reset role;
  total := array_length(string_to_array(btrim(rep, E'\n'), E'\n'), 1);
  fails := (select count(*) from regexp_matches(rep, 'FAIL', 'g'));
  raise exception E'CUSTOMER ITINERARY RULES TEST: % checks, % failed\n%', total, fails, rep;
end
$do$;
