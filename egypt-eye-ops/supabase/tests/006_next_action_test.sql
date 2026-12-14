-- Rules test for the "next action" column and function (migration 006).
--
-- Same method as 001_rules_test.sql: it creates throwaway users and data, acts
-- AS each kind of user, checks what each can and cannot do, and ends with an
-- intentional error so EVERYTHING it created is rolled back. The error message
-- is the report: "NEXT-ACTION RULES TEST: N checks, 0 failed".
--
-- Run it in the Supabase SQL editor after 001, 002 and 006 are applied. It
-- never keeps anything: it rolls itself back.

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

  -- Throwaway people and data (created as the database owner; all rolled back).
  insert into auth.users (id, email) values
    ('00000000-0000-4000-8000-0000000000a1', 'na-admin@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a2', 'na-res@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a3', 'na-ops@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a4', 'na-inactive@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a5', 'na-customer@example.invalid');
  insert into public.ee_staff (user_id, email, role, active) values
    ('00000000-0000-4000-8000-0000000000a1', 'na-admin@example.invalid', 'admin', true),
    ('00000000-0000-4000-8000-0000000000a2', 'na-res@example.invalid', 'reservations', true),
    ('00000000-0000-4000-8000-0000000000a3', 'na-ops@example.invalid', 'operations', true),
    ('00000000-0000-4000-8000-0000000000a4', 'na-inactive@example.invalid', 'reservations', false);
  insert into public.ee_leads (id, name, platform, next_followup_on, next_action) values
    ('00000000-0000-4000-8000-0000000000e1', 'NA Lead One', 'WhatsApp', '2026-12-20', 'Send quotation'),
    ('00000000-0000-4000-8000-0000000000e2', 'NA Lead Two', 'Instagram', '2026-12-21', null),
    ('00000000-0000-4000-8000-0000000000e3', 'NA Lead Three', 'WhatsApp', '2026-12-22', null);

  -- Existing behaviour is unchanged: a record with no action is still valid.
  rep := rep || pg_temp.t(1, 'res', $q$select (select count(*) from public.ee_leads where next_action is null and name like 'NA Lead%')::text$q$, 'VAL:2') || E'\n';
  -- Strangers: nothing.
  rep := rep || pg_temp.t(2, 'anon', $q$select count(*)::text from public.ee_leads$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(3, 'anon', $q$select public.ee_log_followup('{l1}', '2026-12-10', 'x', null, null, 'Call')::text$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(4, 'cust', $q$select count(*)::text from public.ee_leads$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(5, 'cust', $q$select public.ee_log_followup('{l1}', '2026-12-10', 'x', null, null, 'Call')::text$q$, 'ERROR:Only reservations') || E'\n';
  rep := rep || pg_temp.t(6, 'inact', $q$select public.ee_log_followup('{l1}', '2026-12-10', 'x', null, null, 'Call')::text$q$, 'ERROR:Only reservations') || E'\n';
  -- Operations cannot see, set or change an action.
  rep := rep || pg_temp.t(7, 'ops', $q$select count(*)::text from public.ee_leads where next_action is not null$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(8, 'ops', $q$select public.ee_log_followup('{l1}', '2026-12-10', 'x', null, null, 'Call')::text$q$, 'ERROR:Only reservations') || E'\n';
  rep := rep || pg_temp.t(9, 'ops', $q$with u as (update public.ee_leads set next_action = 'Hacked' where id = '{l1}' returning 1) select count(*)::text from u$q$, 'VAL:0') || E'\n';
  -- Reservations: set it on create, change it by hand, and through a follow-up.
  rep := rep || pg_temp.t(10, 'res', $q$with i as (insert into public.ee_leads(name, platform, next_followup_on, next_action) values ('NA Made', 'Other', '2026-12-30', '  Send payment instructions  ') returning next_action) select next_action from i$q$, 'VAL:Send payment instructions') || E'\n';
  rep := rep || pg_temp.t(11, 'res', $q$with u as (update public.ee_leads set next_action = 'Wait for customer confirmation' where id = '{l2}' returning next_action) select next_action from u$q$, 'VAL:Wait for customer confirmation') || E'\n';
  rep := rep || pg_temp.t(12, 'res', $q$with u as (update public.ee_leads set next_action = '   ' where id = '{l2}' returning next_action is null as was_null) select (select was_null from u)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(13, 'res', $q$select public.ee_log_followup('{l1}', '2026-12-10', 'called', null, '2026-12-25', 'Follow up about the itinerary')::text$q$, 'VAL:') || E'\n';
  rep := rep || pg_temp.t(14, 'res', $q$select next_action from public.ee_leads where id = '{l1}'$q$, 'VAL:Follow up about the itinerary') || E'\n';
  rep := rep || pg_temp.t(15, 'res', $q$select next_action from public.ee_lead_followups where lead_id = '{l1}' and kind = 'followup'$q$, 'VAL:Follow up about the itinerary') || E'\n';
  -- The OLD five-argument call still works and plans nothing (so an old page cannot break).
  rep := rep || pg_temp.t(16, 'res', $q$select public.ee_log_followup('{l1}', '2026-12-11', 'again', null, '2026-12-26')::text$q$, 'VAL:') || E'\n';
  rep := rep || pg_temp.t(17, 'res', $q$select coalesce(next_action, 'none') from public.ee_leads where id = '{l1}'$q$, 'VAL:none') || E'\n';
  -- Limits.
  rep := rep || pg_temp.t(18, 'res', $q$select public.ee_log_followup('{l1}', '2026-12-11', 'x', null, null, repeat('x', 201))::text$q$, 'ERROR:too long') || E'\n';
  rep := rep || pg_temp.t(19, 'res', $q$with u as (update public.ee_leads set next_action = repeat('x', 201) where id = '{l3}' returning 1) select count(*)::text from u$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(20, 'res', $q$with u as (update public.ee_leads set next_action = repeat('x', 200) where id = '{l3}' returning 1) select count(*)::text from u$q$, 'VAL:1') || E'\n';
  -- A closed record carries no action; reopening does not bring one back.
  rep := rep || pg_temp.t(21, 'res', $q$select public.ee_close_lead('{l3}', 'not interested')::text$q$, 'VAL:') || E'\n';
  rep := rep || pg_temp.t(22, 'res', $q$select coalesce(next_action, 'none') from public.ee_leads where id = '{l3}'$q$, 'VAL:none') || E'\n';
  rep := rep || pg_temp.t(23, 'res', $q$select public.ee_reopen_lead('{l3}', '2026-12-28')::text$q$, 'VAL:') || E'\n';
  rep := rep || pg_temp.t(24, 'res', $q$select coalesce(next_action, 'none') from public.ee_leads where id = '{l3}'$q$, 'VAL:none') || E'\n';
  -- History is still add-only, and the column cannot be edited there.
  rep := rep || pg_temp.t(25, 'res', $q$with u as (update public.ee_lead_followups set next_action = 'tamper' returning 1) select count(*)::text from u$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(26, 'admin', $q$select public.ee_log_followup('{l2}', '2026-12-11', 'admin call', null, '2026-12-31', 'Send quotation')::text$q$, 'VAL:') || E'\n';
  rep := rep || pg_temp.t(27, 'ops', $q$select count(*)::text from public.ee_lead_followups$q$, 'VAL:0') || E'\n';

  reset role;
  total := array_length(string_to_array(btrim(rep, E'\n'), E'\n'), 1);
  fails := (select count(*) from regexp_matches(rep, 'FAIL', 'g'));
  raise exception E'NEXT-ACTION RULES TEST: % checks, % failed\n%', total, fails, rep;
end
$do$;
