-- Rules test for the follow-up list (migration 002).
--
-- Same method as 001_rules_test.sql: it creates throwaway users and data, acts
-- AS each kind of user, checks what each can and cannot do, and ends with an
-- intentional error so EVERYTHING it created is rolled back. The error message
-- is the report: "FOLLOW-UP RULES TEST: N checks, 0 failed".
--
-- Run it in the Supabase SQL editor after 001 and 002 are applied. It never
-- touches real follow-up records (it only counts its own). It consumes one
-- booking reference number; if no real bookings exist yet, reset the counter:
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
    q := replace(q, '{c3}', '00000000-0000-4000-8000-0000000000c3');
    q := replace(q, '{b1}', '00000000-0000-4000-8000-0000000000b1');
    q := replace(q, '{b3}', '00000000-0000-4000-8000-0000000000b3');
    q := replace(q, '{l1}', '00000000-0000-4000-8000-0000000000e1');
    q := replace(q, '{l2}', '00000000-0000-4000-8000-0000000000e2');
    q := replace(q, '{l3}', '00000000-0000-4000-8000-0000000000e3');
    q := replace(q, '{l4}', '00000000-0000-4000-8000-0000000000e4');
    q := replace(q, '{nobody}', '00000000-0000-4000-8000-0000000000ff');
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
    ('00000000-0000-4000-8000-0000000000a1', 'fu-admin@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a2', 'fu-res@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a3', 'fu-ops@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a4', 'fu-inactive@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a5', 'fu-customer@example.invalid');
  insert into public.ee_staff (user_id, email, role, active) values
    ('00000000-0000-4000-8000-0000000000a1', 'fu-admin@example.invalid', 'admin', true),
    ('00000000-0000-4000-8000-0000000000a2', 'fu-res@example.invalid', 'reservations', true),
    ('00000000-0000-4000-8000-0000000000a3', 'fu-ops@example.invalid', 'operations', true),
    ('00000000-0000-4000-8000-0000000000a4', 'fu-inactive@example.invalid', 'reservations', false);
  insert into public.ee_clients (id, name, phone, archived) values
    ('00000000-0000-4000-8000-0000000000c1', 'Rules Client One', '+000', false),
    ('00000000-0000-4000-8000-0000000000c2', 'Rules Client Archived', '+001', true),
    ('00000000-0000-4000-8000-0000000000c3', 'Rules Client Three', '+003', false);
  insert into public.ee_bookings (id, ref, client_id, status, guests, total_cents, deposit_cents) values
    ('00000000-0000-4000-8000-0000000000b1', 'EE-T-1', '00000000-0000-4000-8000-0000000000c1', 'confirmed', 2, 10000, 2000),
    ('00000000-0000-4000-8000-0000000000b3', 'EE-T-3', '00000000-0000-4000-8000-0000000000c3', 'quoted', 1, 5000, 0);
  insert into public.ee_leads (id, name, phone, email, country, platform, next_followup_on) values
    ('00000000-0000-4000-8000-0000000000e1', 'Rules Lead One',   '+216 1', 'one@example.invalid',   'Tunisia', 'WhatsApp',  '2026-12-20'),
    ('00000000-0000-4000-8000-0000000000e2', 'Rules Lead Two',   '+357 2', null,                    'Cyprus',  'Instagram', '2026-12-21'),
    ('00000000-0000-4000-8000-0000000000e3', 'Rules Lead Three', '+60 3',  null,                    'Malaysia','WhatsApp',  '2026-12-22'),
    ('00000000-0000-4000-8000-0000000000e4', 'Rules Lead Four',  '+31 4',  null,                    'Netherlands','Instagram','2026-12-23');

  -- Anonymous visitor (the public key in the page source): nothing at all.
  rep := rep || pg_temp.t(1,  'anon',  $q$select count(*)::text from public.ee_leads$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(2,  'anon',  $q$select count(*)::text from public.ee_lead_followups$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(3,  'anon',  $q$select public.ee_log_followup('{l1}', '2026-12-10', 'x', null, null)::text$q$, 'ERROR') || E'\n';

  -- A website customer (has a login, not staff) and switched-off staff: see nothing.
  rep := rep || pg_temp.t(4,  'cust',  $q$select count(*)::text from public.ee_leads$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(5,  'cust',  $q$select public.ee_log_followup('{l1}', '2026-12-10', 'x', null, null)::text$q$, 'ERROR:Only reservations') || E'\n';
  rep := rep || pg_temp.t(6,  'inact', $q$select count(*)::text from public.ee_leads$q$, 'VAL:0') || E'\n';

  -- Operations has no business seeing sales enquiries.
  rep := rep || pg_temp.t(7,  'ops',   $q$select count(*)::text from public.ee_leads$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(8,  'ops',   $q$with i as (insert into public.ee_leads(name) values ('x') returning 1) select count(*)::text from i$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(9,  'ops',   $q$select public.ee_log_followup('{l1}', '2026-12-10', 'x', null, null)::text$q$, 'ERROR:Only reservations') || E'\n';
  rep := rep || pg_temp.t(10, 'ops',   $q$select public.ee_close_lead('{l1}', 'x')::text$q$, 'ERROR:Only reservations') || E'\n';
  rep := rep || pg_temp.t(11, 'ops',   $q$select public.ee_link_lead_booking('{l1}', 'EE-T-1')::text$q$, 'ERROR:Only reservations') || E'\n';
  rep := rep || pg_temp.t(12, 'ops',   $q$select public.ee_create_booking_for_lead('{l1}','{c3}','confirmed','Tour',1,100,0,'2026-12-30',null,null,null,null)$q$, 'ERROR:Only reservations') || E'\n';

  -- Reservations: add and edit records.
  rep := rep || pg_temp.t(13, 'res',   $q$select count(*)::text from public.ee_leads$q$, 'VAL:4') || E'\n';
  rep := rep || pg_temp.t(14, 'res',   $q$with i as (insert into public.ee_leads(name, platform, next_followup_on) values ('Res Made This', 'WhatsApp', '2026-12-30') returning 1) select count(*)::text from i$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(15, 'res',   $q$with i as (insert into public.ee_leads(name) values ('   ') returning 1) select count(*)::text from i$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(16, 'res',   $q$with i as (insert into public.ee_leads(name, pax) values ('x', 0) returning 1) select count(*)::text from i$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(17, 'res',   $q$with u as (update public.ee_leads set notes = 'asked about Luxor', next_followup_on = '2026-12-22' where id = '{l1}' returning 1) select count(*)::text from u$q$, 'VAL:1') || E'\n';

  -- Status, links and "last follow-up" cannot be written directly. Each of
  -- these would pass every table constraint, so only the column permission
  -- can be what stops it.
  rep := rep || pg_temp.t(18, 'res',   $q$with i as (insert into public.ee_leads(name, status) values ('x', 'open') returning 1) select count(*)::text from i$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(19, 'res',   $q$with u as (update public.ee_leads set status = 'closed', closed_reason = 'x' where id = '{l1}' returning 1) select count(*)::text from u$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(20, 'res',   $q$with u as (update public.ee_leads set last_followup_on = '2030-01-01' where id = '{l1}' returning 1) select count(*)::text from u$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(21, 'res',   $q$with u as (update public.ee_leads set client_id = '{c1}' where id = '{l1}' returning 1) select count(*)::text from u$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(22, 'res',   $q$with u as (update public.ee_leads set booking_id = '{b1}' where id = '{l1}' returning 1) select count(*)::text from u$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(23, 'res',   $q$with d as (delete from public.ee_leads where id = '{l1}' returning 1) select count(*)::text from d$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(24, 'res',   $q$truncate public.ee_leads$q$, 'ERROR') || E'\n';

  -- Recording follow-ups.
  rep := rep || pg_temp.t(25, 'res',   $q$select public.ee_log_followup('{l1}', '2026-12-10', 'Sent itinerary', 'sent', '2026-12-24')::text$q$, 'VAL:') || E'\n';
  rep := rep || pg_temp.t(26, 'res',   $q$select last_followup_on::text from public.ee_leads where id = '{l1}'$q$, 'VAL:2026-12-10') || E'\n';
  rep := rep || pg_temp.t(27, 'res',   $q$select next_followup_on::text from public.ee_leads where id = '{l1}'$q$, 'VAL:2026-12-24') || E'\n';
  rep := rep || pg_temp.t(28, 'res',   $q$select itinerary_status from public.ee_leads where id = '{l1}'$q$, 'VAL:sent') || E'\n';
  -- Recording an OLDER call (from the paper sheet) must not move "last follow-up" backwards.
  rep := rep || pg_temp.t(29, 'res',   $q$select public.ee_log_followup('{l1}', '2026-12-01', 'earlier call', null, '2026-12-24')::text$q$, 'VAL:') || E'\n';
  rep := rep || pg_temp.t(30, 'res',   $q$select last_followup_on::text from public.ee_leads where id = '{l1}'$q$, 'VAL:2026-12-10') || E'\n';
  rep := rep || pg_temp.t(31, 'res',   $q$select itinerary_status from public.ee_leads where id = '{l1}'$q$, 'VAL:sent') || E'\n';
  rep := rep || pg_temp.t(32, 'res',   $q$select count(*)::text from public.ee_lead_followups where lead_id = '{l1}'$q$, 'VAL:2') || E'\n';
  rep := rep || pg_temp.t(33, 'res',   $q$select by_name from public.ee_lead_followups where lead_id = '{l1}' order by created_at limit 1$q$, 'VAL:fu-res@example.invalid') || E'\n';
  rep := rep || pg_temp.t(34, 'res',   $q$select public.ee_log_followup('{l1}', '2999-01-01', 'x', null, null)::text$q$, 'ERROR:future') || E'\n';
  rep := rep || pg_temp.t(35, 'res',   $q$select public.ee_log_followup('{l1}', '2026-12-10', 'x', null, '2026-12-01')::text$q$, 'ERROR:cannot be before') || E'\n';
  rep := rep || pg_temp.t(36, 'res',   $q$select public.ee_log_followup('{l1}', '2026-12-10', 'x', 'bogus', null)::text$q$, 'ERROR:Unknown itinerary') || E'\n';
  rep := rep || pg_temp.t(37, 'res',   $q$select public.ee_log_followup('{l1}', null, 'x', null, null)::text$q$, 'ERROR:required') || E'\n';
  rep := rep || pg_temp.t(38, 'res',   $q$select public.ee_log_followup('{nobody}', '2026-12-10', 'x', null, null)::text$q$, 'ERROR:does not exist') || E'\n';

  -- The history can only be added to.
  rep := rep || pg_temp.t(39, 'res',   $q$with u as (update public.ee_lead_followups set note = 'tampered' where lead_id = '{l1}' returning 1) select count(*)::text from u$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(40, 'res',   $q$with d as (delete from public.ee_lead_followups where lead_id = '{l1}' returning 1) select count(*)::text from d$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(41, 'res',   $q$with i as (insert into public.ee_lead_followups(lead_id, done_on) values ('{l1}', '2026-12-10') returning 1) select count(*)::text from i$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(42, 'res',   $q$truncate public.ee_lead_followups$q$, 'ERROR') || E'\n';

  -- Closing and reopening.
  rep := rep || pg_temp.t(43, 'res',   $q$select public.ee_close_lead('{l2}', '   ')::text$q$, 'ERROR:reason') || E'\n';
  rep := rep || pg_temp.t(44, 'res',   $q$select public.ee_close_lead('{l2}', 'Chose another company')::text$q$, 'VAL:') || E'\n';
  rep := rep || pg_temp.t(45, 'res',   $q$select status from public.ee_leads where id = '{l2}'$q$, 'VAL:closed') || E'\n';
  rep := rep || pg_temp.t(46, 'res',   $q$select coalesce(next_followup_on::text, 'none') from public.ee_leads where id = '{l2}'$q$, 'VAL:none') || E'\n';
  rep := rep || pg_temp.t(47, 'res',   $q$select public.ee_log_followup('{l2}', '2026-12-10', 'x', null, null)::text$q$, 'ERROR:closed') || E'\n';
  rep := rep || pg_temp.t(48, 'res',   $q$with u as (update public.ee_leads set next_followup_on = '2027-01-01' where id = '{l2}' returning 1) select count(*)::text from u$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(49, 'res',   $q$select public.ee_close_lead('{l2}', 'again')::text$q$, 'ERROR:Only an open') || E'\n';
  rep := rep || pg_temp.t(50, 'res',   $q$select public.ee_reopen_lead('{l1}', '2026-12-30')::text$q$, 'ERROR:Only a closed') || E'\n';
  rep := rep || pg_temp.t(51, 'res',   $q$select public.ee_reopen_lead('{l2}', '2026-12-30')::text$q$, 'VAL:') || E'\n';
  rep := rep || pg_temp.t(52, 'res',   $q$select status || '/' || coalesce(closed_reason, 'none') || '/' || next_followup_on::text from public.ee_leads where id = '{l2}'$q$, 'VAL:open/none/2026-12-30') || E'\n';
  rep := rep || pg_temp.t(53, 'res',   $q$select string_agg(kind, ',' order by created_at) from public.ee_lead_followups where lead_id = '{l2}'$q$, 'VAL:closed,reopened') || E'\n';

  -- Connecting to a client profile.
  rep := rep || pg_temp.t(54, 'res',   $q$select public.ee_set_lead_client('{l3}', null)::text$q$, 'MATCH:^[0-9a-f-]{36}$') || E'\n';
  rep := rep || pg_temp.t(55, 'res',   $q$select (client_id is not null)::text from public.ee_leads where id = '{l3}'$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(56, 'res',   $q$select name || '/' || phone || '/' || country || '/' || source from public.ee_clients where id = (select client_id from public.ee_leads where id = '{l3}')$q$, 'VAL:Rules Lead Three/+60 3/Malaysia/WhatsApp') || E'\n';
  -- Asking again returns the same client; it must not create a second one.
  rep := rep || pg_temp.t(57, 'res',   $q$select public.ee_set_lead_client('{l3}', null)::text$q$, 'MATCH:^[0-9a-f-]{36}$') || E'\n';
  rep := rep || pg_temp.t(58, 'res',   $q$select count(*)::text from public.ee_clients where name = 'Rules Lead Three'$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(59, 'res',   $q$select public.ee_set_lead_client('{l4}', '{c2}')::text$q$, 'ERROR:archived') || E'\n';
  rep := rep || pg_temp.t(60, 'res',   $q$select public.ee_set_lead_client('{l4}', '{nobody}')::text$q$, 'ERROR:does not exist') || E'\n';
  rep := rep || pg_temp.t(61, 'res',   $q$select public.ee_set_lead_client('{l4}', '{c1}')::text$q$, 'MATCH:^[0-9a-f-]{36}$') || E'\n';

  -- Marking booked: a real booking, for the same client, linked once.
  rep := rep || pg_temp.t(62, 'res',   $q$select public.ee_link_lead_booking('{l3}', 'EE-T-1')::text$q$, 'ERROR:different client') || E'\n';
  rep := rep || pg_temp.t(63, 'res',   $q$select public.ee_link_lead_booking('{l3}', 'EE-NOPE')::text$q$, 'ERROR:No booking') || E'\n';
  rep := rep || pg_temp.t(64, 'res',   $q$select public.ee_link_lead_booking('{l4}', 'ee-t-1')::text$q$, 'VAL:') || E'\n';
  rep := rep || pg_temp.t(65, 'res',   $q$select status || '/' || (booking_id = '{b1}')::text || '/' || coalesce(next_followup_on::text, 'none') from public.ee_leads where id = '{l4}'$q$, 'VAL:booked/true/none') || E'\n';
  rep := rep || pg_temp.t(66, 'res',   $q$select public.ee_log_followup('{l4}', '2026-12-10', 'x', null, null)::text$q$, 'ERROR:booked') || E'\n';
  rep := rep || pg_temp.t(67, 'res',   $q$select public.ee_link_lead_booking('{l4}', 'EE-T-1')::text$q$, 'ERROR:already marked') || E'\n';
  rep := rep || pg_temp.t(68, 'res',   $q$select public.ee_link_lead_booking('{l1}', 'EE-T-1')::text$q$, 'ERROR:already linked to another') || E'\n';
  rep := rep || pg_temp.t(69, 'res',   $q$select public.ee_set_lead_client('{l4}', '{c3}')::text$q$, 'ERROR:already booked') || E'\n';
  rep := rep || pg_temp.t(70, 'res',   $q$select public.ee_close_lead('{l4}', 'x')::text$q$, 'ERROR:Only an open') || E'\n';

  -- Creating the booking from the record is all-or-nothing.
  rep := rep || pg_temp.t(71, 'res',   $q$select public.ee_create_booking_for_lead('{l1}','{c3}','confirmed','Tour',2,1000,0,'2026-12-30','2026-12-29',null,null,null)$q$, 'ERROR:last day cannot be before') || E'\n';
  rep := rep || pg_temp.t(72, 'res',   $q$select (select status from public.ee_leads where id = '{l1}') || '/' || (select count(*) from public.ee_bookings where client_id = '{c3}')::text$q$, 'VAL:open/1') || E'\n';
  rep := rep || pg_temp.t(73, 'res',   $q$select public.ee_create_booking_for_lead('{l1}','{c3}','confirmed','Tour',2,1000,0,'2026-12-30','2026-12-31','Giza',null,null)$q$, 'MATCH:^EE-[0-9]{4,}$') || E'\n';
  rep := rep || pg_temp.t(74, 'res',   $q$select l.status || '/' || (l.client_id = '{c3}')::text || '/' || (b.ref ~ '^EE-')::text from public.ee_leads l join public.ee_bookings b on b.id = l.booking_id where l.id = '{l1}'$q$, 'VAL:booked/true/true') || E'\n';
  -- An already-booked record cannot be used again, and no stray booking is left.
  rep := rep || pg_temp.t(75, 'res',   $q$select public.ee_create_booking_for_lead('{l4}','{c1}','confirmed','Tour',2,1000,0,'2026-12-30','2026-12-31',null,null,null)$q$, 'ERROR:already marked') || E'\n';
  rep := rep || pg_temp.t(76, 'res',   $q$select count(*)::text from public.ee_bookings where client_id = '{c1}'$q$, 'VAL:1') || E'\n';

  -- Admin can do the same; ops and customers still see no history.
  rep := rep || pg_temp.t(77, 'admin', $q$select count(*)::text from public.ee_leads$q$, 'GE:5') || E'\n';
  rep := rep || pg_temp.t(78, 'admin', $q$select public.ee_log_followup('{l2}', '2026-12-11', 'admin call', null, '2026-12-31')::text$q$, 'VAL:') || E'\n';
  rep := rep || pg_temp.t(79, 'admin', $q$select count(*)::text from public.ee_lead_followups where by_name = 'fu-admin@example.invalid'$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(80, 'admin', $q$with d as (delete from public.ee_leads where id = '{l2}' returning 1) select count(*)::text from d$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(81, 'admin', $q$with u as (update public.ee_leads set status = 'booked' where id = '{l2}' returning 1) select count(*)::text from u$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(82, 'ops',   $q$select count(*)::text from public.ee_lead_followups$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(83, 'cust',  $q$select count(*)::text from public.ee_lead_followups$q$, 'VAL:0') || E'\n';

  reset role;
  total := array_length(string_to_array(btrim(rep, E'\n'), E'\n'), 1);
  fails := (select count(*) from regexp_matches(rep, 'FAIL', 'g'));
  -- Intentional: the error rolls everything above back and carries the report.
  raise exception E'FOLLOW-UP RULES TEST: % checks, % failed\n%', total, fails, rep;
end
$do$;
