-- Egypt Eye Simple Ops — database schema (version 1)
--
-- Everything here is NEW and prefixed ee_. It does not read, change or drop
-- any table the website, the old OS or /os v1 uses.
--
-- HOW PERMISSIONS WORK
-- The app never holds a secret key. It talks to the database as the signed-in
-- person, and the DATABASE decides what that person may see and change
-- (row-level security below). Hiding a button in the app is a courtesy; these
-- rules are the lock. A customer who signs up on the website has a login in
-- the same Supabase project but no row in ee_staff, so they can read nothing.
--
-- NOTHING IS EVER DELETED by the app: clients are archived, bookings are
-- cancelled with a reason. Money is whole cents (USD), like the rest of the
-- company's code, so no total can pick up a rounding error.

-- ---------------------------------------------------------------------------
-- Staff: who may use the app, and in what role.
-- ---------------------------------------------------------------------------
create table if not exists public.ee_staff (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  name text,
  role text not null check (role in ('admin', 'reservations', 'operations')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- The signed-in person's role, or null if they are not (active) staff.
-- SECURITY DEFINER so it can read ee_staff without the policies below
-- recursing into themselves.
create or replace function public.ee_role()
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select s.role from public.ee_staff s where s.user_id = auth.uid() and s.active
$$;

-- ---------------------------------------------------------------------------
-- Clients
-- ---------------------------------------------------------------------------
create table if not exists public.ee_clients (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) > 0),
  phone text,
  email text,
  country text,
  source text,
  preferences text,
  special_requests text,
  notes text,
  archived boolean not null default false,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ee_clients_name_idx on public.ee_clients (lower(name));
create index if not exists ee_clients_phone_idx on public.ee_clients (phone);

-- ---------------------------------------------------------------------------
-- Bookings
-- ---------------------------------------------------------------------------
create sequence if not exists public.ee_booking_ref_seq;

-- A short reference the team can say out loud. lpad() TRUNCATES an over-long
-- input (lpad('10000', 4, '0') is '1000'), so the width grows with the number
-- instead of putting a ceiling on it.
create or replace function public.ee_next_ref()
returns text
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare n bigint := nextval('public.ee_booking_ref_seq');
begin
  return 'EE-' || lpad(n::text, greatest(4, length(n::text)), '0');
end;
$$;

create table if not exists public.ee_bookings (
  id uuid primary key default gen_random_uuid(),
  ref text not null unique,  -- filled in by ee_set_ref_trg below
  client_id uuid not null references public.ee_clients (id) on delete restrict,
  -- inquiry -> quoted -> confirmed (deposit received) -> completed; or cancelled.
  status text not null default 'quoted'
    check (status in ('inquiry', 'quoted', 'confirmed', 'completed', 'cancelled')),
  service_type text,
  guests integer not null default 1 check (guests > 0),
  total_cents integer not null default 0 check (total_cents >= 0),
  deposit_cents integer not null default 0 check (deposit_cents >= 0),
  -- Worked out by the database, never typed in, so it cannot drift from the
  -- two numbers it comes from.
  balance_cents integer generated always as (total_cents - deposit_cents) stored,
  itinerary_url text,
  notes text,
  ops_notes text,
  cancellation_reason text,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ee_bookings_deposit_within_total check (deposit_cents <= total_cents),
  -- Cancelling without saying why makes an empty day unexplainable later.
  constraint ee_bookings_cancel_needs_reason
    check (status <> 'cancelled' or nullif(btrim(cancellation_reason), '') is not null)
);
create index if not exists ee_bookings_client_idx on public.ee_bookings (client_id);
create index if not exists ee_bookings_status_idx on public.ee_bookings (status);
create index if not exists ee_bookings_created_idx on public.ee_bookings (created_at desc);

-- Sets the reference on insert. A trigger rather than a column default,
-- because a default runs with the CALLER's privileges and logged-in staff are
-- deliberately not allowed to call ee_next_ref() themselves (that would let
-- anyone burn through reference numbers).
create or replace function public.ee_set_ref()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.ref is null or btrim(new.ref) = '' then
    new.ref := public.ee_next_ref();
  end if;
  return new;
end;
$$;
drop trigger if exists ee_set_ref_trg on public.ee_bookings;
create trigger ee_set_ref_trg before insert on public.ee_bookings
  for each row execute function public.ee_set_ref();

-- One row per day of service: what Operations works from.
create table if not exists public.ee_booking_days (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.ee_bookings (id) on delete cascade,
  service_date date not null,
  pickup_time time,
  pickup_location text,
  location text,
  itinerary text,
  assigned_to text,
  driver text,
  guide text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Saving a booking's days twice must never send the crew out twice.
  constraint ee_booking_days_one_per_date unique (booking_id, service_date)
);
create index if not exists ee_booking_days_date_idx on public.ee_booking_days (service_date);

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------
create or replace function public.ee_touch()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists ee_clients_touch on public.ee_clients;
create trigger ee_clients_touch before update on public.ee_clients
  for each row execute function public.ee_touch();
drop trigger if exists ee_bookings_touch on public.ee_bookings;
create trigger ee_bookings_touch before update on public.ee_bookings
  for each row execute function public.ee_touch();
drop trigger if exists ee_booking_days_touch on public.ee_booking_days;
create trigger ee_booking_days_touch before update on public.ee_booking_days
  for each row execute function public.ee_touch();

-- A column-level permission that row-level security cannot express: Operations
-- may write operations notes and mark a booking completed, and nothing else.
-- Everyone: the reference, creator and creation time are never rewritten.
-- Direct database access (SQL editor, no signed-in user) is trusted.
create or replace function public.ee_bookings_guard()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare r text;
begin
  new.ref := old.ref;
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  if auth.uid() is null then
    return new;
  end if;
  r := public.ee_role();
  if r = 'operations' then
    if (new.client_id, new.service_type, new.guests, new.total_cents, new.deposit_cents,
        new.itinerary_url, new.notes, new.cancellation_reason)
       is distinct from
       (old.client_id, old.service_type, old.guests, old.total_cents, old.deposit_cents,
        old.itinerary_url, old.notes, old.cancellation_reason) then
      raise exception 'Operations can only change operations notes and mark a booking completed.';
    end if;
    if new.status is distinct from old.status
       and not (old.status in ('confirmed', 'completed') and new.status in ('confirmed', 'completed')) then
      raise exception 'Operations can only mark a confirmed booking completed.';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists ee_bookings_guard_trg on public.ee_bookings;
create trigger ee_bookings_guard_trg before update on public.ee_bookings
  for each row execute function public.ee_bookings_guard();

-- A booking with no days is invisible on every day sheet.
create or replace function public.ee_days_guard()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is not null
     and (select count(*) from public.ee_booking_days where booking_id = old.booking_id) <= 1 then
    raise exception 'A booking needs at least one day. Cancel the booking instead.';
  end if;
  return old;
end;
$$;
drop trigger if exists ee_booking_days_guard_trg on public.ee_booking_days;
create trigger ee_booking_days_guard_trg before delete on public.ee_booking_days
  for each row execute function public.ee_days_guard();

-- A day can never move to another booking, and only reservations/admin may
-- change its date. Operations may change logistics (pickup, assignment, notes).
create or replace function public.ee_days_update_guard()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if new.booking_id is distinct from old.booking_id then
    raise exception 'A day cannot be moved to another booking.';
  end if;
  if new.service_date is distinct from old.service_date
     and coalesce(public.ee_role(), '') not in ('admin', 'reservations') then
    raise exception 'Only reservations or an admin can change the date of a day.';
  end if;
  return new;
end;
$$;
drop trigger if exists ee_booking_days_update_guard_trg on public.ee_booking_days;
create trigger ee_booking_days_update_guard_trg before update on public.ee_booking_days
  for each row execute function public.ee_days_update_guard();
revoke all on function public.ee_days_update_guard() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Functions the app calls
-- ---------------------------------------------------------------------------

-- Creates a booking and one row per day, atomically (all or nothing).
-- SECURITY INVOKER: the caller's own permissions apply throughout.
create or replace function public.ee_create_booking(
  p_client uuid,
  p_status text,
  p_service_type text,
  p_guests integer,
  p_total_cents integer,
  p_deposit_cents integer,
  p_start date,
  p_end date,
  p_location text,
  p_itinerary_url text,
  p_notes text
)
returns text
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
  v_ref text;
  v_end date := coalesce(p_end, p_start);
begin
  if coalesce(public.ee_role(), '') not in ('admin', 'reservations') then
    raise exception 'Only reservations or an admin can create a booking.';
  end if;
  if p_start is null then
    raise exception 'A first day is required.';
  end if;
  if v_end < p_start then
    raise exception 'The last day cannot be before the first day.';
  end if;
  if v_end - p_start > 59 then
    raise exception 'That is more than 60 days. Check the dates.';
  end if;

  insert into public.ee_bookings
    (client_id, status, service_type, guests, total_cents, deposit_cents, itinerary_url, notes)
  values
    (p_client, coalesce(nullif(p_status, ''), 'quoted'), nullif(btrim(p_service_type), ''),
     coalesce(p_guests, 1), coalesce(p_total_cents, 0), coalesce(p_deposit_cents, 0),
     nullif(btrim(p_itinerary_url), ''), nullif(btrim(p_notes), ''))
  returning id, ref into v_id, v_ref;

  insert into public.ee_booking_days (booking_id, service_date, location)
  select v_id, d::date, nullif(btrim(p_location), '')
  from generate_series(p_start, v_end, interval '1 day') d;

  return v_ref;
end;
$$;

-- Team management: admin only. Looks the person up by email among existing
-- logins, because creating a login is done in Supabase (Authentication).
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
  if p_role not in ('admin', 'reservations', 'operations') then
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
  if p_role not in ('admin', 'reservations', 'operations') then
    raise exception 'Unknown role.';
  end if;
  update public.ee_staff set role = p_role, active = p_active where user_id = p_user;
  if not found then
    raise exception 'That person is not on the team.';
  end if;
  -- Checked after the change, so it also stops the last admin demoting or
  -- deactivating themselves.
  if not exists (select 1 from public.ee_staff where role = 'admin' and active) then
    raise exception 'There must always be at least one active admin.';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Row-level security: the actual lock.
-- ---------------------------------------------------------------------------
alter table public.ee_staff enable row level security;
alter table public.ee_clients enable row level security;
alter table public.ee_bookings enable row level security;
alter table public.ee_booking_days enable row level security;

drop policy if exists ee_staff_select on public.ee_staff;
create policy ee_staff_select on public.ee_staff for select to authenticated
  using (user_id = auth.uid() or public.ee_role() = 'admin');

drop policy if exists ee_clients_select on public.ee_clients;
create policy ee_clients_select on public.ee_clients for select to authenticated
  using (public.ee_role() is not null);
drop policy if exists ee_clients_insert on public.ee_clients;
create policy ee_clients_insert on public.ee_clients for insert to authenticated
  with check (public.ee_role() in ('admin', 'reservations'));
drop policy if exists ee_clients_update on public.ee_clients;
create policy ee_clients_update on public.ee_clients for update to authenticated
  using (public.ee_role() in ('admin', 'reservations'))
  with check (public.ee_role() in ('admin', 'reservations'));

drop policy if exists ee_bookings_select on public.ee_bookings;
create policy ee_bookings_select on public.ee_bookings for select to authenticated
  using (public.ee_role() is not null);
drop policy if exists ee_bookings_insert on public.ee_bookings;
create policy ee_bookings_insert on public.ee_bookings for insert to authenticated
  with check (public.ee_role() in ('admin', 'reservations'));
drop policy if exists ee_bookings_update on public.ee_bookings;
create policy ee_bookings_update on public.ee_bookings for update to authenticated
  using (public.ee_role() in ('admin', 'reservations', 'operations'))
  with check (public.ee_role() in ('admin', 'reservations', 'operations'));

drop policy if exists ee_days_select on public.ee_booking_days;
create policy ee_days_select on public.ee_booking_days for select to authenticated
  using (public.ee_role() is not null);
drop policy if exists ee_days_insert on public.ee_booking_days;
create policy ee_days_insert on public.ee_booking_days for insert to authenticated
  with check (public.ee_role() in ('admin', 'reservations'));
drop policy if exists ee_days_update on public.ee_booking_days;
create policy ee_days_update on public.ee_booking_days for update to authenticated
  using (public.ee_role() in ('admin', 'reservations', 'operations'))
  with check (public.ee_role() in ('admin', 'reservations', 'operations'));
drop policy if exists ee_days_delete on public.ee_booking_days;
create policy ee_days_delete on public.ee_booking_days for delete to authenticated
  using (public.ee_role() in ('admin', 'reservations'));

-- ---------------------------------------------------------------------------
-- Privileges: start from nothing, grant only what is needed. `anon` (the key
-- in every public page's source) gets nothing at all. TRUNCATE, TRIGGER and
-- REFERENCES are never granted: row-level security does not apply to
-- TRUNCATE, so holding it would let one request empty a table.
-- ---------------------------------------------------------------------------
revoke all on public.ee_staff, public.ee_clients, public.ee_bookings, public.ee_booking_days
  from public, anon, authenticated;
revoke all on sequence public.ee_booking_ref_seq from public, anon, authenticated;

grant select on public.ee_staff to authenticated;
grant select, insert, update on public.ee_clients to authenticated;
grant select, insert, update on public.ee_bookings to authenticated;
grant select, insert, update, delete on public.ee_booking_days to authenticated;

-- Trigger functions are only ever fired by the database, never called.
revoke all on function public.ee_touch() from public, anon, authenticated;
revoke all on function public.ee_bookings_guard() from public, anon, authenticated;
revoke all on function public.ee_days_guard() from public, anon, authenticated;
revoke all on function public.ee_set_ref() from public, anon, authenticated;
revoke all on function public.ee_role() from public, anon;
revoke all on function public.ee_next_ref() from public, anon, authenticated;
revoke all on function public.ee_create_booking(uuid, text, text, integer, integer, integer, date, date, text, text, text) from public, anon;
revoke all on function public.ee_add_staff(text, text, text) from public, anon;
revoke all on function public.ee_set_staff(uuid, text, boolean) from public, anon;
grant execute on function public.ee_role() to authenticated;
grant execute on function public.ee_create_booking(uuid, text, text, integer, integer, integer, date, date, text, text, text) to authenticated;
grant execute on function public.ee_add_staff(text, text, text) to authenticated;
grant execute on function public.ee_set_staff(uuid, text, boolean) to authenticated;
