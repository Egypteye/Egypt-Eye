-- 014_itinerary.sql
--
-- Phase 6: itinerary and suppliers. Purely additive.
--
-- The itinerary lives INSIDE the booking card, on top of the existing
-- one-row-per-service-day table (ee_booking_days). Nothing there changes.
--
--   * ee_suppliers: a small directory of guides, drivers, vehicles, operators
--     and photographers (name, phone, notes). Archived, never deleted.
--   * ee_day_items: the activities of one service day (title, times, where,
--     pickup, instructions, status) with optional links to a guide, a driver,
--     a vehicle and another supplier. Several activities per day = several rows.
--   * NO money here. Supplier cost is Phase 7 and will be a separate, restricted
--     table, so nobody who can read an itinerary can read what it costs.
--   * The free-text fields already on a day (guide, driver, assigned_to, pickup)
--     are left exactly as they are. The directory is optional: nothing forces a
--     supplier to be picked, and nothing is migrated silently.
--
-- Who:
--   suppliers  read: admin, reservations, operations, inspector
--              write (add, edit, archive): admin, operations
--   activities read: admin, reservations, operations, inspector
--              write: admin, reservations, operations
--   Marketing and Photo Editor: neither table. The Inspector changes nothing.
--
-- History: activity changes are written into ee_changes (entity 'activity') by a
-- trigger, so the booking's history shows who changed what and when, with the
-- same rules as every other booking change.
--
-- Undo notes (nothing here changes existing data):
--   drop table public.ee_day_items; drop table public.ee_suppliers;
--   drop function public.ee_day_items_guard(); drop function public.ee_day_items_history();
--   drop function public.ee_suppliers_guard();
--   (and re-create ee_changes_entity_check / ee_recent_changes as in 010)

-- ---------------------------------------------------------------------------
-- 1. Suppliers
-- ---------------------------------------------------------------------------
create table if not exists public.ee_suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 120),
  kind text not null default 'other'
    check (kind in ('guide', 'driver', 'vehicle', 'operator', 'photographer', 'other')),
  phone text check (phone is null or length(phone) <= 40),
  notes text check (notes is null or length(notes) <= 1000),
  active boolean not null default true,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- The same name twice for the same kind is a duplicate, whatever the case.
create unique index if not exists ee_suppliers_name_kind_uq
  on public.ee_suppliers (lower(btrim(name)), kind);
create index if not exists ee_suppliers_kind_idx on public.ee_suppliers (kind, active);

create or replace function public.ee_suppliers_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  new.name := btrim(new.name);
  new.phone := nullif(btrim(coalesce(new.phone, '')), '');
  new.notes := nullif(btrim(coalesce(new.notes, '')), '');
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.created_at := now();
  else
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists ee_suppliers_guard_trg on public.ee_suppliers;
create trigger ee_suppliers_guard_trg before insert or update on public.ee_suppliers
  for each row execute function public.ee_suppliers_guard();
revoke all on function public.ee_suppliers_guard() from public, anon, authenticated;

alter table public.ee_suppliers enable row level security;
drop policy if exists ee_suppliers_select on public.ee_suppliers;
create policy ee_suppliers_select on public.ee_suppliers for select to authenticated
  using (public.ee_role() in ('admin', 'reservations', 'operations', 'inspector'));
drop policy if exists ee_suppliers_insert on public.ee_suppliers;
create policy ee_suppliers_insert on public.ee_suppliers for insert to authenticated
  with check (public.ee_role() in ('admin', 'operations'));
drop policy if exists ee_suppliers_update on public.ee_suppliers;
create policy ee_suppliers_update on public.ee_suppliers for update to authenticated
  using (public.ee_role() in ('admin', 'operations'))
  with check (public.ee_role() in ('admin', 'operations'));
