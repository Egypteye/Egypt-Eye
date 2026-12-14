-- Rules test for migration 012 (photo delivery).
-- Same method as the earlier rules tests: throwaway people and data, acts AS each
-- kind of user, ends with an intentional error so everything is rolled back.
-- The error text is the report: "PHOTOS RULES TEST: N checks, 0 failed".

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
    q := replace(q, '{bkA}', '(select b.id from public.ee_bookings b join public.ee_clients c on c.id = b.client_id where c.name = ''Hana ZT'')');
    q := replace(q, '{bkB}', '(select b.id from public.ee_bookings b join public.ee_clients c on c.id = b.client_id where c.name = ''01001234567'')');
    q := replace(q, '{bkC}', '(select b.id from public.ee_bookings b join public.ee_clients c on c.id = b.client_id where c.name = ''Cora ZT'')');
    q := replace(q, '{bkD}', '(select b.id from public.ee_bookings b join public.ee_clients c on c.id = b.client_id where c.name = ''Dina ZT'')');
    q := replace(q, '{jA}', 'current_setting(''t.jA'')::uuid');
    q := replace(q, '{jC}', 'current_setting(''t.jC'')::uuid');
    q := replace(q, '{jD}', 'current_setting(''t.jD'')::uuid');
    q := replace(q, '{bkA}', '(select b.id from public.ee_bookings b join public.ee_clients c on c.id = b.client_id where c.name = ''Hana ZT'')');
    q := replace(q, '{bkC}', '(select b.id from public.ee_bookings b join public.ee_clients c on c.id = b.client_id where c.name = ''Cora ZT'')');
    q := replace(q, '{bkD}', '(select b.id from public.ee_bookings b join public.ee_clients c on c.id = b.client_id where c.name = ''Dina ZT'')');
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
    ('00000000-0000-4000-8000-0000000000a1', 'p-admin@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a2', 'p-res@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a3', 'p-ops@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a5', 'p-customer@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a6', 'p-mkt@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a7', 'p-insp@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a8', 'p-photo@example.invalid');
  insert into public.ee_staff (user_id, email, role, active) values
    ('00000000-0000-4000-8000-0000000000a1', 'p-admin@example.invalid', 'admin', true),
    ('00000000-0000-4000-8000-0000000000a2', 'p-res@example.invalid', 'reservations', true),
    ('00000000-0000-4000-8000-0000000000a3', 'p-ops@example.invalid', 'operations', true),
    ('00000000-0000-4000-8000-0000000000a6', 'p-mkt@example.invalid', 'marketing', true),
    ('00000000-0000-4000-8000-0000000000a7', 'p-insp@example.invalid', 'inspector', true),
    ('00000000-0000-4000-8000-0000000000a8', 'p-photo@example.invalid', 'photo_editor', true);

  rep := rep || pg_temp.t(1, 'res', $q$select (public.ee_intake('{"name":"Hana ZT","email":"hana-zt@example.invalid","platform":"WhatsApp","pax":2,"booking":{"service_type":"Photoshoot","total_cents":50000,"deposit_cents":0,"start":"2999-03-01","end":"2999-03-02"}}'::jsonb)) ->> 'booking_ref' is not null$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(2, 'res', $q$select (public.ee_intake('{"name":"01001234567","phone":"01001234567","platform":"WhatsApp","pax":2,"booking":{"service_type":"Photoshoot","total_cents":50000,"deposit_cents":0,"start":"2999-03-01","end":"2999-03-02"}}'::jsonb)) ->> 'booking_ref' is not null$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(3, 'res', $q$select (public.ee_intake('{"name":"Cora ZT","email":"cora-zt@example.invalid","platform":"WhatsApp","pax":2,"booking":{"service_type":"Photoshoot","total_cents":50000,"deposit_cents":0,"start":"2999-03-01","end":"2999-03-02"}}'::jsonb)) ->> 'booking_ref' is not null$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(4, 'res', $q$select (public.ee_intake('{"name":"Dina ZT","email":"dina-zt@example.invalid","platform":"WhatsApp","pax":2,"booking":{"service_type":"Photoshoot","total_cents":50000,"deposit_cents":0,"start":"2999-03-01","end":"2999-03-02"}}'::jsonb)) ->> 'booking_ref' is not null$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(5, 'admin', $q$select count(*)::text from public.ee_photo_jobs where booking_id in ({bkA}, {bkB}, {bkC}, {bkD})$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(10, 'res', $q$with u as (update public.ee_bookings set status = 'confirmed', deposit_cents = 20000 where id in ({bkA}, {bkB}, {bkC}, {bkD}) returning 1) select count(*)::text from u$q$, 'VAL:4') || E'\n';
  rep := rep || pg_temp.t(11, 'admin', $q$select count(*)::text from public.ee_photo_jobs where booking_id in ({bkA}, {bkB}, {bkC}, {bkD})$q$, 'VAL:4') || E'\n';
  -- Job ids are looked up once, as the database owner: the Photo Editor has no table access to look them up.
  perform set_config('t.jA', (select j.id::text from public.ee_photo_jobs j join public.ee_bookings b on b.id = j.booking_id join public.ee_clients c on c.id = b.client_id where c.name = 'Hana ZT'), true);
  perform set_config('t.jC', (select j.id::text from public.ee_photo_jobs j join public.ee_bookings b on b.id = j.booking_id join public.ee_clients c on c.id = b.client_id where c.name = 'Cora ZT'), true);
  perform set_config('t.jD', (select j.id::text from public.ee_photo_jobs j join public.ee_bookings b on b.id = j.booking_id join public.ee_clients c on c.id = b.client_id where c.name = 'Dina ZT'), true);
  rep := rep || pg_temp.t(12, 'admin', $q$select status || '|' || (editing_started_at is null)::text || (completed_at is null)::text || (delivered_at is null)::text from public.ee_photo_jobs where booking_id = {bkA}$q$, 'VAL:photos_pending|truetruetrue') || E'\n';
  rep := rep || pg_temp.t(13, 'admin', $q$select photo_status from public.ee_bookings where id = {bkA}$q$, 'VAL:pending') || E'\n';
  rep := rep || pg_temp.t(20, 'photo', $q$select count(*)::text from public.ee_photo_jobs$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(21, 'mkt', $q$select count(*)::text from public.ee_photo_jobs$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(22, 'cust', $q$select count(*)::text from public.ee_photo_jobs$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(23, 'anon', $q$select count(*)::text from public.ee_photo_jobs$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(24, 'insp', $q$select count(*)::text from public.ee_photo_jobs where booking_id in ({bkA}, {bkB}, {bkC}, {bkD})$q$, 'VAL:4') || E'\n';
  rep := rep || pg_temp.t(25, 'ops', $q$select count(*)::text from public.ee_photo_jobs where booking_id in ({bkA}, {bkB}, {bkC}, {bkD})$q$, 'VAL:4') || E'\n';
  rep := rep || pg_temp.t(26, 'res', $q$select count(*)::text from public.ee_photo_jobs where booking_id in ({bkA}, {bkB}, {bkC}, {bkD})$q$, 'VAL:4') || E'\n';
  rep := rep || pg_temp.t(27, 'admin', $q$select count(*)::text from public.ee_photo_jobs where booking_id in ({bkA}, {bkB}, {bkC}, {bkD})$q$, 'VAL:4') || E'\n';
  rep := rep || pg_temp.t(30, 'photo', $q$select count(*)::text from public.ee_photo_queue() where first_name in ('Hana', 'Cora', 'Dina')$q$, 'VAL:3') || E'\n';
  rep := rep || pg_temp.t(31, 'mkt', $q$select count(*)::text from public.ee_photo_queue() where first_name in ('Hana', 'Cora', 'Dina')$q$, 'VAL:3') || E'\n';
  rep := rep || pg_temp.t(32, 'insp', $q$select count(*)::text from public.ee_photo_queue() where first_name in ('Hana', 'Cora', 'Dina')$q$, 'VAL:3') || E'\n';
  rep := rep || pg_temp.t(33, 'ops', $q$select count(*)::text from public.ee_photo_queue() where first_name in ('Hana', 'Cora', 'Dina')$q$, 'VAL:3') || E'\n';
  rep := rep || pg_temp.t(34, 'res', $q$select count(*)::text from public.ee_photo_queue() where first_name in ('Hana', 'Cora', 'Dina')$q$, 'VAL:3') || E'\n';
  rep := rep || pg_temp.t(35, 'admin', $q$select count(*)::text from public.ee_photo_queue() where first_name in ('Hana', 'Cora', 'Dina')$q$, 'VAL:3') || E'\n';
  rep := rep || pg_temp.t(36, 'photo', $q$select (count(*) >= 1)::text from public.ee_photo_queue() where first_name = 'Customer'$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(37, 'photo', $q$select count(*)::text from public.ee_photo_queue() where first_name like '% %' or first_name ~ '[0-9]'$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(38, 'photo', $q$select (pg_get_function_result('public.ee_photo_queue()'::regprocedure) ~* '(phone|email|price|total|deposit|balance|client|surname)')::text$q$, 'VAL:false') || E'\n';
  rep := rep || pg_temp.t(39, 'cust', $q$select count(*)::text from public.ee_photo_queue()$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(40, 'anon', $q$select count(*)::text from public.ee_photo_queue()$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(41, 'photo', $q$select 'ok' from (select public.ee_photo_update({jA}, 'editing', null, null)) s$q$, 'ERROR:not been received') || E'\n';
  rep := rep || pg_temp.t(42, 'res', $q$with u as (update public.ee_photo_jobs set status = 'waiting_for_editing' where id = {jA} returning 1) select count(*)::text from u$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(43, 'photo', $q$select 'ok' from (select public.ee_photo_update({jA}, 'editing', 'not a web address', null)) s$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(44, 'photo', $q$select 'ok' from (select public.ee_photo_update({jA}, 'editing', 'https://drive.google.com/drive/folders/abc', 'raw files in folder')) s$q$, 'VAL:ok') || E'\n';
  rep := rep || pg_temp.t(45, 'admin', $q$select status || '|' || (editing_started_at is not null)::text || '|' || (editor_id = '00000000-0000-4000-8000-0000000000a8')::text || '|' || coalesce(drive_link, '') || '|' || coalesce(notes, '') from public.ee_photo_jobs where id = {jA}$q$, 'VAL:editing|true|true|https://drive.google.com/drive/folders/abc|raw files in folder') || E'\n';
  rep := rep || pg_temp.t(46, 'photo', $q$select 'ok' from (select public.ee_photo_update({jA}, 'ready_for_review', 'https://drive.google.com/drive/folders/abc', 'raw files in folder')) s$q$, 'VAL:ok') || E'\n';
  rep := rep || pg_temp.t(47, 'admin', $q$select status || '|' || (completed_at is not null)::text from public.ee_photo_jobs where id = {jA}$q$, 'VAL:ready_for_review|true') || E'\n';
  rep := rep || pg_temp.t(48, 'photo', $q$select 'ok' from (select public.ee_photo_update({jA}, 'delivered', null, null)) s$q$, 'ERROR:confirms delivery') || E'\n';
  rep := rep || pg_temp.t(49, 'photo', $q$select 'ok' from (select public.ee_photo_update({jA}, 'photos_pending', null, null)) s$q$, 'ERROR:confirms delivery') || E'\n';
  rep := rep || pg_temp.t(50, 'res', $q$with u as (update public.ee_photo_jobs set delivered_at = '2000-01-01', editing_started_at = '2000-01-01', completed_at = '2000-01-01' where id = {jA} returning (delivered_at is null and editing_started_at > '2001-01-01' and completed_at > '2001-01-01')::text as s) select s from u$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(51, 'res', $q$with u as (update public.ee_photo_jobs set editor_id = '00000000-0000-4000-8000-0000000000a3' where id = {jA} returning 1) select count(*)::text from u$q$, 'ERROR:active Photo Editor') || E'\n';
  rep := rep || pg_temp.t(60, 'ops', $q$with u as (update public.ee_photo_jobs set status = 'delivered' where id = {jA} returning 1) select count(*)::text from u$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(61, 'admin', $q$select j.status || '|' || (j.delivered_at is not null)::text || '|' || b.photo_status from public.ee_photo_jobs j join public.ee_bookings b on b.id = j.booking_id where j.id = {jA}$q$, 'VAL:delivered|true|delivered') || E'\n';
  rep := rep || pg_temp.t(62, 'photo', $q$select 'ok' from (select public.ee_photo_update({jA}, 'editing', null, null)) s$q$, 'ERROR:already delivered') || E'\n';
  rep := rep || pg_temp.t(70, 'ops', $q$with u as (update public.ee_bookings set photo_status = 'delivered' where id = {bkC} returning 1) select count(*)::text from u$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(71, 'admin', $q$select status || '|' || (delivered_at is not null)::text from public.ee_photo_jobs where id = {jC}$q$, 'VAL:delivered|true') || E'\n';
  rep := rep || pg_temp.t(72, 'res', $q$with u as (update public.ee_bookings set photo_status = 'pending' where id = {bkC} returning 1) select count(*)::text from u$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(73, 'admin', $q$select status || '|' || (delivered_at is null)::text || '|' || (select photo_status from public.ee_bookings where id = {bkC}) from public.ee_photo_jobs where id = {jC}$q$, 'VAL:ready_for_review|true|pending') || E'\n';
  rep := rep || pg_temp.t(74, 'ops', $q$with u as (update public.ee_photo_jobs set status = 'not_required' where id = {jD} returning 1) select count(*)::text from u$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(75, 'photo', $q$select count(*)::text from public.ee_photo_queue() where first_name = 'Dina'$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(76, 'admin', $q$select count(*)::text from public.ee_photo_queue() where first_name = 'Dina'$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(77, 'photo', $q$select 'ok' from (select public.ee_photo_update({jD}, 'editing', null, null)) s$q$, 'ERROR:could not be found') || E'\n';
  rep := rep || pg_temp.t(78, 'admin', $q$select photo_status from public.ee_bookings where id = {bkD}$q$, 'VAL:pending') || E'\n';
  rep := rep || pg_temp.t(80, 'mkt', $q$with u as (update public.ee_photo_jobs set notes = 'x' returning 1) select count(*)::text from u$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(81, 'insp', $q$with u as (update public.ee_photo_jobs set notes = 'x' returning 1) select count(*)::text from u$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(82, 'photo', $q$with u as (update public.ee_photo_jobs set notes = 'x' returning 1) select count(*)::text from u$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(83, 'anon', $q$with u as (update public.ee_photo_jobs set notes = 'x' returning 1) select count(*)::text from u$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(84, 'mkt', $q$with i as (insert into public.ee_photo_jobs (booking_id) values ({bkA}) returning 1) select count(*)::text from i$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(85, 'res', $q$with d as (delete from public.ee_photo_jobs returning 1) select count(*)::text from d$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(86, 'admin', $q$with d as (delete from public.ee_photo_jobs returning 1) select count(*)::text from d$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(87, 'res', $q$select 'ok' from (select public.ee_photo_update({jA}, 'editing', null, null)) s$q$, 'ERROR:Only the Photo Editor') || E'\n';
  rep := rep || pg_temp.t(88, 'admin', $q$select 'ok' from (select public.ee_photo_update({jA}, 'editing', null, null)) s$q$, 'ERROR:Only the Photo Editor') || E'\n';
  rep := rep || pg_temp.t(90, 'admin', $q$with u as (update public.ee_bookings set status = 'cancelled', cancellation_reason = 'test' where id = {bkB} returning 1) select count(*)::text from u$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(91, 'admin', $q$select count(*)::text from public.ee_photo_queue() where first_name = 'Customer'$q$, 'VAL:0') || E'\n';
  set local session_replication_role = replica;
  update public.ee_booking_days set service_date = service_date - interval '999 years' where booking_id = (select b.id from public.ee_bookings b join public.ee_clients c on c.id = b.client_id where c.name = 'Cora ZT');
  set local session_replication_role = origin;
  rep := rep || pg_temp.t(95, 'ops', $q$select overdue::text from public.ee_photo_queue() where first_name = 'Cora'$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(96, 'ops', $q$select overdue::text from public.ee_photo_queue() where first_name = 'Hana'$q$, 'VAL:false') || E'\n';
  reset role;
  total := array_length(string_to_array(btrim(rep, E'\n'), E'\n'), 1);
  fails := (select count(*) from regexp_matches(rep, 'FAIL', 'g'));
  raise exception E'PHOTOS RULES TEST: % checks, % failed\n%', total, fails, rep;
end
$do$;
