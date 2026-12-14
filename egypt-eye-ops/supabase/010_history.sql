-- 010_history.sql
--
-- Phase 3: history and timestamps. Purely additive.
--
--   1. Status timestamps on bookings (quoted_at, confirmed_at, completed_at,
--      cancelled_at). Stamped by the database when the status changes; nobody
--      can type or overwrite them. Earlier bookings simply have none ("not
--      recorded"): the past is never invented.
--   2. ee_changes: one add-only history for bookings, booking days and leads
--      (who, when, what, old value, new value). Written only by triggers.
--   3. Who may read it: the same people who may read the record itself, and
--      Operations never sees the money fields (price, deposit).
--   4. ee_recent_changes: a read-only view for the Operations "Recent changes"
--      panel (what Reservations changed on a booking Operations must deliver).
--
-- Undo notes (nothing here changes existing data):
--   drop view public.ee_recent_changes;
--   drop table public.ee_changes;
--   drop trigger ee_bookings_stamp_trg on public.ee_bookings; (and the three
--   *_history triggers, then the functions)
--   alter table public.ee_bookings drop column quoted_at, drop column
--   confirmed_at, drop column completed_at, drop column cancelled_at;

-- ---------------------------------------------------------------------------
-- 1. Status timestamps
-- ---------------------------------------------------------------------------
alter table public.ee_bookings add column if not exists quoted_at timestamptz;
alter table public.ee_bookings add column if not exists confirmed_at timestamptz;
alter table public.ee_bookings add column if not exists completed_at timestamptz;
alter table public.ee_bookings add column if not exists cancelled_at timestamptz;

-- Always derived here. Whatever a caller sends for these columns is discarded:
-- on insert they start empty, on update they keep their old value, and the one
-- that matches a NEW status is stamped with the time of the change.
create or replace function public.ee_bookings_stamp()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    new.quoted_at := null;
    new.confirmed_at := null;
    new.completed_at := null;
    new.cancelled_at := null;
  else
    new.quoted_at := old.quoted_at;
    new.confirmed_at := old.confirmed_at;
    new.completed_at := old.completed_at;
    new.cancelled_at := old.cancelled_at;
    if new.status is not distinct from old.status then
      return new;
    end if;
  end if;
  if new.status = 'quoted' then
    new.quoted_at := now();
  elsif new.status = 'confirmed' then
    new.confirmed_at := now();
  elsif new.status = 'completed' then
    new.completed_at := now();
  elsif new.status = 'cancelled' then
    new.cancelled_at := now();
  end if;
  return new;
end;
$$;
drop trigger if exists ee_bookings_stamp_trg on public.ee_bookings;
create trigger ee_bookings_stamp_trg before insert or update on public.ee_bookings
  for each row execute function public.ee_bookings_stamp();
revoke all on function public.ee_bookings_stamp() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. The history table (add-only)
-- ---------------------------------------------------------------------------
create table if not exists public.ee_changes (
  id uuid primary key default gen_random_uuid(),
  entity text not null check (entity in ('booking', 'day', 'lead')),
  -- No foreign keys on the record ids: history must outlive what it describes
  -- (a deleted day, for instance).
  booking_id uuid,
  lead_id uuid,
  ref text,
  day_date date,
  kind text not null check (kind in ('created', 'changed', 'status', 'removed')),
  field text,
  old_value text,
  new_value text,
  -- True for money (price, deposit): hidden from Operations by the policy.
  sensitive boolean not null default false,
  by_user uuid references auth.users (id) on delete set null,
  by_name text,
  by_role text,
  created_at timestamptz not null default now()
);
create index if not exists ee_changes_booking_idx on public.ee_changes (booking_id, created_at desc);
create index if not exists ee_changes_lead_idx on public.ee_changes (lead_id, created_at desc);
create index if not exists ee_changes_recent_idx on public.ee_changes (created_at desc);

-- Long free text is cut so one huge note cannot bloat the history.
create or replace function public.ee_change_text(p text)
returns text
language sql
immutable
set search_path = public, pg_temp
as $$
  select case when p is null or btrim(p) = '' then null
              when length(p) > 600 then left(p, 600) || '…'
              else p end
$$;

-- Bookings: created, status changes, and every other changed column.
create or replace function public.ee_bookings_history()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_name text := coalesce(public.ee_actor_name(), 'Database');
  v_role text := public.ee_role();
  k text;
  v jsonb;
  o jsonb;
begin
  if tg_op = 'INSERT' then
    insert into public.ee_changes (entity, booking_id, ref, kind, new_value, by_user, by_name, by_role)
    values ('booking', new.id, new.ref, 'created', new.status, auth.uid(), v_name, v_role);
    return null;
  end if;
  o := to_jsonb(old);
  for k, v in select key, value from jsonb_each(to_jsonb(new)) loop
    if k in ('updated_at', 'created_at', 'created_by', 'ref', 'balance_cents',
             'quoted_at', 'confirmed_at', 'completed_at', 'cancelled_at') then
      continue;
    end if;
    if o -> k is distinct from v then
      insert into public.ee_changes (entity, booking_id, ref, kind, field, old_value, new_value, sensitive, by_user, by_name, by_role)
      values ('booking', new.id, new.ref,
              case when k = 'status' then 'status' else 'changed' end,
              k, public.ee_change_text(o ->> k), public.ee_change_text(v #>> '{}'),
              k in ('total_cents', 'deposit_cents'),
              auth.uid(), v_name, v_role);
    end if;
  end loop;
  return null;
end;
$$;
drop trigger if exists ee_bookings_history_ins_trg on public.ee_bookings;
create trigger ee_bookings_history_ins_trg after insert on public.ee_bookings
  for each row execute function public.ee_bookings_history();
drop trigger if exists ee_bookings_history_upd_trg on public.ee_bookings;
create trigger ee_bookings_history_upd_trg after update on public.ee_bookings
  for each row execute function public.ee_bookings_history();

-- Booking days: added, changed, removed. Days created in the same transaction
-- as their booking are part of "booking created", not separate events.
create or replace function public.ee_booking_days_history()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_name text := coalesce(public.ee_actor_name(), 'Database');
  v_role text := public.ee_role();
  v_ref text;
  v_created timestamptz;
  v_booking uuid := case when tg_op = 'DELETE' then old.booking_id else new.booking_id end;
  k text;
  v jsonb;
  o jsonb;
begin
  select b.ref, b.created_at into v_ref, v_created from public.ee_bookings b where b.id = v_booking;
  if tg_op = 'INSERT' then
    if v_created is not distinct from now() then
      return null;
    end if;
    insert into public.ee_changes (entity, booking_id, ref, day_date, kind, field, new_value, by_user, by_name, by_role)
    values ('day', new.booking_id, v_ref, new.service_date, 'created', 'service_date', new.service_date::text, auth.uid(), v_name, v_role);
    return null;
  end if;
  if tg_op = 'DELETE' then
    -- A booking never disappears (no delete grant), so a missing booking row
    -- means the days went with some other cleanup: nothing to explain.
    if v_ref is null then
      return null;
    end if;
    insert into public.ee_changes (entity, booking_id, ref, day_date, kind, field, old_value, by_user, by_name, by_role)
    values ('day', old.booking_id, v_ref, old.service_date, 'removed', 'service_date', old.service_date::text, auth.uid(), v_name, v_role);
    return null;
  end if;
  o := to_jsonb(old);
  for k, v in select key, value from jsonb_each(to_jsonb(new)) loop
    if k in ('updated_at', 'created_at', 'id', 'booking_id') then
      continue;
    end if;
    if o -> k is distinct from v then
      insert into public.ee_changes (entity, booking_id, ref, day_date, kind, field, old_value, new_value, by_user, by_name, by_role)
      values ('day', new.booking_id, v_ref, new.service_date, 'changed', k,
              public.ee_change_text(o ->> k), public.ee_change_text(v #>> '{}'), auth.uid(), v_name, v_role);
    end if;
  end loop;
  return null;
end;
$$;
drop trigger if exists ee_booking_days_history_ins_trg on public.ee_booking_days;
create trigger ee_booking_days_history_ins_trg after insert on public.ee_booking_days
  for each row execute function public.ee_booking_days_history();
drop trigger if exists ee_booking_days_history_upd_trg on public.ee_booking_days;
create trigger ee_booking_days_history_upd_trg after update on public.ee_booking_days
  for each row execute function public.ee_booking_days_history();
drop trigger if exists ee_booking_days_history_del_trg on public.ee_booking_days;
create trigger ee_booking_days_history_del_trg after delete on public.ee_booking_days
  for each row execute function public.ee_booking_days_history();

-- Leads: created and every changed column. The follow-up list keeps its own
-- add-only history of contacts, so the two date columns that every contact
-- moves are not repeated here.
create or replace function public.ee_leads_history()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_name text := coalesce(public.ee_actor_name(), 'Database');
  v_role text := public.ee_role();
  k text;
  v jsonb;
  o jsonb;
begin
  if tg_op = 'INSERT' then
    insert into public.ee_changes (entity, lead_id, kind, new_value, by_user, by_name, by_role)
    values ('lead', new.id, 'created', new.status, auth.uid(), v_name, v_role);
    return null;
  end if;
  o := to_jsonb(old);
  for k, v in select key, value from jsonb_each(to_jsonb(new)) loop
    if k in ('updated_at', 'created_at', 'created_by', 'last_followup_on', 'next_followup_on', 'original_platform') then
      continue;
    end if;
    if o -> k is distinct from v then
      insert into public.ee_changes (entity, lead_id, kind, field, old_value, new_value, by_user, by_name, by_role)
      values ('lead', new.id, case when k = 'status' then 'status' else 'changed' end, k,
              public.ee_change_text(o ->> k), public.ee_change_text(v #>> '{}'), auth.uid(), v_name, v_role);
    end if;
  end loop;
  return null;
end;
$$;
drop trigger if exists ee_leads_history_ins_trg on public.ee_leads;
create trigger ee_leads_history_ins_trg after insert on public.ee_leads
  for each row execute function public.ee_leads_history();
drop trigger if exists ee_leads_history_upd_trg on public.ee_leads;
create trigger ee_leads_history_upd_trg after update on public.ee_leads
  for each row execute function public.ee_leads_history();

revoke all on function public.ee_change_text(text) from public, anon, authenticated;
revoke all on function public.ee_bookings_history() from public, anon, authenticated;
revoke all on function public.ee_booking_days_history() from public, anon, authenticated;
revoke all on function public.ee_leads_history() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Who may read it
--   booking / day rows: whoever may read bookings (admin, reservations,
--     operations, inspector); Operations never sees the sensitive (money) rows.
--   lead rows: whoever may read leads (admin, reservations, inspector).
--   Marketing and Photo Editor: nothing.
--   Nobody can insert, update or delete: only the triggers above write it.
-- ---------------------------------------------------------------------------
alter table public.ee_changes enable row level security;
drop policy if exists ee_changes_select on public.ee_changes;
create policy ee_changes_select on public.ee_changes for select to authenticated
  using (
    case
      when entity = 'lead' then public.ee_role() in ('admin', 'reservations', 'inspector')
      else public.ee_role() in ('admin', 'reservations', 'inspector')
        or (public.ee_role() = 'operations' and not sensitive)
    end
  );
revoke all on public.ee_changes from public, anon, authenticated;
grant select on public.ee_changes to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Recent changes for Operations (a read-only view on the same table)
--    security_invoker: the caller's own policies apply, so Operations gets the
--    non-money rows only and Marketing gets nothing.
-- ---------------------------------------------------------------------------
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
where c.entity in ('booking', 'day');

revoke all on public.ee_recent_changes from public, anon, authenticated;
grant select on public.ee_recent_changes to authenticated;
