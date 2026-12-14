-- 007: departments, and the two new roles (Inspector, Photo Editor).
--
-- Additive. Nothing is dropped. Existing people keep exactly the access they
-- have today. What changes:
--
--  * ee_staff.department (nullable): which dashboard/calendar someone works in.
--    Sales is allowed as a value but has no role, tables or screens yet.
--  * Two new roles.
--      inspector     can READ everything the audit needs (customers, leads,
--                    follow-ups, bookings, days, history, staff). It can never
--                    write: no insert/update/delete policy or function lists it.
--      photo_editor  can read NOTHING yet. Every existing policy either lists
--                    its roles explicitly (so it is left out) or is patched
--                    below. Later migrations give it one narrow function.
--  * The "any staff member" checks (`ee_role() is not null`) that would have let
--    those two roles in are replaced by ee_is_reader() / an explicit role list.
--
-- Undo (kept in comments on purpose; nothing here deletes data):
--   alter table ee_staff drop column department;
--   restore ee_staff_role_check to the four old roles (only if no inspector or
--   photo_editor rows exist), and re-create the policies from 001-005.

-- ---------------------------------------------------------------------------
-- Department and roles
-- ---------------------------------------------------------------------------
alter table public.ee_staff add column if not exists department text;

alter table public.ee_staff drop constraint if exists ee_staff_department_check;
alter table public.ee_staff add constraint ee_staff_department_check
  check (department is null or department in ('reservations', 'operations', 'marketing', 'sales'));

alter table public.ee_staff drop constraint if exists ee_staff_role_check;
alter table public.ee_staff add constraint ee_staff_role_check
  check (role in ('admin', 'reservations', 'operations', 'marketing', 'inspector', 'photo_editor'));

-- A new person gets the department that matches their role unless one is given.
create or replace function public.ee_staff_default_department()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.department is null and new.role in ('reservations', 'operations', 'marketing') then
    new.department := new.role;
  end if;
  return new;
end;
$$;
drop trigger if exists ee_staff_default_department_trg on public.ee_staff;
create trigger ee_staff_default_department_trg before insert or update on public.ee_staff
  for each row execute function public.ee_staff_default_department();

update public.ee_staff set department = role
 where department is null and role in ('reservations', 'operations', 'marketing');

-- ---------------------------------------------------------------------------
-- Helper: may this person READ the shared records? (Everyone but a Photo Editor.)
-- ---------------------------------------------------------------------------
create or replace function public.ee_is_reader()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(public.ee_role() in ('admin', 'reservations', 'operations', 'marketing', 'inspector'), false)
$$;
revoke all on function public.ee_is_reader() from public, anon;
grant execute on function public.ee_is_reader() to authenticated;

-- ---------------------------------------------------------------------------
-- Read policies: add the Inspector where a role list exists, swap "any staff".
-- ---------------------------------------------------------------------------
drop policy if exists ee_staff_select on public.ee_staff;
create policy ee_staff_select on public.ee_staff for select to authenticated
  using (user_id = auth.uid() or public.ee_role() in ('admin', 'inspector'));

drop policy if exists ee_clients_select on public.ee_clients;
create policy ee_clients_select on public.ee_clients for select to authenticated
  using (public.ee_is_reader());

drop policy if exists ee_bookings_select on public.ee_bookings;
create policy ee_bookings_select on public.ee_bookings for select to authenticated
  using (public.ee_role() in ('admin', 'reservations', 'operations', 'inspector'));

drop policy if exists ee_days_select on public.ee_booking_days;
create policy ee_days_select on public.ee_booking_days for select to authenticated
  using (public.ee_role() in ('admin', 'reservations', 'operations', 'inspector'));

drop policy if exists ee_leads_select on public.ee_leads;
create policy ee_leads_select on public.ee_leads for select to authenticated
  using (public.ee_role() in ('admin', 'reservations', 'inspector'));

drop policy if exists ee_lead_followups_select on public.ee_lead_followups;
create policy ee_lead_followups_select on public.ee_lead_followups for select to authenticated
  using (public.ee_role() in ('admin', 'reservations', 'inspector'));

drop policy if exists ee_customer_changes_select on public.ee_customer_changes;
create policy ee_customer_changes_select on public.ee_customer_changes for select to authenticated
  using (public.ee_is_reader());

drop policy if exists ee_customer_notes_select on public.ee_customer_notes;
create policy ee_customer_notes_select on public.ee_customer_notes for select to authenticated
  using (public.ee_is_reader());

-- Notes were writable by "any staff". The Inspector must not write, and a Photo
-- Editor has no business adding customer notes.
drop policy if exists ee_customer_notes_insert on public.ee_customer_notes;
create policy ee_customer_notes_insert on public.ee_customer_notes for insert to authenticated
  with check (public.ee_role() in ('admin', 'reservations', 'operations', 'marketing'));

