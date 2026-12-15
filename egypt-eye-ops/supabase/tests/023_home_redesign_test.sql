-- Rules test for migration 023 (Home redesign: announcements, meetings, achievements, private notes, suggestions).
-- Same method as the earlier rules tests: throwaway people and data, acts AS each
-- kind of user, ends with an intentional error so everything is rolled back.
-- The error text is the report: "HOME REDESIGN RULES TEST: N checks, 0 failed".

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
    q := replace(q, '{s1}', 'current_setting(''t023.s1'')::uuid');
    q := replace(q, '{s2}', 'current_setting(''t023.s2'')::uuid');
    q := replace(q, '{s3}', 'current_setting(''t023.s3'')::uuid');
    q := replace(q, '{s4}', 'current_setting(''t023.s4'')::uuid');
    q := replace(q, '{ev}', 'current_setting(''t023.ev'')::uuid');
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
  insert into public.ee_staff (user_id, email, name, role, active) values
    ('00000000-0000-4000-8000-0000000000b1', 't-admin@example.invalid', 'T023 Admin', 'admin', true),
    ('00000000-0000-4000-8000-0000000000b2', 't-res@example.invalid', 'T023 Res', 'reservations', true),
    ('00000000-0000-4000-8000-0000000000b3', 't-ops@example.invalid', 'T023 Ops', 'operations', true),
    ('00000000-0000-4000-8000-0000000000b4', 't-mkt@example.invalid', 'T023 Mkt', 'marketing', true),
    ('00000000-0000-4000-8000-0000000000b5', 't-photo@example.invalid', 'T023 Photo', 'photo_editor', true),
    ('00000000-0000-4000-8000-0000000000b6', 't-insp@example.invalid', 'T023 Insp', 'inspector', true),
    ('00000000-0000-4000-8000-0000000000b8', 't-old@example.invalid', 'T023 Old', 'reservations', false);

  insert into public.ee_announcements (title, body, audience, department, published, archived, pinned, category) values
    ('T023 pub', 'b', 'everyone', null, true, false, true, 'News'),
    ('T023 draft', 'b', 'everyone', null, false, false, false, null),
    ('T023 archived', 'b', 'everyone', null, true, true, false, null),
    ('T023 dept res', 'b', 'department', 'reservations', true, false, false, null);
  insert into public.ee_events (title, starts_on, kind, starts_time, place, agenda) values
    ('T023 meeting', (now() at time zone 'Africa/Cairo')::date + 5, 'meeting', '10:00', 'HQ', 'agenda');
  perform set_config('t023.ev', (select id::text from public.ee_events where title = 'T023 meeting'), true);

  insert into public.ee_achievements (user_id, title, source, archived) values
    ('00000000-0000-4000-8000-0000000000b2', 'T023 ach res', 'Management', false),
    ('00000000-0000-4000-8000-0000000000b2', 'T023 ach res old', 'Management', true),
    ('00000000-0000-4000-8000-0000000000b3', 'T023 ach ops', 'Management', false);

  insert into public.ee_notes (user_id, body) values
    ('00000000-0000-4000-8000-0000000000b2', 'T023 note res'),
    ('00000000-0000-4000-8000-0000000000b3', 'T023 note ops'),
    ('00000000-0000-4000-8000-0000000000b1', 'T023 note admin');
  insert into public.ee_notes (user_id, body)
    select '00000000-0000-4000-8000-0000000000b4', 'T023 filler ' || g from generate_series(1, 100) g;

  insert into public.ee_suggestions (user_id, title, body, status) values
    ('00000000-0000-4000-8000-0000000000b2', 'T023 sug one', 'body', 'submitted'),
    ('00000000-0000-4000-8000-0000000000b2', 'T023 sug clar', 'body', 'needs_clarification'),
    ('00000000-0000-4000-8000-0000000000b3', 'T023 sug ops', 'body', 'submitted'),
    ('00000000-0000-4000-8000-0000000000b2', 'T023 sug four', 'body', 'approved');
  perform set_config('t023.s1', (select id::text from public.ee_suggestions where title = 'T023 sug one'), true);
  perform set_config('t023.s2', (select id::text from public.ee_suggestions where title = 'T023 sug clar'), true);
  perform set_config('t023.s3', (select id::text from public.ee_suggestions where title = 'T023 sug ops'), true);
  perform set_config('t023.s4', (select id::text from public.ee_suggestions where title = 'T023 sug four'), true);
  insert into public.ee_suggestion_comments (suggestion_id, author, from_management, internal, body) values
    (current_setting('t023.s1')::uuid, '00000000-0000-4000-8000-0000000000b1', true, false, 'T023 public comment'),
    (current_setting('t023.s1')::uuid, '00000000-0000-4000-8000-0000000000b1', true, true, 'T023 INTERNAL comment');
  insert into public.ee_suggestions (user_id, title, body)
    select '00000000-0000-4000-8000-0000000000b5', 'T023 photo filler ' || g, 'b' from generate_series(1, 10) g;

  -- ANNOUNCEMENTS: a draft or archived one is never an employee's to see
  rep := rep || pg_temp.t(1, 'res', $q$select count(*)::text from public.ee_announcements where title = 'T023 pub'$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(2, 'res', $q$select count(*)::text from public.ee_announcements where title = 'T023 draft'$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(3, 'res', $q$select count(*)::text from public.ee_announcements where title = 'T023 archived'$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(4, 'ops', $q$select count(*)::text from public.ee_announcements where title = 'T023 draft'$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(5, 'insp', $q$select count(*)::text from public.ee_announcements where title = 'T023 draft'$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(6, 'res', $q$select count(*)::text from public.ee_announcements where title = 'T023 dept res'$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(7, 'ops', $q$select count(*)::text from public.ee_announcements where title = 'T023 dept res'$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(8, 'admin', $q$select count(*)::text from public.ee_announcements where title in ('T023 draft', 'T023 archived', 'T023 pub')$q$, 'VAL:3') || E'\n';
  rep := rep || pg_temp.t(9, 'res', $q$insert into public.ee_announcements (title, body, audience) values ('T023 sneaky', 'b', 'everyone') returning 'x'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(10, 'res', $q$with u as (update public.ee_announcements set published = true where title = 'T023 draft' returning 1) select count(*)::text from u$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(11, 'res', $q$with u as (update public.ee_announcements set pinned = true where title = 'T023 pub' returning 1) select count(*)::text from u$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(12, 'admin', $q$with u as (update public.ee_announcements set published = true where title = 'T023 draft' returning 1) select count(*)::text from u$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(13, 'res', $q$select count(*)::text from public.ee_announcements where title = 'T023 draft'$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(14, 'admin', $q$insert into public.ee_announcements (title, body, audience, category) values ('T023 long cat', 'b', 'everyone', repeat('x', 41)) returning 'x'$q$, 'ERROR:category') || E'\n';

  -- MEETINGS (events of kind meeting): everyone reads, only Admin writes
  rep := rep || pg_temp.t(20, 'mkt', $q$select place || ' ' || to_char(starts_time, 'HH24:MI') from public.ee_events where id = {ev}$q$, 'VAL:HQ 10:00') || E'\n';
  rep := rep || pg_temp.t(21, 'res', $q$insert into public.ee_events (title, starts_on, kind) values ('T023 sneaky meeting', {today} + 1, 'meeting') returning 'x'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(22, 'res', $q$with u as (update public.ee_events set starts_on = {today} + 9 where id = {ev} returning 1) select count(*)::text from u$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(23, 'res', $q$with u as (update public.ee_events set cancelled_at = now() where id = {ev} returning 1) select count(*)::text from u$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(24, 'admin', $q$with u as (update public.ee_events set starts_on = {today} + 6, starts_time = '11:30', link = 'https://meet.example/x' where id = {ev} returning 1) select count(*)::text from u$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(25, 'admin', $q$with u as (update public.ee_events set link = 'javascript:alert(1)' where id = {ev} returning 1) select count(*)::text from u$q$, 'ERROR:ee_events_meeting_fields') || E'\n';
  rep := rep || pg_temp.t(26, 'admin', $q$with u as (update public.ee_events set kind = 'party' where id = {ev} returning 1) select count(*)::text from u$q$, 'ERROR:ee_events_kind_ok') || E'\n';
  rep := rep || pg_temp.t(27, 'admin', $q$with u as (update public.ee_events set cancelled_at = now() where id = {ev} returning 1) select count(*)::text from u$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(28, 'res', $q$select (cancelled_at is not null)::text from public.ee_events where id = {ev}$q$, 'VAL:true') || E'\n';

  -- ACHIEVEMENTS: your own, never anyone else's; only Admin writes
  rep := rep || pg_temp.t(30, 'res', $q$select count(*)::text from public.ee_achievements where title = 'T023 ach res'$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(31, 'res', $q$select count(*)::text from public.ee_achievements where title = 'T023 ach ops'$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(32, 'res', $q$select count(*)::text from public.ee_achievements where title = 'T023 ach res old'$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(33, 'admin', $q$select count(*)::text from public.ee_achievements where title like 'T023 ach%'$q$, 'VAL:3') || E'\n';
  rep := rep || pg_temp.t(34, 'mkt', $q$select count(*)::text from public.ee_achievements where title like 'T023 ach%'$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(35, 'res', $q$insert into public.ee_achievements (user_id, title) values ('{res}', 'T023 self award') returning 'x'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(36, 'res', $q$with u as (update public.ee_achievements set title = 'T023 edited' where title = 'T023 ach res' returning 1) select count(*)::text from u$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(37, 'res', $q$delete from public.ee_achievements where title = 'T023 ach res' returning 'x'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(38, 'admin', $q$delete from public.ee_achievements where title = 'T023 ach res' returning 'x'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(39, 'admin', $q$insert into public.ee_achievements (user_id, title, description, source) values ('{ops}', 'T023 new award', 'd', 'Management') returning 'x'$q$, 'VAL:x') || E'\n';
  rep := rep || pg_temp.t(40, 'ops', $q$select count(*)::text from public.ee_achievements where title = 'T023 new award'$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(41, 'anon', $q$select count(*)::text from public.ee_achievements$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(42, 'old', $q$select count(*)::text from public.ee_achievements$q$, 'VAL:0') || E'\n';

  -- PRIVATE NOTES: only the author. Admin has no way in.
  rep := rep || pg_temp.t(50, 'res', $q$select count(*)::text from public.ee_notes where body = 'T023 note res'$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(51, 'res', $q$select count(*)::text from public.ee_notes where body in ('T023 note ops', 'T023 note admin')$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(52, 'admin', $q$select count(*)::text from public.ee_notes where body = 'T023 note res'$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(53, 'admin', $q$select count(*)::text from public.ee_notes where body = 'T023 note ops'$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(54, 'admin', $q$select count(*)::text from public.ee_notes$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(55, 'admin', $q$with u as (update public.ee_notes set body = 'T023 admin was here' where body = 'T023 note res' returning 1) select count(*)::text from u$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(56, 'admin', $q$with d as (delete from public.ee_notes where body = 'T023 note ops' returning 1) select count(*)::text from d$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(57, 'admin', $q$insert into public.ee_notes (user_id, body) values ('{res}', 'T023 planted') returning 'x'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(58, 'res', $q$insert into public.ee_notes (user_id, body) values ('{ops}', 'T023 planted') returning 'x'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(59, 'res', $q$insert into public.ee_notes (body) values ('T023 my new note') returning 'x'$q$, 'VAL:x') || E'\n';
  rep := rep || pg_temp.t(60, 'res', $q$with u as (update public.ee_notes set body = 'T023 note res edited' where body = 'T023 note res' returning 1) select count(*)::text from u$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(61, 'res', $q$with u as (update public.ee_notes set body = 'T023 stolen' where body = 'T023 note ops' returning 1) select count(*)::text from u$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(62, 'res', $q$with u as (update public.ee_notes set user_id = '{ops}' where body = 'T023 my new note' returning 1) select count(*)::text from u$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(63, 'res', $q$with d as (delete from public.ee_notes where body = 'T023 note ops' returning 1) select count(*)::text from d$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(64, 'res', $q$with d as (delete from public.ee_notes where body = 'T023 my new note' returning 1) select count(*)::text from d$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(65, 'ops', $q$select count(*)::text from public.ee_notes where body like 'T023 note res%'$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(66, 'mkt', $q$insert into public.ee_notes (body) values ('T023 one too many') returning 'x'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(67, 'old', $q$insert into public.ee_notes (body) values ('T023 inactive') returning 'x'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(68, 'old', $q$select count(*)::text from public.ee_notes$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(69, 'anon', $q$select count(*)::text from public.ee_notes$q$, 'ERROR') || E'\n';

  -- SUGGESTIONS: who sees what
  rep := rep || pg_temp.t(70, 'res', $q$select count(*)::text from public.ee_suggestions where id = {s1}$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(71, 'ops', $q$select count(*)::text from public.ee_suggestions where id = {s1}$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(72, 'admin', $q$select count(*)::text from public.ee_suggestions where id = {s1}$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(73, 'mkt', $q$select count(*)::text from public.ee_suggestions where title like 'T023 sug%'$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(74, 'insp', $q$select count(*)::text from public.ee_suggestions where title like 'T023 sug%'$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(75, 'res', $q$select count(*)::text from public.ee_suggestion_comments where suggestion_id = {s1} and not internal$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(76, 'res', $q$select count(*)::text from public.ee_suggestion_comments where suggestion_id = {s1} and internal$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(77, 'res', $q$select count(*)::text from public.ee_suggestion_comments where body like '%INTERNAL%'$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(78, 'admin', $q$select count(*)::text from public.ee_suggestion_comments where suggestion_id = {s1} and internal$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(79, 'ops', $q$select count(*)::text from public.ee_suggestion_comments where suggestion_id = {s1}$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(80, 'res', $q$insert into public.ee_suggestions (user_id, title, body) values ('{res}', 'T023 direct', 'b') returning 'x'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(81, 'res', $q$with u as (update public.ee_suggestions set status = 'approved' where id = {s1} returning 1) select count(*)::text from u$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(82, 'admin', $q$with u as (update public.ee_suggestions set status = 'approved' where id = {s1} returning 1) select count(*)::text from u$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(83, 'res', $q$insert into public.ee_suggestion_comments (suggestion_id, from_management, body) values ({s1}, true, 'T023 forged') returning 'x'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(84, 'res', $q$delete from public.ee_suggestions where id = {s1} returning 'x'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(85, 'anon', $q$select count(*)::text from public.ee_suggestions$q$, 'ERROR') || E'\n';

  -- SUGGESTIONS: submitting and replying
  rep := rep || pg_temp.t(90, 'res', $q$select public.ee_suggestion_submit('T023 idea', 'a good idea')::text$q$, 'MATCH:^[0-9a-f-]{36}$') || E'\n';
  rep := rep || pg_temp.t(91, 'res', $q$select (status || '/' || (user_id = '{res}')::text) from public.ee_suggestions where title = 'T023 idea'$q$, 'VAL:submitted/true') || E'\n';
  rep := rep || pg_temp.t(92, 'res', $q$select public.ee_suggestion_submit('   ', 'x')::text$q$, 'ERROR:short title') || E'\n';
  rep := rep || pg_temp.t(93, 'res', $q$select public.ee_suggestion_submit('T023 t', '')::text$q$, 'ERROR:Write your suggestion') || E'\n';
  rep := rep || pg_temp.t(94, 'photo', $q$select public.ee_suggestion_submit('T023 eleventh', 'b')::text$q$, 'ERROR:10 suggestions') || E'\n';
  rep := rep || pg_temp.t(95, 'old', $q$select public.ee_suggestion_submit('T023 inactive', 'b')::text$q$, 'ERROR:staff account') || E'\n';
  rep := rep || pg_temp.t(96, 'cust', $q$select public.ee_suggestion_submit('T023 customer', 'b')::text$q$, 'ERROR:staff account') || E'\n';
  rep := rep || pg_temp.t(97, 'anon', $q$select public.ee_suggestion_submit('T023 anon', 'b')::text$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(98, 'res', $q$select 'ok' from (select public.ee_suggestion_reply({s2}, 'T023 my answer')) x$q$, 'VAL:ok') || E'\n';
  rep := rep || pg_temp.t(99, 'res', $q$select status from public.ee_suggestions where id = {s2}$q$, 'VAL:under_review') || E'\n';
  rep := rep || pg_temp.t(100, 'ops', $q$select 'ok' from (select public.ee_suggestion_reply({s1}, 'T023 not mine')) x$q$, 'ERROR:not found') || E'\n';
  rep := rep || pg_temp.t(101, 'admin', $q$select 'ok' from (select public.ee_suggestion_reply({s1}, 'T023 admin as employee')) x$q$, 'ERROR:not found') || E'\n';
  rep := rep || pg_temp.t(102, 'res', $q$select 'ok' from (select public.ee_suggestion_reply({s4}, 'T023 late')) x$q$, 'ERROR:closed') || E'\n';

  -- SUGGESTIONS: review (management only, with the rules for each status)
  rep := rep || pg_temp.t(110, 'res', $q$select 'ok' from (select public.ee_suggestion_review({s1}, 'approved', 'x', null)) x$q$, 'ERROR:Only management') || E'\n';
  rep := rep || pg_temp.t(111, 'ops', $q$select 'ok' from (select public.ee_suggestion_review({s1}, 'approved', 'x', null)) x$q$, 'ERROR:Only management') || E'\n';
  rep := rep || pg_temp.t(112, 'admin', $q$select 'ok' from (select public.ee_suggestion_review({s1}, 'needs_clarification', null, null)) x$q$, 'ERROR:question') || E'\n';
  rep := rep || pg_temp.t(113, 'admin', $q$select 'ok' from (select public.ee_suggestion_review({s1}, 'rejected', '  ', null)) x$q$, 'ERROR:why') || E'\n';
  rep := rep || pg_temp.t(114, 'admin', $q$select 'ok' from (select public.ee_suggestion_review({s1}, 'published', 'x', null)) x$q$, 'ERROR:valid status') || E'\n';
  rep := rep || pg_temp.t(115, 'admin', $q$select 'ok' from (select public.ee_suggestion_review({s1}, 'under_review', 'T023 we are looking', 'T023 INTERNAL two')) x$q$, 'VAL:ok') || E'\n';
  rep := rep || pg_temp.t(116, 'res', $q$select response from public.ee_suggestions where id = {s1}$q$, 'VAL:T023 we are looking') || E'\n';
  rep := rep || pg_temp.t(117, 'res', $q$select count(*)::text from public.ee_suggestion_comments where body = 'T023 we are looking'$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(118, 'res', $q$select count(*)::text from public.ee_suggestion_comments where body like '%INTERNAL%'$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(119, 'admin', $q$select count(*)::text from public.ee_suggestion_comments where body like 'T023 INTERNAL%'$q$, 'VAL:2') || E'\n';

  -- SUGGESTIONS: publishing is separate, deliberate, and Admin's alone
  rep := rep || pg_temp.t(120, 'admin', $q$select 'ok' from (select public.ee_suggestion_publish({s1}, false, null)) x$q$, 'ERROR:approved') || E'\n';
  rep := rep || pg_temp.t(121, 'admin', $q$select 'ok' from (select public.ee_suggestion_review({s1}, 'approved', 'T023 great idea', null)) x$q$, 'VAL:ok') || E'\n';
  rep := rep || pg_temp.t(122, 'res', $q$select 'ok' from (select public.ee_suggestion_publish({s1}, true, null)) x$q$, 'ERROR:Only management') || E'\n';
  rep := rep || pg_temp.t(123, 'ops', $q$select count(*)::text from public.ee_published_suggestions() where title like 'T023%'$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(124, 'admin', $q$select 'ok' from (select public.ee_suggestion_publish({s1}, false, null)) x$q$, 'VAL:ok') || E'\n';
  rep := rep || pg_temp.t(125, 'ops', $q$select coalesce(author_name, 'NO NAME') || '/' || response from public.ee_published_suggestions() where id = {s1}$q$, 'VAL:NO NAME/T023 great idea') || E'\n';
  rep := rep || pg_temp.t(126, 'ops', $q$select count(*)::text from public.ee_suggestions where id = {s1}$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(127, 'admin', $q$select 'ok' from (select public.ee_suggestion_publish({s4}, true, 'T023 thanks')) x$q$, 'VAL:ok') || E'\n';
  rep := rep || pg_temp.t(128, 'mkt', $q$select author_name from public.ee_published_suggestions() where id = {s4}$q$, 'VAL:T023 Res') || E'\n';
  rep := rep || pg_temp.t(129, 'mkt', $q$select count(*)::text from public.ee_published_suggestions() where title = 'T023 sug ops'$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(130, 'admin', $q$select (to_jsonb(p)::text ~* 'INTERNAL|user_id|bonus')::text from public.ee_published_suggestions() p where id = {s1}$q$, 'VAL:false') || E'\n';
  rep := rep || pg_temp.t(131, 'anon', $q$select count(*)::text from public.ee_published_suggestions()$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(132, 'admin', $q$select 'ok' from (select public.ee_suggestion_review({s1}, 'rejected', 'changed my mind', null)) x$q$, 'ERROR:published') || E'\n';
  rep := rep || pg_temp.t(133, 'res', $q$select 'ok' from (select public.ee_suggestion_unpublish({s1})) x$q$, 'ERROR:Only management') || E'\n';
  rep := rep || pg_temp.t(134, 'admin', $q$select 'ok' from (select public.ee_suggestion_unpublish({s1})) x$q$, 'VAL:ok') || E'\n';
  rep := rep || pg_temp.t(135, 'admin', $q$select 'ok' from (select public.ee_suggestion_unpublish({s1})) x$q$, 'ERROR:not published') || E'\n';
  rep := rep || pg_temp.t(136, 'ops', $q$select count(*)::text from public.ee_published_suggestions() where id = {s1}$q$, 'VAL:0') || E'\n';

  -- SUGGESTIONS: bonus (Admin approves by assigning it, then records payment)
  rep := rep || pg_temp.t(140, 'res', $q$select 'ok' from (select public.ee_suggestion_bonus({s1}, 500, 'x')) x$q$, 'ERROR:Only management') || E'\n';
  rep := rep || pg_temp.t(141, 'admin', $q$select 'ok' from (select public.ee_suggestion_bonus({s3}, 500, null)) x$q$, 'ERROR:Approve the suggestion') || E'\n';
  rep := rep || pg_temp.t(142, 'admin', $q$select 'ok' from (select public.ee_suggestion_bonus({s1}, -5, null)) x$q$, 'ERROR:not valid') || E'\n';
  rep := rep || pg_temp.t(143, 'admin', $q$select 'ok' from (select public.ee_suggestion_bonus_paid({s1}, true)) x$q$, 'ERROR:no approved bonus') || E'\n';
  rep := rep || pg_temp.t(144, 'admin', $q$select 'ok' from (select public.ee_suggestion_bonus({s1}, 500, 'Employee of the month')) x$q$, 'VAL:ok') || E'\n';
  rep := rep || pg_temp.t(145, 'res', $q$select (bonus_egp::text || '/' || (bonus_approved_at is not null)::text || '/' || (bonus_paid_at is not null)::text || '/' || recognition) from public.ee_suggestions where id = {s1}$q$, 'VAL:500/true/false/Employee of the month') || E'\n';
  rep := rep || pg_temp.t(146, 'res', $q$select 'ok' from (select public.ee_suggestion_bonus_paid({s1}, true)) x$q$, 'ERROR:Only management') || E'\n';
  rep := rep || pg_temp.t(147, 'admin', $q$select 'ok' from (select public.ee_suggestion_bonus_paid({s1}, true)) x$q$, 'VAL:ok') || E'\n';
  rep := rep || pg_temp.t(148, 'res', $q$select (bonus_paid_at is not null)::text from public.ee_suggestions where id = {s1}$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(149, 'admin', $q$select 'ok' from (select public.ee_suggestion_bonus({s1}, 900, null)) x$q$, 'ERROR:already been paid') || E'\n';
  rep := rep || pg_temp.t(150, 'ops', $q$select count(*)::text from public.ee_suggestions where bonus_egp is not null$q$, 'VAL:0') || E'\n';

  -- the new functions are hardened and closed to the public
  rep := rep || pg_temp.t(160, 'admin', $q$select count(*)::text from pg_proc where proname in ('ee_suggestion_submit','ee_suggestion_reply','ee_suggestion_review','ee_suggestion_publish','ee_suggestion_unpublish','ee_suggestion_bonus','ee_suggestion_bonus_paid','ee_published_suggestions') and prosecdef and proconfig @> array['search_path=public, pg_temp']$q$, 'VAL:8') || E'\n';
  rep := rep || pg_temp.t(161, 'admin', $q$select has_function_privilege('anon', 'public.ee_published_suggestions()', 'execute')::text || has_function_privilege('anon', 'public.ee_suggestion_review(uuid,text,text,text)', 'execute')::text$q$, 'VAL:falsefalse') || E'\n';
  rep := rep || pg_temp.t(162, 'admin', $q$select count(*)::text from pg_policies where tablename = 'ee_notes' and (qual ~* 'admin' or with_check ~* 'admin')$q$, 'VAL:0') || E'\n';

  reset role;
  total := array_length(string_to_array(btrim(rep, E'\n'), E'\n'), 1);
  fails := (select count(*) from regexp_matches(rep, 'FAIL', 'g'));
  raise exception E'HOME REDESIGN RULES TEST: % checks, % failed\n%', total, fails, rep;
end
$do$;
