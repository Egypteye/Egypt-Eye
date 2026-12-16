-- Rules test for migration 026 (pricing responsibility and pricing requests).
-- Same method as the earlier rules tests: throwaway people and data, acts AS each
-- kind of user, ends with an intentional error so everything is rolled back.
-- The error text is the report: "PRICING RULES TEST: N checks, 0 failed".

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
    q := replace(q, '{res2}', '00000000-0000-4000-8000-0000000000b9');
    q := replace(q, '{old}', '00000000-0000-4000-8000-0000000000b8');
    q := replace(q, '{bk2}', 'current_setting(''t026.bk2'')::uuid');
    q := replace(q, '{bk}', 'current_setting(''t026.bk'')::uuid');
    q := replace(q, '{it}', 'public.ee_customer_itinerary(current_setting(''t026.bk'')::uuid)');
    q := replace(q, '{today}', '(now() at time zone ''Africa/Cairo'')::date');
    uid := case p_who
      when 'admin' then '00000000-0000-4000-8000-0000000000b1'
      when 'res'   then '00000000-0000-4000-8000-0000000000b2'
      when 'ops'   then '00000000-0000-4000-8000-0000000000b3'
      when 'mkt'   then '00000000-0000-4000-8000-0000000000b4'
      when 'photo' then '00000000-0000-4000-8000-0000000000b5'
      when 'insp'  then '00000000-0000-4000-8000-0000000000b6'
      when 'cust'  then '00000000-0000-4000-8000-0000000000b7'
      when 'res2'  then '00000000-0000-4000-8000-0000000000b9'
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
    ('00000000-0000-4000-8000-0000000000b8', 't-old@example.invalid'),
    ('00000000-0000-4000-8000-0000000000b9', 't-res2@example.invalid');
  insert into public.ee_staff (user_id, email, role, active) values
    ('00000000-0000-4000-8000-0000000000b1', 't-admin@example.invalid', 'admin', true),
    ('00000000-0000-4000-8000-0000000000b2', 't-res@example.invalid', 'reservations', true),
    ('00000000-0000-4000-8000-0000000000b3', 't-ops@example.invalid', 'operations', true),
    ('00000000-0000-4000-8000-0000000000b4', 't-mkt@example.invalid', 'marketing', true),
    ('00000000-0000-4000-8000-0000000000b5', 't-photo@example.invalid', 'photo_editor', true),
    ('00000000-0000-4000-8000-0000000000b6', 't-insp@example.invalid', 'inspector', true),
    ('00000000-0000-4000-8000-0000000000b8', 't-old@example.invalid', 'reservations', false),
    ('00000000-0000-4000-8000-0000000000b9', 't-res2@example.invalid', 'reservations', true);

  -- Setup (as the database owner: this is not the rule under test). Two open inquiries and one closed.
  insert into public.ee_clients (name) values ('T026 Guest');
  insert into public.ee_leads (name, client_id, status, closed_reason) values ('T026 Lead A', (select id from public.ee_clients where name = 'T026 Guest'), 'open', null);
  insert into public.ee_leads (name, client_id, status) values ('T026 Lead B', (select id from public.ee_clients where name = 'T026 Guest'), 'open');
  insert into public.ee_leads (name, client_id, status, closed_reason) values ('T026 Lead C', (select id from public.ee_clients where name = 'T026 Guest'), 'closed', 'T026 setup');
  perform set_config('t026.a', (select id::text from public.ee_leads where name = 'T026 Lead A'), true);
  perform set_config('t026.b', (select id::text from public.ee_leads where name = 'T026 Lead B'), true);
  perform set_config('t026.c', (select id::text from public.ee_leads where name = 'T026 Lead C'), true);

  rep := rep || pg_temp.t(1, 'res', $q$select public.ee_can_quote()::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(2, 'res2', $q$select public.ee_can_quote()::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(3, 'admin', $q$select public.ee_can_quote()::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(4, 'ops', $q$select public.ee_can_quote()::text$q$, 'VAL:false') || E'\n';
  rep := rep || pg_temp.t(5, 'mkt', $q$select public.ee_can_quote()::text$q$, 'VAL:false') || E'\n';
  rep := rep || pg_temp.t(6, 'photo', $q$select public.ee_can_quote()::text$q$, 'VAL:false') || E'\n';
  rep := rep || pg_temp.t(7, 'insp', $q$select public.ee_can_quote()::text$q$, 'VAL:false') || E'\n';
  rep := rep || pg_temp.t(8, 'old', $q$select public.ee_can_quote()::text$q$, 'VAL:false') || E'\n';
  rep := rep || pg_temp.t(9, 'cust', $q$select public.ee_can_quote()::text$q$, 'VAL:false') || E'\n';
  rep := rep || pg_temp.t(10, 'anon', $q$select public.ee_can_quote()::text$q$, 'VAL:false') || E'\n';
  rep := rep || pg_temp.t(11, 'res', $q$insert into public.ee_quotes (lead_id, amount_cents, note) values (current_setting('t026.a')::uuid, 100000, 'T026 first') returning version::text$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(12, 'ops', $q$insert into public.ee_quotes (lead_id, amount_cents) values (current_setting('t026.a')::uuid, 100000) returning 'x'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(13, 'insp', $q$insert into public.ee_quotes (lead_id, amount_cents) values (current_setting('t026.a')::uuid, 100000) returning 'x'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(14, 'res', $q$select public.ee_set_pricing_holder('{res}', true)::text$q$, 'ERROR:Only an admin') || E'\n';
  rep := rep || pg_temp.t(15, 'ops', $q$select public.ee_set_pricing_holder('{res}', true)::text$q$, 'ERROR:Only an admin') || E'\n';
  rep := rep || pg_temp.t(16, 'admin', $q$select public.ee_set_pricing_holder('{ops}', true)::text$q$, 'ERROR:Reservations person') || E'\n';
  rep := rep || pg_temp.t(17, 'admin', $q$select public.ee_set_pricing_holder('{old}', true)::text$q$, 'ERROR:Reservations person') || E'\n';
  rep := rep || pg_temp.t(18, 'admin', $q$select public.ee_set_pricing_holder('00000000-0000-4000-8000-000000000000', true)::text$q$, 'ERROR:not on the team') || E'\n';
  rep := rep || pg_temp.t(19, 'admin', $q$select public.ee_set_pricing_holder('{res}', true)::text = ''$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(20, 'admin', $q$select public.ee_set_pricing_holder('{res}', true)::text = ''$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(21, 'admin', $q$select count(*)::text from public.ee_responsibilities where kind = 'pricing' and ended_at is null$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(22, 'res', $q$select count(*)::text from public.ee_responsibilities$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(23, 'res2', $q$select count(*)::text from public.ee_responsibilities$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(24, 'ops', $q$select count(*)::text from public.ee_responsibilities$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(25, 'insp', $q$select count(*)::text from public.ee_responsibilities$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(26, 'res', $q$select string_agg(name, ',') from public.ee_pricing_holders()$q$, 'MATCH:t-res') || E'\n';
  rep := rep || pg_temp.t(27, 'res2', $q$select count(*)::text from public.ee_pricing_holders()$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(28, 'ops', $q$select count(*)::text from public.ee_pricing_holders()$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(29, 'res', $q$update public.ee_responsibilities set ended_at = now() returning 'x'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(30, 'res', $q$insert into public.ee_responsibilities (user_id, kind) values ('{res2}', 'pricing') returning 'x'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(31, 'admin', $q$insert into public.ee_responsibilities (user_id, kind) values ('{res2}', 'pricing') returning 'x'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(32, 'admin', $q$delete from public.ee_responsibilities returning 'x'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(33, 'res', $q$select public.ee_can_quote()::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(34, 'res2', $q$select public.ee_can_quote()::text$q$, 'VAL:false') || E'\n';
  rep := rep || pg_temp.t(35, 'admin', $q$select public.ee_can_quote()::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(36, 'res2', $q$insert into public.ee_quotes (lead_id, amount_cents) values (current_setting('t026.a')::uuid, 100000) returning 'x'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(37, 'res', $q$insert into public.ee_quotes (lead_id, amount_cents, note) values (current_setting('t026.a')::uuid, 120000, 'T026 second') returning version::text$q$, 'VAL:2') || E'\n';
  rep := rep || pg_temp.t(38, 'admin', $q$insert into public.ee_quotes (lead_id, amount_cents, note) values (current_setting('t026.a')::uuid, 130000, 'T026 third') returning version::text$q$, 'VAL:3') || E'\n';
  rep := rep || pg_temp.t(39, 'res2', $q$select count(*)::text from public.ee_quotes where lead_id = current_setting('t026.a')::uuid$q$, 'VAL:3') || E'\n';
  rep := rep || pg_temp.t(40, 'res2', $q$update public.ee_quotes set amount_cents = 1 returning 'x'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(41, 'admin', $q$delete from public.ee_quotes returning 'x'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(42, 'res2', $q$select (public.ee_request_pricing(current_setting('t026.b')::uuid, 'high', current_date + 2, 'T026 needs a 5 day price', 'see itinerary link') is not null)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(43, 'res2', $q$select status || '/' || priority || '/' || requested_by_name from public.ee_pricing_requests where lead_id = current_setting('t026.b')::uuid$q$, 'MATCH:^requested/high/t-res2') || E'\n';
  rep := rep || pg_temp.t(44, 'res2', $q$select public.ee_request_pricing(current_setting('t026.b')::uuid)::text$q$, 'ERROR:already exists') || E'\n';
  rep := rep || pg_temp.t(45, 'res', $q$select public.ee_request_pricing(current_setting('t026.b')::uuid)::text$q$, 'ERROR:already exists') || E'\n';
  rep := rep || pg_temp.t(46, 'res', $q$select public.ee_request_pricing(current_setting('t026.c')::uuid)::text$q$, 'ERROR:open inquiry') || E'\n';
  rep := rep || pg_temp.t(47, 'res', $q$select public.ee_request_pricing('00000000-0000-4000-8000-000000000000')::text$q$, 'ERROR:does not exist') || E'\n';
  rep := rep || pg_temp.t(48, 'res', $q$select public.ee_request_pricing(current_setting('t026.a')::uuid, 'whenever')::text$q$, 'ERROR:Unknown priority') || E'\n';
  rep := rep || pg_temp.t(49, 'ops', $q$select public.ee_request_pricing(current_setting('t026.a')::uuid)::text$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(50, 'mkt', $q$select public.ee_request_pricing(current_setting('t026.a')::uuid)::text$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(51, 'photo', $q$select public.ee_request_pricing(current_setting('t026.a')::uuid)::text$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(52, 'insp', $q$select public.ee_request_pricing(current_setting('t026.a')::uuid)::text$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(53, 'old', $q$select public.ee_request_pricing(current_setting('t026.a')::uuid)::text$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(54, 'cust', $q$select public.ee_request_pricing(current_setting('t026.a')::uuid)::text$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(55, 'anon', $q$select public.ee_request_pricing(current_setting('t026.a')::uuid)::text$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(56, 'res', $q$insert into public.ee_pricing_requests (lead_id) values (current_setting('t026.c')::uuid) returning 'x'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(57, 'admin', $q$update public.ee_pricing_requests set status = 'quoted' returning 'x'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(58, 'admin', $q$delete from public.ee_pricing_requests returning 'x'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(59, 'res', $q$select count(*)::text from public.ee_pricing_requests where lead_id = current_setting('t026.b')::uuid$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(60, 'res2', $q$select count(*)::text from public.ee_pricing_requests where lead_id = current_setting('t026.b')::uuid$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(61, 'admin', $q$select count(*)::text from public.ee_pricing_requests where lead_id = current_setting('t026.b')::uuid$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(62, 'insp', $q$select count(*)::text from public.ee_pricing_requests where lead_id = current_setting('t026.b')::uuid$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(63, 'ops', $q$select count(*)::text from public.ee_pricing_requests where lead_id = current_setting('t026.b')::uuid$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(64, 'mkt', $q$select count(*)::text from public.ee_pricing_requests where lead_id = current_setting('t026.b')::uuid$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(65, 'photo', $q$select count(*)::text from public.ee_pricing_requests where lead_id = current_setting('t026.b')::uuid$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(66, 'old', $q$select count(*)::text from public.ee_pricing_requests where lead_id = current_setting('t026.b')::uuid$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(67, 'cust', $q$select count(*)::text from public.ee_pricing_requests where lead_id = current_setting('t026.b')::uuid$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(68, 'res', $q$select count(*)::text from public.ee_pricing_events$q$, 'GE:1') || E'\n';
  rep := rep || pg_temp.t(69, 'insp', $q$select count(*)::text from public.ee_pricing_events$q$, 'GE:1') || E'\n';
  rep := rep || pg_temp.t(70, 'ops', $q$select count(*)::text from public.ee_pricing_events$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(71, 'mkt', $q$select count(*)::text from public.ee_pricing_events$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(72, 'photo', $q$select count(*)::text from public.ee_pricing_events$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(73, 'res2', $q$select public.ee_start_pricing((select id from public.ee_pricing_requests where lead_id = current_setting('t026.b')::uuid and status <> 'cancelled'))::text$q$, 'ERROR:responsible for pricing') || E'\n';
  rep := rep || pg_temp.t(74, 'ops', $q$select public.ee_start_pricing((select id from public.ee_pricing_requests where lead_id = current_setting('t026.b')::uuid and status <> 'cancelled'))::text$q$, 'ERROR:responsible for pricing') || E'\n';
  rep := rep || pg_temp.t(75, 'insp', $q$select public.ee_start_pricing((select id from public.ee_pricing_requests where lead_id = current_setting('t026.b')::uuid and status <> 'cancelled'))::text$q$, 'ERROR:responsible for pricing') || E'\n';
  rep := rep || pg_temp.t(76, 'res', $q$select public.ee_start_pricing('00000000-0000-4000-8000-000000000000')::text$q$, 'ERROR:does not exist') || E'\n';
  rep := rep || pg_temp.t(77, 'res', $q$select public.ee_start_pricing((select id from public.ee_pricing_requests where lead_id = current_setting('t026.b')::uuid and status <> 'cancelled'))::text = ''$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(78, 'res', $q$select status || '/' || picked_by_name from public.ee_pricing_requests where lead_id = current_setting('t026.b')::uuid$q$, 'MATCH:^in_progress/t-res') || E'\n';
  rep := rep || pg_temp.t(79, 'res', $q$select public.ee_start_pricing((select id from public.ee_pricing_requests where lead_id = current_setting('t026.b')::uuid and status <> 'cancelled'))::text$q$, 'ERROR:not waiting') || E'\n';
  rep := rep || pg_temp.t(80, 'res2', $q$insert into public.ee_quotes (lead_id, amount_cents) values (current_setting('t026.b')::uuid, 99900) returning 'x'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(81, 'res', $q$insert into public.ee_quotes (lead_id, amount_cents, note) values (current_setting('t026.b')::uuid, 99900, 'T026 B quote') returning version::text$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(82, 'res2', $q$select status || '/' || (quote_id is not null)::text from public.ee_pricing_requests where lead_id = current_setting('t026.b')::uuid$q$, 'VAL:quoted/true') || E'\n';
  rep := rep || pg_temp.t(83, 'res2', $q$select string_agg(kind, ',' order by at, id) from public.ee_pricing_events where request_id = (select id from public.ee_pricing_requests where lead_id = current_setting('t026.b')::uuid and status <> 'cancelled')$q$, 'VAL:requested,started,quoted') || E'\n';
  rep := rep || pg_temp.t(85, 'ops', $q$select public.ee_request_revision((select id from public.ee_pricing_requests where lead_id = current_setting('t026.b')::uuid and status <> 'cancelled'), 'x')::text$q$, 'ERROR:Only Reservations') || E'\n';
  rep := rep || pg_temp.t(86, 'res2', $q$select public.ee_request_revision((select id from public.ee_pricing_requests where lead_id = current_setting('t026.b')::uuid and status <> 'cancelled'), '   ')::text$q$, 'ERROR:Say what should change') || E'\n';
  rep := rep || pg_temp.t(87, 'res2', $q$select public.ee_request_revision((select id from public.ee_pricing_requests where lead_id = current_setting('t026.b')::uuid and status <> 'cancelled'), 'T026 customer wants cheaper')::text = ''$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(88, 'res2', $q$select status || '/' || revision_count from public.ee_pricing_requests where lead_id = current_setting('t026.b')::uuid$q$, 'VAL:revision_requested/1') || E'\n';
  rep := rep || pg_temp.t(89, 'res2', $q$select public.ee_request_revision((select id from public.ee_pricing_requests where lead_id = current_setting('t026.b')::uuid and status <> 'cancelled'), 'again')::text$q$, 'ERROR:once a price has been returned') || E'\n';
  rep := rep || pg_temp.t(90, 'res2', $q$select public.ee_start_pricing((select id from public.ee_pricing_requests where lead_id = current_setting('t026.b')::uuid and status <> 'cancelled'))::text$q$, 'ERROR:responsible for pricing') || E'\n';
  rep := rep || pg_temp.t(91, 'admin', $q$select public.ee_start_pricing((select id from public.ee_pricing_requests where lead_id = current_setting('t026.b')::uuid and status <> 'cancelled'))::text = ''$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(92, 'res', $q$insert into public.ee_quotes (lead_id, amount_cents, note) values (current_setting('t026.b')::uuid, 89900, 'T026 B quote 2') returning version::text$q$, 'VAL:2') || E'\n';
  rep := rep || pg_temp.t(93, 'res2', $q$select status from public.ee_pricing_requests where lead_id = current_setting('t026.b')::uuid$q$, 'VAL:quoted') || E'\n';
  rep := rep || pg_temp.t(94, 'res2', $q$select count(*)::text from public.ee_quotes where lead_id = current_setting('t026.b')::uuid$q$, 'VAL:2') || E'\n';
  rep := rep || pg_temp.t(95, 'res2', $q$select (quote_id = (select id from public.ee_quotes where lead_id = current_setting('t026.b')::uuid and version = 2))::text from public.ee_pricing_requests where lead_id = current_setting('t026.b')::uuid$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(96, 'res2', $q$select public.ee_cancel_pricing_request((select id from public.ee_pricing_requests where lead_id = current_setting('t026.b')::uuid and status <> 'cancelled'), 'x')::text$q$, 'ERROR:Only a request that has not been answered') || E'\n';
  rep := rep || pg_temp.t(97, 'res2', $q$select public.ee_request_revision((select id from public.ee_pricing_requests where lead_id = current_setting('t026.b')::uuid and status <> 'cancelled'), 'one more change')::text = ''$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(98, 'res', $q$select public.ee_cancel_pricing_request((select id from public.ee_pricing_requests where lead_id = current_setting('t026.b')::uuid and status <> 'cancelled'), 'T026 not needed')::text$q$, 'ERROR:Only the person who asked') || E'\n';
  rep := rep || pg_temp.t(99, 'ops', $q$select public.ee_cancel_pricing_request((select id from public.ee_pricing_requests where lead_id = current_setting('t026.b')::uuid and status <> 'cancelled'), 'T026 not needed')::text$q$, 'ERROR:Only Reservations') || E'\n';
  rep := rep || pg_temp.t(100, 'res2', $q$select public.ee_cancel_pricing_request((select id from public.ee_pricing_requests where lead_id = current_setting('t026.b')::uuid and status <> 'cancelled'), '')::text$q$, 'ERROR:Give a reason') || E'\n';
  rep := rep || pg_temp.t(101, 'res2', $q$select public.ee_cancel_pricing_request((select id from public.ee_pricing_requests where lead_id = current_setting('t026.b')::uuid and status <> 'cancelled'), 'T026 not needed')::text = ''$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(102, 'res2', $q$select (select count(*) from public.ee_pricing_requests where lead_id = current_setting('t026.b')::uuid and status = 'cancelled')::text$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(103, 'res2', $q$select (public.ee_request_pricing(current_setting('t026.b')::uuid, 'urgent') is not null)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(104, 'res2', $q$select count(*)::text from public.ee_quotes where lead_id = current_setting('t026.b')::uuid$q$, 'VAL:2') || E'\n';
  rep := rep || pg_temp.t(105, 'res', $q$select public.ee_set_pricing_holder('{res}', false)::text$q$, 'ERROR:Only an admin') || E'\n';
  rep := rep || pg_temp.t(106, 'admin', $q$select public.ee_set_pricing_holder('{res}', false)::text = ''$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(107, 'admin', $q$select count(*)::text from public.ee_responsibilities where ended_at is not null and ended_by_name is not null$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(108, 'res2', $q$select public.ee_can_quote()::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(109, 'res', $q$select public.ee_can_quote()::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(110, 'admin', $q$select public.ee_set_pricing_holder('{res2}', true)::text = ''$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(111, 'res', $q$select public.ee_can_quote()::text$q$, 'VAL:false') || E'\n';
  rep := rep || pg_temp.t(112, 'res2', $q$select public.ee_can_quote()::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(113, 'admin', $q$select count(*)::text from public.ee_responsibilities where kind = 'pricing'$q$, 'VAL:2') || E'\n';
  rep := rep || pg_temp.t(114, 'admin', $q$select count(*)::text from pg_proc where pronamespace = 'public'::regnamespace and proname in ('ee_holds','ee_pricing_configured','ee_can_quote','ee_pricing_holders','ee_set_pricing_holder','ee_request_pricing','ee_start_pricing','ee_request_revision','ee_cancel_pricing_request','ee_quotes_answer_request') and prosecdef and proconfig @> array['search_path=public, pg_temp']$q$, 'VAL:10') || E'\n';
  rep := rep || pg_temp.t(115, 'anon', $q$select public.ee_can_quote()::text$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(116, 'anon', $q$select public.ee_set_pricing_holder('{res}', true)::text$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(117, 'res', $q$select public.ee_quotes_answer_request()::text$q$, 'ERROR') || E'\n';

  reset role;
  total := array_length(string_to_array(btrim(rep, E'\n'), E'\n'), 1);
  fails := (select count(*) from regexp_matches(rep, 'FAIL', 'g'));
  raise exception E'PRICING RULES TEST: % checks, % failed\n%', total, fails, rep;
end
$do$;
