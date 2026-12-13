-- Rules test for Egypt Eye Simple Ops.
--
-- Run it in the Supabase SQL editor. It creates throwaway users and data,
-- acts AS each kind of user (anonymous visitor, customer, inactive staff,
-- operations, reservations, admin), checks what each can and cannot do, and
-- then ends with an intentional error so that EVERYTHING it created is rolled
-- back. The error message is the report: "RULES TEST: N checks, 0 failed".
--
-- Run it while the clients, bookings and days tables are still empty (a few
-- checks count rows). Real staff are fine: the test switches them off inside
-- itself and the rollback puts them back.
-- It consumes a few booking reference numbers; if no real bookings exist yet,
-- reset the counter afterwards with:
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
    q := replace(q, '{b1}', '00000000-0000-4000-8000-0000000000b1');
    q := replace(q, '{b2}', '00000000-0000-4000-8000-0000000000b2');
    q := replace(q, '{d1}', '00000000-0000-4000-8000-0000000000d1');
    q := replace(q, '{d2}', '00000000-0000-4000-8000-0000000000d2');
    q := replace(q, '{admin}', '00000000-0000-4000-8000-0000000000a1');
    q := replace(q, '{res}', '00000000-0000-4000-8000-0000000000a2');
    q := replace(q, '{ops}', '00000000-0000-4000-8000-0000000000a3');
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

  -- Throwaway people and data (created as the database owner).
  insert into auth.users (id, email) values
    ('00000000-0000-4000-8000-0000000000a1', 'rules-admin@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a2', 'rules-res@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a3', 'rules-ops@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a4', 'rules-inactive@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a5', 'rules-customer@example.invalid');
  insert into public.ee_staff (user_id, email, role, active) values
    ('00000000-0000-4000-8000-0000000000a1', 'rules-admin@example.invalid', 'admin', true),
    ('00000000-0000-4000-8000-0000000000a2', 'rules-res@example.invalid', 'reservations', true),
    ('00000000-0000-4000-8000-0000000000a3', 'rules-ops@example.invalid', 'operations', true),
    ('00000000-0000-4000-8000-0000000000a4', 'rules-inactive@example.invalid', 'operations', false);
  -- Real team members (if any) are switched off INSIDE this test only, so the
  -- "never leave zero admins" rule can be checked. The rollback restores them.
  update public.ee_staff set active = false where email not like '%@example.invalid';
  insert into public.ee_clients (id, name, phone) values ('00000000-0000-4000-8000-0000000000c1', 'Rules Test Client', '+000');
  insert into public.ee_bookings (id, client_id, status, guests, total_cents, deposit_cents)
    values ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000c1', 'confirmed', 2, 10000, 2000);
  insert into public.ee_bookings (id, client_id, status, guests, total_cents, deposit_cents)
    values ('00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-0000000000c1', 'confirmed', 1, 5000, 0);
  insert into public.ee_booking_days (id, booking_id, service_date) values
    ('00000000-0000-4000-8000-0000000000d3', '00000000-0000-4000-8000-0000000000b2', '2026-12-25'),
    ('00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000b1', '2026-12-20'),
    ('00000000-0000-4000-8000-0000000000d2', '00000000-0000-4000-8000-0000000000b1', '2026-12-21');

  -- An anonymous visitor (the public key in the page source) can do nothing.
  rep := rep || pg_temp.t(1,  'anon',  $q$select count(*)::text from public.ee_clients$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(2,  'anon',  $q$select public.ee_role()$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(3,  'anon',  $q$select public.ee_create_booking('{c1}','confirmed','Tour',1,100,0,'2026-12-30',null,null,null,null)$q$, 'ERROR') || E'\n';

  -- A customer who signed up on the website: has a login, but is not staff.
  rep := rep || pg_temp.t(4,  'cust',  $q$select count(*)::text from public.ee_clients$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(5,  'cust',  $q$select count(*)::text from public.ee_bookings$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(6,  'cust',  $q$select count(*)::text from public.ee_booking_days$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(7,  'cust',  $q$select coalesce(public.ee_role(), 'none')$q$, 'VAL:none') || E'\n';
  rep := rep || pg_temp.t(8,  'cust',  $q$with i as (insert into public.ee_clients(name) values ('x') returning 1) select count(*)::text from i$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(9,  'cust',  $q$select public.ee_create_booking('{c1}','confirmed','Tour',1,100,0,'2026-12-30',null,null,null,null)$q$, 'ERROR:Only reservations') || E'\n';
  rep := rep || pg_temp.t(10, 'cust',  $q$select public.ee_add_staff('a@b.c','x','admin')::text$q$, 'ERROR:Only an admin') || E'\n';
  rep := rep || pg_temp.t(11, 'cust',  $q$select public.ee_next_ref()$q$, 'ERROR') || E'\n';

  -- Staff who have been switched off see nothing.
  rep := rep || pg_temp.t(12, 'inact', $q$select count(*)::text from public.ee_clients$q$, 'VAL:0') || E'\n';

  -- Operations: can read everything, change operations fields only.
  rep := rep || pg_temp.t(13, 'ops',   $q$select count(*)::text from public.ee_clients$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(14, 'ops',   $q$select count(*)::text from public.ee_booking_days$q$, 'VAL:3') || E'\n';
  rep := rep || pg_temp.t(15, 'ops',   $q$with i as (insert into public.ee_clients(name) values ('x') returning 1) select count(*)::text from i$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(16, 'ops',   $q$select public.ee_create_booking('{c1}','confirmed','Tour',1,100,0,'2026-12-30',null,null,null,null)$q$, 'ERROR:Only reservations') || E'\n';
  rep := rep || pg_temp.t(17, 'ops',   $q$with u as (update public.ee_bookings set total_cents = 1 where id = '{b1}' returning 1) select count(*)::text from u$q$, 'ERROR:Operations can only change') || E'\n';
  rep := rep || pg_temp.t(18, 'ops',   $q$with u as (update public.ee_bookings set deposit_cents = 0 where id = '{b1}' returning 1) select count(*)::text from u$q$, 'ERROR:Operations can only change') || E'\n';
  rep := rep || pg_temp.t(19, 'ops',   $q$with u as (update public.ee_bookings set ops_notes = 'bring water' where id = '{b1}' returning 1) select count(*)::text from u$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(20, 'ops',   $q$with u as (update public.ee_bookings set status = 'completed' where id = '{b1}' returning 1) select count(*)::text from u$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(21, 'ops',   $q$with u as (update public.ee_bookings set status = 'confirmed' where id = '{b1}' returning 1) select count(*)::text from u$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(22, 'ops',   $q$with u as (update public.ee_bookings set status = 'quoted' where id = '{b1}' returning 1) select count(*)::text from u$q$, 'ERROR:Operations can only mark') || E'\n';
  rep := rep || pg_temp.t(23, 'ops',   $q$with u as (update public.ee_bookings set status = 'cancelled', cancellation_reason = 'x' where id = '{b1}' returning 1) select count(*)::text from u$q$, 'ERROR:Operations can only') || E'\n';
  rep := rep || pg_temp.t(24, 'ops',   $q$with u as (update public.ee_booking_days set pickup_time = '08:30', driver = 'Test Driver' where id = '{d1}' returning 1) select count(*)::text from u$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(25, 'ops',   $q$with d as (delete from public.ee_booking_days where id = '{d1}' returning 1) select count(*)::text from d$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(26, 'ops',   $q$with i as (insert into public.ee_booking_days(booking_id, service_date) values ('{b1}', '2026-12-22') returning 1) select count(*)::text from i$q$, 'ERROR') || E'\n';

  -- Reservations: clients and bookings, but never a delete.
  rep := rep || pg_temp.t(27, 'res',   $q$with i as (insert into public.ee_clients(name) values ('Reservations Made This') returning 1) select count(*)::text from i$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(28, 'res',   $q$select public.ee_create_booking('{c1}','confirmed','Tour',2,50000,10000,'2026-12-24','2026-12-26','Giza','https://example.com/i','note')$q$, 'MATCH:^EE-[0-9]{4,}$') || E'\n';
  rep := rep || pg_temp.t(29, 'res',   $q$select count(*)::text from public.ee_booking_days d join public.ee_bookings b on b.id = d.booking_id where b.created_by = '{res}' and b.service_type = 'Tour'$q$, 'VAL:3') || E'\n';
  rep := rep || pg_temp.t(30, 'res',   $q$select public.ee_create_booking('{c1}','confirmed','Tour',2,0,0,'2026-12-30','2026-12-29',null,null,null)$q$, 'ERROR:last day cannot be before') || E'\n';
  rep := rep || pg_temp.t(31, 'res',   $q$select public.ee_create_booking('{c1}','confirmed','Tour',2,0,0,'2026-12-01','2027-02-01',null,null,null)$q$, 'ERROR:more than 60') || E'\n';
  rep := rep || pg_temp.t(32, 'res',   $q$with u as (update public.ee_bookings set total_cents = 60000 where id = '{b1}' returning 1) select count(*)::text from u$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(33, 'res',   $q$select balance_cents::text from public.ee_bookings where id = '{b1}'$q$, 'VAL:58000') || E'\n';
  rep := rep || pg_temp.t(34, 'res',   $q$with u as (update public.ee_bookings set deposit_cents = 999999 where id = '{b1}' returning 1) select count(*)::text from u$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(35, 'res',   $q$with u as (update public.ee_bookings set status = 'cancelled' where id = '{b1}' returning 1) select count(*)::text from u$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(36, 'res',   $q$with u as (update public.ee_bookings set status = 'cancelled', cancellation_reason = 'guest changed plans' where id = '{b1}' returning 1) select count(*)::text from u$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(37, 'res',   $q$with d as (delete from public.ee_bookings where id = '{b1}' returning 1) select count(*)::text from d$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(38, 'res',   $q$truncate public.ee_bookings$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(39, 'res',   $q$with d as (delete from public.ee_booking_days where id = '{d1}' returning 1) select count(*)::text from d$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(40, 'res',   $q$with d as (delete from public.ee_booking_days where id = '{d2}' returning 1) select count(*)::text from d$q$, 'ERROR:at least one day') || E'\n';
  rep := rep || pg_temp.t(41, 'res',   $q$with i as (insert into public.ee_booking_days(booking_id, service_date) values ('{b1}', '2026-12-21') returning 1) select count(*)::text from i$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(42, 'res',   $q$with u as (update public.ee_bookings set ref = 'HACK' where id = '{b1}' returning ref) select ref from u$q$, 'NOT:HACK') || E'\n';
  rep := rep || pg_temp.t(43, 'res',   $q$select public.ee_add_staff('rules-customer@example.invalid','x','admin')::text$q$, 'ERROR:Only an admin') || E'\n';
  rep := rep || pg_temp.t(44, 'res',   $q$select count(*)::text from public.ee_staff$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(45, 'res',   $q$with u as (update public.ee_clients set notes = 'prefers mornings' where id = '{c1}' returning 1) select count(*)::text from u$q$, 'VAL:1') || E'\n';

  -- Admin: everything, including the team, but also no deleting bookings.
  rep := rep || pg_temp.t(46, 'admin', $q$select count(*)::text from public.ee_staff$q$, 'GE:4') || E'\n';
  rep := rep || pg_temp.t(47, 'admin', $q$select public.ee_add_staff('nobody@example.invalid','x','operations')::text$q$, 'ERROR:No login exists') || E'\n';
  rep := rep || pg_temp.t(48, 'admin', $q$select public.ee_add_staff('rules-customer@example.invalid','Cust','bogus')::text$q$, 'ERROR:Unknown role') || E'\n';
  rep := rep || pg_temp.t(49, 'admin', $q$select public.ee_add_staff('rules-customer@example.invalid','Cust','operations')::text$q$, 'VAL:') || E'\n';
  rep := rep || pg_temp.t(50, 'admin', $q$select role from public.ee_staff where email = 'rules-customer@example.invalid'$q$, 'VAL:operations') || E'\n';
  rep := rep || pg_temp.t(51, 'admin', $q$select public.ee_set_staff('{admin}', 'operations', true)::text$q$, 'ERROR:at least one active admin') || E'\n';
  rep := rep || pg_temp.t(52, 'admin', $q$with d as (delete from public.ee_bookings where id = '{b1}' returning 1) select count(*)::text from d$q$, 'ERROR') || E'\n';

  -- A day's date is for reservations/admin only; no day can change booking.
  rep := rep || pg_temp.t(53, 'ops',   $q$with u as (update public.ee_booking_days set service_date = '2026-12-28' where id = '{d2}' returning 1) select count(*)::text from u$q$, 'ERROR:Only reservations or an admin can change the date') || E'\n';
  rep := rep || pg_temp.t(54, 'res',   $q$with u as (update public.ee_booking_days set booking_id = '{b2}' where id = '{d2}' returning 1) select count(*)::text from u$q$, 'ERROR:cannot be moved to another booking') || E'\n';
  rep := rep || pg_temp.t(55, 'res',   $q$with u as (update public.ee_booking_days set service_date = '2026-12-28' where id = '{d2}' returning 1) select count(*)::text from u$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(56, 'ops',   $q$with u as (update public.ee_booking_days set notes = 'gate 3' where id = '{d2}' returning 1) select count(*)::text from u$q$, 'VAL:1') || E'\n';

  reset role;
  total := array_length(string_to_array(btrim(rep, E'\n'), E'\n'), 1);
  fails := (select count(*) from regexp_matches(rep, 'FAIL', 'g'));
  -- Intentional: the error rolls everything above back and carries the report.
  raise exception E'RULES TEST: % checks, % failed\n%', total, fails, rep;
end
$do$;