-- No delete policy and no delete grant: a supplier is archived, never erased.
revoke all on public.ee_suppliers from public, anon, authenticated;
grant select, insert, update on public.ee_suppliers to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Activities of a service day
-- ---------------------------------------------------------------------------
create table if not exists public.ee_day_items (
  id uuid primary key default gen_random_uuid(),
  day_id uuid not null references public.ee_booking_days (id) on delete cascade,
  -- Copied from the day by the guard, so rules and history need no join.
  booking_id uuid not null references public.ee_bookings (id) on delete cascade,
  sort_order integer not null default 0,
  title text not null check (length(btrim(title)) between 1 and 200),
  start_time time,
  location text check (location is null or length(location) <= 300),
  pickup_time time,
  pickup_location text check (pickup_location is null or length(pickup_location) <= 300),
  description text check (description is null or length(description) <= 2000),
  instructions text check (instructions is null or length(instructions) <= 2000),
  status text not null default 'planned' check (status in ('planned', 'ready', 'done', 'cancelled')),
  guide_id uuid references public.ee_suppliers (id) on delete restrict,
  driver_id uuid references public.ee_suppliers (id) on delete restrict,
  vehicle_id uuid references public.ee_suppliers (id) on delete restrict,
  supplier_id uuid references public.ee_suppliers (id) on delete restrict,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ee_day_items_day_idx on public.ee_day_items (day_id, sort_order, start_time);
create index if not exists ee_day_items_booking_idx on public.ee_day_items (booking_id);
create index if not exists ee_day_items_guide_idx on public.ee_day_items (guide_id) where guide_id is not null;
create index if not exists ee_day_items_driver_idx on public.ee_day_items (driver_id) where driver_id is not null;
create index if not exists ee_day_items_vehicle_idx on public.ee_day_items (vehicle_id) where vehicle_id is not null;
create index if not exists ee_day_items_supplier_idx on public.ee_day_items (supplier_id) where supplier_id is not null;

-- Rules the screen cannot be trusted to keep:
--   * the booking always comes from the day, and a day cannot be swapped later;
--   * a guide must be a guide, a driver a driver, a vehicle a vehicle;
--   * an archived supplier cannot be newly picked (it may stay where it already is).
create or replace function public.ee_day_items_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking uuid;
  v_kind text;
  v_active boolean;
begin
  new.title := btrim(new.title);
  new.location := nullif(btrim(coalesce(new.location, '')), '');
  new.pickup_location := nullif(btrim(coalesce(new.pickup_location, '')), '');
  new.description := nullif(btrim(coalesce(new.description, '')), '');
  new.instructions := nullif(btrim(coalesce(new.instructions, '')), '');

  select d.booking_id into v_booking from public.ee_booking_days d where d.id = new.day_id;
  if v_booking is null then
    raise exception 'That service day does not exist.';
  end if;
  new.booking_id := v_booking;

  if new.guide_id is not null and (tg_op = 'INSERT' or new.guide_id is distinct from old.guide_id) then
    select s.kind, s.active into v_kind, v_active from public.ee_suppliers s where s.id = new.guide_id;
    if v_kind is distinct from 'guide' then raise exception 'The guide must be someone listed as a guide.'; end if;
    if not v_active then raise exception 'That guide is archived. Pick someone active.'; end if;
  end if;
  if new.driver_id is not null and (tg_op = 'INSERT' or new.driver_id is distinct from old.driver_id) then
    select s.kind, s.active into v_kind, v_active from public.ee_suppliers s where s.id = new.driver_id;
    if v_kind is distinct from 'driver' then raise exception 'The driver must be someone listed as a driver.'; end if;
    if not v_active then raise exception 'That driver is archived. Pick someone active.'; end if;
  end if;
  if new.vehicle_id is not null and (tg_op = 'INSERT' or new.vehicle_id is distinct from old.vehicle_id) then
    select s.kind, s.active into v_kind, v_active from public.ee_suppliers s where s.id = new.vehicle_id;
    if v_kind is distinct from 'vehicle' then raise exception 'The vehicle must be listed as a vehicle.'; end if;
    if not v_active then raise exception 'That vehicle is archived. Pick an active one.'; end if;
  end if;
  if new.supplier_id is not null and (tg_op = 'INSERT' or new.supplier_id is distinct from old.supplier_id) then
    select s.active into v_active from public.ee_suppliers s where s.id = new.supplier_id;
    if v_active is null then raise exception 'That supplier does not exist.'; end if;
    if not v_active then raise exception 'That supplier is archived. Pick an active one.'; end if;
  end if;

  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.created_at := now();
  else
    new.day_id := old.day_id;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists ee_day_items_guard_trg on public.ee_day_items;
create trigger ee_day_items_guard_trg before insert or update on public.ee_day_items
  for each row execute function public.ee_day_items_guard();
revoke all on function public.ee_day_items_guard() from public, anon, authenticated;

alter table public.ee_day_items enable row level security;
drop policy if exists ee_day_items_select on public.ee_day_items;
create policy ee_day_items_select on public.ee_day_items for select to authenticated
  using (public.ee_role() in ('admin', 'reservations', 'operations', 'inspector'));
drop policy if exists ee_day_items_insert on public.ee_day_items;
create policy ee_day_items_insert on public.ee_day_items for insert to authenticated
  with check (public.ee_role() in ('admin', 'reservations', 'operations'));
drop policy if exists ee_day_items_update on public.ee_day_items;
create policy ee_day_items_update on public.ee_day_items for update to authenticated
  using (public.ee_role() in ('admin', 'reservations', 'operations'))
  with check (public.ee_role() in ('admin', 'reservations', 'operations'));
-- Planning rows (not money, not a customer record): the three working roles may
-- remove one added by mistake. The history keeps what it was.
drop policy if exists ee_day_items_delete on public.ee_day_items;
create policy ee_day_items_delete on public.ee_day_items for delete to authenticated
  using (public.ee_role() in ('admin', 'reservations', 'operations'));
revoke all on public.ee_day_items from public, anon, authenticated;
grant select, insert, update, delete on public.ee_day_items to authenticated;

-- ---------------------------------------------------------------------------
-- 3. History: the same add-only ee_changes the booking already has
-- ---------------------------------------------------------------------------
alter table public.ee_changes drop constraint if exists ee_changes_entity_check;
alter table public.ee_changes add constraint ee_changes_entity_check
  check (entity in ('booking', 'day', 'lead', 'activity'));

create or replace function public.ee_day_items_history()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_name text := coalesce(public.ee_actor_name(), 'Database');
  v_role text := public.ee_role();
  v_booking uuid := case when tg_op = 'DELETE' then old.booking_id else new.booking_id end;
  v_day uuid := case when tg_op = 'DELETE' then old.day_id else new.day_id end;
  v_ref text;
  v_date date;
  v_title text;
  k text;
  v jsonb;
  o jsonb;
  v_old text;
  v_new text;
begin
  select b.ref into v_ref from public.ee_bookings b where b.id = v_booking;
  select d.service_date into v_date from public.ee_booking_days d where d.id = v_day;
  if v_ref is null then
    return null; -- the booking itself is gone: nothing to explain
  end if;
  if tg_op = 'INSERT' then
    insert into public.ee_changes (entity, booking_id, ref, day_date, kind, field, new_value, by_user, by_name, by_role)
    values ('activity', new.booking_id, v_ref, v_date, 'created', 'title', public.ee_change_text(new.title), auth.uid(), v_name, v_role);
    return null;
  end if;
  if tg_op = 'DELETE' then
    insert into public.ee_changes (entity, booking_id, ref, day_date, kind, field, old_value, by_user, by_name, by_role)
    values ('activity', old.booking_id, v_ref, v_date, 'removed', 'title', public.ee_change_text(old.title), auth.uid(), v_name, v_role);
    return null;
  end if;
  v_title := new.title;
  o := to_jsonb(old);
  for k, v in select key, value from jsonb_each(to_jsonb(new)) loop
    if k in ('updated_at', 'created_at', 'created_by', 'id', 'booking_id', 'day_id', 'sort_order') then
      continue;
    end if;
    if o -> k is distinct from v then
      v_old := o ->> k;
      v_new := v #>> '{}';
      -- Suppliers are shown by name, not by id.
      if k in ('guide_id', 'driver_id', 'vehicle_id', 'supplier_id') then
        select s.name into v_old from public.ee_suppliers s where s.id::text = o ->> k;
        select s.name into v_new from public.ee_suppliers s where s.id::text = v #>> '{}';
      end if;
      insert into public.ee_changes (entity, booking_id, ref, day_date, kind, field, old_value, new_value, by_user, by_name, by_role)
      values ('activity', new.booking_id, v_ref, v_date,
              case when k = 'status' then 'status' else 'changed' end,
              k, public.ee_change_text(v_old), public.ee_change_text(v_new), auth.uid(), v_name, v_role);
    end if;
  end loop;
  return null;
end;
$$;
drop trigger if exists ee_day_items_history_ins_trg on public.ee_day_items;
create trigger ee_day_items_history_ins_trg after insert on public.ee_day_items
  for each row execute function public.ee_day_items_history();
drop trigger if exists ee_day_items_history_upd_trg on public.ee_day_items;
create trigger ee_day_items_history_upd_trg after update on public.ee_day_items
  for each row execute function public.ee_day_items_history();
drop trigger if exists ee_day_items_history_del_trg on public.ee_day_items;
create trigger ee_day_items_history_del_trg after delete on public.ee_day_items
  for each row execute function public.ee_day_items_history();
revoke all on function public.ee_day_items_history() from public, anon, authenticated;

-- Operations' "Recent changes" panel also tells them about itinerary changes.
create or replace view public.ee_recent_changes
with (security_invoker = true) as
select
  c.id,
  c.created_at,
  c.booking_id,
  c.ref,
  c.entity,
  c.day_date,
  c.kind,
  c.field,
  c.old_value,
  c.new_value,
  c.by_name,
  c.by_role,
  b.status as booking_status,
  cl.name as customer_name,
  d.first_date,
  d.last_date
from public.ee_changes c
join public.ee_bookings b on b.id = c.booking_id
join public.ee_clients cl on cl.id = b.client_id
left join lateral (
  select min(x.service_date) as first_date, max(x.service_date) as last_date
  from public.ee_booking_days x
  where x.booking_id = b.id
) d on true
where c.entity in ('booking', 'day', 'activity');

revoke all on public.ee_recent_changes from public, anon, authenticated;
grant select on public.ee_recent_changes to authenticated;
