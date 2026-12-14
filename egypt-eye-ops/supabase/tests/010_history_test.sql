-- Rules test for migration 010 (history and status timestamps).
-- Same method as the earlier rules tests: throwaway people and data, acts AS each
-- kind of user, ends with an intentional error so everything is rolled back.
-- The error text is the report: "HISTORY RULES TEST: N checks, 0 failed".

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
    q := replace(q, '{a6}', '00000000-0000-4000-8000-0000000000a6');
    q := replace(q, '{a7}', '00000000-0000-4000-8000-0000000000a7');
    q := replace(q, '{bk}', '(select b.id from public.ee_bookings b join public.ee_clients c on c.id = b.client_id where c.name = ''H Booker'')');
    q := replace(q, '{nobody}', '00000000-0000-4000-8000-0000000000ff');
    uid := case p_who
      when 'admin' then '00000000-0000-4000-8000-0000000000a1'
      when 'res'   then '00000000-0000-4000-8000-0000000000a2'
      when 'ops'   then '00000000-0000-4000-8000-0000000000a3'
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
    ('00000000-0000-4000-8000-0000000000a1', 'h-admin@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a2', 'h-res@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a3', 'h-ops@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a5', 'h-customer@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a6', 'h-mkt@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a7', 'h-insp@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a8', 'h-photo@example.invalid');
  insert into public.ee_staff (user_id, email, role, active) values
    ('00000000-0000-4000-8000-0000000000a1', 'h-admin@example.invalid', 'admin', true),
    ('00000000-0000-4000-8000-0000000000a2', 'h-res@example.invalid', 'reservations', true),
    ('00000000-0000-4000-8000-0000000000a3', 'h-ops@example.invalid', 'operations', true),
    ('00000000-0000-4000-8000-0000000000a6', 'h-mkt@example.invalid', 'marketing', true),
    ('00000000-0000-4000-8000-0000000000a7', 'h-insp@example.invalid', 'inspector', true),
    ('00000000-0000-4000-8000-0000000000a8', 'h-photo@example.invalid', 'photo_editor', true);

  -- Setup: a booking made through the unified form (a quoted booking with two days).
  rep := rep || pg_temp.t(1, 'res', $q$select (public.ee_intake('{"name":"H Booker","email":"hbooker@example.invalid","platform":"WhatsApp","pax":3,"booking":{"service_type":"Photoshoot","total_cents":50000,"deposit_cents":0,"start":"2999-03-01","end":"2999-03-02"}}'::jsonb)) ->> 'booking_ref' is not null$q$, 'VAL:true') || E'\n';
  -- Timestamps: the status it was created with is stamped; the others stay empty ("not recorded").
  rep := rep || pg_temp.t(2, 'res', $q$select (quoted_at is not null)::text || (confirmed_at is null)::text || (completed_at is null)::text || (cancelled_at is null)::text from public.ee_bookings where id = {bk}$q$, 'VAL:truetruetruetrue') || E'\n';
  -- History: one "created" row by the person who did it; the days made with it are not separate events.
  rep := rep || pg_temp.t(3, 'admin', $q$select count(*) || '|' || min(by_role) || '|' || min(new_value) from public.ee_changes where booking_id = {bk} and entity = 'booking' and kind = 'created'$q$, 'VAL:1|reservations|quoted') || E'\n';
  rep := rep || pg_temp.t(4, 'admin', $q$select count(*)::text from public.ee_changes where booking_id = {bk} and entity = 'day'$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(5, 'admin', $q$select count(*)::text from public.ee_changes where entity = 'lead' and kind = 'created'$q$, 'VAL:1') || E'\n';

  -- From here on, changes happen "later" than the booking was made.
  set local session_replication_role = replica;
  update public.ee_bookings set created_at = now() - interval '2 days';
  set local session_replication_role = origin;

  -- Status change: stamped by the database and recorded with old and new value.
  rep := rep || pg_temp.t(10, 'res', $q$with u as (update public.ee_bookings set status = 'confirmed', deposit_cents = 20000 where id = {bk} returning 1) select count(*)::text from u$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(11, 'res', $q$select (confirmed_at is not null)::text || (completed_at is null)::text from public.ee_bookings where id = {bk}$q$, 'VAL:truetrue') || E'\n';
  rep := rep || pg_temp.t(12, 'admin', $q$select kind || '|' || old_value || '|' || new_value || '|' || by_role from public.ee_changes where booking_id = {bk} and field = 'status'$q$, 'VAL:status|quoted|confirmed|reservations') || E'\n';
  -- Money rows are marked sensitive; other fields are not.
  rep := rep || pg_temp.t(13, 'admin', $q$select sensitive::text || '|' || old_value || '|' || new_value from public.ee_changes where booking_id = {bk} and field = 'deposit_cents'$q$, 'VAL:true|0|20000') || E'\n';
  rep := rep || pg_temp.t(14, 'res', $q$with u as (update public.ee_bookings set service_type = 'Photoshoot + tour' where id = {bk} returning 1) select count(*)::text from u$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(15, 'admin', $q$select sensitive::text from public.ee_changes where booking_id = {bk} and field = 'service_type'$q$, 'VAL:false') || E'\n';
  -- Nobody can type a timestamp or rewrite the history of one.
  rep := rep || pg_temp.t(16, 'res', $q$with u as (update public.ee_bookings set confirmed_at = '2000-01-01', quoted_at = '2000-01-01' where id = {bk} returning confirmed_at, quoted_at) select (confirmed_at > '2001-01-01' and quoted_at > '2001-01-01')::text from u$q$, 'VAL:true') || E'\n';
  -- Long notes are cut in the history, not in the booking.
  rep := rep || pg_temp.t(17, 'res', $q$with u as (update public.ee_bookings set notes = repeat('x', 900) where id = {bk} returning 1) select count(*)::text from u$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(18, 'admin', $q$select length(new_value)::text from public.ee_changes where booking_id = {bk} and field = 'notes'$q$, 'VAL:601') || E'\n';
  rep := rep || pg_temp.t(19, 'admin', $q$select length(notes)::text from public.ee_bookings where id = {bk}$q$, 'VAL:900') || E'\n';

  -- Days: added, changed (including by Operations), removed.
  rep := rep || pg_temp.t(20, 'res', $q$with i as (insert into public.ee_booking_days (booking_id, service_date) values ({bk}, '2999-03-05') returning 1) select count(*)::text from i$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(21, 'admin', $q$select kind || '|' || day_date::text from public.ee_changes where booking_id = {bk} and entity = 'day' and kind = 'created'$q$, 'VAL:created|2999-03-05') || E'\n';
  rep := rep || pg_temp.t(22, 'ops', $q$with u as (update public.ee_booking_days set pickup_location = 'Marriott Mena House' where booking_id = {bk} and service_date = '2999-03-05' returning 1) select count(*)::text from u$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(23, 'admin', $q$select field || '|' || new_value || '|' || by_role from public.ee_changes where booking_id = {bk} and entity = 'day' and kind = 'changed'$q$, 'VAL:pickup_location|Marriott Mena House|operations') || E'\n';
  rep := rep || pg_temp.t(24, 'res', $q$with d as (delete from public.ee_booking_days where booking_id = {bk} and service_date = '2999-03-05' returning 1) select count(*)::text from d$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(25, 'admin', $q$select kind || '|' || old_value from public.ee_changes where booking_id = {bk} and entity = 'day' and kind = 'removed'$q$, 'VAL:removed|2999-03-05') || E'\n';

  -- Operations marks it completed: stamped, recorded under Operations' name.
  rep := rep || pg_temp.t(30, 'ops', $q$with u as (update public.ee_bookings set status = 'completed' where id = {bk} returning 1) select count(*)::text from u$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(31, 'admin', $q$select (completed_at is not null)::text || (cancelled_at is null)::text from public.ee_bookings where id = {bk}$q$, 'VAL:truetrue') || E'\n';
  rep := rep || pg_temp.t(32, 'admin', $q$select old_value || '>' || new_value || '|' || by_role from public.ee_changes where booking_id = {bk} and field = 'status' and new_value = 'completed'$q$, 'VAL:confirmed>completed|operations') || E'\n';
  -- A cancelled booking is stamped too.
  rep := rep || pg_temp.t(33, 'res', $q$select (public.ee_intake('{"name":"H Canceller","booking":{"service_type":"Tour","total_cents":1000,"start":"2999-05-01"}}'::jsonb)) ->> 'booking_ref' is not null$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(34, 'res', $q$with u as (update public.ee_bookings set status = 'cancelled', cancellation_reason = 'Changed plans' where client_id = (select id from public.ee_clients where name = 'H Canceller') returning cancelled_at is not null as s) select s::text from u$q$, 'VAL:true') || E'\n';

  -- Leads: changes are recorded; the follow-up dates that every contact moves are not repeated.
  rep := rep || pg_temp.t(40, 'res', $q$with u as (update public.ee_leads set notes = 'asked for a quote' where name = 'H Booker' returning 1) select count(*)::text from u$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(41, 'insp', $q$select field || '|' || new_value || '|' || by_role from public.ee_changes where entity = 'lead' and field = 'notes'$q$, 'VAL:notes|asked for a quote|reservations') || E'\n';
  rep := rep || pg_temp.t(39, 'res', $q$select (public.ee_intake('{"name":"H Plain","platform":"Instagram","next_followup_on":"2999-01-01","next_action":"Call"}'::jsonb)) ->> 'outcome'$q$, 'VAL:created') || E'\n';
  rep := rep || pg_temp.t(42, 'res', $q$select public.ee_log_followup((select id from public.ee_leads where name = 'H Plain'), (now() at time zone 'Africa/Cairo')::date, 'called', null, '2999-02-01', 'Send itinerary')::text$q$, 'VAL:') || E'\n';
  rep := rep || pg_temp.t(43, 'admin', $q$select (select count(*) from public.ee_lead_followups where lead_id = (select id from public.ee_leads where name = 'H Plain'))::text || '|' || (select count(*) from public.ee_changes where entity = 'lead' and field in ('next_followup_on', 'last_followup_on'))::text$q$, 'VAL:1|0') || E'\n';

  -- Who can read it.
  rep := rep || pg_temp.t(50, 'admin', $q$select (count(*) >= 10)::text from public.ee_changes$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(51, 'res', $q$select (count(*) filter (where sensitive) >= 1 and count(*) filter (where entity = 'lead') >= 1)::text from public.ee_changes$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(52, 'insp', $q$select (count(*) filter (where sensitive) >= 1 and count(*) filter (where entity = 'lead') >= 1)::text from public.ee_changes$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(53, 'ops', $q$select count(*) filter (where sensitive)::text || '|' || count(*) filter (where entity = 'lead')::text from public.ee_changes$q$, 'VAL:0|0') || E'\n';
  rep := rep || pg_temp.t(54, 'ops', $q$select (count(*) >= 5)::text from public.ee_changes$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(55, 'mkt', $q$select count(*)::text from public.ee_changes$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(56, 'photo', $q$select count(*)::text from public.ee_changes$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(57, 'cust', $q$select count(*)::text from public.ee_changes$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(58, 'anon', $q$select count(*)::text from public.ee_changes$q$, 'ERROR') || E'\n';
  -- The Operations "recent changes" view: same rules, never the money.
  rep := rep || pg_temp.t(60, 'ops', $q$select (count(*) filter (where field in ('total_cents', 'deposit_cents')))::text || '|' || (count(*) > 0)::text from public.ee_recent_changes$q$, 'VAL:0|true') || E'\n';
  rep := rep || pg_temp.t(61, 'res', $q$select (count(*) filter (where field = 'deposit_cents') >= 1)::text from public.ee_recent_changes$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(62, 'mkt', $q$select count(*)::text from public.ee_recent_changes$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(63, 'photo', $q$select count(*)::text from public.ee_recent_changes$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(64, 'ops', $q$select count(*)::text from public.ee_recent_changes where entity = 'lead'$q$, 'VAL:0') || E'\n';

  -- Nobody can write, rewrite or erase history through the app.
  rep := rep || pg_temp.t(70, 'res', $q$insert into public.ee_changes (entity, kind) values ('booking', 'created')$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(71, 'admin', $q$insert into public.ee_changes (entity, kind) values ('booking', 'created')$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(72, 'admin', $q$update public.ee_changes set new_value = 'tampered'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(73, 'admin', $q$delete from public.ee_changes$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(74, 'ops', $q$delete from public.ee_changes$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(75, 'insp', $q$update public.ee_changes set new_value = 'tampered'$q$, 'ERROR') || E'\n';
  -- Operations still cannot change money or confirm anything; the guard is unchanged.
  rep := rep || pg_temp.t(80, 'ops', $q$with u as (update public.ee_bookings set total_cents = 1 where id = {bk} returning 1) select count(*)::text from u$q$, 'ERROR:Operations can only') || E'\n';
  -- Inspector still cannot write a booking.
  rep := rep || pg_temp.t(81, 'insp', $q$with u as (update public.ee_bookings set notes = 'x' where id = {bk} returning 1) select count(*)::text from u$q$, 'VAL:0') || E'\n';

  reset role;
  total := array_length(string_to_array(btrim(rep, E'\n'), E'\n'), 1);
  fails := (select count(*) from regexp_matches(rep, 'FAIL', 'g'));
  raise exception E'HISTORY RULES TEST: % checks, % failed\n%', total, fails, rep;
end
$do$;
