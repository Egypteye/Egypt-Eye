-- Rules test for the Central Customer Database (migration 004).
--
-- Same method as 001, 002 and 003: it creates throwaway users and data, acts AS
-- each kind of user (admin, reservations, operations, marketing, a deactivated
-- staff login, a customer login, a stranger), checks what each can and cannot do,
-- and ends with an intentional error so EVERYTHING it created is rolled back. The
-- error message is the report: "CUSTOMER RULES TEST: N checks, 0 failed".
--
-- Run it in the Supabase SQL editor after 001, 002, 003 and 004 are applied. It
-- does not use up any booking reference numbers.
--
-- Each check is: who acts, the statement, and what must happen.
--   VAL:x    the single value returned must be exactly x
--   MATCH:r  the value must match the regular expression r
--   ERROR    it must be refused (ERROR:text = refused with that text)
-- Statement shortcuts: CNT <select> = number of rows, UPD/INS/DEL <statement> =
-- number of rows changed, CALL <function> = run it and count 1.
-- {cN} {bN} {dN} {aN} are the test customers, bookings, follow-up records and
-- people; {x} is an id that does not exist.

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
    while q ~ '\{[cbda][0-9]+\}' loop
      m := regexp_match(q, '\{([cbda])([0-9]+)\}');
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
  -- Throwaway people (created as the database owner).
  insert into auth.users (id, email) values
    ('{a1}', 'cu-admin@example.invalid'), ('{a2}', 'cu-res@example.invalid'), ('{a3}', 'cu-ops@example.invalid'),
    ('{a4}', 'cu-inactive@example.invalid'), ('{a5}', 'cu-customer@example.invalid'), ('{a6}', 'cu-mkt@example.invalid');
  insert into public.ee_staff (user_id, email, role, active) values
    ('{a1}', 'cu-admin@example.invalid', 'admin', true), ('{a2}', 'cu-res@example.invalid', 'reservations', true),
    ('{a3}', 'cu-ops@example.invalid', 'operations', true), ('{a4}', 'cu-inactive@example.invalid', 'reservations', false),
    ('{a6}', 'cu-mkt@example.invalid', 'marketing', true);
  -- Customers. c1 and c4 are the same person entered twice (the same number
  -- written two ways); c3 only shares a NAME with c1, which must never count.
  insert into public.ee_clients (id, name, phone, email, instagram, source, notes) values
    ('{c1}', 'Sarah Alpha', '+66 81 234 5678', 'Sarah@Example.com', '@Sarah.J', 'Instagram', 'Sarah note'),
    ('{c2}', 'Karim Beta', null, null, null, null, null),
    ('{c3}', 'Sarah Alpha', null, null, null, null, null);
  insert into public.ee_clients (id, name, phone, whatsapp, other_socials, nationality, source, notes) values
    ('{c4}', 'Dup Delta', '0081 234 5678', '+20 100 000 1111', 'TikTok: @dup.delta', 'French', 'WhatsApp', 'dup note');
  insert into public.ee_clients (id, name) values
    ('{c5}', 'Stage New'), ('{c6}', 'Stage Inquiring'), ('{c7}', 'Stage Followup'), ('{c8}', 'Stage Booked'),
    ('{c9}', 'Stage Traveling'), ('{c10}', 'Stage Completed'), ('{c11}', 'Stage Returning'),
    ('{c12}', 'Stage Inactive'), ('{c13}', 'Stage Cancelled Only'), ('{c14}', 'Stage Quoted');
  insert into public.ee_clients (id, name, phone, archived) values ('{c15}', 'Archived One', '+1 555 0100 200', true);
  insert into public.ee_clients (id, name, phone) values ('{c16}', 'Merged Away', '+1 777 888 9999');
  update public.ee_clients set archived = true, merged_into = '{c1}' where id = '{c16}';
  -- Bookings in every state; dates are relative to today in Cairo.
  insert into public.ee_bookings (id, ref, client_id, status, service_type, guests, total_cents, cancellation_reason) values
    ('{b1}', 'EE-C-1', '{c8}', 'confirmed', 'Photoshoot', 2, 10000, null),
    ('{b2}', 'EE-C-2', '{c9}', 'confirmed', 'Tour', 2, 20000, null),
    ('{b3}', 'EE-C-3', '{c10}', 'confirmed', 'Tour', 2, 30000, null),
    ('{b4}', 'EE-C-4', '{c11}', 'completed', 'Tour', 2, 40000, null),
    ('{b5}', 'EE-C-5', '{c11}', 'confirmed', 'Photoshoot', 2, 50000, null),
    ('{b6}', 'EE-C-6', '{c13}', 'cancelled', 'Tour', 2, 0, 'test'),
    ('{b7}', 'EE-C-7', '{c14}', 'quoted', 'Tour', 2, 0, null),
    ('{b9}', 'EE-C-9', '{c4}', 'confirmed', 'Tour', 1, 60000, null);
  insert into public.ee_booking_days (booking_id, service_date)
    select b, (now() at time zone 'Africa/Cairo')::date + d from (values
      ('{b1}'::uuid, 10), ('{b2}', -1), ('{b2}', 1), ('{b3}', -10), ('{b4}', -30), ('{b5}', 20), ('{b6}', 5), ('{b9}', 40)) v(b, d);
  -- Follow-up records.
  insert into public.ee_leads (id, name, status, client_id, next_followup_on, closed_reason) values
    ('{d1}', 'Lead Inquiring', 'open', '{c6}', (now() at time zone 'Africa/Cairo')::date + 5, null),
    ('{d2}', 'Lead Due', 'open', '{c7}', (now() at time zone 'Africa/Cairo')::date - 1, null),
    ('{d3}', 'Lead Closed', 'closed', '{c12}', null, 'Went elsewhere'),
    ('{d5}', 'Dup Lead', 'open', '{c4}', (now() at time zone 'Africa/Cairo')::date + 3, null);
  insert into public.ee_leads (id, name, phone, country, platform, instagram) values
    ('{d6}', 'Lead Six', '+33 6 11 22 33 44', 'France', 'TikTok', '@lead.six');
  insert into public.ee_leads (id, name, phone, email, platform, instagram) values
    ('{d7}', 'Lead Seven', '+66 99 999 9999', 'new@x.org', 'Facebook', '@x.new'),
    ('{d8}', 'Lead Eight', null, 'k@x.org', 'Website', '@lead.eight'),
    ('{d9}', 'Lead Nine', null, null, 'Website', null);
  insert into public.ee_customer_notes (customer_id, category, body) values ('{c4}', 'general', 'Dup old note');
