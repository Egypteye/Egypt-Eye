-- Central Booking Register (migration 003).
--
-- The register is NOT a second table of bookings. It is a read-only view over
-- the real booking records, so a booking created or changed anywhere shows up
-- there with nothing typed twice. What the old paper checklist tracks that the
-- booking did not hold yet is added to the booking itself:
--
--   source          where this booking came from (Egypt Eye, TripAdvisor, ...)
--   photo_status    the old "Our Rate" tick: are the photos delivered?
--   camels, horses, running_horses
--                   the old "D.Date" boxes: animals used, supplied by outside
--                   suppliers, counted per booking.
--
-- Run after 001_schema.sql and 002_followups.sql. Safe to run twice.

-- ---------------------------------------------------------------------------
-- 1. The new facts, on the booking
-- ---------------------------------------------------------------------------
alter table public.ee_bookings
  add column if not exists source text,
  add column if not exists photo_status text not null default 'pending',
  add column if not exists camels integer not null default 0,
  add column if not exists horses integer not null default 0,
  add column if not exists running_horses integer not null default 0;

alter table public.ee_bookings drop constraint if exists ee_bookings_photo_status_check;
alter table public.ee_bookings
  add constraint ee_bookings_photo_status_check check (photo_status in ('pending', 'delivered'));

alter table public.ee_bookings drop constraint if exists ee_bookings_animals_check;
alter table public.ee_bookings
  add constraint ee_bookings_animals_check
  check (camels between 0 and 999 and horses between 0 and 999 and running_horses between 0 and 999);

-- ---------------------------------------------------------------------------
-- 2. Who may change them
--
-- Same guard as before with one more column locked for Operations: where a
-- booking came from is a sales fact. Operations CAN change photo_status and the
-- animal counts: delivering photos and using animals happen on the ground.
-- ---------------------------------------------------------------------------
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
        new.itinerary_url, new.notes, new.cancellation_reason, new.source)
       is distinct from
       (old.client_id, old.service_type, old.guests, old.total_cents, old.deposit_cents,
        old.itinerary_url, old.notes, old.cancellation_reason, old.source) then
      raise exception 'Operations can only change operations notes, photo delivery and animal counts, and mark a booking completed.';
    end if;
    if new.status is distinct from old.status
       and not (old.status in ('confirmed', 'completed') and new.status in ('confirmed', 'completed')) then
      raise exception 'Operations can only mark a confirmed booking completed.';
    end if;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. The register: one row per booking, read-only
--
-- security_invoker makes the view obey the caller's row-level security on the
-- real tables, so it shows exactly what that person may already see (everyone
-- on the team) and nothing to a stranger or a website customer.
-- "Where from" falls back to the client's own source when the booking has none.
-- "Assigned" gathers the names entered on the booking's days (the same
-- "Assigned to" box Operations fills in on the Today view).
-- ---------------------------------------------------------------------------
create or replace view public.ee_register
with (security_invoker = true) as
select
  b.id,
  b.ref,
  b.status,
  b.client_id,
  c.name as customer_name,
  coalesce(nullif(btrim(b.source), ''), nullif(btrim(c.source), '')) as source,
  b.service_type,
  b.guests,
  b.photo_status,
  b.camels,
  b.horses,
  b.running_horses,
  d.first_date,
  d.last_date,
  coalesce(d.day_count, 0) as day_count,
  d.assigned,
  b.created_at
from public.ee_bookings b
join public.ee_clients c on c.id = b.client_id
left join lateral (
  select
    min(x.service_date) as first_date,
    max(x.service_date) as last_date,
    count(*)::integer as day_count,
    string_agg(distinct nullif(btrim(x.assigned_to), ''), ', ' order by nullif(btrim(x.assigned_to), '')) as assigned
  from public.ee_booking_days x
  where x.booking_id = b.id
) d on true;

-- Start from nothing, then allow reading for signed-in people only.
revoke all on public.ee_register from public, anon, authenticated;
grant select on public.ee_register to authenticated;
