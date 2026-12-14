-- Rules test for the Home page (migration 005).
--
-- Same method as 001 to 004: it creates throwaway users and data, acts AS each
-- kind of user (admin, reservations, operations, marketing, a deactivated staff
-- login, a customer login, a stranger), checks what each can and cannot do, and
-- ends with an intentional error so EVERYTHING it created is rolled back. The
-- error message is the report: "HOME RULES TEST: N checks, 0 failed".
--
-- Run it in the Supabase SQL editor after 001 to 005 are applied. It does not
-- use up any booking reference numbers.
--
--   VAL:x    the single value returned must be exactly x
--   MATCH:r  the value must match the regular expression r
--   ERROR    it must be refused (ERROR:text = refused with that text)
-- Shortcuts: CNT <select> = number of rows, UPD/INS/DEL <statement> = number of
-- rows changed, CALL <function> = run it and count 1.
-- {aN} people, {eN} objectives, {fN} announcements, {dN} missions, {x} nothing.
-- People: a1 admin, a2 reservations, a3 operations, a4 deactivated, a5 website
-- customer (no staff row), a6 marketing.

do $do$
declare
  rep text := '';
  fails int;
  total int;
  r record;
begin
  create function pg_temp.x(p text) returns text language plpgsql as $f$
  declare m text[]; q text := p;
  begin
    q := replace(q, '{x}', '00000000-0000-4000-8000-ffffffffffff');
    while q ~ '\{[abcdef][0-9]+\}' loop
      m := regexp_match(q, '\{([abcdef])([0-9]+)\}');
      q := replace(q, '{' || m[1] || m[2] || '}', '00000000-0000-4000-8000-' || m[1] || lpad(m[2], 11, '0'));
    end loop;
    return q;
  end $f$;

  create function pg_temp.t(p_n int, p_who text, p_sql text, p_exp text)
  returns text language plpgsql as $f$
  declare
    v text;
    uid text;
    q text := p_sql;
  begin
    if q like 'CNT %' then q := 'select count(*)::text from (' || substr(q, 5) || ') z';
    elsif q like 'UPD %' or q like 'INS %' or q like 'DEL %' then q := 'with u as (' || substr(q, 5) || ' returning 1) select count(*)::text from u';
    elsif q like 'CALL %' then q := 'with u as (select ' || substr(q, 6) || ') select count(*)::text from u';
    end if;
    q := pg_temp.x(q);
    uid := case p_who when 'admin' then '{a1}' when 'res' then '{a2}' when 'ops' then '{a3}'
                      when 'inact' then '{a4}' when 'cust' then '{a5}' when 'mkt' then '{a6}' else null end;
    uid := pg_temp.x(uid);
    reset role;
    if p_who = 'anon' then
      perform set_config('request.jwt.claims', '{"role":"anon"}', true);
      perform set_config('request.jwt.claim.sub', '', true);
      set local role anon;
    elsif p_who = 'owner' then
      perform set_config('request.jwt.claims', '', true);
      perform set_config('request.jwt.claim.sub', '', true);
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
        if v is not distinct from pg_temp.x(substr(p_exp, 5)) then return format('ok   #%s', p_n); end if;
        return format('FAIL #%s expected %L, got %L', p_n, substr(p_exp, 5), v);
      elsif p_exp like 'MATCH:%' then
        if v ~ substr(p_exp, 7) then return format('ok   #%s (%s)', p_n, v); end if;
        return format('FAIL #%s %L does not match %s', p_n, v, substr(p_exp, 7));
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

  execute pg_temp.x($setup$
  insert into auth.users (id, email) values
    ('{a1}', 'hm-admin@example.invalid'), ('{a2}', 'hm-res@example.invalid'), ('{a3}', 'hm-ops@example.invalid'),
    ('{a4}', 'hm-inactive@example.invalid'), ('{a5}', 'hm-customer@example.invalid'), ('{a6}', 'hm-mkt@example.invalid');
  insert into public.ee_staff (user_id, email, name, role, active, job_title) values
    ('{a1}', 'hm-admin@example.invalid', 'Hm Admin', 'admin', true, 'Founder'),
    ('{a2}', 'hm-res@example.invalid', 'Hm Res', 'reservations', true, null),
    ('{a3}', 'hm-ops@example.invalid', 'Hm Ops', 'operations', true, 'Guide'),
    ('{a4}', 'hm-inactive@example.invalid', 'Hm Inactive', 'reservations', false, null),
    ('{a6}', 'hm-mkt@example.invalid', 'Hm Mkt', 'marketing', true, null);
  -- Objectives: e1 company, e2 reservations, e3 marketing, e4 for ops person, e5 for res person, e6 company but closed.
  insert into public.ee_objectives (id, title, scope, department, assignee, closed) values
    ('{e1}', 'Company goal', 'company', null, null, false),
    ('{e2}', 'Reservations goal', 'department', 'reservations', null, false),
    ('{e3}', 'Marketing goal', 'department', 'marketing', null, false),
    ('{e4}', 'Ops person goal', 'person', null, '{a3}', false),
    ('{e5}', 'Res person goal', 'person', null, '{a2}', false),
    ('{e6}', 'Old company goal', 'company', null, null, true);
  -- Announcements: f1 everyone, f2 operations, f3 res+mkt by name, f4 everyone but archived, f5 everyone important.
  insert into public.ee_announcements (id, title, body, important, audience, department, people, archived) values
    ('{f1}', 'For all', 'Body', false, 'everyone', null, '{}', false),
    ('{f2}', 'For ops', 'Body', false, 'department', 'operations', '{}', false),
    ('{f3}', 'For two', 'Body', false, 'people', null, array['{a6}', '{a2}']::uuid[], false),
    ('{f4}', 'Old news', 'Body', false, 'everyone', null, '{}', true),
    ('{f5}', 'Important', 'Body', true, 'everyone', null, '{}', false);
  -- Missions: d1 everyone (1 person, EGP 500), d2 marketing, d3 only a2, d4 closed, d5 deadline passed, d6 everyone (2 people, no bonus).
  insert into public.ee_missions (id, title, eligible, department, people, bonus_egp, deadline, max_takers, status) values
    ('{d1}', 'Everyone mission', 'everyone', null, '{}', 500, null, 1, 'open'),
    ('{d2}', 'Marketing mission', 'department', 'marketing', '{}', 100, null, 1, 'open'),
    ('{d3}', 'One person mission', 'people', null, array['{a2}']::uuid[], null, null, 1, 'open'),
    ('{d4}', 'Closed mission', 'everyone', null, '{}', null, null, 1, 'closed'),
    ('{d5}', 'Late mission', 'everyone', null, '{}', null, (now() at time zone 'Africa/Cairo')::date - 1, 1, 'open'),
    ('{d6}', 'Two person mission', 'everyone', null, '{}', null, null, 2, 'open');
  insert into public.ee_events (title, starts_on) values
    ('Future event', (now() at time zone 'Africa/Cairo')::date + 10),
    ('Past event', (now() at time zone 'Africa/Cairo')::date - 10);
$setup$);

  for r in select row_number() over () as n, v.* from (values
    -- ---- vision ----
    ('res', $q$CNT select 1 from public.ee_vision$q$, 'VAL:1'),
    ('ops', $q$CNT select 1 from public.ee_vision$q$, 'VAL:1'),
    ('mkt', $q$CNT select 1 from public.ee_vision$q$, 'VAL:1'),
    ('cust', $q$CNT select 1 from public.ee_vision$q$, 'VAL:0'),
    ('inact', $q$CNT select 1 from public.ee_vision$q$, 'VAL:0'),
    ('anon', $q$CNT select 1 from public.ee_vision$q$, 'ERROR'),
    ('admin', $q$UPD update public.ee_vision set title = 'Our 2027', body = 'The plan', updated_by = '{a1}' where id = 1$q$, 'VAL:1'),
    ('ops', $q$select title from public.ee_vision$q$, 'VAL:Our 2027'),
    ('res', $q$UPD update public.ee_vision set title = 'Hijacked' where id = 1$q$, 'VAL:0'),
    ('ops', $q$UPD update public.ee_vision set body = 'Hijacked' where id = 1$q$, 'VAL:0'),
    ('mkt', $q$UPD update public.ee_vision set body = 'Hijacked' where id = 1$q$, 'VAL:0'),
    ('inact', $q$UPD update public.ee_vision set body = 'Hijacked' where id = 1$q$, 'VAL:0'),
    ('anon', $q$UPD update public.ee_vision set body = 'Hijacked' where id = 1$q$, 'ERROR'),
    ('admin', $q$INS insert into public.ee_vision (id, title) values (2, 'second')$q$, 'ERROR'),
    ('admin', $q$UPD update public.ee_vision set title = repeat('x', 121) where id = 1$q$, 'ERROR'),
    -- ---- objectives: who sees what ----
    ('admin', $q$CNT select 1 from public.ee_objectives$q$, 'VAL:6'),
    ('res', $q$select string_agg(title, ',' order by title collate "C") from public.ee_objectives$q$, 'VAL:Company goal,Old company goal,Res person goal,Reservations goal'),
    ('ops', $q$select string_agg(title, ',' order by title collate "C") from public.ee_objectives$q$, 'VAL:Company goal,Old company goal,Ops person goal'),
    ('mkt', $q$select string_agg(title, ',' order by title collate "C") from public.ee_objectives$q$, 'VAL:Company goal,Marketing goal,Old company goal'),
    ('cust', $q$CNT select 1 from public.ee_objectives$q$, 'VAL:0'),
    ('inact', $q$CNT select 1 from public.ee_objectives$q$, 'VAL:0'),
    ('anon', $q$CNT select 1 from public.ee_objectives$q$, 'ERROR'),
    -- ---- objectives: who may write ----
    ('admin', $q$INS insert into public.ee_objectives (title, scope) values ('New company goal', 'company')$q$, 'VAL:1'),
    ('admin', $q$INS insert into public.ee_objectives (title, description, scope, department, due_on) values ('Dept goal', 'Do it', 'department', 'operations', current_date + 3)$q$, 'VAL:1'),
    ('admin', $q$INS insert into public.ee_objectives (title, scope, assignee) values ('Personal goal', 'person', '{a6}')$q$, 'VAL:1'),
    ('res', $q$INS insert into public.ee_objectives (title, scope) values ('Sneaky', 'company')$q$, 'ERROR'),
    ('ops', $q$INS insert into public.ee_objectives (title, scope) values ('Sneaky', 'company')$q$, 'ERROR'),
    ('mkt', $q$INS insert into public.ee_objectives (title, scope) values ('Sneaky', 'company')$q$, 'ERROR'),
    ('inact', $q$INS insert into public.ee_objectives (title, scope) values ('Sneaky', 'company')$q$, 'ERROR'),
    ('anon', $q$INS insert into public.ee_objectives (title, scope) values ('Sneaky', 'company')$q$, 'ERROR'),
    ('admin', $q$INS insert into public.ee_objectives (title, scope, department) values ('Mismatch', 'company', 'marketing')$q$, 'ERROR'),
    ('admin', $q$INS insert into public.ee_objectives (title, scope) values ('No dept', 'department')$q$, 'ERROR'),
    ('admin', $q$INS insert into public.ee_objectives (title, scope) values ('No person', 'person')$q$, 'ERROR'),
    ('admin', $q$INS insert into public.ee_objectives (title, scope, department) values ('Bad dept', 'department', 'boss')$q$, 'ERROR'),
    ('admin', $q$INS insert into public.ee_objectives (title, scope) values ('   ', 'company')$q$, 'ERROR'),
    ('admin', $q$INS insert into public.ee_objectives (title, scope) values (repeat('x', 121), 'company')$q$, 'ERROR'),
    ('admin', $q$INS insert into public.ee_objectives (title, scope, created_by) values ('Forged author', 'company', '{a2}')$q$, 'ERROR'),
    ('admin', $q$select (created_by = '{a1}')::text from public.ee_objectives where title = 'New company goal'$q$, 'VAL:true'),
    ('admin', $q$UPD update public.ee_objectives set scope = 'company', department = null, assignee = null where id = '{e2}'$q$, 'ERROR'),
    ('admin', $q$UPD update public.ee_objectives set assignee = '{a1}' where id = '{e4}'$q$, 'ERROR'),
    ('admin', $q$UPD update public.ee_objectives set title = 'Reservations goal v2', due_on = current_date + 7 where id = '{e2}'$q$, 'VAL:1'),
    ('res', $q$UPD update public.ee_objectives set title = 'Mine now' where id = '{e2}'$q$, 'VAL:0'),
    ('res', $q$UPD update public.ee_objectives set closed = true where id = '{e5}'$q$, 'VAL:0'),
    ('ops', $q$UPD update public.ee_objectives set closed = true where id = '{e4}'$q$, 'VAL:0'),
    ('admin', $q$DEL delete from public.ee_objectives where id = '{e5}'$q$, 'ERROR'),
    ('res', $q$DEL delete from public.ee_objectives where id = '{e5}'$q$, 'ERROR'),
    -- ---- objectives: ticking your own ----
    ('res', $q$CALL public.ee_set_objective_done('{e1}', true)$q$, 'VAL:1'),
    ('res', $q$CALL public.ee_set_objective_done('{e1}', true)$q$, 'VAL:1'),
    ('res', $q$CNT select 1 from public.ee_objective_done$q$, 'VAL:1'),
    ('ops', $q$CALL public.ee_set_objective_done('{e1}', true)$q$, 'VAL:1'),
    ('ops', $q$CNT select 1 from public.ee_objective_done$q$, 'VAL:1'),
    ('admin', $q$CNT select 1 from public.ee_objective_done where objective_id = '{e1}'$q$, 'VAL:2'),
    ('mkt', $q$CNT select 1 from public.ee_objective_done$q$, 'VAL:0'),
    ('res', $q$CALL public.ee_set_objective_done('{e2}', true)$q$, 'VAL:1'),
    ('res', $q$CALL public.ee_set_objective_done('{e5}', true)$q$, 'VAL:1'),
    ('res', $q$select public.ee_set_objective_done('{e3}', true)::text$q$, 'ERROR:not assigned to you'),
    ('res', $q$select public.ee_set_objective_done('{e4}', true)::text$q$, 'ERROR:not assigned to you'),
    ('ops', $q$select public.ee_set_objective_done('{e5}', true)::text$q$, 'ERROR:not assigned to you'),
    ('mkt', $q$select public.ee_set_objective_done('{e2}', true)::text$q$, 'ERROR:not assigned to you'),
    ('mkt', $q$select public.ee_set_objective_done('{e6}', true)::text$q$, 'ERROR:closed'),
    ('ops', $q$select public.ee_set_objective_done('{x}', true)::text$q$, 'ERROR:not assigned to you'),
    ('inact', $q$select public.ee_set_objective_done('{e1}', true)::text$q$, 'ERROR:not on the team'),
    ('cust', $q$select public.ee_set_objective_done('{e1}', true)::text$q$, 'ERROR:not on the team'),
    ('anon', $q$select public.ee_set_objective_done('{e1}', true)::text$q$, 'ERROR'),
    ('res', $q$INS insert into public.ee_objective_done (objective_id, user_id) values ('{e5}', '{a2}')$q$, 'ERROR'),
    ('res', $q$INS insert into public.ee_objective_done (objective_id, user_id) values ('{e3}', '{a3}')$q$, 'ERROR'),
    ('res', $q$DEL delete from public.ee_objective_done where user_id = '{a3}'$q$, 'ERROR'),
    ('res', $q$CALL public.ee_set_objective_done('{e1}', false)$q$, 'VAL:1'),
    ('res', $q$CNT select 1 from public.ee_objective_done where objective_id = '{e1}'$q$, 'VAL:0'),
    ('admin', $q$CNT select 1 from public.ee_objective_done where objective_id = '{e1}'$q$, 'VAL:1'),
    ('admin', $q$UPD update public.ee_objectives set closed = true where id = '{e5}'$q$, 'VAL:1'),
    ('res', $q$select public.ee_set_objective_done('{e5}', false)::text$q$, 'ERROR:closed'),
    -- ---- announcements: who sees what ----
    ('admin', $q$CNT select 1 from public.ee_announcements$q$, 'VAL:5'),
    ('res', $q$select string_agg(title, ',' order by title collate "C") from public.ee_announcements$q$, 'VAL:For all,For two,Important'),
    ('ops', $q$select string_agg(title, ',' order by title collate "C") from public.ee_announcements$q$, 'VAL:For all,For ops,Important'),
    ('mkt', $q$select string_agg(title, ',' order by title collate "C") from public.ee_announcements$q$, 'VAL:For all,For two,Important'),
    ('cust', $q$CNT select 1 from public.ee_announcements$q$, 'VAL:0'),
    ('inact', $q$CNT select 1 from public.ee_announcements$q$, 'VAL:0'),
    ('anon', $q$CNT select 1 from public.ee_announcements$q$, 'ERROR'),
    -- ---- announcements: who may write ----
    ('admin', $q$INS insert into public.ee_announcements (title, body, audience) values ('Hello', 'World', 'everyone')$q$, 'VAL:1'),
    ('admin', $q$INS insert into public.ee_announcements (title, body, important, audience, department) values ('Ops only', 'Shift change', true, 'department', 'operations')$q$, 'VAL:1'),
    ('admin', $q$INS insert into public.ee_announcements (title, body, audience, people) values ('Two people', 'Hi', 'people', array['{a2}', '{a3}']::uuid[])$q$, 'VAL:1'),
    ('ops', $q$select string_agg(title, ',' order by title collate "C") from public.ee_announcements where title in ('Ops only', 'Two people', 'Hello')$q$, 'VAL:Hello,Ops only,Two people'),
    ('mkt', $q$select string_agg(title, ',' order by title collate "C") from public.ee_announcements where title in ('Ops only', 'Two people', 'Hello')$q$, 'VAL:Hello'),
    ('res', $q$INS insert into public.ee_announcements (title, body, audience) values ('Sneaky', 'x', 'everyone')$q$, 'ERROR'),
    ('ops', $q$INS insert into public.ee_announcements (title, body, audience) values ('Sneaky', 'x', 'everyone')$q$, 'ERROR'),
    ('mkt', $q$INS insert into public.ee_announcements (title, body, audience) values ('Sneaky', 'x', 'everyone')$q$, 'ERROR'),
    ('anon', $q$INS insert into public.ee_announcements (title, body, audience) values ('Sneaky', 'x', 'everyone')$q$, 'ERROR'),
    ('admin', $q$INS insert into public.ee_announcements (title, body, audience, people) values ('Nobody', 'x', 'people', '{}')$q$, 'ERROR'),
    ('admin', $q$INS insert into public.ee_announcements (title, body, audience, department) values ('Mixed', 'x', 'everyone', 'marketing')$q$, 'ERROR'),
    ('admin', $q$INS insert into public.ee_announcements (title, body, audience) values ('Dept missing', 'x', 'department')$q$, 'ERROR'),
    ('admin', $q$INS insert into public.ee_announcements (title, body, audience) values ('', 'x', 'everyone')$q$, 'ERROR'),
    ('admin', $q$INS insert into public.ee_announcements (title, body, audience) values ('No body', '  ', 'everyone')$q$, 'ERROR'),
    ('admin', $q$INS insert into public.ee_announcements (title, body, audience, created_at) values ('Backdated', 'x', 'everyone', now() - interval '30 days')$q$, 'ERROR'),
    ('admin', $q$UPD update public.ee_announcements set audience = 'everyone', department = null where id = '{f2}'$q$, 'ERROR'),
    ('admin', $q$UPD update public.ee_announcements set important = true, title = 'For ops (urgent)' where id = '{f2}'$q$, 'VAL:1'),
    ('admin', $q$UPD update public.ee_announcements set archived = true where id = '{f1}'$q$, 'VAL:1'),
    ('res', $q$CNT select 1 from public.ee_announcements where id = '{f1}'$q$, 'VAL:0'),
    ('admin', $q$CNT select 1 from public.ee_announcements where id = '{f1}'$q$, 'VAL:1'),
    ('res', $q$UPD update public.ee_announcements set archived = true where id = '{f5}'$q$, 'VAL:0'),
    ('ops', $q$UPD update public.ee_announcements set body = 'changed' where id = '{f2}'$q$, 'VAL:0'),
    ('admin', $q$DEL delete from public.ee_announcements where id = '{f5}'$q$, 'ERROR'),
    -- ---- missions: who sees what ----
    ('admin', $q$CNT select 1 from public.ee_missions$q$, 'VAL:6'),
    ('res', $q$select string_agg(title, ',' order by title collate "C") from public.ee_missions$q$, 'VAL:Closed mission,Everyone mission,Late mission,One person mission,Two person mission'),
    ('ops', $q$select string_agg(title, ',' order by title collate "C") from public.ee_missions$q$, 'VAL:Closed mission,Everyone mission,Late mission,Two person mission'),
    ('mkt', $q$select string_agg(title, ',' order by title collate "C") from public.ee_missions$q$, 'VAL:Closed mission,Everyone mission,Late mission,Marketing mission,Two person mission'),
    ('cust', $q$CNT select 1 from public.ee_missions$q$, 'VAL:0'),
    ('inact', $q$CNT select 1 from public.ee_missions$q$, 'VAL:0'),
    ('anon', $q$CNT select 1 from public.ee_missions$q$, 'ERROR'),
    -- ---- missions: who may write ----
    ('admin', $q$INS insert into public.ee_missions (title, description, eligible, bonus_egp, deadline, max_takers) values ('New one', 'Find a supplier', 'everyone', 300, current_date + 14, 2)$q$, 'VAL:1'),
    ('admin', $q$INS insert into public.ee_missions (title, eligible, department) values ('Marketing job', 'department', 'marketing')$q$, 'VAL:1'),
    ('admin', $q$INS insert into public.ee_missions (title, eligible, people) values ('Named job', 'people', array['{a3}']::uuid[])$q$, 'VAL:1'),
    ('res', $q$INS insert into public.ee_missions (title, eligible) values ('Sneaky', 'everyone')$q$, 'ERROR'),
    ('ops', $q$INS insert into public.ee_missions (title, eligible) values ('Sneaky', 'everyone')$q$, 'ERROR'),
    ('mkt', $q$INS insert into public.ee_missions (title, eligible) values ('Sneaky', 'everyone')$q$, 'ERROR'),
    ('anon', $q$INS insert into public.ee_missions (title, eligible) values ('Sneaky', 'everyone')$q$, 'ERROR'),
    ('admin', $q$INS insert into public.ee_missions (title, eligible, bonus_egp) values ('Negative bonus', 'everyone', -5)$q$, 'ERROR'),
    ('admin', $q$INS insert into public.ee_missions (title, eligible, max_takers) values ('Nobody can take', 'everyone', 0)$q$, 'ERROR'),
    ('admin', $q$INS insert into public.ee_missions (title, eligible, people) values ('Nobody named', 'people', '{}')$q$, 'ERROR'),
    ('admin', $q$INS insert into public.ee_missions (title, eligible, status) values ('Born closed', 'everyone', 'closed')$q$, 'ERROR'),
    ('admin', $q$UPD update public.ee_missions set eligible = 'everyone', department = null where id = '{d2}'$q$, 'ERROR'),
    ('admin', $q$UPD update public.ee_missions set bonus_egp = 750, deadline = current_date + 30 where id = '{d1}'$q$, 'VAL:1'),
    ('admin', $q$UPD update public.ee_missions set bonus_egp = 500 where id = '{d1}'$q$, 'VAL:1'),
    ('res', $q$UPD update public.ee_missions set bonus_egp = 99999 where id = '{d1}'$q$, 'VAL:0'),
    ('ops', $q$UPD update public.ee_missions set status = 'closed' where id = '{d6}'$q$, 'VAL:0'),
    ('admin', $q$DEL delete from public.ee_missions where id = '{d1}'$q$, 'ERROR'),
    -- ---- missions: taking them ----
    ('res', $q$CALL public.ee_mission_claim('{d1}', 'accepted')$q$, 'VAL:1'),
    ('res', $q$CALL public.ee_mission_claim('{d1}', 'accepted')$q$, 'VAL:1'),
    ('res', $q$select taken::text from public.ee_missions_taken(array['{d1}']::uuid[])$q$, 'VAL:1'),
    ('ops', $q$select taken::text from public.ee_missions_taken(array['{d1}']::uuid[])$q$, 'VAL:1'),
    ('ops', $q$select public.ee_mission_claim('{d1}', 'accepted')::text$q$, 'ERROR:already taken'),
    ('ops', $q$CALL public.ee_mission_claim('{d1}', 'interested')$q$, 'VAL:1'),
    ('res', $q$select taken::text from public.ee_missions_taken(array['{d1}']::uuid[])$q$, 'VAL:1'),
    ('ops', $q$CNT select 1 from public.ee_mission_claims$q$, 'VAL:1'),
    ('res', $q$CNT select 1 from public.ee_mission_claims where user_id = '{a3}'$q$, 'VAL:0'),
    ('admin', $q$CNT select 1 from public.ee_mission_claims$q$, 'VAL:2'),
    ('mkt', $q$CNT select 1 from public.ee_mission_claims$q$, 'VAL:0'),
    ('mkt', $q$select public.ee_mission_claim('{d3}', 'accepted')::text$q$, 'ERROR:not open to you'),
    ('ops', $q$select public.ee_mission_claim('{d2}', 'interested')::text$q$, 'ERROR:not open to you'),
    ('ops', $q$select public.ee_mission_claim('{d4}', 'accepted')::text$q$, 'ERROR:closed'),
    ('ops', $q$select public.ee_mission_claim('{d5}', 'accepted')::text$q$, 'ERROR:deadline'),
    ('ops', $q$select public.ee_mission_claim('{x}', 'accepted')::text$q$, 'ERROR:not open to you'),
    ('ops', $q$select public.ee_mission_claim('{d6}', 'maybe')::text$q$, 'ERROR:Unknown action'),
    ('inact', $q$select public.ee_mission_claim('{d6}', 'accepted')::text$q$, 'ERROR:not on the team'),
    ('cust', $q$select public.ee_mission_claim('{d6}', 'accepted')::text$q$, 'ERROR:not on the team'),
    ('anon', $q$select public.ee_mission_claim('{d6}', 'accepted')::text$q$, 'ERROR'),
    ('cust', $q$select count(*)::text from public.ee_missions_taken(array['{d6}']::uuid[])$q$, 'VAL:0'),
    ('mkt', $q$select count(*)::text from public.ee_missions_taken(array['{d3}']::uuid[])$q$, 'VAL:0'),
    ('res', $q$CALL public.ee_mission_claim('{d6}', 'accepted')$q$, 'VAL:1'),
    ('ops', $q$CALL public.ee_mission_claim('{d6}', 'accepted')$q$, 'VAL:1'),
    ('mkt', $q$CALL public.ee_mission_claim('{d6}', 'interested')$q$, 'VAL:1'),
    ('mkt', $q$select public.ee_mission_claim('{d6}', 'accepted')::text$q$, 'ERROR:already taken'),
    ('res', $q$INS insert into public.ee_mission_claims (mission_id, user_id, state) values ('{d6}', '{a2}', 'approved')$q$, 'ERROR'),
    ('res', $q$UPD update public.ee_mission_claims set state = 'approved' where mission_id = '{d1}'$q$, 'ERROR'),
    ('res', $q$DEL delete from public.ee_mission_claims where mission_id = '{d1}'$q$, 'ERROR'),
    ('res', $q$CALL public.ee_mission_claim('{d1}', 'withdraw')$q$, 'VAL:1'),
    ('res', $q$CNT select 1 from public.ee_mission_claims where mission_id = '{d1}'$q$, 'VAL:0'),
    ('res', $q$select taken::text from public.ee_missions_taken(array['{d1}']::uuid[])$q$, 'VAL:0'),
    ('ops', $q$CALL public.ee_mission_claim('{d1}', 'accepted')$q$, 'VAL:1'),
    ('res', $q$CALL public.ee_mission_claim('{d3}', 'withdraw')$q$, 'VAL:1'),
    -- ---- missions: handing in, review and bonus ----
    ('mkt', $q$select public.ee_mission_submit('{d6}', 'done')::text$q$, 'ERROR:Take the mission first'),
    ('mkt', $q$select public.ee_mission_submit('{d2}', 'done')::text$q$, 'ERROR:Take the mission first'),
    ('ops', $q$CALL public.ee_mission_submit('{d1}', 'Found three suppliers')$q$, 'VAL:1'),
    ('ops', $q$select state || '/' || submission_note from public.ee_mission_claims where mission_id = '{d1}'$q$, 'VAL:submitted/Found three suppliers'),
    ('ops', $q$select public.ee_mission_submit('{d1}', 'again')::text$q$, 'ERROR:Take the mission first'),
    ('ops', $q$select public.ee_mission_claim('{d1}', 'withdraw')::text$q$, 'ERROR:already handed this one in'),
    ('res', $q$select public.ee_mission_review('{d1}', '{a3}', true, null)::text$q$, 'ERROR:Only management'),
    ('ops', $q$select public.ee_mission_review('{d1}', '{a3}', true, null)::text$q$, 'ERROR:Only management'),
    ('anon', $q$select public.ee_mission_review('{d1}', '{a3}', true, null)::text$q$, 'ERROR'),
    ('admin', $q$select public.ee_mission_review('{d6}', '{a6}', true, null)::text$q$, 'ERROR:nothing to review'),
    ('admin', $q$select public.ee_mission_review('{d1}', '{a3}', false, '  ')::text$q$, 'ERROR:Say briefly why'),
    ('admin', $q$CALL public.ee_mission_review('{d1}', '{a3}', false, 'Need the phone numbers too')$q$, 'VAL:1'),
    ('ops', $q$select state || '/' || review_note from public.ee_mission_claims where mission_id = '{d1}'$q$, 'VAL:rejected/Need the phone numbers too'),
    ('ops', $q$select public.ee_mission_claim('{d1}', 'withdraw')::text$q$, 'ERROR:already handed this one in'),
    ('ops', $q$CALL public.ee_mission_submit('{d1}', 'Added the numbers')$q$, 'VAL:1'),
    ('ops', $q$select coalesce(review_note, 'cleared') from public.ee_mission_claims where mission_id = '{d1}'$q$, 'VAL:cleared'),
    ('admin', $q$select public.ee_mission_bonus_paid('{d1}', '{a3}', true)::text$q$, 'ERROR:Only an approved mission'),
    ('admin', $q$CALL public.ee_mission_review('{d1}', '{a3}', true, 'Great')$q$, 'VAL:1'),
    ('ops', $q$select state from public.ee_mission_claims where mission_id = '{d1}'$q$, 'VAL:approved'),
    ('ops', $q$select public.ee_mission_bonus_paid('{d1}', '{a3}', true)::text$q$, 'ERROR:Only management'),
    ('res', $q$select public.ee_mission_bonus_paid('{d1}', '{a3}', true)::text$q$, 'ERROR:Only management'),
    ('admin', $q$select (bonus_paid_at is null)::text from public.ee_mission_claims where mission_id = '{d1}'$q$, 'VAL:true'),
    ('admin', $q$CALL public.ee_mission_bonus_paid('{d1}', '{a3}', true)$q$, 'VAL:1'),
    ('ops', $q$select (bonus_paid_at is not null)::text from public.ee_mission_claims where mission_id = '{d1}'$q$, 'VAL:true'),
    ('admin', $q$select (bonus_paid_by = '{a1}')::text from public.ee_mission_claims where mission_id = '{d1}'$q$, 'VAL:true'),
    ('admin', $q$CALL public.ee_mission_bonus_paid('{d1}', '{a3}', false)$q$, 'VAL:1'),
    ('admin', $q$select (bonus_paid_at is null)::text from public.ee_mission_claims where mission_id = '{d1}'$q$, 'VAL:true'),
    ('res', $q$CALL public.ee_mission_submit('{d6}', null)$q$, 'VAL:1'),
    ('admin', $q$CALL public.ee_mission_review('{d6}', '{a2}', true, null)$q$, 'VAL:1'),
    ('admin', $q$select public.ee_mission_bonus_paid('{d6}', '{a2}', true)::text$q$, 'ERROR:no bonus'),
    ('owner', $q$UPD update public.ee_mission_claims set bonus_paid_at = now() where mission_id = '{d6}' and user_id = '{a6}'$q$, 'ERROR'),
    -- ---- events ----
    ('res', $q$CNT select 1 from public.ee_events$q$, 'VAL:2'),
    ('mkt', $q$CNT select 1 from public.ee_events$q$, 'VAL:2'),
    ('cust', $q$CNT select 1 from public.ee_events$q$, 'VAL:0'),
    ('inact', $q$CNT select 1 from public.ee_events$q$, 'VAL:0'),
    ('anon', $q$CNT select 1 from public.ee_events$q$, 'ERROR'),
    ('admin', $q$INS insert into public.ee_events (title, starts_on, note) values ('Team lunch', current_date + 3, 'Bring something')$q$, 'VAL:1'),
    ('res', $q$INS insert into public.ee_events (title, starts_on) values ('Sneaky', current_date)$q$, 'ERROR'),
    ('ops', $q$INS insert into public.ee_events (title, starts_on) values ('Sneaky', current_date)$q$, 'ERROR'),
    ('admin', $q$INS insert into public.ee_events (title, starts_on) values ('', current_date)$q$, 'ERROR'),
    ('admin', $q$UPD update public.ee_events set note = 'Updated' where title = 'Team lunch'$q$, 'VAL:1'),
    ('res', $q$UPD update public.ee_events set note = 'Hijacked' where title = 'Team lunch'$q$, 'VAL:0'),
    ('res', $q$DEL delete from public.ee_events where title = 'Team lunch'$q$, 'VAL:0'),
    ('admin', $q$DEL delete from public.ee_events where title = 'Team lunch'$q$, 'VAL:1'),
    -- ---- job title and photo ----
    ('ops', $q$select coalesce(job_title, 'none') from public.ee_staff where user_id = '{a3}'$q$, 'VAL:Guide'),
    ('admin', $q$CALL public.ee_set_staff_title('{a3}', 'Senior guide')$q$, 'VAL:1'),
    ('ops', $q$select job_title from public.ee_staff where user_id = '{a3}'$q$, 'VAL:Senior guide'),
    ('admin', $q$CALL public.ee_set_staff_title('{a3}', '   ')$q$, 'VAL:1'),
    ('ops', $q$select coalesce(job_title, 'none') from public.ee_staff where user_id = '{a3}'$q$, 'VAL:none'),
    ('admin', $q$select public.ee_set_staff_title('{a3}', repeat('x', 81))::text$q$, 'ERROR'),
    ('admin', $q$select public.ee_set_staff_title('{x}', 'Nobody')::text$q$, 'ERROR:not on the team'),
    ('res', $q$select public.ee_set_staff_title('{a2}', 'Boss')::text$q$, 'ERROR:Only an admin'),
    ('ops', $q$select public.ee_set_staff_title('{a3}', 'Boss')::text$q$, 'ERROR:Only an admin'),
    ('mkt', $q$select public.ee_set_staff_title('{a6}', 'Boss')::text$q$, 'ERROR:Only an admin'),
    ('anon', $q$select public.ee_set_staff_title('{a2}', 'Boss')::text$q$, 'ERROR'),
    ('res', $q$UPD update public.ee_staff set job_title = 'Direct' where user_id = '{a2}'$q$, 'ERROR'),
    ('res', $q$UPD update public.ee_staff set avatar_path = 'x' where user_id = '{a2}'$q$, 'ERROR'),
    ('res', $q$UPD update public.ee_staff set role = 'admin' where user_id = '{a2}'$q$, 'ERROR'),
    ('res', $q$CALL public.ee_set_my_avatar('{a2}/me.jpg')$q$, 'VAL:1'),
    ('res', $q$select avatar_path from public.ee_staff where user_id = '{a2}'$q$, 'VAL:{a2}/me.jpg'),
    ('res', $q$select public.ee_set_my_avatar('{a3}/me.jpg')::text$q$, 'ERROR:not your photo'),
    ('res', $q$select public.ee_set_my_avatar('me.jpg')::text$q$, 'ERROR:not your photo'),
    ('res', $q$CALL public.ee_set_my_avatar(null)$q$, 'VAL:1'),
    ('cust', $q$select public.ee_set_my_avatar('{a5}/me.jpg')::text$q$, 'ERROR:not on the team'),
    ('inact', $q$select public.ee_set_my_avatar('{a4}/me.jpg')::text$q$, 'ERROR:not on the team'),
    ('anon', $q$select public.ee_set_my_avatar('x/me.jpg')::text$q$, 'ERROR'),
    ('ops', $q$select (select count(*) from public.ee_staff)::text$q$, 'VAL:1'),
    ('admin', $q$select (select count(*) from public.ee_staff where email like 'hm-%')::text$q$, 'VAL:5'),
    -- ---- photo files ----
    ('res', $q$INS insert into storage.objects (bucket_id, name) values ('ee-avatars', '{a2}/one.jpg')$q$, 'VAL:1'),
    ('res', $q$INS insert into storage.objects (bucket_id, name) values ('ee-avatars', '{a3}/two.jpg')$q$, 'ERROR'),
    ('res', $q$INS insert into storage.objects (bucket_id, name) values ('ee-avatars', 'loose.jpg')$q$, 'ERROR'),
    ('cust', $q$INS insert into storage.objects (bucket_id, name) values ('ee-avatars', '{a5}/one.jpg')$q$, 'ERROR'),
    ('inact', $q$INS insert into storage.objects (bucket_id, name) values ('ee-avatars', '{a4}/one.jpg')$q$, 'ERROR'),
    ('anon', $q$INS insert into storage.objects (bucket_id, name) values ('ee-avatars', '{a2}/anon.jpg')$q$, 'ERROR'),
    ('ops', $q$CNT select 1 from storage.objects where bucket_id = 'ee-avatars'$q$, 'VAL:1'),
    ('cust', $q$CNT select 1 from storage.objects where bucket_id = 'ee-avatars'$q$, 'VAL:0'),
    ('anon', $q$CNT select 1 from storage.objects where bucket_id = 'ee-avatars'$q$, 'VAL:0'),
    ('ops', $q$UPD update storage.objects set name = '{a3}/stolen.jpg' where bucket_id = 'ee-avatars' and name = '{a2}/one.jpg'$q$, 'VAL:0'),
    ('owner', $q$select (public = false)::text || '/' || file_size_limit::text from storage.buckets where id = 'ee-avatars'$q$, 'VAL:true/524288'),
    -- (Deleting a photo file directly is blocked by Supabase for everyone, so
    -- that is only tested through the real Storage API, in the browser test.)
    -- ---- the helper functions are not an open door ----
    ('anon', $q$select public.ee_cairo_today()::text$q$, 'ERROR'),
    ('anon', $q$select count(*)::text from public.ee_missions_taken(array['{d1}']::uuid[])$q$, 'ERROR')
  ) as v(who, sql, exp)
  order by 1
  loop
    rep := rep || pg_temp.t(r.n::int, r.who, r.sql, r.exp) || E'\n';
  end loop;

  reset role;
  total := array_length(string_to_array(btrim(rep, E'\n'), E'\n'), 1);
  fails := (select count(*) from regexp_matches(rep, 'FAIL', 'g'));
  -- Intentional: the error rolls everything above back and carries the report.
  raise exception E'HOME RULES TEST: % checks, % failed\n%', total, fails, rep;
end
$do$;
