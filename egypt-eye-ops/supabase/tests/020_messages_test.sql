-- Rules test for migration 020 (internal messages).
-- Same method as the earlier rules tests: throwaway people and data, acts AS each
-- kind of user, ends with an intentional error so everything is rolled back.
-- The error text is the report: "MESSAGES RULES TEST: N checks, 0 failed".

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
    q := replace(q, '{bk}', 'current_setting(''t020.bk'')::uuid');
    q := replace(q, '{ld}', 'current_setting(''t020.ld'')::uuid');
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
  insert into public.ee_staff (user_id, email, role, active) values
    ('00000000-0000-4000-8000-0000000000b1', 't-admin@example.invalid', 'admin', true),
    ('00000000-0000-4000-8000-0000000000b2', 't-res@example.invalid', 'reservations', true),
    ('00000000-0000-4000-8000-0000000000b3', 't-ops@example.invalid', 'operations', true),
    ('00000000-0000-4000-8000-0000000000b4', 't-mkt@example.invalid', 'marketing', true),
    ('00000000-0000-4000-8000-0000000000b5', 't-photo@example.invalid', 'photo_editor', true),
    ('00000000-0000-4000-8000-0000000000b6', 't-insp@example.invalid', 'inspector', true),
    ('00000000-0000-4000-8000-0000000000b8', 't-old@example.invalid', 'reservations', false);

  -- One booking and one inquiry to link to (created the normal way, by the people who may).
  rep := rep || pg_temp.t(901, 'admin', $q$insert into public.ee_clients (name, phone) values ('T020 Guest', '+20 100 555 0201') returning 'ok'$q$, 'VAL:ok') || E'\n';
  rep := rep || pg_temp.t(902, 'admin', $q$select public.ee_create_booking((select id from public.ee_clients where name = 'T020 Guest'), 'confirmed', 'Tour', 2, 10000, 5000, {today} + 3, {today} + 4, 'Giza', null, 'T020 A')$q$, 'MATCH:^EE-') || E'\n';
  rep := rep || pg_temp.t(903, 'res', $q$select (public.ee_intake('{"name":"T020 Zara Lead","phone":"+201000020020","platform":"WhatsApp","next_followup_on":"2099-01-01"}'::jsonb) is not null)::text$q$, 'VAL:true') || E'\n';
  perform set_config('t020.bk', (select b.id::text from public.ee_bookings b join public.ee_clients c on c.id = b.client_id where c.name = 'T020 Guest' limit 1), true);
  perform set_config('t020.ld', (select l.id::text from public.ee_leads l where l.name = 'T020 Zara Lead' limit 1), true);

  rep := rep || pg_temp.t(1, 'res', $q$select (public.ee_send_message('{ops}', 'Hello ops')  is not null)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(2, 'ops', $q$select count(*)::text from public.ee_messages where recipient_id = '{ops}'$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(3, 'ops', $q$select (sender_id = '{res}' and read_at is null)::text from public.ee_messages where recipient_id = '{ops}'$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(4, 'ops', $q$select (public.ee_send_message('{res}', 'Reply from ops') is not null)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(5, 'res', $q$select count(*)::text from public.ee_messages where recipient_id = '{res}' and read_at is null$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(6, 'mkt', $q$select count(*)::text from public.ee_messages$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(7, 'admin', $q$select count(*)::text from public.ee_messages$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(8, 'insp', $q$select count(*)::text from public.ee_messages$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(9, 'photo', $q$select count(*)::text from public.ee_messages$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(10, 'cust', $q$select count(*)::text from public.ee_messages$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(11, 'anon', $q$select count(*)::text from public.ee_messages$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(12, 'insp', $q$select (public.ee_send_message('{res}', 'x') is not null)::text$q$, 'ERROR:active team members') || E'\n';
  rep := rep || pg_temp.t(13, 'cust', $q$select (public.ee_send_message('{res}', 'x') is not null)::text$q$, 'ERROR:active team members') || E'\n';
  rep := rep || pg_temp.t(14, 'anon', $q$select (public.ee_send_message('{res}', 'x') is not null)::text$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(15, 'res', $q$select (public.ee_send_message('{res}', 'to myself') is not null)::text$q$, 'ERROR:someone else') || E'\n';
  rep := rep || pg_temp.t(16, 'res', $q$select (public.ee_send_message('{insp}', 'x') is not null)::text$q$, 'ERROR:cannot receive') || E'\n';
  rep := rep || pg_temp.t(17, 'res', $q$select (public.ee_send_message('{cust}', 'x') is not null)::text$q$, 'ERROR:cannot receive') || E'\n';
  rep := rep || pg_temp.t(18, 'res', $q$select (public.ee_send_message('{old}', 'x') is not null)::text$q$, 'ERROR:cannot receive') || E'\n';
  rep := rep || pg_temp.t(19, 'old', $q$select (public.ee_send_message('{res}', 'x') is not null)::text$q$, 'ERROR:active team members') || E'\n';
  rep := rep || pg_temp.t(20, 'res', $q$select (public.ee_send_message('{ops}', '   ') is not null)::text$q$, 'ERROR:Write a message') || E'\n';
  rep := rep || pg_temp.t(21, 'res', $q$select (public.ee_send_message('{ops}', repeat('x', 2001)) is not null)::text$q$, 'ERROR:too long') || E'\n';
  rep := rep || pg_temp.t(22, 'res', $q$select (public.ee_send_message('{ops}', repeat('x', 2000)) is not null)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(23, 'mkt', $q$select (public.ee_send_message('{photo}', 'Marketing to photo') is not null)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(24, 'photo', $q$select (public.ee_send_message('{adm}', 'Photo to admin') is not null)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(25, 'admin', $q$select (public.ee_send_message('{mkt}', 'Admin to marketing') is not null)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(26, 'res', $q$with i as (insert into public.ee_messages (sender_id, recipient_id, body) values ('{res}', '{ops}', 'direct') returning 1) select count(*)::text from i$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(27, 'res', $q$with u as (update public.ee_messages set body = 'edited' returning 1) select count(*)::text from u$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(28, 'res', $q$with d as (delete from public.ee_messages returning 1) select count(*)::text from d$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(29, 'admin', $q$with u as (update public.ee_messages set read_at = now() returning 1) select count(*)::text from u$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(30, 'admin', $q$with d as (delete from public.ee_messages returning 1) select count(*)::text from d$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(31, 'res', $q$select (public.ee_send_message('{ops}', 'Second message to ops', null, null) is not null)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(32, 'ops', $q$select count(*)::text from public.ee_messages where recipient_id = '{ops}' and sender_id <> '{res}'$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(40, 'res', $q$select (public.ee_send_message('{adm}', 'About this booking', 'booking', {bk}) is not null)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(41, 'admin', $q$select count(*)::text from public.ee_messages where link_kind = 'booking' and link_label like 'EE-%' and link_id = {bk}$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(42, 'res', $q$select (public.ee_send_message('{ops}', 'x', 'lead', {ld}) is not null)::text$q$, 'ERROR:Both people must be able to open an inquiry') || E'\n';
  rep := rep || pg_temp.t(43, 'res', $q$select (public.ee_send_message('{mkt}', 'x', 'booking', {bk}) is not null)::text$q$, 'ERROR:Both people must be able to open a booking') || E'\n';
  rep := rep || pg_temp.t(44, 'mkt', $q$select (public.ee_send_message('{res}', 'x', 'booking', {bk}) is not null)::text$q$, 'ERROR:Both people must be able to open a booking') || E'\n';
  rep := rep || pg_temp.t(45, 'res', $q$select (public.ee_send_message('{adm}', 'About this inquiry', 'lead', {ld}) is not null)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(46, 'admin', $q$select count(*)::text from public.ee_messages where link_kind = 'lead' and link_label = 'Inquiry from T020'$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(47, 'res', $q$select (public.ee_send_message('{adm}', 'x', 'booking', '00000000-0000-4000-8000-0000000000ee') is not null)::text$q$, 'ERROR:does not exist') || E'\n';
  rep := rep || pg_temp.t(48, 'res', $q$select (public.ee_send_message('{adm}', 'x', 'booking', null) is not null)::text$q$, 'ERROR:needs both') || E'\n';
  rep := rep || pg_temp.t(49, 'res', $q$select (public.ee_send_message('{adm}', 'x', 'customer', {bk}) is not null)::text$q$, 'ERROR:Only a booking or an inquiry') || E'\n';
  rep := rep || pg_temp.t(50, 'ops', $q$select (public.ee_send_message('{res}', 'Ops about the booking', 'booking', {bk}) is not null)::text$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(51, 'ops', $q$select (public.ee_send_message('{res}', 'x', 'lead', {ld}) is not null)::text$q$, 'ERROR:Both people must be able to open an inquiry') || E'\n';
  rep := rep || pg_temp.t(52, 'res', $q$select link_kind || '|' || (link_label like 'EE-%')::text from public.ee_messages where sender_id = '{ops}' and link_kind is not null$q$, 'VAL:booking|true') || E'\n';
  rep := rep || pg_temp.t(53, 'res', $q$select count(*)::text from public.ee_messages where link_kind is not null$q$, 'VAL:3') || E'\n';
  rep := rep || pg_temp.t(60, 'ops', $q$select public.ee_mark_read('{res}')::text$q$, 'VAL:3') || E'\n';
  rep := rep || pg_temp.t(61, 'ops', $q$select count(*)::text from public.ee_messages where recipient_id = '{ops}' and read_at is null$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(62, 'ops', $q$select public.ee_mark_read('{res}')::text$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(63, 'res', $q$select count(*)::text from public.ee_messages where recipient_id = '{res}' and read_at is null$q$, 'VAL:2') || E'\n';
  rep := rep || pg_temp.t(64, 'mkt', $q$select public.ee_mark_read('{ops}')::text$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(65, 'res', $q$select count(*)::text from public.ee_messages where recipient_id = '{res}' and read_at is null$q$, 'VAL:2') || E'\n';
  rep := rep || pg_temp.t(66, 'insp', $q$select public.ee_mark_read('{res}')::text$q$, 'ERROR:active team members') || E'\n';
  rep := rep || pg_temp.t(67, 'anon', $q$select public.ee_mark_read('{res}')::text$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(68, 'ops', $q$select count(*)::text from public.ee_messages where sender_id = '{res}' and recipient_id = '{ops}' and read_at is not null$q$, 'VAL:3') || E'\n';
  rep := rep || pg_temp.t(69, 'res', $q$select count(*)::text from public.ee_messages where sender_id = '{res}' and recipient_id = '{ops}' and read_at is not null$q$, 'VAL:3') || E'\n';
  rep := rep || pg_temp.t(70, 'res', $q$select count(*)::text from public.ee_message_people() p where p.user_id::text like '00000000-0000-4000-8000-0000000000b%'$q$, 'VAL:4') || E'\n';
  rep := rep || pg_temp.t(71, 'admin', $q$select count(*)::text from public.ee_message_people() p where p.user_id::text like '00000000-0000-4000-8000-0000000000b%'$q$, 'VAL:4') || E'\n';
  rep := rep || pg_temp.t(72, 'insp', $q$select count(*)::text from public.ee_message_people()$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(73, 'cust', $q$select count(*)::text from public.ee_message_people()$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(74, 'anon', $q$select count(*)::text from public.ee_message_people()$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(75, 'res', $q$select count(*)::text from public.ee_message_people() p where p.name = 't-ops'$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(76, 'res', $q$select count(*)::text from public.ee_message_people() where role = 'inspector'$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(77, 'res', $q$select count(*)::text from public.ee_message_people() where name like '%@%'$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(78, 'res', $q$select count(*)::text from public.ee_message_people() p where p.user_id = '{res}'$q$, 'VAL:0') || E'\n';

  reset role;
  total := array_length(string_to_array(btrim(rep, E'\n'), E'\n'), 1);
  fails := (select count(*) from regexp_matches(rep, 'FAIL', 'g'));
  raise exception E'MESSAGES RULES TEST: % checks, % failed\n%', total, fails, rep;
end
$do$;
