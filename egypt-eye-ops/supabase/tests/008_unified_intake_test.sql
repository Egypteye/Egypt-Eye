-- Rules test for migration 008 (unified intake, lead fields, follow-up outcomes).
-- Same method as the earlier rules tests: throwaway people and data, acts AS each
-- kind of user, ends with an intentional error so everything is rolled back.
-- The error text is the report: "UNIFIED INTAKE RULES TEST: N checks, 0 failed".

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
    ('00000000-0000-4000-8000-0000000000a1', 'in-admin@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a2', 'in-res@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a3', 'in-ops@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a5', 'in-customer@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a6', 'in-mkt@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a7', 'in-insp@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a8', 'in-photo@example.invalid');
  insert into public.ee_staff (user_id, email, role, active) values
    ('00000000-0000-4000-8000-0000000000a1', 'in-admin@example.invalid', 'admin', true),
    ('00000000-0000-4000-8000-0000000000a2', 'in-res@example.invalid', 'reservations', true),
    ('00000000-0000-4000-8000-0000000000a3', 'in-ops@example.invalid', 'operations', true),
    ('00000000-0000-4000-8000-0000000000a6', 'in-mkt@example.invalid', 'marketing', true),
    ('00000000-0000-4000-8000-0000000000a7', 'in-insp@example.invalid', 'inspector', true),
    ('00000000-0000-4000-8000-0000000000a8', 'in-photo@example.invalid', 'photo_editor', true);

  -- Customer + lead, no booking.
  rep := rep || pg_temp.t(1, 'res', $q$select (public.ee_intake('{"name":"IN Sara","phone":"+201111111111","platform":"WhatsApp","interested_in":"Photoshoot","pax":2,"next_followup_on":"2999-01-01","next_action":"Send quotation"}'::jsonb)) ->> 'outcome'$q$, 'VAL:created') || E'\n';
  rep := rep || pg_temp.t(2, 'res', $q$select (select count(*) from public.ee_clients where name = 'IN Sara') || '/' || (select count(*) from public.ee_leads where name = 'IN Sara') || '/' || (select count(*) from public.ee_bookings)$q$, 'VAL:1/1/0') || E'\n';
  rep := rep || pg_temp.t(3, 'res', $q$select original_platform || '|' || (received_at is not null)::text || '|' || (assigned_to = '00000000-0000-4000-8000-0000000000a2')::text || '|' || status from public.ee_leads where name = 'IN Sara'$q$, 'VAL:WhatsApp|true|true|open') || E'\n';
  -- The original date and source cannot be rewritten.
  rep := rep || pg_temp.t(4, 'res', $q$with u as (update public.ee_leads set platform = 'Instagram' where name = 'IN Sara' returning platform || '|' || original_platform as o) select o from u$q$, 'VAL:Instagram|WhatsApp') || E'\n';
  -- created_at is not writable by the app's users at all, and a trigger keeps it even for the owner.
  rep := rep || pg_temp.t(56, 'res', $q$with u as (update public.ee_leads set created_at = '2020-01-01' where name = 'IN Sara' returning 1) select count(*)::text from u$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(57, 'res', $q$with u as (update public.ee_leads set platform = 'WhatsApp' where name = 'IN Sara' returning platform || '|' || original_platform as o) select o from u$q$, 'VAL:WhatsApp|WhatsApp') || E'\n';
  -- Same person again: nothing is written until someone chooses.
  rep := rep || pg_temp.t(5, 'res', $q$select (public.ee_intake('{"name":"Sara B","phone":"+201111111111"}'::jsonb)) ->> 'outcome'$q$, 'VAL:duplicates') || E'\n';
  rep := rep || pg_temp.t(6, 'res', $q$select (select count(*) from public.ee_clients) || '/' || (select count(*) from public.ee_leads)$q$, 'VAL:1/1') || E'\n';
  -- Confirm it is a different person: allowed.
  rep := rep || pg_temp.t(7, 'res', $q$select (public.ee_intake('{"name":"Sara B","phone":"+201111111111","confirm_new":true}'::jsonb)) ->> 'created_client'$q$, 'VAL:true') || E'\n';
  -- A new inquiry for an existing customer: new lead, same customer, inquiries never merged.
  rep := rep || pg_temp.t(8, 'res', $q$select (public.ee_intake(jsonb_build_object('client_id', (select id from public.ee_clients where name = 'IN Sara'), 'platform', 'Instagram', 'interested_in', 'Tour'))) ->> 'created_client'$q$, 'VAL:false') || E'\n';
  rep := rep || pg_temp.t(9, 'res', $q$select (select count(*) from public.ee_clients where name = 'IN Sara') || '/' || (select count(*) from public.ee_leads l join public.ee_clients c on c.id = l.client_id where c.name = 'IN Sara')$q$, 'VAL:1/2') || E'\n';
  -- Few mandatory fields.
  rep := rep || pg_temp.t(10, 'res', $q$select public.ee_intake('{"platform":"Email"}'::jsonb)::text$q$, 'ERROR:at least one way') || E'\n';
  rep := rep || pg_temp.t(11, 'res', $q$select (public.ee_intake('{"phone":"+201222222222"}'::jsonb)) ->> 'outcome'$q$, 'VAL:created') || E'\n';
  rep := rep || pg_temp.t(12, 'res', $q$select name from public.ee_leads where phone = '+201222222222'$q$, 'VAL:+201222222222') || E'\n';
  rep := rep || pg_temp.t(13, 'res', $q$select public.ee_intake('{"name":"IN Past","next_followup_on":"2020-01-01"}'::jsonb)::text$q$, 'ERROR:cannot be in the past') || E'\n';
  rep := rep || pg_temp.t(14, 'res', $q$select public.ee_intake('{"name":"IN Bad Owner","assigned_to":"00000000-0000-4000-8000-0000000000a3"}'::jsonb)::text$q$, 'ERROR:can only be assigned') || E'\n';

  -- Booking: needs a service date; is always quoted, even with a deposit.
  rep := rep || pg_temp.t(20, 'res', $q$select public.ee_intake('{"name":"IN NoDate","booking":{"service_type":"Tour","total_cents":10000}}'::jsonb)::text$q$, 'ERROR:enter the service date') || E'\n';
  rep := rep || pg_temp.t(21, 'res', $q$select (select count(*) from public.ee_clients where name = 'IN NoDate')::text$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(22, 'res', $q$select (public.ee_intake('{"name":"IN Booker","email":"booker@example.invalid","platform":"TripAdvisor","pax":3,"booking":{"service_type":"Photoshoot","total_cents":50000,"deposit_cents":20000,"start":"2999-03-01","end":"2999-03-02"}}'::jsonb)) ->> 'booking_ref' is not null$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(23, 'res', $q$select b.status || '|' || b.deposit_cents || '|' || b.source || '|' || b.guests || '|' || l.status || '|' || (l.booking_id = b.id)::text from public.ee_bookings b join public.ee_leads l on l.booking_id = b.id where l.name = 'IN Booker'$q$, 'VAL:quoted|20000|TripAdvisor|3|booked|true') || E'\n';
  rep := rep || pg_temp.t(24, 'res', $q$select (select count(*) from public.ee_booking_days d join public.ee_bookings b on b.id = d.booking_id join public.ee_leads l on l.booking_id = b.id where l.name = 'IN Booker')::text$q$, 'VAL:2') || E'\n';
  -- All or nothing: an impossible deposit leaves no customer or lead behind.
  rep := rep || pg_temp.t(25, 'res', $q$select public.ee_intake('{"name":"IN Atomic","booking":{"total_cents":100,"deposit_cents":999,"start":"2999-04-01"}}'::jsonb)::text$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(26, 'res', $q$select ((select count(*) from public.ee_clients where name = 'IN Atomic') + (select count(*) from public.ee_leads where name = 'IN Atomic'))::text$q$, 'VAL:0') || E'\n';
  -- Admin can too.
  rep := rep || pg_temp.t(27, 'admin', $q$select (public.ee_intake('{"name":"IN By Admin"}'::jsonb)) ->> 'outcome'$q$, 'VAL:created') || E'\n';

  -- Nobody else can.
  rep := rep || pg_temp.t(30, 'ops', $q$select public.ee_intake('{"name":"IN Nope"}'::jsonb)::text$q$, 'ERROR:Only reservations') || E'\n';
  rep := rep || pg_temp.t(31, 'mkt', $q$select public.ee_intake('{"name":"IN Nope"}'::jsonb)::text$q$, 'ERROR:Only reservations') || E'\n';
  rep := rep || pg_temp.t(32, 'insp', $q$select public.ee_intake('{"name":"IN Nope"}'::jsonb)::text$q$, 'ERROR:Only reservations') || E'\n';
  rep := rep || pg_temp.t(33, 'photo', $q$select public.ee_intake('{"name":"IN Nope"}'::jsonb)::text$q$, 'ERROR:Only reservations') || E'\n';
  rep := rep || pg_temp.t(34, 'cust', $q$select public.ee_intake('{"name":"IN Nope"}'::jsonb)::text$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(35, 'anon', $q$select public.ee_intake('{"name":"IN Nope"}'::jsonb)::text$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(36, 'admin', $q$select (select count(*) from public.ee_clients where name = 'IN Nope')::text$q$, 'VAL:0') || E'\n';

  -- Follow-up outcomes.
  rep := rep || pg_temp.t(40, 'res', $q$select public.ee_log_followup((select id from public.ee_leads where name = 'IN Sara' and platform = 'WhatsApp'), (now() at time zone 'Africa/Cairo')::date, 'called', null, null, null, 'again')::text$q$, 'ERROR:needs a next date and a next action') || E'\n';
  rep := rep || pg_temp.t(41, 'res', $q$select public.ee_log_followup((select id from public.ee_leads where name = 'IN Sara' and platform = 'WhatsApp'), (now() at time zone 'Africa/Cairo')::date, 'called', null, '2999-02-01', 'Send itinerary', 'again', 'waiting for dates')::text$q$, 'VAL:') || E'\n';
  rep := rep || pg_temp.t(42, 'res', $q$select outcome || '|' || reason || '|' || next_action from public.ee_lead_followups where note = 'called'$q$, 'VAL:again|waiting for dates|Send itinerary') || E'\n';
  rep := rep || pg_temp.t(43, 'res', $q$select followup_reason || '|' || next_action || '|' || next_followup_on from public.ee_leads where name = 'IN Sara' and platform = 'WhatsApp'$q$, 'VAL:waiting for dates|Send itinerary|2999-02-01') || E'\n';
  rep := rep || pg_temp.t(44, 'res', $q$select public.ee_log_followup((select id from public.ee_leads where name = 'IN Sara' and platform = 'WhatsApp'), (now() at time zone 'Africa/Cairo')::date, null, null, null, null, 'other')::text$q$, 'ERROR:Add a note') || E'\n';
  rep := rep || pg_temp.t(45, 'res', $q$select public.ee_log_followup((select id from public.ee_leads where name = 'IN Sara' and platform = 'WhatsApp'), (now() at time zone 'Africa/Cairo')::date, null, null, null, null, 'bogus')::text$q$, 'ERROR:Unknown outcome') || E'\n';
  rep := rep || pg_temp.t(46, 'res', $q$select public.ee_log_followup((select id from public.ee_leads where name = 'IN Sara' and platform = 'WhatsApp'), (now() at time zone 'Africa/Cairo')::date, 'waiting on them', null, null, null, 'waiting')::text$q$, 'VAL:') || E'\n';
  rep := rep || pg_temp.t(47, 'res', $q$select public.ee_log_followup((select id from public.ee_leads where name = 'IN Sara' and platform = 'WhatsApp'), (now() at time zone 'Africa/Cairo')::date, null, null, null, null, 'not_interested')::text$q$, 'ERROR:Say why') || E'\n';
  rep := rep || pg_temp.t(48, 'res', $q$select public.ee_log_followup((select id from public.ee_leads where name = 'IN Sara' and platform = 'WhatsApp'), (now() at time zone 'Africa/Cairo')::date, null, null, null, null, 'not_interested', 'Chose another company')::text$q$, 'VAL:') || E'\n';
  rep := rep || pg_temp.t(49, 'res', $q$select status || '|' || closed_reason || '|' || coalesce(next_action, 'none') from public.ee_leads where name = 'IN Sara' and platform = 'WhatsApp'$q$, 'VAL:closed|Chose another company|none') || E'\n';
  rep := rep || pg_temp.t(50, 'res', $q$select string_agg(coalesce(outcome, kind), ',' order by coalesce(outcome, kind)) from public.ee_lead_followups where lead_id = (select id from public.ee_leads where name = 'IN Sara' and platform = 'Instagram')$q$, 'VAL:again,closed,not_interested,waiting') || E'\n';
  -- The old five-argument call still works on another lead.
  rep := rep || pg_temp.t(51, 'res', $q$select public.ee_log_followup((select id from public.ee_leads where phone = '+201222222222'), (now() at time zone 'Africa/Cairo')::date, 'old style', null, null)::text$q$, 'VAL:') || E'\n';
  -- Reassigning is allowed for Reservations, not for others; history is still add-only.
  rep := rep || pg_temp.t(52, 'res', $q$with u as (update public.ee_leads set assigned_to = '00000000-0000-4000-8000-0000000000a1' where phone = '+201222222222' returning 1) select count(*)::text from u$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(53, 'ops', $q$with u as (update public.ee_leads set assigned_to = '00000000-0000-4000-8000-0000000000a3' where phone = '+201222222222' returning 1) select count(*)::text from u$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(54, 'insp', $q$select count(*)::text from public.ee_leads$q$, 'GE:3') || E'\n';
  rep := rep || pg_temp.t(55, 'res', $q$with u as (update public.ee_lead_followups set outcome = 'ready' returning 1) select count(*)::text from u$q$, 'ERROR') || E'\n';

  reset role;
  total := array_length(string_to_array(btrim(rep, E'\n'), E'\n'), 1);
  fails := (select count(*) from regexp_matches(rep, 'FAIL', 'g'));
  raise exception E'UNIFIED INTAKE RULES TEST: % checks, % failed\n%', total, fails, rep;
end
$do$;
