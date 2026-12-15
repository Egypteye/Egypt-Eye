-- Rules test for migration 021 (waiting on others).
-- Same method as the earlier rules tests: throwaway people and data, acts AS each
-- kind of user, ends with an intentional error so everything is rolled back.
-- The error text is the report: "WAITING RULES TEST: N checks, 0 failed".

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
    q := replace(q, '{bk}', 'current_setting(''t021.bk'')::uuid');
    q := replace(q, '{bk2}', 'current_setting(''t021.bk2'')::uuid');
    q := replace(q, '{wl}', 'current_setting(''t021.wl'')::uuid');
    q := replace(q, '{ld2}', 'current_setting(''t021.ld2'')::uuid');
    q := replace(q, '{ld}', 'current_setting(''t021.ld'')::uuid');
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

  -- One booking, one cancelled booking, one inquiry and one lost inquiry (made the normal way).
  rep := rep || pg_temp.t(901, 'admin', $q$insert into public.ee_clients (name, phone) values ('T021 Guest', '+20 100 555 0211') returning 'ok'$q$, 'VAL:ok') || E'\n';
  rep := rep || pg_temp.t(902, 'admin', $q$select public.ee_create_booking((select id from public.ee_clients where name = 'T021 Guest'), 'confirmed', 'Tour', 2, 10000, 5000, {today} + 3, {today} + 4, 'Giza', null, 'T021 A')$q$, 'MATCH:^EE-') || E'\n';
  rep := rep || pg_temp.t(903, 'admin', $q$select public.ee_create_booking((select id from public.ee_clients where name = 'T021 Guest'), 'inquiry', 'Tour', 2, 10000, 0, {today} + 5, {today} + 6, 'Giza', null, 'T021 B')$q$, 'MATCH:^EE-') || E'\n';
  rep := rep || pg_temp.t(904, 'res', $q$select (public.ee_intake('{"name":"T021 Zara Lead","phone":"+201000021021","platform":"WhatsApp","next_followup_on":"2099-01-01"}'::jsonb) is not null)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(905, 'res', $q$select (public.ee_intake('{"name":"T021 Lost Lead","phone":"+201000021022","platform":"WhatsApp","next_followup_on":"2099-01-01"}'::jsonb) is not null)::text$q$, 'VAL:true') || E'\n';
  perform set_config('t021.bk', (select b.id::text from public.ee_bookings b where b.ref = (select b2.ref from public.ee_bookings b2 join public.ee_clients c on c.id = b2.client_id where c.name = 'T021 Guest' and b2.status = 'confirmed' limit 1)), true);
  perform set_config('t021.bk2', (select b.id::text from public.ee_bookings b join public.ee_clients c on c.id = b.client_id where c.name = 'T021 Guest' and b.status = 'inquiry' limit 1), true);
  perform set_config('t021.ld', (select l.id::text from public.ee_leads l where l.name = 'T021 Zara Lead' limit 1), true);
  perform set_config('t021.ld2', (select l.id::text from public.ee_leads l where l.name = 'T021 Lost Lead' limit 1), true);
  -- finish them off the normal way (Admin may change status)
  -- finish two of them off (as the database owner: this is setup, not the rule under test)
  update public.ee_bookings set status = 'cancelled', cancellation_reason = 'T021 setup' where id = current_setting('t021.bk2')::uuid;
  update public.ee_leads set status = 'closed', closed_reason = 'T021 setup', next_followup_on = null where id = current_setting('t021.ld2')::uuid;


  rep := rep || pg_temp.t(1, 'res', $q$select (public.ee_wait_set('booking', {bk}, 'person', '{ops}', null, 'Need the driver list') is not null)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(2, 'res', $q$select count(*)::text from public.ee_waiting where record_id = {bk} and cleared_at is null$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(3, 'res', $q$select on_label from public.ee_waiting where record_id = {bk} and cleared_at is null$q$, 'VAL:t-ops') || E'\n';
  rep := rep || pg_temp.t(4, 'res', $q$select (set_by = '{res}' and on_user = '{ops}' and record_kind = 'booking')::text from public.ee_waiting where record_id = {bk} and cleared_at is null$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(5, 'res', $q$select record_label from public.ee_waiting where record_id = {bk} and cleared_at is null$q$, 'MATCH:^EE-') || E'\n';
  rep := rep || pg_temp.t(6, 'res', $q$select note from public.ee_waiting where record_id = {bk} and cleared_at is null$q$, 'VAL:Need the driver list') || E'\n';
  rep := rep || pg_temp.t(7, 'ops', $q$select count(*)::text from public.ee_waiting where record_id = {bk}$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(8, 'admin', $q$select count(*)::text from public.ee_waiting where record_id = {bk}$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(9, 'insp', $q$select count(*)::text from public.ee_waiting where record_id = {bk}$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(10, 'mkt', $q$select count(*)::text from public.ee_waiting$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(11, 'photo', $q$select count(*)::text from public.ee_waiting$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(12, 'cust', $q$select count(*)::text from public.ee_waiting$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(13, 'old', $q$select count(*)::text from public.ee_waiting$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(14, 'anon', $q$select count(*)::text from public.ee_waiting$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(15, 'res', $q$select (public.ee_wait_set('booking', {bk}, 'management', null, null, null) is not null)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(16, 'res', $q$select count(*)::text from public.ee_waiting where record_id = {bk} and cleared_at is null$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(17, 'res', $q$select count(*)::text from public.ee_waiting where record_id = {bk}$q$, 'VAL:2') || E'\n';
  rep := rep || pg_temp.t(18, 'res', $q$select on_label from public.ee_waiting where record_id = {bk} and cleared_at is null$q$, 'VAL:Management') || E'\n';
  rep := rep || pg_temp.t(19, 'res', $q$select (clear_note = 'Replaced by a new mark' and cleared_by = '{res}')::text from public.ee_waiting where record_id = {bk} and on_kind = 'person'$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(20, 'res', $q$select note is null from public.ee_waiting where record_id = {bk} and cleared_at is null$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(21, 'ops', $q$select (public.ee_wait_set('booking', {bk}, 'external', null, '  Hotel Nile  ', 'Waiting for the room list') is not null)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(22, 'ops', $q$select on_label from public.ee_waiting where record_id = {bk} and cleared_at is null$q$, 'VAL:Hotel Nile') || E'\n';
  rep := rep || pg_temp.t(23, 'ops', $q$select count(*)::text from public.ee_waiting where record_id = {bk}$q$, 'VAL:3') || E'\n';
  rep := rep || pg_temp.t(24, 'res', $q$select public.ee_wait_set('booking', {bk}, 'external', null, '   ', null)::text$q$, 'ERROR:Write who it is waiting on') || E'\n';
  rep := rep || pg_temp.t(25, 'res', $q$select public.ee_wait_set('booking', {bk}, 'external', null, null, null)::text$q$, 'ERROR:Write who it is waiting on') || E'\n';
  rep := rep || pg_temp.t(26, 'res', $q$select public.ee_wait_set('booking', {bk}, 'external', null, repeat('x', 81), null)::text$q$, 'ERROR:too long') || E'\n';
  rep := rep || pg_temp.t(27, 'res', $q$select public.ee_wait_set('booking', {bk}, 'external', '{ops}', 'Someone', null)::text$q$, 'ERROR:written by name') || E'\n';
  rep := rep || pg_temp.t(28, 'res', $q$select public.ee_wait_set('booking', {bk}, 'management', '{ops}', null, null)::text$q$, 'ERROR:not a named person') || E'\n';
  rep := rep || pg_temp.t(29, 'res', $q$select public.ee_wait_set('booking', {bk}, 'person', null, null, null)::text$q$, 'ERROR:Choose who it is waiting on') || E'\n';
  rep := rep || pg_temp.t(30, 'res', $q$select public.ee_wait_set('booking', {bk}, 'person', '{old}', null, null)::text$q$, 'ERROR:not an active team member') || E'\n';
  rep := rep || pg_temp.t(31, 'res', $q$select public.ee_wait_set('booking', {bk}, 'person', '{cust}', null, null)::text$q$, 'ERROR:not an active team member') || E'\n';
  rep := rep || pg_temp.t(32, 'res', $q$select public.ee_wait_set('booking', {bk}, 'person', '00000000-0000-4000-8000-000000000000', null, null)::text$q$, 'ERROR:not an active team member') || E'\n';
  rep := rep || pg_temp.t(33, 'res', $q$select public.ee_wait_set('booking', {bk}, 'friend', null, 'x', null)::text$q$, 'ERROR:Choose a team member') || E'\n';
  rep := rep || pg_temp.t(34, 'res', $q$select public.ee_wait_set('booking', {bk}, null, null, 'x', null)::text$q$, 'ERROR:Choose a team member') || E'\n';
  rep := rep || pg_temp.t(35, 'res', $q$select public.ee_wait_set('booking', {bk}, 'management', null, null, repeat('n', 301))::text$q$, 'ERROR:too long') || E'\n';
  rep := rep || pg_temp.t(36, 'res', $q$select public.ee_wait_set('customer', {bk}, 'management', null, null, null)::text$q$, 'ERROR:Only a booking or an inquiry') || E'\n';
  rep := rep || pg_temp.t(37, 'res', $q$select public.ee_wait_set(null, {bk}, 'management', null, null, null)::text$q$, 'ERROR:Only a booking or an inquiry') || E'\n';
  rep := rep || pg_temp.t(38, 'res', $q$select public.ee_wait_set('booking', '00000000-0000-4000-8000-000000000000', 'management', null, null, null)::text$q$, 'ERROR:does not exist') || E'\n';
  rep := rep || pg_temp.t(39, 'res', $q$select public.ee_wait_set('booking', {ld}, 'management', null, null, null)::text$q$, 'ERROR:does not exist') || E'\n';
  rep := rep || pg_temp.t(40, 'res', $q$select public.ee_wait_set('booking', {bk2}, 'management', null, null, null)::text$q$, 'ERROR:already finished') || E'\n';
  rep := rep || pg_temp.t(41, 'res', $q$select public.ee_wait_set('lead', {ld2}, 'management', null, null, null)::text$q$, 'ERROR:already finished') || E'\n';
  rep := rep || pg_temp.t(42, 'res', $q$select count(*)::text from public.ee_waiting where record_id in ({bk2}, {ld2})$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(43, 'res', $q$select count(*)::text from public.ee_waiting where record_id = {bk}$q$, 'VAL:3') || E'\n';
  rep := rep || pg_temp.t(44, 'res', $q$select (public.ee_wait_set('lead', {ld}, 'external', null, 'The customer', 'Waiting for passport details') is not null)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(45, 'res', $q$select record_label from public.ee_waiting where record_id = {ld} and cleared_at is null$q$, 'VAL:Inquiry from T021') || E'\n';
  rep := rep || pg_temp.t(46, 'admin', $q$select (public.ee_wait_set('lead', {ld}, 'person', '{res}', null, null) is not null)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(47, 'admin', $q$select on_label from public.ee_waiting where record_id = {ld} and cleared_at is null$q$, 'VAL:t-res') || E'\n';
  rep := rep || pg_temp.t(48, 'res', $q$select count(*)::text from public.ee_waiting where record_id = {ld}$q$, 'VAL:2') || E'\n';
  rep := rep || pg_temp.t(49, 'ops', $q$select count(*)::text from public.ee_waiting where record_kind = 'lead'$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(50, 'ops', $q$select count(*)::text from public.ee_waiting where record_kind = 'booking' and record_id = {bk}$q$, 'VAL:3') || E'\n';
  rep := rep || pg_temp.t(51, 'insp', $q$select count(*)::text from public.ee_waiting where record_id = {ld}$q$, 'VAL:2') || E'\n';
  rep := rep || pg_temp.t(52, 'ops', $q$select public.ee_wait_set('lead', {ld}, 'management', null, null, null)::text$q$, 'ERROR:cannot mark this kind') || E'\n';
  rep := rep || pg_temp.t(53, 'insp', $q$select public.ee_wait_set('booking', {bk}, 'management', null, null, null)::text$q$, 'ERROR:cannot mark this kind') || E'\n';
  rep := rep || pg_temp.t(54, 'insp', $q$select public.ee_wait_set('lead', {ld}, 'management', null, null, null)::text$q$, 'ERROR:cannot mark this kind') || E'\n';
  rep := rep || pg_temp.t(55, 'mkt', $q$select public.ee_wait_set('booking', {bk}, 'management', null, null, null)::text$q$, 'ERROR:cannot mark this kind') || E'\n';
  rep := rep || pg_temp.t(56, 'photo', $q$select public.ee_wait_set('booking', {bk}, 'management', null, null, null)::text$q$, 'ERROR:cannot mark this kind') || E'\n';
  rep := rep || pg_temp.t(57, 'cust', $q$select public.ee_wait_set('booking', {bk}, 'management', null, null, null)::text$q$, 'ERROR:active team members') || E'\n';
  rep := rep || pg_temp.t(58, 'old', $q$select public.ee_wait_set('booking', {bk}, 'management', null, null, null)::text$q$, 'ERROR:active team members') || E'\n';
  rep := rep || pg_temp.t(59, 'anon', $q$select public.ee_wait_set('booking', {bk}, 'management', null, null, null)::text$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(60, 'res', $q$select count(*)::text from public.ee_waiting where record_id = {bk}$q$, 'VAL:3') || E'\n';
  rep := rep || pg_temp.t(61, 'res', $q$select on_label from public.ee_waiting where record_id = {bk} and cleared_at is null$q$, 'VAL:Hotel Nile') || E'\n';
  rep := rep || pg_temp.t(62, 'insp', $q$select public.ee_wait_clear((select id from public.ee_waiting where record_id = {bk} and cleared_at is null))::text$q$, 'ERROR:cannot clear') || E'\n';
  rep := rep || pg_temp.t(63, 'mkt', $q$select public.ee_wait_clear((select id from public.ee_waiting where record_id = {bk} and cleared_at is null))::text$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(64, 'photo', $q$select public.ee_wait_clear((select id from public.ee_waiting where record_id = {bk} and cleared_at is null))::text$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(65, 'anon', $q$select public.ee_wait_clear('00000000-0000-4000-8000-000000000000')::text$q$, 'ERROR') || E'\n';
  perform set_config('t021.wl', (select id::text from public.ee_waiting where record_id = current_setting('t021.ld')::uuid and cleared_at is null), true);
  rep := rep || pg_temp.t(66, 'ops', $q$select public.ee_wait_clear({wl})::text$q$, 'ERROR:cannot clear') || E'\n';
  rep := rep || pg_temp.t(67, 'ops', $q$select public.ee_wait_clear('00000000-0000-4000-8000-000000000000')::text$q$, 'ERROR:no longer marked') || E'\n';
  rep := rep || pg_temp.t(68, 'ops', $q$select public.ee_wait_clear((select id from public.ee_waiting where record_id = {bk} and cleared_at is null), repeat('n', 301))::text$q$, 'ERROR:too long') || E'\n';
  rep := rep || pg_temp.t(69, 'ops', $q$select count(*)::text from public.ee_waiting where record_id = {bk} and cleared_at is null$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(70, 'ops', $q$select (public.ee_wait_clear((select id from public.ee_waiting where record_id = {bk} and cleared_at is null), 'Room list arrived') ::text)$q$, 'VAL:') || E'\n';
  rep := rep || pg_temp.t(71, 'ops', $q$select count(*)::text from public.ee_waiting where record_id = {bk} and cleared_at is null$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(72, 'ops', $q$select count(*)::text from public.ee_waiting where record_id = {bk}$q$, 'VAL:3') || E'\n';
  rep := rep || pg_temp.t(73, 'res', $q$select (clear_note = 'Room list arrived' and cleared_by = '{ops}' and cleared_at is not null)::text from public.ee_waiting where record_id = {bk} and on_kind = 'external'$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(74, 'ops', $q$select public.ee_wait_clear((select id from public.ee_waiting where record_id = {bk} and on_kind = 'external'))::text$q$, 'ERROR:no longer marked') || E'\n';
  rep := rep || pg_temp.t(75, 'res', $q$select (public.ee_wait_set('booking', {bk}, 'management', null, null, 'Again') is not null)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(76, 'res', $q$select count(*)::text from public.ee_waiting where record_id = {bk}$q$, 'VAL:4') || E'\n';
  rep := rep || pg_temp.t(77, 'admin', $q$select (public.ee_wait_clear((select id from public.ee_waiting where record_id = {ld} and cleared_at is null)) ::text)$q$, 'VAL:') || E'\n';
  rep := rep || pg_temp.t(78, 'admin', $q$select count(*)::text from public.ee_waiting where cleared_at is null and record_id in ({bk}, {ld})$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(79, 'res', $q$insert into public.ee_waiting (record_kind, record_id, record_label, on_kind, on_label, set_by) values ('booking', {bk}, 'x', 'management', 'Management', '{res}') returning 'x'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(80, 'admin', $q$insert into public.ee_waiting (record_kind, record_id, record_label, on_kind, on_label, set_by) values ('booking', {bk}, 'x', 'management', 'Management', '{adm}') returning 'x'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(81, 'res', $q$update public.ee_waiting set cleared_at = now(), cleared_by = '{res}' where record_id = {bk} returning 'x'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(82, 'admin', $q$update public.ee_waiting set note = 'edited' where record_id = {bk} returning 'x'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(83, 'res', $q$delete from public.ee_waiting where record_id = {bk} returning 'x'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(84, 'admin', $q$delete from public.ee_waiting returning 'x'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(85, 'admin', $q$truncate public.ee_waiting$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(86, 'res', $q$select count(*)::text from public.ee_waiting where record_id = {bk}$q$, 'VAL:4') || E'\n';
  rep := rep || pg_temp.t(87, 'res', $q$select array_to_string(public.ee_wait_roles('booking'), ',')$q$, 'VAL:admin,reservations,operations') || E'\n';
  rep := rep || pg_temp.t(88, 'res', $q$select array_to_string(public.ee_wait_roles('lead'), ',')$q$, 'VAL:admin,reservations') || E'\n';
  rep := rep || pg_temp.t(89, 'res', $q$select coalesce(array_to_string(public.ee_wait_roles('customer'), ','), 'none')$q$, 'VAL:') || E'\n';
  rep := rep || pg_temp.t(90, 'anon', $q$select array_to_string(public.ee_wait_roles('booking'), ',')$q$, 'ERROR') || E'\n';

  reset role;
  total := array_length(string_to_array(btrim(rep, E'\n'), E'\n'), 1);
  fails := (select count(*) from regexp_matches(rep, 'FAIL', 'g'));
  raise exception E'WAITING RULES TEST: % checks, % failed\n%', total, fails, rep;
end
$do$;
