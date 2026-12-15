-- Rules test for migration 015 (quotes and costs).
-- Same method as the earlier rules tests: throwaway people and data, acts AS each
-- kind of user, ends with an intentional error so everything is rolled back.
-- The error text is the report: "MONEY RULES TEST: N checks, 0 failed".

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
    q := replace(q, '{bk1}', 'current_setting(''t.bk1'')::uuid');
    q := replace(q, '{bk2}', 'current_setting(''t.bk2'')::uuid');
    q := replace(q, '{it1}', 'current_setting(''t.it1'')::uuid');
    q := replace(q, '{it2}', 'current_setting(''t.it2'')::uuid');
    q := replace(q, '{ld}', 'current_setting(''t.ld'')::uuid');
    q := replace(q, '{c1}', 'current_setting(''t.c1'')::uuid');
    q := replace(q, '{c2}', 'current_setting(''t.c2'')::uuid');
    q := replace(q, '{sp}', 'current_setting(''t.sp'')::uuid');
    uid := case p_who
      when 'admin' then '00000000-0000-4000-8000-0000000000a1'
      when 'res'   then '00000000-0000-4000-8000-0000000000a2'
      when 'ops'   then '00000000-0000-4000-8000-0000000000a3'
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
    ('00000000-0000-4000-8000-0000000000a1', 'm-admin@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a2', 'm-res@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a3', 'm-ops@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a6', 'm-mkt@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a7', 'm-insp@example.invalid'),
    ('00000000-0000-4000-8000-0000000000a8', 'm-photo@example.invalid');
  insert into public.ee_staff (user_id, email, name, role, active) values
    ('00000000-0000-4000-8000-0000000000a1', 'm-admin@example.invalid', 'Ada Admin', 'admin', true),
    ('00000000-0000-4000-8000-0000000000a2', 'm-res@example.invalid', 'Rita Res', 'reservations', true),
    ('00000000-0000-4000-8000-0000000000a3', 'm-ops@example.invalid', 'Omar Ops', 'operations', true),
    ('00000000-0000-4000-8000-0000000000a6', 'm-mkt@example.invalid', 'Mona Mkt', 'marketing', true),
    ('00000000-0000-4000-8000-0000000000a7', 'm-insp@example.invalid', 'Ines Insp', 'inspector', true),
    ('00000000-0000-4000-8000-0000000000a8', 'm-photo@example.invalid', 'Pia Photo', 'photo_editor', true);

  -- Setup: Rita makes two bookings (and their inquiries); a supplier and an activity on each.
  rep := rep || pg_temp.t(1, 'res', $q$select (public.ee_intake('{"name":"Money One","email":"money-one@example.invalid","platform":"WhatsApp","pax":2,"booking":{"service_type":"Photoshoot","total_cents":100000,"deposit_cents":20000,"start":"2999-03-01","end":"2999-03-01"}}'::jsonb)) ->> 'booking_ref' is not null$q$, 'VAL:true') || E'\n';
  rep := rep || pg_temp.t(2, 'res', $q$select (public.ee_intake('{"name":"Money Two","email":"money-two@example.invalid","platform":"WhatsApp","pax":2,"booking":{"service_type":"Photoshoot","total_cents":50000,"deposit_cents":10000,"start":"2999-04-01","end":"2999-04-01"}}'::jsonb)) ->> 'booking_ref' is not null$q$, 'VAL:true') || E'\n';
  reset role;
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('t.bk1', (select b.id::text from public.ee_bookings b join public.ee_clients c on c.id = b.client_id where c.name = 'Money One'), true);
  perform set_config('t.bk2', (select b.id::text from public.ee_bookings b join public.ee_clients c on c.id = b.client_id where c.name = 'Money Two'), true);
  perform set_config('t.ld', (select id::text from public.ee_leads where name = 'Money One' order by created_at limit 1), true);
  insert into public.ee_suppliers (name, kind) values ('Money Guide', 'guide');
  perform set_config('t.sp', (select id::text from public.ee_suppliers where name = 'Money Guide'), true);
  insert into public.ee_day_items (day_id, title) select id, 'Money activity one' from public.ee_booking_days where booking_id = current_setting('t.bk1')::uuid;
  insert into public.ee_day_items (day_id, title) select id, 'Money activity two' from public.ee_booking_days where booking_id = current_setting('t.bk2')::uuid;
  perform set_config('t.it1', (select id::text from public.ee_day_items where title = 'Money activity one'), true);
  perform set_config('t.it2', (select id::text from public.ee_day_items where title = 'Money activity two'), true);

  -- Quotes: Admin and Reservations add, Reservations/Admin/Inspector read, versions only go up, nothing is edited or removed.
  rep := rep || pg_temp.t(10, 'res', $q$with i as (insert into public.ee_quotes (lead_id, amount_cents, note) values ({ld}, 120000, 'first offer') returning version) select version::text from i$q$, 'VAL:1') || E'\n';
  rep := rep || pg_temp.t(11, 'admin', $q$with i as (insert into public.ee_quotes (lead_id, amount_cents) values ({ld}, 150000) returning version) select version::text from i$q$, 'VAL:2') || E'\n';
  rep := rep || pg_temp.t(12, 'res', $q$with i as (insert into public.ee_quotes (lead_id, version, amount_cents, created_by, created_by_name, created_at) values ({ld}, 99, 130000, '00000000-0000-4000-8000-0000000000a1', 'Ada Admin', '2000-01-01') returning version::text || '|' || created_by_name || '|' || (created_at > '2020-01-01')::text || '|' || (created_by = '00000000-0000-4000-8000-0000000000a2')::text as s) select s from i$q$, 'VAL:3|Rita Res|true|true') || E'\n';
  rep := rep || pg_temp.t(13, 'ops', $q$insert into public.ee_quotes (lead_id, amount_cents) values ({ld}, 1000) returning 'ok'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(14, 'mkt', $q$insert into public.ee_quotes (lead_id, amount_cents) values ({ld}, 1000) returning 'ok'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(15, 'insp', $q$insert into public.ee_quotes (lead_id, amount_cents) values ({ld}, 1000) returning 'ok'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(16, 'photo', $q$insert into public.ee_quotes (lead_id, amount_cents) values ({ld}, 1000) returning 'ok'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(17, 'anon', $q$select count(*)::text from public.ee_quotes$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(18, 'res', $q$insert into public.ee_quotes (lead_id, amount_cents) values ({ld}, 0) returning 'ok'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(19, 'res', $q$insert into public.ee_quotes (lead_id, amount_cents) values ({ld}, -5) returning 'ok'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(20, 'res', $q$with u as (update public.ee_quotes set amount_cents = 1 returning 1) select count(*)::text from u$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(21, 'admin', $q$with d as (delete from public.ee_quotes returning 1) select count(*)::text from d$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(22, 'res', $q$select count(*)::text from public.ee_quotes$q$, 'VAL:3') || E'\n';
  rep := rep || pg_temp.t(23, 'insp', $q$select count(*)::text from public.ee_quotes$q$, 'VAL:3') || E'\n';
  rep := rep || pg_temp.t(24, 'admin', $q$select count(*)::text from public.ee_quotes$q$, 'VAL:3') || E'\n';
  rep := rep || pg_temp.t(25, 'ops', $q$select count(*)::text from public.ee_quotes$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(26, 'mkt', $q$select count(*)::text from public.ee_quotes$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(27, 'photo', $q$select count(*)::text from public.ee_quotes$q$, 'VAL:0') || E'\n';

  -- Costs: who may add which kind.
  rep := rep || pg_temp.t(30, 'res', $q$insert into public.ee_costs (booking_id, kind, label, amount_cents) values ({bk1}, 'estimate', 'Guide fee', 40000) returning 'ok'$q$, 'VAL:ok') || E'\n';
  perform set_config('t.c1', (select id::text from public.ee_costs where label = 'Guide fee'), true);
  rep := rep || pg_temp.t(31, 'res', $q$insert into public.ee_costs (booking_id, kind, label, amount_cents) values ({bk1}, 'actual', 'Sneaky actual', 100) returning 'ok'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(32, 'ops', $q$insert into public.ee_costs (booking_id, kind, label, amount_cents, supplier_id, day_item_id) values ({bk1}, 'actual', 'Guide paid', 35000, {sp}, {it1}) returning 'ok'$q$, 'VAL:ok') || E'\n';
  perform set_config('t.c2', (select id::text from public.ee_costs where label = 'Guide paid'), true);
  rep := rep || pg_temp.t(33, 'ops', $q$insert into public.ee_costs (booking_id, kind, label, amount_cents) values ({bk1}, 'estimate', 'Sneaky estimate', 100) returning 'ok'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(34, 'admin', $q$insert into public.ee_costs (booking_id, kind, label, amount_cents) values ({bk1}, 'estimate', 'Entry tickets', 5000) returning 'ok'$q$, 'VAL:ok') || E'\n';
  rep := rep || pg_temp.t(35, 'admin', $q$insert into public.ee_costs (booking_id, kind, label, amount_cents) values ({bk1}, 'actual', 'Tickets paid', 4800) returning 'ok'$q$, 'VAL:ok') || E'\n';
  rep := rep || pg_temp.t(36, 'mkt', $q$insert into public.ee_costs (booking_id, kind, label, amount_cents) values ({bk1}, 'estimate', 'No', 1) returning 'ok'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(37, 'photo', $q$insert into public.ee_costs (booking_id, kind, label, amount_cents) values ({bk1}, 'actual', 'No', 1) returning 'ok'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(38, 'insp', $q$insert into public.ee_costs (booking_id, kind, label, amount_cents) values ({bk1}, 'estimate', 'No', 1) returning 'ok'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(39, 'anon', $q$select count(*)::text from public.ee_costs$q$, 'ERROR') || E'\n';

  -- Data rules.
  rep := rep || pg_temp.t(40, 'admin', $q$insert into public.ee_costs (booking_id, kind, label, amount_cents) values ({bk1}, 'estimate', 'Negative', -1) returning 'ok'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(41, 'admin', $q$insert into public.ee_costs (booking_id, kind, label, amount_cents) values ({bk1}, 'estimate', '   ', 10) returning 'ok'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(42, 'admin', $q$insert into public.ee_costs (booking_id, kind, label, amount_cents) values ({bk1}, 'guess', 'x', 10) returning 'ok'$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(43, 'admin', $q$insert into public.ee_costs (booking_id, kind, label, amount_cents, day_item_id) values ({bk1}, 'estimate', 'Wrong booking activity', 10, {it2}) returning 'ok'$q$, 'ERROR:different booking') || E'\n';
  rep := rep || pg_temp.t(44, 'res', $q$with i as (insert into public.ee_costs (booking_id, kind, label, amount_cents, created_by, created_by_name, created_at, status, void_reason, voided_at) values ({bk1}, 'estimate', 'Spoof', 10, '00000000-0000-4000-8000-0000000000a1', 'Ada Admin', '2000-01-01', 'void', 'x', now()) returning created_by_name || '|' || status || '|' || coalesce(void_reason, 'none') || '|' || (created_at > '2020-01-01')::text as s) select s from i$q$, 'VAL:Rita Res|active|none|true') || E'\n';
  rep := rep || pg_temp.t(45, 'res', $q$with i as (insert into public.ee_costs (booking_id, kind, label, amount_cents) values ({bk1}, 'estimate', 'Zero is allowed', 0) returning amount_cents::text as s) select s from i$q$, 'VAL:0') || E'\n';

  -- Reads: each role sees only its own kind; the Inspector and Admin see all; Marketing and the Photo Editor nothing.
  rep := rep || pg_temp.t(50, 'res', $q$select count(*)::text || '|' || count(*) filter (where kind = 'actual')::text from public.ee_costs$q$, 'VAL:4|0') || E'\n';
  rep := rep || pg_temp.t(51, 'ops', $q$select count(*)::text || '|' || count(*) filter (where kind = 'estimate')::text from public.ee_costs$q$, 'VAL:2|0') || E'\n';
  rep := rep || pg_temp.t(52, 'admin', $q$select count(*)::text from public.ee_costs$q$, 'VAL:6') || E'\n';
  rep := rep || pg_temp.t(53, 'insp', $q$select count(*)::text from public.ee_costs$q$, 'VAL:6') || E'\n';
  rep := rep || pg_temp.t(54, 'mkt', $q$select count(*)::text from public.ee_costs$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(55, 'photo', $q$select count(*)::text from public.ee_costs$q$, 'VAL:0') || E'\n';

  -- A line is never edited or deleted: it is voided, with a reason, by someone allowed to.
  rep := rep || pg_temp.t(60, 'admin', $q$with u as (update public.ee_costs set amount_cents = 1 where id = {c1} returning 1) select count(*)::text from u$q$, 'ERROR:cannot be edited') || E'\n';
  rep := rep || pg_temp.t(61, 'admin', $q$with u as (update public.ee_costs set label = 'Renamed' where id = {c1} returning 1) select count(*)::text from u$q$, 'ERROR:cannot be edited') || E'\n';
  rep := rep || pg_temp.t(62, 'admin', $q$with u as (update public.ee_costs set kind = 'actual' where id = {c1} returning 1) select count(*)::text from u$q$, 'ERROR:cannot be edited') || E'\n';
  rep := rep || pg_temp.t(63, 'admin', $q$with u as (update public.ee_costs set created_by_name = 'Someone Else' where id = {c1} returning 1) select count(*)::text from u$q$, 'ERROR:cannot be edited') || E'\n';
  rep := rep || pg_temp.t(64, 'res', $q$with u as (update public.ee_costs set status = 'void' where id = {c1} returning 1) select count(*)::text from u$q$, 'ERROR:reason') || E'\n';
  rep := rep || pg_temp.t(65, 'ops', $q$with u as (update public.ee_costs set status = 'void', void_reason = 'not mine' where id = {c1} returning 1) select count(*)::text from u$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(66, 'res', $q$with u as (update public.ee_costs set status = 'void', void_reason = 'not mine' where id = {c2} returning 1) select count(*)::text from u$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(67, 'insp', $q$with u as (update public.ee_costs set status = 'void', void_reason = 'x' where id = {c1} returning 1) select count(*)::text from u$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(68, 'mkt', $q$with u as (update public.ee_costs set status = 'void', void_reason = 'x' where id = {c1} returning 1) select count(*)::text from u$q$, 'VAL:0') || E'\n';
  rep := rep || pg_temp.t(69, 'res', $q$with u as (update public.ee_costs set status = 'void', void_reason = 'Guide changed', voided_by = '00000000-0000-4000-8000-0000000000a1', voided_at = '2000-01-01' where id = {c1} returning status || '|' || void_reason || '|' || (voided_by = '00000000-0000-4000-8000-0000000000a2')::text || '|' || (voided_at > '2020-01-01')::text as s) select s from u$q$, 'VAL:void|Guide changed|true|true') || E'\n';
  rep := rep || pg_temp.t(70, 'admin', $q$with u as (update public.ee_costs set status = 'void', void_reason = 'again' where id = {c1} returning 1) select count(*)::text from u$q$, 'ERROR:voided cost line') || E'\n';
  rep := rep || pg_temp.t(71, 'admin', $q$with u as (update public.ee_costs set status = 'active' where id = {c1} returning 1) select count(*)::text from u$q$, 'ERROR:voided cost line') || E'\n';
  rep := rep || pg_temp.t(72, 'admin', $q$with d as (delete from public.ee_costs where id = {c1} returning 1) select count(*)::text from d$q$, 'ERROR') || E'\n';
  rep := rep || pg_temp.t(73, 'ops', $q$with u as (update public.ee_costs set status = 'void', void_reason = 'Paid differently' where id = {c2} returning 1) select count(*)::text from u$q$, 'VAL:1') || E'\n';
  -- the voided lines are still on file for those who may read them
  rep := rep || pg_temp.t(74, 'admin', $q$select count(*)::text || '|' || count(*) filter (where status = 'void')::text from public.ee_costs$q$, 'VAL:6|2') || E'\n';
  rep := rep || pg_temp.t(75, 'ops', $q$select count(*)::text || '|' || count(*) filter (where status = 'void')::text from public.ee_costs$q$, 'VAL:2|1') || E'\n';

  -- Costs never leak through the general history or the booking itself.
  rep := rep || pg_temp.t(80, 'admin', $q$select count(*)::text from public.ee_changes where new_value ilike '%Guide fee%' or old_value ilike '%Guide fee%' or field ilike '%cost%'$q$, 'VAL:0') || E'\n';
  -- a booking's price and deposit are untouched by quotes and costs
  rep := rep || pg_temp.t(81, 'admin', $q$select total_cents::text || '|' || deposit_cents::text from public.ee_bookings where id = {bk1}$q$, 'VAL:100000|20000') || E'\n';

  reset role;
  total := array_length(string_to_array(btrim(rep, E'\n'), E'\n'), 1);
  fails := (select count(*) from regexp_matches(rep, 'FAIL', 'g'));
  raise exception E'MONEY RULES TEST: % checks, % failed\n%', total, fails, rep;
end
$do$;