$setup$);

  for r in select row_number() over () as n, v.* from (values
    ('res', $q$select public.ee_phone_keys('+20 10 1234 5678 / 010-1234-5678')::text$q$, 'VAL:{p:12345678}'),
    ('res', $q$select public.ee_phone_keys('123')::text$q$, 'VAL:{}'),
    ('res', $q$select public.ee_email_keys('Sarah@Example.com; other@x.org')::text$q$, 'VAL:{e:other@x.org,e:sarah@example.com}'),
    ('res', $q$select public.ee_handle_keys('@Sarah.J \ https://www.instagram.com/mr_bean/?igshid=abc', 'i')::text$q$, 'VAL:{i:mr_bean,i:sarah.j}'),
    ('res', $q$select public.ee_handle_keys('ab', 'i')::text$q$, 'VAL:{}'),
    ('res', $q$select public.ee_handle_keys('TikTok: @Dup.Delta and insta sam_1', 'o')::text$q$, 'VAL:{o:dup.delta,o:sam_1}'),
    ('anon', $q$select public.ee_phone_keys('1234567')::text$q$, 'ERROR'),
    ('res', $q$CNT select 1 from public.ee_find_customer_matches('0081 234 5678', null, null, null, null)$q$, 'VAL:2'),
    ('res', $q$select string_agg(distinct matched[1], ',') from public.ee_find_customer_matches('0081 234 5678', null, null, null, null)$q$, 'VAL:phone'),
    ('res', $q$select name from public.ee_find_customer_matches(null, '+20 100 000 1111', null, null, null)$q$, 'VAL:Dup Delta'),
    ('res', $q$CNT select 1 from public.ee_find_customer_matches(null, null, 'SARAH@example.com', null, null)$q$, 'VAL:1'),
    ('res', $q$CNT select 1 from public.ee_find_customer_matches(null, null, null, 'https://instagram.com/sarah.j/?x=1', null)$q$, 'VAL:1'),
    ('res', $q$select name from public.ee_find_customer_matches(null, null, null, null, '@dup.delta')$q$, 'VAL:Dup Delta'),
    ('res', $q$CNT select 1 from public.ee_find_customer_matches(null, null, null, null, 'tiktok')$q$, 'VAL:0'),
    ('res', $q$CNT select 1 from public.ee_find_customer_matches(null, null, null, null, null)$q$, 'VAL:0'),
    ('res', $q$CNT select 1 from public.ee_find_customer_matches('+66 81 234 5678', null, null, null, null) where id = '{c3}'$q$, 'VAL:0'),
    ('res', $q$CNT select 1 from public.ee_find_customer_matches('+66 81 234 5678', null, null, null, null, '{c1}') where id = '{c1}'$q$, 'VAL:0'),
    ('res', $q$select archived::text from public.ee_find_customer_matches('+1 555 0100 200', null, null, null, null)$q$, 'VAL:true'),
    ('res', $q$CNT select 1 from public.ee_find_customer_matches('+1 777 888 9999', null, null, null, null)$q$, 'VAL:0'),
    ('res', $q$CNT select 1 from public.ee_find_customer_matches('12 345', null, null, null, null)$q$, 'VAL:0'),
    ('mkt', $q$CNT select 1 from public.ee_find_customer_matches('0081 234 5678', null, null, null, null)$q$, 'VAL:2'),
    ('ops', $q$CNT select 1 from public.ee_find_customer_matches('0081 234 5678', null, null, null, null)$q$, 'VAL:2'),
    ('anon', $q$CNT select 1 from public.ee_find_customer_matches('0081 234 5678', null, null, null, null)$q$, 'ERROR'),
    ('cust', $q$CNT select 1 from public.ee_find_customer_matches('0081 234 5678', null, null, null, null)$q$, 'VAL:0'),
    ('inact', $q$CNT select 1 from public.ee_find_customer_matches('0081 234 5678', null, null, null, null)$q$, 'VAL:0'),
    ('mkt', $q$UPD update public.ee_clients set instagram = '@karim.b', nationality = 'Egyptian' where id = '{c2}'$q$, 'VAL:1'),
    ('mkt', $q$UPD update public.ee_clients set instagram = '@other' where id = '{c2}'$q$, 'ERROR:can add missing details'),
    ('mkt', $q$UPD update public.ee_clients set nationality = null where id = '{c2}'$q$, 'ERROR:can add missing details'),
    ('mkt', $q$UPD update public.ee_clients set nationality = '' where id = '{c2}'$q$, 'ERROR:can add missing details'),
    ('mkt', $q$UPD update public.ee_clients set archived = true where id = '{c2}'$q$, 'ERROR:can add missing details'),
    ('mkt', $q$UPD update public.ee_clients set interests = 'diving', nationality = 'Spanish' where id = '{c2}'$q$, 'ERROR:can add missing details'),
    ('res', $q$select coalesce(interests, 'none') from public.ee_clients where id = '{c2}'$q$, 'VAL:none'),
    ('mkt', $q$UPD update public.ee_clients set channels = array['Facebook'] where id = '{c2}'$q$, 'VAL:1'),
    ('mkt', $q$UPD update public.ee_clients set unverified = array['phone'] where id = '{c2}'$q$, 'VAL:1'),
    ('mkt', $q$UPD update public.ee_clients set match_keys = array['p:1'] where id = '{c2}'$q$, 'ERROR'),
    ('mkt', $q$UPD update public.ee_clients set merged_into = '{c1}' where id = '{c2}'$q$, 'ERROR'),
    ('mkt', $q$UPD update public.ee_clients set created_by = null where id = '{c2}'$q$, 'ERROR'),
    ('mkt', $q$INS insert into public.ee_clients (name) values ('Marketing Made')$q$, 'ERROR'),
    ('ops', $q$INS insert into public.ee_clients (name) values ('Ops Made')$q$, 'ERROR'),
    ('ops', $q$UPD update public.ee_clients set language = 'English' where id = '{c2}'$q$, 'VAL:1'),
    ('ops', $q$UPD update public.ee_clients set name = 'Overwritten' where id = '{c2}'$q$, 'ERROR:can add missing details'),
    ('ops', $q$UPD update public.ee_clients set archived = true where id = '{c2}'$q$, 'ERROR:can add missing details'),
    ('res', $q$UPD update public.ee_clients set name = 'Karim Beta Updated' where id = '{c2}'$q$, 'VAL:1'),
    ('res', $q$UPD update public.ee_clients set instagram = null, nationality = 'Egyptian-British' where id = '{c2}'$q$, 'VAL:1'),
    ('admin', $q$UPD update public.ee_clients set archived = true where id = '{c3}'$q$, 'VAL:1'),
    ('admin', $q$UPD update public.ee_clients set archived = false where id = '{c3}'$q$, 'VAL:1'),
    ('cust', $q$UPD update public.ee_clients set language = 'x' where id = '{c2}'$q$, 'VAL:0'),
    ('inact', $q$UPD update public.ee_clients set language = 'x' where id = '{c2}'$q$, 'VAL:0'),
    ('anon', $q$UPD update public.ee_clients set language = 'x' where id = '{c2}'$q$, 'ERROR'),
    ('res', $q$INS insert into public.ee_clients (name) values ('Quick Add')$q$, 'VAL:1'),
    ('res', $q$INS insert into public.ee_clients (name, age) values ('Too Old', 200)$q$, 'ERROR'),
    ('res', $q$INS insert into public.ee_clients (name, travelers) values ('Nobody', 0)$q$, 'ERROR'),
    ('res', $q$INS insert into public.ee_clients (name, birth_date) values ('Future', current_date + 5)$q$, 'ERROR'),
    ('res', $q$INS insert into public.ee_clients (name, created_by) values ('Forged', null)$q$, 'ERROR'),
    ('res', $q$INS insert into public.ee_clients (name, match_keys) values ('Forged', array['p:1'])$q$, 'ERROR'),
    ('res', $q$INS insert into public.ee_clients (name, phone, instagram, channels) values ('Full Add', '+49 170 555 0199', '@full.add', array['Website'])$q$, 'VAL:1'),
    ('res', $q$select match_keys::text from public.ee_clients where name = 'Full Add'$q$, 'VAL:{p:05550199,i:full.add}'),
    ('res', $q$CNT select 1 from public.ee_customer_changes where customer_id = '{c2}' and field = 'nationality' and new_value = 'Egyptian' and by_role = 'marketing' and old_value is null$q$, 'VAL:1'),
    ('res', $q$select by_name from public.ee_customer_changes where customer_id = '{c2}' and field = 'nationality' and new_value = 'Egyptian'$q$, 'VAL:cu-mkt@example.invalid'),
    ('res', $q$select old_value || '>' || new_value from public.ee_customer_changes where customer_id = '{c2}' and field = 'name'$q$, 'VAL:Karim Beta>Karim Beta Updated'),
    ('res', $q$CNT select 1 from public.ee_customer_changes where customer_id = '{c2}' and field = 'instagram' and new_value is null and old_value = '@karim.b'$q$, 'VAL:1'),
    ('res', $q$CNT select 1 from public.ee_customer_changes where kind = 'created' and by_role = 'reservations' and customer_id = (select id from public.ee_clients where name = 'Quick Add')$q$, 'VAL:1'),
    ('res', $q$CNT select 1 from public.ee_customer_changes where field = 'match_keys' or field = 'updated_at'$q$, 'VAL:0'),
    ('res', $q$CNT select 1 from public.ee_customer_changes where customer_id = '{c2}' and field = 'interests'$q$, 'VAL:0'),
    ('res', $q$INS insert into public.ee_customer_changes (customer_id, field) values ('{c2}', 'x')$q$, 'ERROR'),
    ('res', $q$UPD update public.ee_customer_changes set new_value = 'forged'$q$, 'ERROR'),
    ('admin', $q$DEL delete from public.ee_customer_changes$q$, 'ERROR'),
    ('anon', $q$CNT select 1 from public.ee_customer_changes$q$, 'ERROR'),
    ('cust', $q$CNT select 1 from public.ee_customer_changes$q$, 'VAL:0'),
    ('inact', $q$CNT select 1 from public.ee_customer_changes$q$, 'VAL:0'),
    ('mkt', $q$CNT select 1 from public.ee_customer_changes where customer_id = '{c2}'$q$, 'MATCH:^[1-9]'),
    ('mkt', $q$INS insert into public.ee_customer_notes (customer_id, category, body) values ('{c2}', 'marketing', 'Likes sunsets')$q$, 'VAL:1'),
    ('res', $q$select by_role || '/' || by_name || '/' || category from public.ee_customer_notes where body = 'Likes sunsets'$q$, 'VAL:marketing/cu-mkt@example.invalid/marketing'),
    ('ops', $q$INS insert into public.ee_customer_notes (customer_id, category, body) values ('{c2}', 'on_ground', 'Loved the camels')$q$, 'VAL:1'),
    ('res', $q$INS insert into public.ee_customer_notes (customer_id, category, body) values ('{c2}', 'complaint', 'Late pickup')$q$, 'VAL:1'),
    ('mkt', $q$INS insert into public.ee_customer_notes (customer_id, body, by_name) values ('{c2}', 'forged name', 'The Owner')$q$, 'ERROR'),
    ('mkt', $q$INS insert into public.ee_customer_notes (customer_id, category, body) values ('{c2}', 'bogus', 'x')$q$, 'ERROR'),
    ('mkt', $q$INS insert into public.ee_customer_notes (customer_id, body) values ('{c2}', '   ')$q$, 'ERROR'),
    ('mkt', $q$INS insert into public.ee_customer_notes (customer_id, body) values ('{c2}', repeat('x', 4001))$q$, 'ERROR'),
    ('res', $q$UPD update public.ee_customer_notes set body = 'rewritten'$q$, 'ERROR'),
    ('admin', $q$DEL delete from public.ee_customer_notes$q$, 'ERROR'),
    ('cust', $q$INS insert into public.ee_customer_notes (customer_id, body) values ('{c2}', 'x')$q$, 'ERROR'),
    ('inact', $q$INS insert into public.ee_customer_notes (customer_id, body) values ('{c2}', 'x')$q$, 'ERROR'),
    ('anon', $q$INS insert into public.ee_customer_notes (customer_id, body) values ('{c2}', 'x')$q$, 'ERROR'),
    ('cust', $q$CNT select 1 from public.ee_customer_notes$q$, 'VAL:0'),
    ('anon', $q$CNT select 1 from public.ee_customer_notes$q$, 'ERROR'),
    ('mkt', $q$CNT select 1 from public.ee_customer_notes where customer_id = '{c2}'$q$, 'VAL:3'),
    ('ops', $q$CNT select 1 from public.ee_customer_notes where customer_id = '{c2}'$q$, 'VAL:3'),
    ('mkt', $q$CNT select 1 from public.ee_clients$q$, 'MATCH:^[1-9]'),
    ('mkt', $q$CNT select 1 from public.ee_bookings$q$, 'VAL:0'),
    ('mkt', $q$CNT select 1 from public.ee_booking_days$q$, 'VAL:0'),
    ('mkt', $q$CNT select 1 from public.ee_register$q$, 'VAL:0'),
    ('mkt', $q$CNT select 1 from public.ee_leads$q$, 'VAL:0'),
    ('mkt', $q$CNT select 1 from public.ee_lead_followups$q$, 'VAL:0'),
    ('ops', $q$CNT select 1 from public.ee_bookings$q$, 'MATCH:^[1-9]'),
    ('res', $q$CNT select 1 from public.ee_bookings$q$, 'MATCH:^[1-9]'),
    ('mkt', $q$select ref || '/' || status || '/' || guests::text from public.ee_customer_bookings('{c8}')$q$, 'MATCH:^EE-C-1/confirmed/2$'),
    ('mkt', $q$select total_cents::text from public.ee_customer_bookings('{c8}')$q$, 'ERROR'),
    ('mkt', $q$select deposit_cents::text from public.ee_customer_bookings('{c8}')$q$, 'ERROR'),
    ('ops', $q$CNT select 1 from public.ee_customer_bookings('{c8}')$q$, 'VAL:1'),
    ('anon', $q$CNT select 1 from public.ee_customer_bookings('{c8}')$q$, 'ERROR'),
    ('cust', $q$CNT select 1 from public.ee_customer_bookings('{c8}')$q$, 'VAL:0'),
    ('inact', $q$CNT select 1 from public.ee_customer_bookings('{c8}')$q$, 'VAL:0'),
    ('mkt', $q$CNT select 1 from public.ee_customers_v$q$, 'MATCH:^[1-9]'),
    ('mkt', $q$select stage from public.ee_customers_v where id = '{c8}'$q$, 'VAL:booked'),
    ('anon', $q$CNT select 1 from public.ee_customers_v$q$, 'ERROR'),
    ('cust', $q$CNT select 1 from public.ee_customers_v$q$, 'VAL:0'),
    ('inact', $q$CNT select 1 from public.ee_customers_v$q$, 'VAL:0'),
    ('res', $q$UPD update public.ee_customers_v set name = 'x'$q$, 'ERROR'),
    ('res', $q$select stage from public.ee_customers_v where id = '{c5}'$q$, 'VAL:new_lead'),
    ('res', $q$select stage from public.ee_customers_v where id = '{c6}'$q$, 'VAL:inquiring'),
    ('res', $q$select stage from public.ee_customers_v where id = '{c7}'$q$, 'VAL:followup'),
    ('res', $q$select stage from public.ee_customers_v where id = '{c8}'$q$, 'VAL:booked'),
    ('res', $q$select stage from public.ee_customers_v where id = '{c9}'$q$, 'VAL:traveling'),
    ('res', $q$select stage from public.ee_customers_v where id = '{c10}'$q$, 'VAL:completed'),
    ('res', $q$select stage from public.ee_customers_v where id = '{c11}'$q$, 'VAL:returning'),
    ('res', $q$select stage from public.ee_customers_v where id = '{c12}'$q$, 'VAL:inactive'),
    ('res', $q$select stage from public.ee_customers_v where id = '{c13}'$q$, 'VAL:new_lead'),
    ('res', $q$select stage from public.ee_customers_v where id = '{c14}'$q$, 'VAL:inquiring'),
    ('res', $q$select bookings_count::text || '/' || finished_count::text || '/' || upcoming_count::text from public.ee_customers_v where id = '{c11}'$q$, 'VAL:2/1/1'),
    ('res', $q$select (next_travel = (now() at time zone 'Africa/Cairo')::date + 10)::text from public.ee_customers_v where id = '{c8}'$q$, 'VAL:true'),
    ('res', $q$UPD update public.ee_bookings set status = 'cancelled', cancellation_reason = 'changed plans' where id = '{b1}'$q$, 'VAL:1'),
    ('res', $q$select stage from public.ee_customers_v where id = '{c8}'$q$, 'VAL:new_lead'),
    ('res', $q$UPD update public.ee_bookings set status = 'confirmed', cancellation_reason = null where id = '{b1}'$q$, 'VAL:1'),
    ('res', $q$select stage from public.ee_customers_v where id = '{c8}'$q$, 'VAL:booked'),
    ('ops', $q$select public.ee_merge_customers('{c1}', '{c4}')::text$q$, 'ERROR:Only reservations'),
    ('mkt', $q$select public.ee_merge_customers('{c1}', '{c4}')::text$q$, 'ERROR:Only reservations'),
    ('anon', $q$select public.ee_merge_customers('{c1}', '{c4}')::text$q$, 'ERROR'),
    ('cust', $q$select public.ee_merge_customers('{c1}', '{c4}')::text$q$, 'ERROR:Only reservations'),
    ('inact', $q$select public.ee_merge_customers('{c1}', '{c4}')::text$q$, 'ERROR:Only reservations'),
    ('res', $q$select public.ee_merge_customers('{c1}', '{c1}')::text$q$, 'ERROR:two different'),
    ('res', $q$select public.ee_merge_customers('{c1}', '{x}')::text$q$, 'ERROR:does not exist'),
    ('res', $q$select public.ee_merge_customers('{c1}', '{c16}')::text$q$, 'ERROR:already merged'),
    ('res', $q$CNT select 1 from public.ee_bookings where client_id = '{c1}'$q$, 'VAL:0'),
    ('res', $q$CALL public.ee_merge_customers('{c1}', '{c4}')$q$, 'VAL:1'),
    ('res', $q$CNT select 1 from public.ee_bookings where client_id = '{c1}' and ref = 'EE-C-9'$q$, 'VAL:1'),
    ('res', $q$CNT select 1 from public.ee_bookings where client_id = '{c4}'$q$, 'VAL:0'),
    ('res', $q$CNT select 1 from public.ee_leads where client_id = '{c1}' and name = 'Dup Lead'$q$, 'VAL:1'),
    ('res', $q$CNT select 1 from public.ee_customer_notes where customer_id = '{c1}'$q$, 'VAL:2'),
    ('res', $q$CNT select 1 from public.ee_customer_notes where customer_id = '{c1}' and body = 'Dup old note'$q$, 'VAL:1'),
    ('res', $q$CNT select 1 from public.ee_customer_changes where customer_id = '{c1}' and kind = 'created'$q$, 'VAL:2'),
    ('res', $q$CNT select 1 from public.ee_customer_changes where customer_id = '{c1}' and kind = 'merged'$q$, 'VAL:1'),
    ('res', $q$select archived::text || '/' || (merged_into = '{c1}')::text from public.ee_clients where id = '{c4}'$q$, 'VAL:true/true'),
    ('res', $q$select nationality || '/' || whatsapp from public.ee_clients where id = '{c1}'$q$, 'VAL:French/+20 100 000 1111'),
    ('res', $q$select phone || '/' || email || '/' || instagram from public.ee_clients where id = '{c1}'$q$, 'VAL:+66 81 234 5678/Sarah@Example.com/@Sarah.J'),
    ('res', $q$select channels::text from public.ee_clients where id = '{c1}'$q$, 'VAL:{WhatsApp}'),
    ('res', $q$select (notes like '%Sarah note%' and notes like '%dup note%')::text from public.ee_clients where id = '{c1}'$q$, 'VAL:true'),
    ('res', $q$CNT select 1 from public.ee_customer_notes where customer_id = '{c1}' and body like 'Merged in the profile "Dup Delta" (1 booking(s), 1 follow-up record(s), 1 note(s) moved).%' and body like '%phone 0081 234 5678;%'$q$, 'VAL:1'),
    ('res', $q$select count(*)::text from public.ee_find_customer_matches('0081 234 5678', null, null, null, null)$q$, 'VAL:1'),
    ('res', $q$select public.ee_merge_customers('{c1}', '{c4}')::text$q$, 'ERROR:already merged'),
    ('res', $q$select public.ee_merge_customers('{c4}', '{c1}')::text$q$, 'ERROR:already merged'),
    ('res', $q$select stage from public.ee_customers_v where id = '{c1}'$q$, 'VAL:booked'),
    ('ops', $q$select public.ee_set_lead_client('{d6}', null)::text$q$, 'ERROR:Only reservations'),
    ('mkt', $q$select public.ee_set_lead_client('{d6}', null)::text$q$, 'ERROR:Only reservations'),
    ('anon', $q$select public.ee_set_lead_client('{d6}', null)::text$q$, 'ERROR'),
    ('res', $q$select public.ee_set_lead_client('{d6}', null)::text$q$, 'MATCH:^[0-9a-f-]{36}$'),
    ('res', $q$select c.instagram || '/' || c.source || '/' || c.phone from public.ee_clients c join public.ee_leads l on l.client_id = c.id where l.id = '{d6}'$q$, 'VAL:@lead.six/TikTok/+33 6 11 22 33 44'),
    ('res', $q$select public.ee_set_lead_client('{d6}', null) = client_id from public.ee_leads where id = '{d6}'$q$, 'VAL:true'),
    ('res', $q$CNT select 1 from public.ee_clients where phone = '+33 6 11 22 33 44'$q$, 'VAL:1'),
    ('res', $q$select public.ee_set_lead_client('{d7}', '{c1}')::text$q$, 'VAL:{c1}'),
    ('res', $q$select phone || '/' || email || '/' || instagram || '/' || channels::text from public.ee_clients where id = '{c1}'$q$, 'VAL:+66 81 234 5678/Sarah@Example.com/@Sarah.J/{WhatsApp,Facebook}'),
    ('res', $q$select public.ee_set_lead_client('{d8}', '{c2}')::text$q$, 'VAL:{c2}'),
    ('res', $q$select email || '/' || instagram || '/' || source from public.ee_clients where id = '{c2}'$q$, 'VAL:k@x.org/@lead.eight/Website'),
    ('res', $q$select count(*)::text from public.ee_lead_followups where lead_id = '{d8}' and kind = 'client'$q$, 'VAL:1'),
    ('res', $q$select public.ee_set_lead_client('{d9}', '{c15}')::text$q$, 'ERROR:archived'),
    ('res', $q$select public.ee_set_lead_client('{d9}', '{x}')::text$q$, 'ERROR:does not exist'),
    ('admin', $q$CALL public.ee_set_staff('{a3}', 'marketing', true)$q$, 'VAL:1'),
    ('res', $q$CNT select 1 from public.ee_staff where user_id = '{a3}'$q$, 'VAL:0'),
    ('admin', $q$select role from public.ee_staff where user_id = '{a3}'$q$, 'VAL:marketing'),
    ('admin', $q$CALL public.ee_set_staff('{a3}', 'operations', true)$q$, 'VAL:1'),
    ('admin', $q$CALL public.ee_add_staff('cu-customer@example.invalid', 'Added Marketer', 'marketing')$q$, 'VAL:1'),
    ('admin', $q$select role || '/' || name from public.ee_staff where email = 'cu-customer@example.invalid'$q$, 'VAL:marketing/Added Marketer'),
    ('admin', $q$select public.ee_add_staff('cu-customer@example.invalid', 'x', 'boss')::text$q$, 'ERROR:Unknown role'),
    ('res', $q$select public.ee_add_staff('cu-customer@example.invalid', 'x', 'marketing')::text$q$, 'ERROR:Only an admin'),
    ('mkt', $q$select public.ee_set_staff('{a6}', 'admin', true)::text$q$, 'ERROR:Only an admin'),
    ('owner', $q$UPD update public.ee_staff set role = 'boss' where user_id = '{a6}'$q$, 'ERROR')
  ) as v(who, sql, exp)
  order by 1
  loop
    rep := rep || pg_temp.t(r.n::int, r.who, r.sql, r.exp) || E'\n';
  end loop;

  reset role;
  total := array_length(string_to_array(btrim(rep, E'\n'), E'\n'), 1);
  fails := (select count(*) from regexp_matches(rep, 'FAIL', 'g'));
  -- Intentional: the error rolls everything above back and carries the report.
  raise exception E'CUSTOMER RULES TEST: % checks, % failed\n%', total, fails, rep;
end
$do$;
