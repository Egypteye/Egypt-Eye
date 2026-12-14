-- Rules test for migration 013 (who created each Customer, Lead and Booking).
-- Same method as the earlier rules tests: throwaway people and data, acts AS each
-- kind of user, ends with an intentional error so everything is rolled back.
-- The error text is the report: "CREATOR RULES TEST: N checks, 0 failed".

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
    ('00000000-0000-4000-8000-0000000000a1', 'c-admin@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a2', 'c-res@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a3', 'c-ops@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a5', 'c-customer@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a6', 'c-mkt@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a7', 'c-insp@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a8', 'c-photo@example.invalid');
  insert into public.ee_staff (user_id, email, name, role, active) values
    ('00000000-0000-4000-8000-0000000000a1', 'c-admin@example.invalid', 'Ada Admin', 'admin', true),
    ('00000000-0000-4000-8000-0000000000a2', 'c-res@example.invalid', 'Rita Res', 'reservations', true),
    ('00000000-0000-4000-8000-0000000000a3', 'c-ops@example.invalid', 'Omar Ops', 'operations', true),
    ('00000000-0000-4000-8000-0000000000a6', 'c-mkt@example.invalid', 'Mona Mkt', 'marketing', true),
    ('00000000-0000-4000-8000-0000000000a7', 'c-insp@example.invalid', 'Ines Insp', 'inspector', true),
    ('00000000-0000-4000-8000-0000000000a8', 'c-photo@example.invalid', 'Pia Photo', 'photo_editor', true);

  -- 1. Rita (Reservations) creates a customer, an inquiry and a booking through the unified form.
  rep := rep || pg_temp.t(1, 'res', $q$select (public.ee_intake('{"name":"Cre One","email":"cre-one@example.invalid","platform":"WhatsApp","pax":2,"booking":{"service_type":"Photoshoot","total_cents":50000,"deposit_cents":0,"start":"2999-03-01","end":"2999-03-02"}}'::jsonb)) ->> 'booking_ref' is not null$q$, 'VAL:true') || E'\n';
  perform set_config('t.cl', (select id::text from public.ee_clients where name = 'Cre One'), true);
  perform set_config('t.ld', (select id::text from public.ee_leads where name = 'Cre One' order by created_at limit 1), true);
  perform set_config('t.bk', (select id::text from public.ee_bookings where client_id = current_setting('t.cl')::uuid), true);
  rep := rep || pg_temp.t(2, 'admin', $q$select (created_by = '00000000-0000-4000-8000-0000000000a2')::text || '|' || created_by_name || '|' || (created_at > now() - interval '5 minutes')::text from public.ee_clients where id = {cl}$q$, 'VAL:true|Rita Res|true') || E'\n';
  rep := rep || pg_temp.t(3, 'admin', $q$select (created_by = '00000000-0000-4000-8000-0000000000a2')::text || '|' || created_by_name || '|' || (created_at > now() - interval '5 minutes')::text from public.ee_leads where id = {ld}$q$, 'VAL:true|Rita Res|true') || E'\n';
  rep := rep || pg_temp.t(4, 'admin', $q$select (created_by = '00000000-0000-4000-8000-0000000000a2')::text || '|' || created_by_name || '|' || (created_at > now() - interval '5 minutes')::text from public.ee_bookings where id = {bk}$q$, 'VAL:true|Rita Res|true') || E'\n';

  -- 2. Nobody can name someone else (or another time) as the creator when creating.
  rep := rep || pg_temp.t(10, 'res', $q$with i as (insert into public.ee_bookings (client_id, status, created_by, created_at, created_by_name) values ({cl}, 'quoted', '00000000-0000-4000-8000-0000000000a1', '2000-01-01', 'Ada Admin') returning (created_by = '00000000-0000-4000-8000-0000000000a2')::text || '|' || created_by_name || '|' || (created_at > '2020-01-01')::text as s) select s from i$q$, 'VAL:true|Rita Res|true') || E'\n';
  rep := rep || pg_temp.t(11, 'admin', $q$with i as (insert into public.ee_bookings (client_id, status, created_by, created_by_name) values ({cl}, 'quoted', '00000000-0000-4000-8000-0000000000a3', 'Omar Ops') returning created_by_name as s) select s from i$q$, 'VAL:Ada Admin') || E'\n';
  rep := rep || pg_temp.t(12, 'res', $q$with i as (insert into public.ee_leads (name, created_by) values ('Spoof Lead', '00000000-0000-4000-8000-0000000000a1') returning 1) select count(*)::text from i$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(13, 'res', $q$with i as (insert into public.ee_clients (name, created_by) values ('Spoof Client', '00000000-0000-4000-8000-0000000000a1') returning 1) select count(*)::text from i$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(14, 'res', $q$with i as (insert into public.ee_clients (name) values ('Plain Client') returning created_by_name as s) select s from i$q$, 'VAL:Rita Res') || E'\n';

  -- 3. Another employee edits: the creator never changes, even if they try to change it.
  rep := rep || pg_temp.t(20, 'admin', $q$with u as (update public.ee_bookings set guests = 3, created_by = '00000000-0000-4000-8000-0000000000a1', created_at = '2000-01-01', created_by_name = 'Ada Admin' where id = {bk} returning (created_by = '00000000-0000-4000-8000-0000000000a2')::text || '|' || created_by_name || '|' || (created_at > '2020-01-01')::text as s) select s from u$q$, 'VAL:true|Rita Res|true') || E'\n';
  rep := rep || pg_temp.t(21, 'ops', $q$with u as (update public.ee_bookings set photo_status = 'delivered' where id = {bk} returning created_by_name as s) select s from u$q$, 'VAL:Rita Res') || E'\n';
  rep := rep || pg_temp.t(22, 'admin', $q$with u as (update public.ee_clients set name = 'Cre One Edited' where id = {cl} returning (created_by = '00000000-0000-4000-8000-0000000000a2')::text || '|' || created_by_name as s) select s from u$q$, 'VAL:true|Rita Res') || E'\n';
  rep := rep || pg_temp.t(23, 'admin', $q$with u as (update public.ee_clients set created_by = '00000000-0000-4000-8000-0000000000a1' where id = {cl} returning 1) select count(*)::text from u$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(24, 'admin', $q$with u as (update public.ee_clients set created_at = '2000-01-01' where id = {cl} returning 1) select count(*)::text from u$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(25, 'admin', $q$with u as (update public.ee_leads set created_by = '00000000-0000-4000-8000-0000000000a1' where id = {ld} returning 1) select count(*)::text from u$q$, 'ERROR') || E'\n';
  -- taking over / reassigning a lead leaves the creator alone
  rep := rep || pg_temp.t(26, 'admin', $q$with u as (update public.ee_leads set assigned_to = '00000000-0000-4000-8000-0000000000a1' where id = {ld} returning (assigned_to = '00000000-0000-4000-8000-0000000000a1')::text || '|' || (created_by = '00000000-0000-4000-8000-0000000000a2')::text || '|' || created_by_name as s) select s from u$q$, 'VAL:true|true|Rita Res') || E'\n';
  rep := rep || pg_temp.t(27, 'res', $q$with u as (update public.ee_leads set assigned_to = '00000000-0000-4000-8000-0000000000a2', interested_in = 'Sunrise' where id = {ld} returning created_by_name as s) select s from u$q$, 'VAL:Rita Res') || E'\n';

  -- 4. Direct database access (no signed-in user) is trusted: it keeps what it is given and names the account.
  -- the last check left a signed-in user behind: clear it, so these two really are direct database access
  reset role;
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  insert into public.ee_clients (name, created_by) values ('Cre Direct', '00000000-0000-4000-8000-0000000000a3');
  insert into public.ee_clients (name) values ('Cre Nobody');
  rep := rep || pg_temp.t(30, 'admin', $q$select created_by_name from public.ee_clients where name = 'Cre Direct'$q$, 'VAL:Omar Ops') || E'\n';
  rep := rep || pg_temp.t(31, 'admin', $q$select (created_by is null and created_by_name is null)::text from public.ee_clients where name = 'Cre Nobody'$q$, 'VAL:true') || E'\n';

  -- 5. Who can see the creator: everyone who can see the record, the Inspector included, nobody else.
  rep := rep || pg_temp.t(40, 'insp', $q$select (select created_by_name from public.ee_clients where id = {cl}) || '|' || (select created_by_name from public.ee_leads where id = {ld}) || '|' || (select created_by_name from public.ee_bookings where id = {bk})$q$, 'VAL:Rita Res|Rita Res|Rita Res') || E'\n';
  rep := rep || pg_temp.t(41, 'ops', $q$select created_by_name from public.ee_bookings where id = {bk}$q$, 'VAL:Rita Res') || E'\n';
  rep := rep || pg_temp.t(42, 'mkt', $q$select created_by_name from public.ee_clients where id = {cl}$q$, 'VAL:Rita Res') || E'\n';
  rep := rep || pg_temp.t(46, 'insp', $q$select created_by_name from public.ee_customers_v where id = {cl}$q$, 'VAL:Rita Res') || E'\n';
  rep := rep || pg_temp.t(47, 'mkt', $q$select created_by_name from public.ee_customers_v where id = {cl}$q$, 'VAL:Rita Res') || E'\n';
  rep := rep || pg_temp.t(48, 'photo', $q$select count(*)::text from public.ee_customers_v where id = {cl}$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(43, 'photo', $q$select count(*)::text from public.ee_clients where id = {cl}$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(44, 'photo', $q$select count(*)::text from public.ee_bookings where id = {bk}$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(45, 'anon', $q$select count(*)::text from public.ee_clients$q$, 'ERROR') || E'\n';

  -- 6. The history that already existed records the edits: who, what, old value, new value, when. No second history.
  rep := rep || pg_temp.t(50, 'insp', $q$select old_value || '>' || new_value || '|' || by_name || '|' || (created_at > now() - interval '5 minutes')::text from public.ee_changes where booking_id = {bk} and field = 'guests'$q$, 'VAL:2>3|Ada Admin|true') || E'\n';
  rep := rep || pg_temp.t(51, 'insp', $q$select by_name || '|' || kind from public.ee_changes where booking_id = {bk} and kind = 'created'$q$, 'VAL:Rita Res|created') || E'\n';
  rep := rep || pg_temp.t(52, 'insp', $q$select count(*)::text from public.ee_changes where field in ('created_by', 'created_at', 'created_by_name')$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(53, 'insp', $q$select old_value || '>' || new_value || '|' || by_name from public.ee_customer_changes where customer_id = {cl} and field = 'name'$q$, 'VAL:Cre One>Cre One Edited|Ada Admin') || E'\n';
  rep := rep || pg_temp.t(54, 'insp', $q$select count(*)::text from public.ee_customer_changes where field in ('created_by', 'created_at', 'created_by_name')$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(55, 'insp', $q$select count(*)::text from public.ee_changes where lead_id = {ld} and field = 'assigned_to'$q$, 'VAL:2') || E'\n';
  rep := rep || pg_temp.t(56, 'insp', $q$select (select count(*) from public.ee_changes where lead_id = {ld} and field = 'assigned_to' and by_name = 'Ada Admin')::text || (select count(*) from public.ee_changes where lead_id = {ld} and field = 'assigned_to' and by_name = 'Rita Res')::text$q$, 'VAL:11') || E'\n';
  -- nobody can rewrite or erase history
  rep := rep || pg_temp.t(57, 'admin', $q$with u as (update public.ee_changes set by_name = 'Someone Else' returning 1) select count(*)::text from u$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(58, 'admin', $q$with d as (delete from public.ee_changes returning 1) select count(*)::text from d$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(59, 'admin', $q$with d as (delete from public.ee_customer_changes returning 1) select count(*)::text from d$q$, 'ERROR') || E'\n';

  reset role;
  total := array_length(string_to_array(btrim(rep, E'\n'), E'\n'), 1);
  fails := (select count(*) from regexp_matches(rep, 'FAIL', 'g'));
  raise exception E'CREATOR RULES TEST: % checks, % failed\n%', total, fails, rep;
end
$do$;
