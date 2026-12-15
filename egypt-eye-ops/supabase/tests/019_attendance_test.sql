-- Rules test for migration 019 (attendance).
-- Same method as the earlier rules tests: throwaway people and data, acts AS each
-- kind of user, ends with an intentional error so everything is rolled back.
-- The error text is the report: "ATTENDANCE RULES TEST: N checks, 0 failed".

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
    q := replace(q, '{adm}', '00000000-0000-4000-8000-0000000000a1');
    q := replace(q, '{res}', '00000000-0000-4000-8000-0000000000a2');
    q := replace(q, '{ops}', '00000000-0000-4000-8000-0000000000a3');
    q := replace(q, '{cust}', '00000000-0000-4000-8000-0000000000a5');
    q := replace(q, '{insp}', '00000000-0000-4000-8000-0000000000a7');
    q := replace(q, '{photo}', '00000000-0000-4000-8000-0000000000a8');
    q := replace(q, '{ops2}', '00000000-0000-4000-8000-0000000000a4');
    q := replace(q, '{mkt}', '00000000-0000-4000-8000-0000000000a6');
    q := replace(q, '{today}', '(now() at time zone ''Africa/Cairo'')::date');
    q := replace(q, '{nobody}', '00000000-0000-4000-8000-0000000000ff');
    uid := case p_who
      when 'admin' then '00000000-0000-4000-8000-0000000000a1'
      when 'res'   then '00000000-0000-4000-8000-0000000000a2'
      when 'ops'   then '00000000-0000-4000-8000-0000000000a3'
      when 'ops2'  then '00000000-0000-4000-8000-0000000000a4'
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
    ('00000000-0000-4000-8000-0000000000a1', 't-admin@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a2', 't-res@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a3', 't-ops@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a4', 't-ops2@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a5', 't-customer@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a6', 't-mkt@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a7', 't-insp@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a8', 't-photo@example.invalid');
  insert into public.ee_staff (user_id, email, role, active) values
    ('00000000-0000-4000-8000-0000000000a1', 't-admin@example.invalid', 'admin', true),
    ('00000000-0000-4000-8000-0000000000a2', 't-res@example.invalid', 'reservations', true),
    ('00000000-0000-4000-8000-0000000000a3', 't-ops@example.invalid', 'operations', true),
    ('00000000-0000-4000-8000-0000000000a4', 't-ops2@example.invalid', 'operations', true),
    ('00000000-0000-4000-8000-0000000000a6', 't-mkt@example.invalid', 'marketing', true),
    ('00000000-0000-4000-8000-0000000000a7', 't-insp@example.invalid', 'inspector', true),
    ('00000000-0000-4000-8000-0000000000a8', 't-photo@example.invalid', 'photo_editor', true);


  -- A forgotten check-out: an open session from 20 hours ago for ops2 (set up directly, as the database owner).
  insert into public.ee_attendance (user_id, work_date, checked_in_at, source, created_by)
  values ('00000000-0000-4000-8000-0000000000a4', ((now() - interval '20 hours') at time zone 'Africa/Cairo')::date, now() - interval '20 hours', 'self', '00000000-0000-4000-8000-0000000000a4');

  rep := rep || pg_temp.t(1, 'res', $q$select (public.ee_check_in() is not null)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(2, 'res', $q$select (public.ee_check_in() is not null)::text$q$, 'ERROR:already checked in') || E'\n';
  rep := rep || pg_temp.t(3, 'res', $q$select count(*)::text from public.ee_attendance where user_id = '{res}' and checked_out_at is null$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(4, 'res', $q$select (public.ee_check_out() is not null)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(5, 'res', $q$select (public.ee_check_out() is not null)::text$q$, 'ERROR:not checked in') || E'\n';
  rep := rep || pg_temp.t(6, 'res', $q$select (public.ee_check_in() is not null)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(7, 'res', $q$select (public.ee_check_out() is not null)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(8, 'res', $q$select count(*)::text from public.ee_attendance where user_id = '{res}' and checked_out_at is not null and source = 'self'$q$, 'VAL:2') || E'\n';
  rep := rep || pg_temp.t(9, 'res', $q$select (work_date = (now() at time zone 'Africa/Cairo')::date)::text || '|' || (created_by = '{res}')::text || '|' || (checked_out_at > checked_in_at)::text from public.ee_attendance where user_id = '{res}' order by checked_in_at limit 1$q$, 'VAL:true|true|true') || E'\n';
  rep := rep || pg_temp.t(10, 'ops', $q$select (public.ee_check_in() is not null)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(11, 'ops', $q$select (public.ee_check_out() is not null)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(12, 'mkt', $q$select (public.ee_check_in() is not null)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(13, 'photo', $q$select (public.ee_check_in() is not null)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(14, 'admin', $q$select (public.ee_check_in() is not null)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(15, 'insp', $q$select (public.ee_check_in() is not null)::text$q$, 'ERROR:active team members') || E'\n';
  rep := rep || pg_temp.t(16, 'cust', $q$select (public.ee_check_in() is not null)::text$q$, 'ERROR:active team members') || E'\n';
  rep := rep || pg_temp.t(17, 'anon', $q$select (public.ee_check_in() is not null)::text$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(18, 'anon', $q$select (public.ee_check_out() is not null)::text$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(19, 'insp', $q$select (public.ee_check_out() is not null)::text$q$, 'ERROR:active team members') || E'\n';
  rep := rep || pg_temp.t(20, 'res', $q$with i as (insert into public.ee_attendance (user_id, work_date, checked_in_at, checked_out_at) values ('{res}', {today}, now() - interval '5 hours', now() - interval '4 hours') returning 1) select count(*)::text from i$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(21, 'res', $q$with u as (update public.ee_attendance set checked_out_at = now() where user_id = '{res}' returning 1) select count(*)::text from u$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(22, 'res', $q$with d as (delete from public.ee_attendance returning 1) select count(*)::text from d$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(23, 'admin', $q$with i as (insert into public.ee_attendance (user_id, work_date, checked_in_at, checked_out_at) values ('{res}', {today}, now() - interval '5 hours', now() - interval '4 hours') returning 1) select count(*)::text from i$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(24, 'admin', $q$with u as (update public.ee_attendance set checked_in_at = now() returning 1) select count(*)::text from u$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(25, 'admin', $q$with d as (delete from public.ee_attendance returning 1) select count(*)::text from d$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(26, 'insp', $q$with u as (update public.ee_attendance set checked_in_at = now() returning 1) select count(*)::text from u$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(27, 'admin', $q$with i as (insert into public.ee_attendance_settings (user_id, day_off) values ('{res}', 1) returning 1) select count(*)::text from i$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(28, 'admin', $q$with i as (insert into public.ee_attendance_edits (attendance_id, kind, reason) values ((select id from public.ee_attendance limit 1), 'add', 'x') returning 1) select count(*)::text from i$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(29, 'admin', $q$with d as (delete from public.ee_attendance_edits returning 1) select count(*)::text from d$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(30, 'res', $q$select (count(*) filter (where user_id <> '{res}'))::text || '|' || (count(*) >= 2)::text from public.ee_attendance$q$, 'VAL:0|true') || E'\n';
  rep := rep || pg_temp.t(31, 'ops', $q$select (count(*) filter (where user_id <> '{ops}'))::text || '|' || (count(*) >= 1)::text from public.ee_attendance$q$, 'VAL:0|true') || E'\n';
  rep := rep || pg_temp.t(32, 'mkt', $q$select (count(*) filter (where user_id <> '{mkt}'))::text || '|' || (count(*) >= 1)::text from public.ee_attendance$q$, 'VAL:0|true') || E'\n';
  rep := rep || pg_temp.t(33, 'photo', $q$select (count(*) filter (where user_id <> '{photo}'))::text || '|' || (count(*) >= 1)::text from public.ee_attendance$q$, 'VAL:0|true') || E'\n';
  rep := rep || pg_temp.t(34, 'admin', $q$select count(distinct user_id)::text from public.ee_attendance$q$, 'VAL:6') || E'\n';
  rep := rep || pg_temp.t(35, 'insp', $q$select count(distinct user_id)::text from public.ee_attendance$q$, 'VAL:6') || E'\n';
  rep := rep || pg_temp.t(36, 'cust', $q$select count(*)::text from public.ee_attendance$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(37, 'anon', $q$select count(*)::text from public.ee_attendance$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(40, 'ops2', $q$select (public.ee_check_out() is not null)::text$q$, 'ERROR:more than 16 hours') || E'\n';
  rep := rep || pg_temp.t(41, 'ops2', $q$select (public.ee_check_in() is not null)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(42, 'ops2', $q$select count(*)::text from public.ee_attendance where user_id = '{ops2}' and checked_out_at is null$q$, 'VAL:2') || E'\n';
  rep := rep || pg_temp.t(43, 'ops2', $q$select (public.ee_check_out() is not null)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(44, 'ops2', $q$select count(*)::text || '|' || (count(*) filter (where checked_in_at < now() - interval '16 hours'))::text from public.ee_attendance where user_id = '{ops2}' and checked_out_at is null$q$, 'VAL:1|1') || E'\n';
  rep := rep || pg_temp.t(50, 'res', $q$select (public.ee_attendance_add('{res}', now() - interval '3 days', now() - interval '3 days' + interval '2 hours', 'x') is not null)::text$q$, 'ERROR:Only Admin') || E'\n';
  rep := rep || pg_temp.t(51, 'insp', $q$select (public.ee_attendance_add('{res}', now() - interval '3 days', now() - interval '3 days' + interval '2 hours', 'x') is not null)::text$q$, 'ERROR:Only Admin') || E'\n';
  rep := rep || pg_temp.t(52, 'ops', $q$select (public.ee_attendance_correct((select id from public.ee_attendance where user_id = '{ops}' limit 1), now() - interval '2 hours', now() - interval '1 hour', 'x') is not null)::text$q$, 'ERROR:Only Admin') || E'\n';
  rep := rep || pg_temp.t(53, 'mkt', $q$select (public.ee_attendance_void((select id from public.ee_attendance where user_id = '{mkt}' limit 1), 'x') is not null)::text$q$, 'ERROR:Only Admin') || E'\n';
  rep := rep || pg_temp.t(54, 'res', $q$select (public.ee_attendance_set_day_off('{res}', 0::smallint) is not null)::text$q$, 'ERROR:Only Admin') || E'\n';
  rep := rep || pg_temp.t(55, 'insp', $q$select (public.ee_attendance_set_day_off('{res}', 0::smallint) is not null)::text$q$, 'ERROR:Only Admin') || E'\n';
  rep := rep || pg_temp.t(56, 'anon', $q$select (public.ee_attendance_add('{res}', now() - interval '3 days', now() - interval '3 days' + interval '2 hours', 'x') is not null)::text$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(60, 'admin', $q$select (public.ee_attendance_add('{res}', now() - interval '3 days', now() - interval '3 days' + interval '2 hours', 'Forgot to check in') is not null)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(61, 'admin', $q$select source || '|' || (created_by = '{adm}')::text from public.ee_attendance where user_id = '{res}' and source = 'admin'$q$, 'VAL:admin|true') || E'\n';
  rep := rep || pg_temp.t(62, 'admin', $q$select count(*)::text from public.ee_attendance_edits where kind = 'add' and reason = 'Forgot to check in' and old_in is null and new_in is not null$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(63, 'admin', $q$select (public.ee_attendance_add('{res}', now() - interval '6 days', now() - interval '6 days' + interval '2 hours', '   ') is not null)::text$q$, 'ERROR:reason') || E'\n';
  rep := rep || pg_temp.t(64, 'admin', $q$select (public.ee_attendance_add('{res}', now() - interval '6 days', now() - interval '6 days' - interval '1 hour', 'backwards') is not null)::text$q$, 'ERROR:after') || E'\n';
  rep := rep || pg_temp.t(65, 'admin', $q$select (public.ee_attendance_add('{res}', now() + interval '1 hour', now() + interval '2 hours', 'future') is not null)::text$q$, 'ERROR:future') || E'\n';
  rep := rep || pg_temp.t(66, 'admin', $q$select (public.ee_attendance_add('{res}', now() - interval '6 days', now() - interval '4 days', 'too long') is not null)::text$q$, 'ERROR:longer') || E'\n';
  rep := rep || pg_temp.t(67, 'admin', $q$select (public.ee_attendance_add('{insp}', now() - interval '3 days', now() - interval '3 days' + interval '2 hours', 'inspector has none') is not null)::text$q$, 'ERROR:kept for') || E'\n';
  rep := rep || pg_temp.t(68, 'admin', $q$select (public.ee_attendance_add('{cust}', now() - interval '3 days', now() - interval '3 days' + interval '2 hours', 'not staff') is not null)::text$q$, 'ERROR:kept for') || E'\n';
  rep := rep || pg_temp.t(69, 'admin', $q$select (public.ee_attendance_add('{res}', now() - interval '3 days' + interval '1 hour', now() - interval '3 days' + interval '3 hours', 'overlap') is not null)::text$q$, 'ERROR:overlaps') || E'\n';
  rep := rep || pg_temp.t(70, 'admin', $q$select (public.ee_attendance_add('{res}', now() - interval '3 days' + interval '2 hours', now() - interval '3 days' + interval '4 hours', 'touching is fine') is not null)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(71, 'admin', $q$select (public.ee_attendance_correct((select id from public.ee_attendance where source = 'admin' and user_id = '{res}' order by checked_in_at limit 1), now() - interval '3 days' - interval '1 hour', now() - interval '3 days' + interval '90 minutes', 'Wrong start') is not null)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(72, 'admin', $q$select count(*)::text from public.ee_attendance_edits where kind = 'correct' and reason = 'Wrong start' and old_in is not null and old_out is not null and new_in < old_in$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(73, 'admin', $q$select (public.ee_attendance_correct((select id from public.ee_attendance where source = 'admin' and user_id = '{res}' order by checked_in_at limit 1), now() - interval '3 days', now() - interval '3 days' + interval '3 hours', 'overlap the next') is not null)::text$q$, 'ERROR:overlaps') || E'\n';
  rep := rep || pg_temp.t(74, 'admin', $q$select (public.ee_attendance_correct((select id from public.ee_attendance where source = 'admin' and user_id = '{res}' order by checked_in_at limit 1), now() - interval '3 days', now() - interval '3 days' + interval '1 hour', '') is not null)::text$q$, 'ERROR:reason') || E'\n';
  rep := rep || pg_temp.t(75, 'admin', $q$select (public.ee_attendance_correct('00000000-0000-4000-8000-0000000000ee', now() - interval '3 days', now() - interval '3 days' + interval '1 hour', 'ghost') is not null)::text$q$, 'ERROR:does not exist') || E'\n';
  rep := rep || pg_temp.t(76, 'admin', $q$select (public.ee_attendance_correct((select id from public.ee_attendance where user_id = '{ops2}' and checked_out_at is null and checked_in_at < now() - interval '16 hours'), now() - interval '20 hours', now() - interval '12 hours', 'Forgot to check out') is not null)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(77, 'admin', $q$select count(*)::text from public.ee_attendance where user_id = '{ops2}' and checked_out_at is null$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(80, 'admin', $q$select (public.ee_attendance_void((select id from public.ee_attendance where source = 'admin' and user_id = '{res}' order by checked_in_at desc limit 1), 'Duplicate') is not null)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(81, 'admin', $q$select (voided_at is not null)::text || '|' || (voided_by = '{adm}')::text || '|' || void_reason from public.ee_attendance where void_reason = 'Duplicate'$q$, 'VAL:true|true|Duplicate') || E'\n';
  rep := rep || pg_temp.t(82, 'admin', $q$select (public.ee_attendance_void((select id from public.ee_attendance where void_reason = 'Duplicate'), 'again') is not null)::text$q$, 'ERROR:already voided') || E'\n';
  rep := rep || pg_temp.t(83, 'admin', $q$select (public.ee_attendance_void((select id from public.ee_attendance where user_id = '{mkt}' limit 1), '') is not null)::text$q$, 'ERROR:reason') || E'\n';
  rep := rep || pg_temp.t(84, 'admin', $q$select (public.ee_attendance_correct((select id from public.ee_attendance where void_reason = 'Duplicate'), now() - interval '3 days', now() - interval '3 days' + interval '1 hour', 'revive') is not null)::text$q$, 'ERROR:voided') || E'\n';
  rep := rep || pg_temp.t(85, 'admin', $q$select count(*)::text from public.ee_attendance_edits where kind = 'void' and reason = 'Duplicate' and old_in is not null$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(86, 'admin', $q$select (public.ee_attendance_add('{res}', now() - interval '3 days' + interval '2 hours', now() - interval '3 days' + interval '4 hours', 'a voided session no longer blocks') is not null)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(90, 'res', $q$select (count(*) >= 3)::text from public.ee_attendance_edits$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(91, 'res', $q$select count(*)::text from public.ee_attendance_edits e join public.ee_attendance a on a.id = e.attendance_id where a.user_id <> '{res}'$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(92, 'ops', $q$select count(*)::text from public.ee_attendance_edits e join public.ee_attendance a on a.id = e.attendance_id where a.user_id <> '{ops}'$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(93, 'mkt', $q$select count(*)::text from public.ee_attendance_edits$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(94, 'insp', $q$select (count(*) >= 5)::text from public.ee_attendance_edits$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(95, 'photo', $q$select count(*)::text from public.ee_attendance_edits$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(100, 'admin', $q$select public.ee_attendance_set_day_off('{res}', 0::smallint)::text$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(101, 'admin', $q$select public.ee_attendance_set_day_off('{res}', 1::smallint)::text$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(102, 'admin', $q$select count(*)::text from public.ee_attendance_settings where user_id = '{res}'$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(103, 'res', $q$select day_off::text from public.ee_attendance_settings where user_id = '{res}'$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(104, 'ops', $q$select count(*)::text from public.ee_attendance_settings$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(105, 'insp', $q$select count(*)::text from public.ee_attendance_settings$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(106, 'admin', $q$select public.ee_attendance_set_day_off('{res}', 7::smallint)::text$q$, 'ERROR:weekday') || E'\n';
  rep := rep || pg_temp.t(107, 'admin', $q$select public.ee_attendance_set_day_off('{insp}', 1::smallint)::text$q$, 'ERROR:kept for') || E'\n';
  rep := rep || pg_temp.t(108, 'admin', $q$select public.ee_attendance_set_day_off('{cust}', 1::smallint)::text$q$, 'ERROR:kept for') || E'\n';
  rep := rep || pg_temp.t(110, 'admin', $q$select count(*)::text from public.ee_attendance_people() p where p.user_id::text like '00000000-0000-4000-8000-0000000000a%'$q$, 'VAL:6') || E'\n';
  rep := rep || pg_temp.t(111, 'insp', $q$select count(*)::text from public.ee_attendance_people() p where p.user_id::text like '00000000-0000-4000-8000-0000000000a%'$q$, 'VAL:6') || E'\n';
  rep := rep || pg_temp.t(112, 'res', $q$select count(*)::text from public.ee_attendance_people()$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(113, 'photo', $q$select count(*)::text from public.ee_attendance_people()$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(114, 'anon', $q$select count(*)::text from public.ee_attendance_people()$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(115, 'admin', $q$select count(*)::text from public.ee_attendance_people() p where p.user_id::text like '00000000-0000-4000-8000-0000000000a%' and p.name = 't-ops@example.invalid'$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(116, 'admin', $q$select count(*)::text from public.ee_attendance_people() where role = 'inspector'$q$, 'VAL:0') || E'\n';

  reset role;
  total := array_length(string_to_array(btrim(rep, E'\n'), E'\n'), 1);
  fails := (select count(*) from regexp_matches(rep, 'FAIL', 'g'));
  raise exception E'ATTENDANCE RULES TEST: % checks, % failed\n%', total, fails, rep;
end
$do$;
