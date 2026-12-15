-- 017: Customers become an Admin-only area, in the database as well as the menu.
--
-- Additive: policy and function changes only. No table, column or row changes.
-- Back up first (done as schema ee_backup_p9). Rollback: re-apply the policies
-- from 007_departments_roles.sql and 004_customers.sql.
--
-- Before:  every "reader" role (admin, reservations, operations, marketing,
--          inspector) could read EVERY customer, through the table policy and
--          through the ee_customers_v view (which is not security-invoker, so
--          its own WHERE was the only lock).
-- After:   * Admin reads and writes all customers, notes and history.
--          * Reservations, Operations and Inspector read ONLY a customer who is
--            attached to a lead or booking that role can already read. They do
--            not get the customer list, notes or history, and cannot edit.
--          * Marketing and Photo Editor read no customer rows at all.
--          * Duplicate detection keeps working for Reservations (it now runs
--            with the owner's rights but returns only matches on the contact
--            details the person typed in).
--          * Birthdays for the calendar come from a function that returns a name
--            and a birth date only.

-- 1. Customer rows -----------------------------------------------------------
drop policy if exists ee_clients_select on public.ee_clients;
create policy ee_clients_select on public.ee_clients for select to authenticated
  using (
    public.ee_role() = 'admin'
    or (
      public.ee_role() in ('reservations', 'operations', 'inspector')
      and (
        exists (select 1 from public.ee_bookings b where b.client_id = ee_clients.id)
        or exists (select 1 from public.ee_leads l where l.client_id = ee_clients.id)
      )
    )
  );

drop policy if exists ee_clients_insert on public.ee_clients;
create policy ee_clients_insert on public.ee_clients for insert to authenticated
  with check (public.ee_role() = 'admin');

drop policy if exists ee_clients_update on public.ee_clients;
create policy ee_clients_update on public.ee_clients for update to authenticated
  using (public.ee_role() = 'admin')
  with check (public.ee_role() = 'admin');

-- 2. Notes and history -------------------------------------------------------
drop policy if exists ee_customer_notes_select on public.ee_customer_notes;
create policy ee_customer_notes_select on public.ee_customer_notes for select to authenticated
  using (public.ee_role() = 'admin');
drop policy if exists ee_customer_notes_insert on public.ee_customer_notes;
create policy ee_customer_notes_insert on public.ee_customer_notes for insert to authenticated
  with check (public.ee_role() = 'admin');
drop policy if exists ee_customer_changes_select on public.ee_customer_changes;
create policy ee_customer_changes_select on public.ee_customer_changes for select to authenticated
  using (public.ee_role() = 'admin');

-- 3. The customer list view and the trip summary (both bypass row policies) ---
do $do$
declare
  d text;
  d2 text;
  fn record;
begin
  d := pg_get_viewdef('public.ee_customers_v'::regclass, true);
  d2 := regexp_replace(d, '(public\.)?ee_is_reader\(\)', 'public.ee_role() = ''admin''', 'g');
  if d2 = d then raise exception 'ee_customers_v: expected the reader check, found none'; end if;
  execute 'create or replace view public.ee_customers_v as ' || rtrim(btrim(d2), ';');

  for fn in select p.oid from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'ee_customer_bookings' loop
    d := pg_get_functiondef(fn.oid);
    d2 := regexp_replace(d, '(public\.)?ee_is_reader\(\)', 'public.ee_role() = ''admin''', 'g');
    if d2 = d then raise exception 'ee_customer_bookings: expected the reader check, found none'; end if;
    execute d2;
  end loop;
end
$do$;

-- 4. Merging profiles is an Admin job ----------------------------------------
do $do$
declare
  d text;
  d2 text;
  fn record;
begin
  for fn in select p.oid from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'ee_merge_customers' loop
    d := pg_get_functiondef(fn.oid);
    d2 := replace(d, 'not in (''admin'', ''reservations'') then' || chr(10) || '    raise exception ''Only reservations or an admin can merge customer profiles.'';',
                     'is distinct from ''admin'' then' || chr(10) || '    raise exception ''Only an admin can merge customer profiles.'';');
    if d2 = d then raise exception 'ee_merge_customers: expected the role check, found none'; end if;
    execute d2;
  end loop;
end
$do$;

-- 5. Duplicate detection: still sees every customer, but only answers about the
--    contact details it is given, and only to people who enter customers.
create or replace function public.ee_find_customer_matches(
  p_phone text,
  p_whatsapp text,
  p_email text,
  p_instagram text,
  p_other text,
  p_exclude uuid default null
)
returns table (
  id uuid,
  name text,
  phone text,
  email text,
  instagram text,
  archived boolean,
  matched text[]
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with k as (
    select public.ee_phone_keys(p_phone) || public.ee_phone_keys(p_whatsapp)
           || public.ee_email_keys(p_email)
           || public.ee_handle_keys(p_instagram, 'i')
           || public.ee_handle_keys(p_other, 'o') as keys
  )
  select c.id, c.name, c.phone, c.email, c.instagram, c.archived,
         array(
           select distinct case left(x, 1) when 'p' then 'phone' when 'e' then 'email' when 'i' then 'Instagram' else 'social' end
           from unnest(c.match_keys) x
           where x = any (k.keys)
         ) as matched
  from public.ee_clients c, k
  where public.ee_role() in ('admin', 'reservations')
    and cardinality(k.keys) > 0
    and c.match_keys && k.keys
    and c.merged_into is null
    and (p_exclude is null or c.id <> p_exclude)
  order by cardinality(array(select x from unnest(c.match_keys) x where x = any (k.keys))) desc, c.created_at
  limit 10
$$;
revoke all on function public.ee_find_customer_matches(text, text, text, text, text, uuid) from public, anon;
grant execute on function public.ee_find_customer_matches(text, text, text, text, text, uuid) to authenticated;

-- 6. Birthdays: a name and a date, nothing else -------------------------------
create or replace function public.ee_birthdays()
returns table (id uuid, name text, birth_date date)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select c.id, c.name, c.birth_date
  from public.ee_clients c
  where public.ee_role() in ('admin', 'reservations', 'marketing', 'inspector')
    and c.birth_date is not null
    and not c.archived
    and c.merged_into is null
$$;
revoke all on function public.ee_birthdays() from public, anon;
grant execute on function public.ee_birthdays() to authenticated;

-- 7. The small card the new-inquiry form shows when a duplicate is chosen ------
--    (applied as migration 017b). A customer who has no lead or booking yet is
--    not readable by Reservations any more, but the form still has to show who
--    the inquiry will join. Contact details only; never notes, history or money.
create or replace function public.ee_customer_card(p_id uuid)
returns table (id uuid, name text, phone text, whatsapp text, email text, instagram text, country text, archived boolean)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select c.id, c.name, c.phone, c.whatsapp, c.email, c.instagram, c.country, c.archived
  from public.ee_clients c
  where c.id = p_id
    and c.merged_into is null
    and public.ee_role() in ('admin', 'reservations')
$$;
revoke all on function public.ee_customer_card(uuid) from public, anon;
grant execute on function public.ee_customer_card(uuid) to authenticated;
