-- Rules test for the Central Booking Register (migration 003).
--
-- Same method as 001 and 002: it creates throwaway users and data, acts AS each
-- kind of user, checks what each can and cannot do, and ends with an
-- intentional error so EVERYTHING it created is rolled back. The error message
-- is the report: "REGISTER RULES TEST: N checks, 0 failed".
--
-- Run it in the Supabase SQL editor after 001, 002 and 003 are applied. It
-- consumes one booking reference number; if no real bookings exist yet, reset:
--   select setval('public.ee_booking_ref_seq', 1, false);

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
    q := replace(q, '{b1}', '00000000-0000-4000-8000-0000000000b1');
    q := replace(q, '{b2}', '00000000-0000-4000-8000-0000000000b2');
    q := replace(q, '{b3}', '00000000-0000-4000-8000-0000000000b3');
    q := replace(q, '{b4}', '00000000-0000-4000-8000-0000000000b4');
    uid := case p_who
      when 'admin' then '00000000-0000-4000-8000-0000000000a1'
      when 'res'   then '00000000-0000-4000-8000-0000000000a2'
      when 'ops'   then '00000000-0000-4000-8000-0000000000a3'
      when 'inact' then '00000000-0000-4000-8000-0000000000a4'
      when 'cust'  then '00000000-0000-4000-8000-0000000000a5'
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
      elsif p_exp like 'MATCH:%' then
        if v ~ substr(p_exp, 7) then return format('ok   #%s (%s)', p_n, v); end if;
        return format('FAIL #%s %L does not match %s', p_n, v, substr(p_exp, 7));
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

  -- Throwaway people and data (created as the database owner).
  insert into auth.users (id, email) values
    ('00000000-0000-4000-8000-0000000000a1', 'rg-admin@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a2', 'rg-res@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a3', 'rg-ops@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a4', 'rg-inactive@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a5', 'rg-customer@example.invalid');
  insert into public.ee_staff (user_id, email, role, active) values
    ('00000000-0000-4000-8000-0000000000a1', 'rg-admin@example.invalid', 'admin', true),
    ('00000000-0000-4000-8000-0000000000a2', 'rg-res@example.invalid', 'reservations', true),
    ('00000000-0000-4000-8000-0000000000a3', 'rg-ops@example.invalid', 'operations', true),
    ('00000000-0000-4000-8000-0000000000a4', 'rg-inactive@example.invalid', 'reservations', false);
  insert into public.ee_clients (id, name, source) values
    ('00000000-0000-4000-8000-0000000000c1', 'Register Client One', 'Instagram'),
    ('00000000-0000-4000-8000-0000000000c2', 'Register Client Two', null);
  insert into public.ee_bookings (id, ref, client_id, status, service_type, guests, total_cents, source, cancellation_reason) values
    ('00000000-0000-4000-8000-0000000000b1', 'EE-R-1', '00000000-0000-4000-8000-0000000000c1', 'confirmed', 'Photoshoot', 2, 10000, null, null),
    ('00000000-0000-4000-8000-0000000000b2', 'EE-R-2', '00000000-0000-4000-8000-0000000000c2', 'quoted', 'Tour', 1, 5000, 'TripAdvisor', null),
    ('00000000-0000-4000-8000-0000000000b3', 'EE-R-3', '00000000-0000-4000-8000-0000000000c2', 'cancelled', 'Tour', 1, 0, null, 'test'),
    ('00000000-0000-4000-8000-0000000000b4', 'EE-R-4', '00000000-0000-4000-8000-0000000000c1', 'quoted', null, 1, 0, null, null);
  -- b1 has three days (two people assigned, one blank); b2 and b3 one day; b4 none.
  insert into public.ee_booking_days (booking_id, service_date, assigned_to) values
    ('00000000-0000-4000-8000-0000000000b1', '2026-12-03', 'Angelina'),
    ('00000000-0000-4000-8000-0000000000b1', '2026-12-04', 'Borga'),
    ('00000000-0000-4000-8000-0000000000b1', '2026-12-05', 'Angelina'),
    ('00000000-0000-4000-8000-0000000000b2', '2026-12-04', null),
    ('00000000-0000-4000-8000-0000000000b3', '2026-12-06', '  ');

  -- Who can read the register: the signed-in team, nobody else.
  rep := rep || pg_temp.t(1,  'anon',  $q$select count(*)::text from public.ee_register$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(2,  'cust',  $q$select count(*)::text from public.ee_register$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(3,  'inact', $q$select count(*)::text from public.ee_register$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(4,  'ops',   $q$select count(*)::text from public.ee_register$q$, 'VAL:4') || E'\n';
  rep := rep || pg_temp.t(5,  'res',   $q$select count(*)::text from public.ee_register$q$, 'VAL:4') || E'\n';
  rep := rep || pg_temp.t(6,  'admin', $q$select count(*)::text from public.ee_register$q$, 'VAL:4') || E'\n';

  -- It is a window, not a table: nobody can write through it.
  rep := rep || pg_temp.t(7,  'res',   $q$with u as (update public.ee_register set guests = 9 where ref = 'EE-R-1' returning 1) select count(*)::text from u$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(8,  'admin', $q$with d as (delete from public.ee_register where ref = 'EE-R-1' returning 1) select count(*)::text from d$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(9,  'admin', $q$with i as (insert into public.ee_register (ref) values ('x') returning 1) select count(*)::text from i$q$, 'ERROR') || E'\n';

  -- What a row shows, worked out from the real booking, client and days.
  rep := rep || pg_temp.t(10, 'res',   $q$select source from public.ee_register where ref = 'EE-R-1'$q$, 'VAL:Instagram') || E'\n';
  rep := rep || pg_temp.t(11, 'res',   $q$select source from public.ee_register where ref = 'EE-R-2'$q$, 'VAL:TripAdvisor') || E'\n';
  rep := rep || pg_temp.t(12, 'res',   $q$select coalesce(source, 'none') from public.ee_register where ref = 'EE-R-3'$q$, 'VAL:none') || E'\n';
  rep := rep || pg_temp.t(13, 'res',   $q$select first_date::text || '/' || last_date::text || '/' || day_count::text from public.ee_register where ref = 'EE-R-1'$q$, 'VAL:2026-12-03/2026-12-05/3') || E'\n';
  rep := rep || pg_temp.t(14, 'res',   $q$select assigned from public.ee_register where ref = 'EE-R-1'$q$, 'VAL:Angelina, Borga') || E'\n';
  rep := rep || pg_temp.t(15, 'res',   $q$select coalesce(assigned, 'nobody') from public.ee_register where ref = 'EE-R-2'$q$, 'VAL:nobody') || E'\n';
  rep := rep || pg_temp.t(16, 'res',   $q$select coalesce(assigned, 'nobody') from public.ee_register where ref = 'EE-R-3'$q$, 'VAL:nobody') || E'\n';
  rep := rep || pg_temp.t(17, 'res',   $q$select coalesce(first_date::text, 'none') || '/' || day_count::text from public.ee_register where ref = 'EE-R-4'$q$, 'VAL:none/0') || E'\n';
  rep := rep || pg_temp.t(18, 'res',   $q$select customer_name from public.ee_register where ref = 'EE-R-2'$q$, 'VAL:Register Client Two') || E'\n';
  rep := rep || pg_temp.t(19, 'res',   $q$select photo_status || '/' || camels::text || '/' || horses::text || '/' || running_horses::text from public.ee_register where ref = 'EE-R-1'$q$, 'VAL:pending/0/0/0') || E'\n';
  -- No money in the register: it is an overview, the booking holds the money.
  rep := rep || pg_temp.t(20, 'res',   $q$select total_cents::text from public.ee_register where ref = 'EE-R-1'$q$, 'ERROR') || E'\n';

  -- A booking changed in the booking record shows up in the register at once.
  rep := rep || pg_temp.t(21, 'res',   $q$with u as (update public.ee_bookings set source = 'Airbnb' where id = '{b1}' returning 1) select count(*)::text from u$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(22, 'res',   $q$select source from public.ee_register where ref = 'EE-R-1'$q$, 'VAL:Airbnb') || E'\n';
  rep := rep || pg_temp.t(23, 'res',   $q$with u as (update public.ee_bookings set source = '   ' where id = '{b1}' returning 1) select count(*)::text from u$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(24, 'res',   $q$select source from public.ee_register where ref = 'EE-R-1'$q$, 'VAL:Instagram') || E'\n';
  rep := rep || pg_temp.t(25, 'res',   $q$with u as (update public.ee_booking_days set assigned_to = 'Nira' where booking_id = '{b2}' returning 1) select count(*)::text from u$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(26, 'res',   $q$select assigned from public.ee_register where ref = 'EE-R-2'$q$, 'VAL:Nira') || E'\n';

  -- Photo delivery and animal counts: valid values only.
  rep := rep || pg_temp.t(27, 'res',   $q$with u as (update public.ee_bookings set camels = 2, horses = 1, running_horses = 3 where id = '{b2}' returning 1) select count(*)::text from u$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(28, 'res',   $q$select camels::text || '/' || horses::text || '/' || running_horses::text from public.ee_register where ref = 'EE-R-2'$q$, 'VAL:2/1/3') || E'\n';
  rep := rep || pg_temp.t(29, 'res',   $q$with u as (update public.ee_bookings set camels = -1 where id = '{b2}' returning 1) select count(*)::text from u$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(30, 'res',   $q$with u as (update public.ee_bookings set horses = 1000 where id = '{b2}' returning 1) select count(*)::text from u$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(31, 'res',   $q$with u as (update public.ee_bookings set running_horses = -5 where id = '{b2}' returning 1) select count(*)::text from u$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(32, 'res',   $q$with u as (update public.ee_bookings set photo_status = 'bogus' where id = '{b2}' returning 1) select count(*)::text from u$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(33, 'res',   $q$with u as (update public.ee_bookings set photo_status = 'delivered' where id = '{b2}' returning 1) select count(*)::text from u$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(34, 'res',   $q$select photo_status from public.ee_register where ref = 'EE-R-2'$q$, 'VAL:delivered') || E'\n';
  rep := rep || pg_temp.t(35, 'res',   $q$with u as (update public.ee_bookings set photo_status = 'pending' where id = '{b2}' returning 1) select count(*)::text from u$q$, 'VAL:1') || E'\n';

  -- Operations: delivery and animals yes; where it came from, and everything
  -- else they could not change before, still no.
  rep := rep || pg_temp.t(36, 'ops',   $q$with u as (update public.ee_bookings set photo_status = 'delivered' where id = '{b1}' returning 1) select count(*)::text from u$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(37, 'ops',   $q$with u as (update public.ee_bookings set camels = 4, horses = 2, running_horses = 1 where id = '{b1}' returning 1) select count(*)::text from u$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(38, 'ops',   $q$select photo_status || '/' || camels::text from public.ee_register where ref = 'EE-R-1'$q$, 'VAL:delivered/4') || E'\n';
  rep := rep || pg_temp.t(39, 'ops',   $q$with u as (update public.ee_bookings set source = 'Airbnb' where id = '{b1}' returning 1) select count(*)::text from u$q$, 'ERROR:Operations can only') || E'\n';
  rep := rep || pg_temp.t(40, 'ops',   $q$with u as (update public.ee_bookings set total_cents = 1 where id = '{b1}' returning 1) select count(*)::text from u$q$, 'ERROR:Operations can only') || E'\n';
  rep := rep || pg_temp.t(41, 'ops',   $q$with u as (update public.ee_bookings set service_type = 'x' where id = '{b1}' returning 1) select count(*)::text from u$q$, 'ERROR:Operations can only') || E'\n';
  rep := rep || pg_temp.t(42, 'ops',   $q$with u as (update public.ee_bookings set guests = 9 where id = '{b1}' returning 1) select count(*)::text from u$q$, 'ERROR:Operations can only') || E'\n';
  rep := rep || pg_temp.t(43, 'ops',   $q$with u as (update public.ee_bookings set notes = 'x' where id = '{b1}' returning 1) select count(*)::text from u$q$, 'ERROR:Operations can only') || E'\n';
  rep := rep || pg_temp.t(44, 'ops',   $q$with u as (update public.ee_bookings set client_id = '{c2}' where id = '{b1}' returning 1) select count(*)::text from u$q$, 'ERROR:Operations can only') || E'\n';
  rep := rep || pg_temp.t(45, 'ops',   $q$with u as (update public.ee_bookings set ops_notes = 'bring water' where id = '{b1}' returning 1) select count(*)::text from u$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(46, 'ops',   $q$with u as (update public.ee_bookings set status = 'completed' where id = '{b1}' returning 1) select count(*)::text from u$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(47, 'ops',   $q$with u as (update public.ee_bookings set status = 'confirmed' where id = '{b2}' returning 1) select count(*)::text from u$q$, 'ERROR:Operations can only') || E'\n';
  -- A forged change in the same statement as an allowed one is refused as a whole.
  rep := rep || pg_temp.t(48, 'ops',   $q$with u as (update public.ee_bookings set camels = 9, source = 'Forged' where id = '{b1}' returning 1) select count(*)::text from u$q$, 'ERROR:Operations can only') || E'\n';
  rep := rep || pg_temp.t(49, 'ops',   $q$select camels::text from public.ee_register where ref = 'EE-R-1'$q$, 'VAL:4') || E'\n';

  -- Strangers and customers cannot change a booking at all.
  rep := rep || pg_temp.t(50, 'anon',  $q$with u as (update public.ee_bookings set photo_status = 'delivered' where id = '{b2}' returning 1) select count(*)::text from u$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(51, 'cust',  $q$with u as (update public.ee_bookings set photo_status = 'delivered' where id = '{b2}' returning 1) select count(*)::text from u$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(52, 'inact', $q$with u as (update public.ee_bookings set camels = 5 where id = '{b2}' returning 1) select count(*)::text from u$q$, 'VAL:0') || E'\n';

  -- Creating a booking (the register's "add manually" goes through this) is unchanged
  -- and starts every booking with photos pending and no animals.
  rep := rep || pg_temp.t(53, 'res',   $q$select public.ee_create_booking('{c2}', 'confirmed', 'Tour', 2, 0, 0, '2026-12-20', null, null, null, null)$q$, 'MATCH:^EE-[0-9]{4,}$') || E'\n';
  rep := rep || pg_temp.t(54, 'res',   $q$select photo_status || '/' || camels::text || '/' || horses::text || '/' || running_horses::text || '/' || day_count::text from public.ee_register where first_date = '2026-12-20'$q$, 'VAL:pending/0/0/0/1') || E'\n';
  rep := rep || pg_temp.t(55, 'ops',   $q$select public.ee_create_booking('{c2}', 'confirmed', 'Tour', 2, 0, 0, '2026-12-21', null, null, null, null)$q$, 'ERROR:Only reservations') || E'\n';

  reset role;
  total := array_length(string_to_array(btrim(rep, E'\n'), E'\n'), 1);
  fails := (select count(*) from regexp_matches(rep, 'FAIL', 'g'));
  -- Intentional: the error rolls everything above back and carries the report.
  raise exception E'REGISTER RULES TEST: % checks, % failed\n%', total, fails, rep;
end
$do$;
