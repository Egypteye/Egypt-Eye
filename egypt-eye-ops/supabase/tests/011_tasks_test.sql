-- Rules test for migration 011 (department tasks).
-- Same method as the earlier rules tests: throwaway people and data, acts AS each
-- kind of user, ends with an intentional error so everything is rolled back.
-- The error text is the report: "TASKS RULES TEST: N checks, 0 failed".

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

  -- Admin can start a task in any department.
  rep := rep || pg_temp.t(1, 'admin', $q$with i as (insert into public.ee_tasks (department, title) values ('reservations', 'T admin res'), ('operations', 'T admin ops'), ('marketing', 'T admin mkt') returning 1) select count(*)::text from i$q$, 'VAL:3') || E'\n';
  rep := rep || pg_temp.t(2, 'res', $q$with i as (insert into public.ee_tasks (department, title, due_on, due_time) values ('reservations', '  T res call  ', '2999-01-02', '10:30') returning title) select title from i$q$, 'VAL:T res call') || E'\n';
  rep := rep || pg_temp.t(3, 'res', $q$with i as (insert into public.ee_tasks (department, title) values ('operations', 'T res into ops') returning 1) select count(*)::text from i$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(4, 'ops', $q$with i as (insert into public.ee_tasks (department, title, assigned_to) values ('operations', 'T ops van', '00000000-0000-4000-8000-0000000000a3') returning 1) select count(*)::text from i$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(5, 'mkt', $q$with i as (insert into public.ee_tasks (department, title) values ('marketing', 'T mkt reel') returning 1) select count(*)::text from i$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(6, 'mkt', $q$with i as (insert into public.ee_tasks (department, title) values ('reservations', 'T mkt into res') returning 1) select count(*)::text from i$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(7, 'ops', $q$with i as (insert into public.ee_tasks (department, title, assigned_to) values ('operations', 'T ops to mkt', '00000000-0000-4000-8000-0000000000a6') returning 1) select count(*)::text from i$q$, 'ERROR:own department') || E'\n';
  rep := rep || pg_temp.t(8, 'ops', $q$with i as (insert into public.ee_tasks (department, title, assigned_to) values ('operations', 'T ops to admin', '00000000-0000-4000-8000-0000000000a1') returning 1) select count(*)::text from i$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(9, 'ops', $q$with i as (insert into public.ee_tasks (department, title, assigned_to) values ('operations', 'T ops to photo', '00000000-0000-4000-8000-0000000000a8') returning 1) select count(*)::text from i$q$, 'ERROR:own department') || E'\n';
  rep := rep || pg_temp.t(10, 'res', $q$with i as (insert into public.ee_tasks (department, title, due_time) values ('reservations', 'T time no date', '09:00') returning 1) select count(*)::text from i$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(11, 'res', $q$with i as (insert into public.ee_tasks (department, title) values ('reservations', '   ') returning 1) select count(*)::text from i$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(12, 'res', $q$with i as (insert into public.ee_tasks (department, title, status, completed_by, completed_at) values ('reservations', 'T forged', 'done', '00000000-0000-4000-8000-0000000000a3', now()) returning status || '|' || (completed_by is null)::text || '|' || (completed_at is null)::text || '|' || (created_by = '00000000-0000-4000-8000-0000000000a2')::text as s) select s from i$q$, 'VAL:todo|true|true|true') || E'\n';

  rep := rep || pg_temp.t(20, 'res', $q$select (count(*) filter (where department <> 'reservations'))::text || '|' || (count(*) >= 1)::text from public.ee_tasks$q$, 'VAL:0|true') || E'\n';
  rep := rep || pg_temp.t(21, 'ops', $q$select (count(*) filter (where department <> 'operations'))::text || '|' || (count(*) >= 1)::text from public.ee_tasks$q$, 'VAL:0|true') || E'\n';
  rep := rep || pg_temp.t(22, 'ops2', $q$select (count(*) filter (where department <> 'operations'))::text || '|' || (count(*) >= 1)::text from public.ee_tasks$q$, 'VAL:0|true') || E'\n';
  rep := rep || pg_temp.t(23, 'mkt', $q$select (count(*) filter (where department <> 'marketing'))::text || '|' || (count(*) >= 1)::text from public.ee_tasks$q$, 'VAL:0|true') || E'\n';
  rep := rep || pg_temp.t(24, 'admin', $q$select count(distinct department)::text from public.ee_tasks$q$, 'VAL:3') || E'\n';
  rep := rep || pg_temp.t(25, 'insp', $q$select count(distinct department)::text from public.ee_tasks$q$, 'VAL:3') || E'\n';
  rep := rep || pg_temp.t(26, 'photo', $q$select count(*)::text from public.ee_tasks$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(27, 'cust', $q$select count(*)::text from public.ee_tasks$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(28, 'anon', $q$select count(*)::text from public.ee_tasks$q$, 'ERROR') || E'\n';

  rep := rep || pg_temp.t(30, 'insp', $q$with i as (insert into public.ee_tasks (department, title) values ('reservations', 'T insp') returning 1) select count(*)::text from i$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(31, 'insp', $q$with u as (update public.ee_tasks set title = 'T insp edit' returning 1) select count(*)::text from u$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(32, 'photo', $q$with i as (insert into public.ee_tasks (department, title) values ('marketing', 'T photo') returning 1) select count(*)::text from i$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(33, 'ops', $q$with u as (update public.ee_tasks set title = 'T hijack' where department = 'reservations' returning 1) select count(*)::text from u$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(34, 'mkt', $q$with u as (update public.ee_tasks set status = 'done' where department = 'operations' returning 1) select count(*)::text from u$q$, 'VAL:0') || E'\n';

  rep := rep || pg_temp.t(40, 'res', $q$with u as (update public.ee_tasks set status = 'done' where title = 'T res call' returning (completed_by = '00000000-0000-4000-8000-0000000000a2')::text || '|' || (completed_at is not null)::text as s) select s from u$q$, 'VAL:true|true') || E'\n';
  rep := rep || pg_temp.t(41, 'res', $q$with u as (update public.ee_tasks set completed_by = '00000000-0000-4000-8000-0000000000a3', title = 'T res call 2' where title = 'T res call' returning (completed_by = '00000000-0000-4000-8000-0000000000a2')::text as s) select s from u$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(42, 'res', $q$with u as (update public.ee_tasks set status = 'todo' where title = 'T res call 2' returning (completed_by is null)::text || '|' || (completed_at is null)::text as s) select s from u$q$, 'VAL:true|true') || E'\n';
  rep := rep || pg_temp.t(43, 'res', $q$with u as (update public.ee_tasks set status = 'cancelled' where title = 'T res call 2' returning status) select status from u$q$, 'VAL:cancelled') || E'\n';
  rep := rep || pg_temp.t(44, 'res', $q$with u as (update public.ee_tasks set department = 'operations', created_by = '00000000-0000-4000-8000-0000000000a3' where title = 'T res call 2' returning department || '|' || (created_by = '00000000-0000-4000-8000-0000000000a2')::text as s) select s from u$q$, 'VAL:reservations|true') || E'\n';
  rep := rep || pg_temp.t(45, 'res', $q$with d as (delete from public.ee_tasks returning 1) select count(*)::text from d$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(46, 'admin', $q$with d as (delete from public.ee_tasks returning 1) select count(*)::text from d$q$, 'ERROR') || E'\n';

  -- The assignee list (counted among the throwaway people only: real staff may exist too).
  rep := rep || pg_temp.t(50, 'ops', $q$select (count(*) filter (where user_id in ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000a3', '00000000-0000-4000-8000-0000000000a4')))::text || '|' || (count(*) filter (where user_id in ('00000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-0000000000a6')))::text from public.ee_task_assignees('operations')$q$, 'VAL:3|0') || E'\n';
  rep := rep || pg_temp.t(51, 'ops', $q$select count(*)::text from public.ee_task_assignees('marketing')$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(52, 'admin', $q$select (count(*) filter (where user_id in ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000a6')))::text || '|' || (count(*) filter (where user_id in ('00000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-0000000000a3', '00000000-0000-4000-8000-0000000000a4')))::text from public.ee_task_assignees('marketing')$q$, 'VAL:2|0') || E'\n';
  rep := rep || pg_temp.t(53, 'insp', $q$select count(*)::text from public.ee_task_assignees('operations')$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(54, 'photo', $q$select count(*)::text from public.ee_task_assignees('operations')$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(55, 'anon', $q$select count(*)::text from public.ee_task_assignees('operations')$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(56, 'admin', $q$select count(*)::text from public.ee_task_assignees('sales')$q$, 'ERROR:Unknown department') || E'\n';
  rep := rep || pg_temp.t(57, 'res', $q$select public.ee_my_department()$q$, 'VAL:reservations') || E'\n';
  rep := rep || pg_temp.t(58, 'insp', $q$select coalesce(public.ee_my_department(), 'none')$q$, 'VAL:none') || E'\n';

  reset role;
  total := array_length(string_to_array(btrim(rep, E'\n'), E'\n'), 1);
  fails := (select count(*) from regexp_matches(rep, 'FAIL', 'g'));
  raise exception E'TASKS RULES TEST: % checks, % failed\n%', total, fails, rep;
end
$do$;
