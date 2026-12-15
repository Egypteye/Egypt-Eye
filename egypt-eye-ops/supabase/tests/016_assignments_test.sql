-- Rules test for migration 016 (assigned tasks and recurrence).
-- Same method as the earlier rules tests: throwaway people and data, acts AS each
-- kind of user, ends with an intentional error so everything is rolled back.
-- The error text is the report: "ASSIGNMENTS RULES TEST: N checks, 0 failed".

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

  rep := rep || pg_temp.t(1, 'admin', $q$with i as (insert into public.ee_assignments (title, assigned_to, start_on, due_on, priority) values ('A once', '{res}', {today} - 10, {today} - 5, 'high'), ('A future', '{res}', {today}, {today} + 3, 'normal'), ('A cancelme', '{res}', {today} - 3, {today} - 1, 'low'), ('A forge', '{res}', {today} - 2, {today} - 1, 'normal') returning 1) select count(*)::text from i$q$, 'VAL:4') || E'\n';
  rep := rep || pg_temp.t(2, 'admin', $q$with i as (insert into public.ee_assignments (title, assigned_to, start_on, recurrence) values ('A daily', '{res}', {today} - 10, 'daily') returning 1) select count(*)::text from i$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(3, 'admin', $q$with i as (insert into public.ee_assignments (title, assigned_to, start_on, recurrence, weekday) values ('A weekly', '{ops}', {today} - 20, 'weekly', 0) returning 1) select count(*)::text from i$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(4, 'admin', $q$with i as (insert into public.ee_assignments (title, assigned_to, start_on, recurrence, month_day) values ('A monthly', '{res}', date '2026-01-01', 'monthly', 31) returning 1) select count(*)::text from i$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(5, 'admin', $q$with i as (insert into public.ee_assignments (title, assigned_to, start_on, recurrence, weekday) values ('A friday', '{res}', {today}, 'weekly', 5) returning 1) select count(*)::text from i$q$, 'ERROR:day off') || E'\n';
  rep := rep || pg_temp.t(6, 'admin', $q$with i as (insert into public.ee_assignments (title, assigned_to, start_on) values ('A to photo', '{photo}', {today}) returning 1) select count(*)::text from i$q$, 'ERROR:can only be given') || E'\n';
  rep := rep || pg_temp.t(7, 'admin', $q$with i as (insert into public.ee_assignments (title, assigned_to, start_on) values ('A to inspector', '{insp}', {today}) returning 1) select count(*)::text from i$q$, 'ERROR:can only be given') || E'\n';
  rep := rep || pg_temp.t(8, 'admin', $q$with i as (insert into public.ee_assignments (title, assigned_to, start_on) values ('A to stranger', '{cust}', {today}) returning 1) select count(*)::text from i$q$, 'ERROR:can only be given') || E'\n';
  rep := rep || pg_temp.t(9, 'admin', $q$with i as (insert into public.ee_assignments (title, start_on) values ('A to nobody', {today}) returning 1) select count(*)::text from i$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(10, 'admin', $q$with i as (insert into public.ee_assignments (title, assigned_to, start_on) values ('   ', '{res}', {today}) returning 1) select count(*)::text from i$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(11, 'admin', $q$with i as (insert into public.ee_assignments (title, assigned_to, start_on, recurrence) values ('A weekly nowd', '{res}', {today}, 'weekly') returning 1) select count(*)::text from i$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(12, 'admin', $q$with i as (insert into public.ee_assignments (title, assigned_to, start_on, recurrence, due_on) values ('A daily due', '{res}', {today}, 'daily', {today} + 1) returning 1) select count(*)::text from i$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(13, 'admin', $q$with i as (insert into public.ee_assignments (title, assigned_to, start_on, due_on) values ('A due before start', '{res}', {today}, {today} - 1) returning 1) select count(*)::text from i$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(14, 'admin', $q$with i as (insert into public.ee_assignments (title, assigned_to, start_on, recurrence, month_day) values ('A day 32', '{res}', {today}, 'monthly', 32) returning 1) select count(*)::text from i$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(15, 'admin', $q$with i as (insert into public.ee_assignments (title, assigned_to, start_on, status, created_by, cancelled_at) values ('A forged', '{res}', {today}, 'cancelled', '{ops}', now()) returning status || '|' || (created_by = '{adm}')::text || '|' || (cancelled_at is null)::text as s) select s from i$q$, 'VAL:active|true|true') || E'\n';
  rep := rep || pg_temp.t(16, 'admin', $q$with i as (insert into public.ee_assignments (title, assigned_to, start_on) values ('  A trimmed  ', '{res}', {today}) returning title) select title from i$q$, 'VAL:A trimmed') || E'\n';
  rep := rep || pg_temp.t(20, 'res', $q$with i as (insert into public.ee_assignments (title, assigned_to, start_on) values ('A self res', '{res}', {today}) returning 1) select count(*)::text from i$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(21, 'ops', $q$with i as (insert into public.ee_assignments (title, assigned_to, start_on) values ('A self ops', '{ops}', {today}) returning 1) select count(*)::text from i$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(22, 'mkt', $q$with i as (insert into public.ee_assignments (title, assigned_to, start_on) values ('A self mkt', '{ops}', {today}) returning 1) select count(*)::text from i$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(23, 'insp', $q$with i as (insert into public.ee_assignments (title, assigned_to, start_on) values ('A self insp', '{ops}', {today}) returning 1) select count(*)::text from i$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(24, 'photo', $q$with i as (insert into public.ee_assignments (title, assigned_to, start_on) values ('A self photo', '{ops}', {today}) returning 1) select count(*)::text from i$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(25, 'anon', $q$select count(*)::text from public.ee_assignments$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(30, 'res', $q$select (count(*) filter (where assigned_to <> '{res}'))::text || '|' || (count(*) >= 4)::text from public.ee_assignments$q$, 'VAL:0|true') || E'\n';
  rep := rep || pg_temp.t(31, 'ops', $q$select (count(*) filter (where assigned_to <> '{ops}'))::text || '|' || (count(*) >= 1)::text from public.ee_assignments$q$, 'VAL:0|true') || E'\n';
  rep := rep || pg_temp.t(32, 'mkt', $q$select count(*)::text from public.ee_assignments$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(33, 'photo', $q$select count(*)::text from public.ee_assignments$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(34, 'cust', $q$select count(*)::text from public.ee_assignments$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(35, 'admin', $q$select count(distinct assigned_to)::text from public.ee_assignments where title like 'A %'$q$, 'VAL:2') || E'\n';
  rep := rep || pg_temp.t(36, 'insp', $q$select count(distinct assigned_to)::text from public.ee_assignments where title like 'A %'$q$, 'VAL:2') || E'\n';
  rep := rep || pg_temp.t(40, 'res', $q$select public.ee_assignment_occurs('daily', '2026-12-13'::date, null::smallint, null::smallint, '2026-01-01'::date, null::date, null::date)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(41, 'res', $q$select public.ee_assignment_occurs('daily', '2026-12-11'::date, null::smallint, null::smallint, '2026-01-01'::date, null::date, null::date)::text$q$, 'VAL:false') || E'\n';
  rep := rep || pg_temp.t(42, 'res', $q$select public.ee_assignment_occurs('daily', '2025-12-31'::date, null::smallint, null::smallint, '2026-01-01'::date, null::date, null::date)::text$q$, 'VAL:false') || E'\n';
  rep := rep || pg_temp.t(43, 'res', $q$select public.ee_assignment_occurs('daily', '2026-12-14'::date, null::smallint, null::smallint, '2026-01-01'::date, null::date, '2026-12-13'::date)::text$q$, 'VAL:false') || E'\n';
  rep := rep || pg_temp.t(44, 'res', $q$select public.ee_assignment_occurs('weekly', '2026-12-13'::date, 0::smallint, null::smallint, '2026-01-01'::date, null::date, null::date)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(45, 'res', $q$select public.ee_assignment_occurs('weekly', '2026-12-14'::date, 0::smallint, null::smallint, '2026-01-01'::date, null::date, null::date)::text$q$, 'VAL:false') || E'\n';
  rep := rep || pg_temp.t(46, 'res', $q$select public.ee_assignment_occurs('weekly', '2026-12-20'::date, 0::smallint, null::smallint, '2026-01-01'::date, null::date, null::date)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(47, 'res', $q$select public.ee_assignment_occurs('weekly', '2026-12-11'::date, 5::smallint, null::smallint, '2026-01-01'::date, null::date, null::date)::text$q$, 'VAL:false') || E'\n';
  rep := rep || pg_temp.t(48, 'res', $q$select public.ee_assignment_occurs('monthly', '2026-12-31'::date, null::smallint, 31::smallint, '2026-01-01'::date, null::date, null::date)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(49, 'res', $q$select public.ee_assignment_occurs('monthly', '2026-11-30'::date, null::smallint, 31::smallint, '2026-01-01'::date, null::date, null::date)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(50, 'res', $q$select public.ee_assignment_occurs('monthly', '2026-11-29'::date, null::smallint, 31::smallint, '2026-01-01'::date, null::date, null::date)::text$q$, 'VAL:false') || E'\n';
  rep := rep || pg_temp.t(51, 'res', $q$select public.ee_assignment_occurs('monthly', '2027-02-28'::date, null::smallint, 31::smallint, '2026-01-01'::date, null::date, null::date)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(52, 'res', $q$select public.ee_assignment_occurs('monthly', '2027-01-01'::date, null::smallint, 1::smallint, '2026-01-01'::date, null::date, null::date)::text$q$, 'VAL:false') || E'\n';
  rep := rep || pg_temp.t(53, 'res', $q$select public.ee_assignment_occurs('monthly', '2027-01-02'::date, null::smallint, 1::smallint, '2026-01-01'::date, null::date, null::date)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(54, 'res', $q$select public.ee_assignment_occurs('monthly', '2026-07-31'::date, null::smallint, 31::smallint, '2026-01-01'::date, null::date, null::date)::text$q$, 'VAL:false') || E'\n';
  rep := rep || pg_temp.t(55, 'res', $q$select public.ee_assignment_occurs('monthly', '2026-08-01'::date, null::smallint, 31::smallint, '2026-01-01'::date, null::date, null::date)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(56, 'res', $q$select public.ee_assignment_occurs('monthly', '2026-08-31'::date, null::smallint, 31::smallint, '2026-01-01'::date, null::date, null::date)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(57, 'res', $q$select public.ee_assignment_occurs('monthly', '2026-12-15'::date, null::smallint, 15::smallint, '2026-01-01'::date, null::date, null::date)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(58, 'res', $q$select public.ee_assignment_occurs('none', '2026-12-10'::date, null::smallint, null::smallint, '2026-01-01'::date, '2026-12-10'::date, null::date)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(59, 'res', $q$select public.ee_assignment_occurs('none', '2026-12-11'::date, null::smallint, null::smallint, '2026-01-01'::date, '2026-12-10'::date, null::date)::text$q$, 'VAL:false') || E'\n';
  rep := rep || pg_temp.t(60, 'res', $q$select public.ee_assignment_occurs('none', '2026-12-11'::date, null::smallint, null::smallint, '2026-12-11'::date, null::date, null::date)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(70, 'res', $q$with i as (insert into public.ee_assignment_done (assignment_id, occurrence_on, note) values ((select id from public.ee_assignments where title = 'A once'), {today} - 5, '  did it  ') returning note || '|' || (done_by = '{res}')::text as s) select s from i$q$, 'VAL:did it|true') || E'\n';
  rep := rep || pg_temp.t(71, 'res', $q$with i as (insert into public.ee_assignment_done (assignment_id, occurrence_on) values ((select id from public.ee_assignments where title = 'A once'), {today} - 5) returning 1) select count(*)::text from i$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(72, 'ops', $q$with i as (insert into public.ee_assignment_done (assignment_id, occurrence_on) values ((select id from public.ee_assignments where title = 'A daily'), {today} - 4) returning 1) select count(*)::text from i$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(73, 'admin', $q$with i as (insert into public.ee_assignment_done (assignment_id, occurrence_on) values ((select id from public.ee_assignments where title = 'A daily'), {today} - 4) returning 1) select count(*)::text from i$q$, 'ERROR:Only the person') || E'\n';
  rep := rep || pg_temp.t(74, 'res', $q$with i as (insert into public.ee_assignment_done (assignment_id, occurrence_on) values ((select id from public.ee_assignments where title = 'A future'), {today} + 3) returning 1) select count(*)::text from i$q$, 'ERROR:before its day') || E'\n';
  rep := rep || pg_temp.t(75, 'res', $q$with i as (insert into public.ee_assignment_done (assignment_id, occurrence_on) values ((select id from public.ee_assignments where title = 'A daily'), ({today} - ((extract(dow from {today})::int - 5 + 7) % 7))) returning 1) select count(*)::text from i$q$, 'ERROR:not one of') || E'\n';
  rep := rep || pg_temp.t(76, 'res', $q$with i as (insert into public.ee_assignment_done (assignment_id, occurrence_on) values ((select id from public.ee_assignments where title = 'A once'), {today} - 4) returning 1) select count(*)::text from i$q$, 'ERROR:not one of') || E'\n';
  rep := rep || pg_temp.t(77, 'res', $q$with i as (insert into public.ee_assignment_done (assignment_id, occurrence_on) values ((select id from public.ee_assignments where title = 'A daily'), (select max(d)::date from generate_series({today} - 3, {today}, interval '1 day') d where extract(dow from d) <> 5)) returning 1) select count(*)::text from i$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(78, 'res', $q$with i as (insert into public.ee_assignment_done (assignment_id, occurrence_on) values ((select id from public.ee_assignments where title = 'A daily'), (select max(d)::date from generate_series({today} - 3, {today}, interval '1 day') d where extract(dow from d) <> 5)) returning 1) select count(*)::text from i$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(79, 'res', $q$with i as (insert into public.ee_assignment_done (assignment_id, occurrence_on, done_by, done_at, voided_at, void_reason) values ((select id from public.ee_assignments where title = 'A forge'), {today} - 1, '{ops}', now() - interval '9 days', now(), 'forged') returning (done_by = '{res}')::text || '|' || (done_at > now() - interval '1 minute')::text || '|' || (voided_at is null)::text || '|' || (void_reason is null)::text as s) select s from i$q$, 'VAL:true|true|true|true') || E'\n';
  rep := rep || pg_temp.t(80, 'ops', $q$with i as (insert into public.ee_assignment_done (assignment_id, occurrence_on) values ((select id from public.ee_assignments where title = 'A once'), {today} - 5) returning 1) select count(*)::text from i$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(81, 'insp', $q$with i as (insert into public.ee_assignment_done (assignment_id, occurrence_on) values ((select id from public.ee_assignments where title = 'A once'), {today} - 5) returning 1) select count(*)::text from i$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(82, 'mkt', $q$with i as (insert into public.ee_assignment_done (assignment_id, occurrence_on) values ((select id from public.ee_assignments where title = 'A once'), {today} - 5) returning 1) select count(*)::text from i$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(83, 'photo', $q$with i as (insert into public.ee_assignment_done (assignment_id, occurrence_on) values ((select id from public.ee_assignments where title = 'A once'), {today} - 5) returning 1) select count(*)::text from i$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(85, 'res', $q$select count(*)::text from public.ee_assignment_done$q$, 'VAL:3') || E'\n';
  rep := rep || pg_temp.t(86, 'ops', $q$select count(*)::text from public.ee_assignment_done$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(87, 'mkt', $q$select count(*)::text from public.ee_assignment_done$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(88, 'admin', $q$select count(*)::text from public.ee_assignment_done where assignment_id in (select id from public.ee_assignments where title like 'A %')$q$, 'VAL:3') || E'\n';
  rep := rep || pg_temp.t(89, 'insp', $q$select count(*)::text from public.ee_assignment_done where assignment_id in (select id from public.ee_assignments where title like 'A %')$q$, 'VAL:3') || E'\n';
  rep := rep || pg_temp.t(90, 'photo', $q$select count(*)::text from public.ee_assignment_done$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(91, 'anon', $q$select count(*)::text from public.ee_assignment_done$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(95, 'res', $q$with u as (update public.ee_assignment_done set void_reason = 'mine', voided_at = now() returning 1) select count(*)::text from u$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(96, 'res', $q$with u as (update public.ee_assignment_done set note = 'rewrite' returning 1) select count(*)::text from u$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(97, 'insp', $q$with u as (update public.ee_assignment_done set void_reason = 'x' returning 1) select count(*)::text from u$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(98, 'admin', $q$with u as (update public.ee_assignment_done set note = 'rewrite' where assignment_id = (select id from public.ee_assignments where title = 'A once') returning 1) select count(*)::text from u$q$, 'ERROR:cannot be edited') || E'\n';
  rep := rep || pg_temp.t(99, 'admin', $q$with u as (update public.ee_assignment_done set done_by = '{ops}' where assignment_id = (select id from public.ee_assignments where title = 'A once') returning 1) select count(*)::text from u$q$, 'ERROR:cannot be edited') || E'\n';
  rep := rep || pg_temp.t(100, 'admin', $q$with u as (update public.ee_assignment_done set voided_at = now() where assignment_id = (select id from public.ee_assignments where title = 'A once') returning 1) select count(*)::text from u$q$, 'ERROR:reason') || E'\n';
  rep := rep || pg_temp.t(101, 'admin', $q$with u as (update public.ee_assignment_done set void_reason = 'ticked by mistake' where assignment_id = (select id from public.ee_assignments where title = 'A once') returning (voided_by = '{adm}')::text || '|' || (voided_at is not null)::text as s) select s from u$q$, 'VAL:true|true') || E'\n';
  rep := rep || pg_temp.t(102, 'admin', $q$with u as (update public.ee_assignment_done set void_reason = 'again' where assignment_id = (select id from public.ee_assignments where title = 'A once') and voided_at is not null returning 1) select count(*)::text from u$q$, 'ERROR:already voided') || E'\n';
  rep := rep || pg_temp.t(103, 'res', $q$with i as (insert into public.ee_assignment_done (assignment_id, occurrence_on) values ((select id from public.ee_assignments where title = 'A once'), {today} - 5) returning 1) select count(*)::text from i$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(104, 'admin', $q$select count(*)::text from public.ee_assignment_done where assignment_id = (select id from public.ee_assignments where title = 'A once') and occurrence_on = {today} - 5$q$, 'VAL:2') || E'\n';
  rep := rep || pg_temp.t(105, 'admin', $q$select count(*)::text from public.ee_assignment_done where assignment_id = (select id from public.ee_assignments where title = 'A once') and occurrence_on = {today} - 5 and voided_at is null$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(106, 'admin', $q$with d as (delete from public.ee_assignment_done returning 1) select count(*)::text from d$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(107, 'res', $q$with d as (delete from public.ee_assignment_done returning 1) select count(*)::text from d$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(110, 'res', $q$with u as (update public.ee_assignments set title = 'A hijack' returning 1) select count(*)::text from u$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(111, 'insp', $q$with u as (update public.ee_assignments set title = 'A hijack' returning 1) select count(*)::text from u$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(112, 'admin', $q$with u as (update public.ee_assignments set priority = 'urgent', description = '  more  ' where title = 'A daily' returning priority || '|' || description as s) select s from u$q$, 'VAL:urgent|more') || E'\n';
  rep := rep || pg_temp.t(113, 'admin', $q$with u as (update public.ee_assignments set recurrence = 'weekly', weekday = 1 where title = 'A daily' returning 1) select count(*)::text from u$q$, 'ERROR:schedule') || E'\n';
  rep := rep || pg_temp.t(114, 'admin', $q$with u as (update public.ee_assignments set start_on = {today} where title = 'A daily' returning 1) select count(*)::text from u$q$, 'ERROR:schedule') || E'\n';
  rep := rep || pg_temp.t(115, 'admin', $q$with u as (update public.ee_assignments set assigned_to = '{ops}' where title = 'A daily' returning 1) select count(*)::text from u$q$, 'ERROR:someone else') || E'\n';
  rep := rep || pg_temp.t(116, 'admin', $q$with u as (update public.ee_assignments set status = 'cancelled' where title = 'A cancelme' returning (cancelled_by = '{adm}')::text || '|' || (cancelled_at is not null)::text as s) select s from u$q$, 'VAL:true|true') || E'\n';
  rep := rep || pg_temp.t(117, 'admin', $q$with u as (update public.ee_assignments set status = 'active' where title = 'A cancelme' returning 1) select count(*)::text from u$q$, 'ERROR:stays cancelled') || E'\n';
  rep := rep || pg_temp.t(118, 'res', $q$with i as (insert into public.ee_assignment_done (assignment_id, occurrence_on) values ((select id from public.ee_assignments where title = 'A cancelme'), {today} - 1) returning 1) select count(*)::text from i$q$, 'ERROR:cancelled') || E'\n';
  rep := rep || pg_temp.t(119, 'admin', $q$with d as (delete from public.ee_assignments returning 1) select count(*)::text from d$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(120, 'res', $q$with d as (delete from public.ee_assignments returning 1) select count(*)::text from d$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(125, 'ops', $q$with i as (insert into public.ee_assignment_done (assignment_id, occurrence_on) values ((select id from public.ee_assignments where title = 'A weekly'), ({today} - extract(dow from {today})::int)) returning 1) select count(*)::text from i$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(126, 'ops', $q$with i as (insert into public.ee_assignment_done (assignment_id, occurrence_on) values ((select id from public.ee_assignments where title = 'A weekly'), ({today} - extract(dow from {today})::int) - 1) returning 1) select count(*)::text from i$q$, 'ERROR:not one of') || E'\n';

  reset role;
  total := array_length(string_to_array(btrim(rep, E'\n'), E'\n'), 1);
  fails := (select count(*) from regexp_matches(rep, 'FAIL', 'g'));
  raise exception E'ASSIGNMENTS RULES TEST: % checks, % failed\n%', total, fails, rep;
end
$do$;