-- Avatar uploads: the Inspector writes nothing at all.
drop policy if exists ee_avatars_insert on storage.objects;
create policy ee_avatars_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'ee-avatars'
    and public.ee_role() in ('admin', 'reservations', 'operations', 'marketing', 'photo_editor')
    and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------------------------------------------------------------------------
-- Patch the places that said "any staff" inside views and functions.
-- Done by rewriting the stored definition, then checking it really changed, so
-- nothing has to be retyped by hand (and a miss fails loudly).
-- ---------------------------------------------------------------------------
do $do$
declare
  d text;
  d2 text;
  fn record;
begin
  -- The customer list view is not security-invoker, so its own WHERE is the lock.
  d := pg_get_viewdef('public.ee_customers_v'::regclass, true);
  d2 := regexp_replace(d, '(public\.)?ee_role\(\) IS NOT NULL', 'public.ee_is_reader()', 'g');
  if d2 = d then raise exception 'ee_customers_v: expected the any-staff check, found none'; end if;
  execute 'create or replace view public.ee_customers_v as ' || rtrim(btrim(d2), ';');

  -- Customer booking summary: readers only (was: any staff).
  for fn in select p.oid from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'ee_customer_bookings' loop
    d := pg_get_functiondef(fn.oid);
    d2 := regexp_replace(d, '(public\.)?ee_role\(\) is not null', 'public.ee_is_reader()', 'gi');
    if d2 = d then raise exception 'ee_customer_bookings: expected the any-staff check, found none'; end if;
    execute d2;
  end loop;

  -- Functions that let "anyone on the team" act (claim a mission, tick an
  -- objective, set an avatar): the Inspector is on the team to LOOK, not to act.
  for fn in select p.oid, p.proname from pg_proc p
             where p.pronamespace = 'public'::regnamespace
               and p.proname in ('ee_mission_claim', 'ee_mission_submit', 'ee_set_objective_done', 'ee_set_my_avatar') loop
    d := pg_get_functiondef(fn.oid);
    d2 := regexp_replace(d, '(public\.)?ee_role\(\) is null', 'coalesce(public.ee_role(), ''inspector'') = ''inspector''', 'gi');
    if d2 = d then raise exception '%: expected the team check, found none', fn.proname; end if;
    execute d2;
  end loop;
end
$do$;

-- ---------------------------------------------------------------------------
-- Team management: same functions, six roles, plus a department setter.
-- ---------------------------------------------------------------------------
create or replace function public.ee_add_staff(p_email text, p_name text, p_role text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare v_user uuid;
begin
  if public.ee_role() is distinct from 'admin' then
    raise exception 'Only an admin can manage the team.';
  end if;
  if p_role not in ('admin', 'reservations', 'operations', 'marketing', 'inspector', 'photo_editor') then
    raise exception 'Unknown role.';
  end if;
  select u.id into v_user from auth.users u where lower(u.email) = lower(btrim(p_email)) limit 1;
  if v_user is null then
    raise exception 'No login exists for that email yet. Create the login first (Supabase > Authentication > Users > Add user), then add them here.';
  end if;
  insert into public.ee_staff (user_id, email, name, role, active)
  values (v_user, lower(btrim(p_email)), nullif(btrim(p_name), ''), p_role, true)
  on conflict (user_id) do update
    set role = excluded.role,
        active = true,
        name = coalesce(excluded.name, public.ee_staff.name);
end;
$$;

create or replace function public.ee_set_staff(p_user uuid, p_role text, p_active boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if public.ee_role() is distinct from 'admin' then
    raise exception 'Only an admin can manage the team.';
  end if;
  if p_role not in ('admin', 'reservations', 'operations', 'marketing', 'inspector', 'photo_editor') then
    raise exception 'Unknown role.';
  end if;
  update public.ee_staff set role = p_role, active = p_active where user_id = p_user;
  if not found then
    raise exception 'That person is not on the team.';
  end if;
  if not exists (select 1 from public.ee_staff where role = 'admin' and active) then
    raise exception 'There must always be at least one active admin.';
  end if;
end;
$$;

create or replace function public.ee_set_staff_department(p_user uuid, p_department text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if public.ee_role() is distinct from 'admin' then
    raise exception 'Only an admin can manage the team.';
  end if;
  if p_department is not null and p_department not in ('reservations', 'operations', 'marketing', 'sales') then
    raise exception 'Unknown department.';
  end if;
  update public.ee_staff set department = p_department where user_id = p_user;
  if not found then
    raise exception 'That person is not on the team.';
  end if;
end;
$$;
revoke all on function public.ee_set_staff_department(uuid, text) from public, anon;
grant execute on function public.ee_set_staff_department(uuid, text) to authenticated;
