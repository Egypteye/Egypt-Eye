-- 018: completion is recorded per service DAY, not only per booking.
--
-- Additive: three nullable columns on ee_booking_days, three triggers, three
-- functions. No existing row is changed and no existing status is rewritten.
-- Back up first (done as schema ee_backup_p9: ee_booking_days, ee_bookings).
-- Rollback: drop the triggers and functions below, then the three columns.
--
-- Why: until now only a whole booking could be "completed" (ee_bookings.status),
-- so a three-day trip could not show day one as done, and finishing one activity
-- was indistinguishable from finishing the trip. Completed Services is a VIEW of
-- these records: a service day counts as completed when it has completed_at, or
-- when its booking was already completed before this change (those old rows are
-- NOT rewritten; the view reads the booking status for them).
--
-- Rules, enforced here and not only on screen:
--   * A day is completed only through ee_complete_service_day(): Operations,
--     Reservations or Admin; the booking must be confirmed; the day must not be
--     in the future; it is stamped once with who and when.
--   * The booking becomes completed only when its last open day is completed.
--   * A booking cannot be set to completed while it still has a day in the future.
--     (Marking a booking completed also stamps its remaining past days.)
--   * Nobody can write the completion columns directly, and a completed day can
--     be neither moved nor deleted. An Admin can reopen one, with a reason.
--   * Every change is already written to ee_changes by the existing day trigger.

alter table public.ee_booking_days
  add column if not exists completed_at timestamptz,
  add column if not exists completed_by uuid,
  add column if not exists completed_by_name text;

create index if not exists ee_booking_days_completed_idx on public.ee_booking_days (completed_at) where completed_at is not null;

-- 1. Nobody writes the completion columns directly -----------------------------
create or replace function public.ee_days_completion_guard()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  -- current_user is the database role running the statement: "authenticated" for a
  -- person using the app, the function owner inside ee_complete_service_day.
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.completed_at is not null or new.completed_by is not null or new.completed_by_name is not null then
      raise exception 'A new day cannot start out completed. Mark it completed once it has happened.';
    end if;
    return new;
  end if;
  if (new.completed_at, new.completed_by, new.completed_by_name) is distinct from (old.completed_at, old.completed_by, old.completed_by_name) then
    raise exception 'Use "Mark this day completed". The completion record cannot be edited directly.';
  end if;
  if old.completed_at is not null and new.service_date is distinct from old.service_date then
    raise exception 'A completed day cannot be moved. Its date is part of the record.';
  end if;
  return new;
end
$$;
drop trigger if exists ee_booking_days_completion_guard_trg on public.ee_booking_days;
create trigger ee_booking_days_completion_guard_trg before insert or update on public.ee_booking_days
  for each row execute function public.ee_days_completion_guard();

create or replace function public.ee_days_completed_delete_guard()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if old.completed_at is not null and current_user in ('authenticated', 'anon') then
    raise exception 'A completed day cannot be deleted. It is part of the record of work done.';
  end if;
  return old;
end
$$;
drop trigger if exists ee_booking_days_completed_delete_trg on public.ee_booking_days;
create trigger ee_booking_days_completed_delete_trg before delete on public.ee_booking_days
  for each row execute function public.ee_days_completed_delete_guard();

-- 2. Mark one day completed -----------------------------------------------------
create or replace function public.ee_complete_service_day(p_day uuid)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  d public.ee_booking_days;
  b public.ee_bookings;
  v_today date := (now() at time zone 'Africa/Cairo')::date;
  v_open int;
begin
  if coalesce(public.ee_role(), '') not in ('admin', 'reservations', 'operations') then
    raise exception 'Only operations, reservations or an admin can mark a day completed.';
  end if;
  select * into d from public.ee_booking_days where id = p_day for update;
  if d.id is null then
    raise exception 'That day does not exist.';
  end if;
  select * into b from public.ee_bookings where id = d.booking_id for update;
  if b.status <> 'confirmed' then
    raise exception 'Only a confirmed booking has days to complete (this one is %).', b.status;
  end if;
  if d.completed_at is not null then
    raise exception 'This day is already marked completed.';
  end if;
  if d.service_date > v_today then
    raise exception 'This day has not happened yet.';
  end if;

  update public.ee_booking_days
     set completed_at = now(), completed_by = auth.uid(), completed_by_name = coalesce(public.ee_actor_name(), 'Database')
   where id = d.id;

  select count(*) into v_open from public.ee_booking_days where booking_id = b.id and completed_at is null;
  if v_open = 0 then
    update public.ee_bookings set status = 'completed' where id = b.id;
    return 'booking';
  end if;
  return 'day';
end
$$;
revoke all on function public.ee_complete_service_day(uuid) from public, anon;
grant execute on function public.ee_complete_service_day(uuid) to authenticated;

-- 3. Admin only: reopen a day that was marked completed by mistake -------------
create or replace function public.ee_reopen_service_day(p_day uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  d public.ee_booking_days;
  b public.ee_bookings;
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if coalesce(public.ee_role(), '') <> 'admin' then
    raise exception 'Only an admin can reopen a completed day.';
  end if;
  if v_reason = '' then
    raise exception 'Give a reason for reopening the day.';
  end if;
  select * into d from public.ee_booking_days where id = p_day for update;
  if d.id is null then
    raise exception 'That day does not exist.';
  end if;
  if d.completed_at is null then
    raise exception 'This day is not marked completed.';
  end if;
  select * into b from public.ee_bookings where id = d.booking_id for update;
  update public.ee_booking_days set completed_at = null, completed_by = null, completed_by_name = null where id = d.id;
  if b.status = 'completed' then
    update public.ee_bookings set status = 'confirmed' where id = b.id;
  end if;
  insert into public.ee_changes (entity, booking_id, ref, day_date, kind, field, old_value, new_value, by_user, by_name, by_role)
  values ('day', b.id, b.ref, d.service_date, 'changed', 'completion reopened', to_char(d.completed_at at time zone 'Africa/Cairo', 'YYYY-MM-DD HH24:MI'), v_reason,
          auth.uid(), coalesce(public.ee_actor_name(), 'Database'), public.ee_role());
end
$$;
revoke all on function public.ee_reopen_service_day(uuid, text) from public, anon;
grant execute on function public.ee_reopen_service_day(uuid, text) to authenticated;

-- 4. A booking is completed only when nothing is still to come ------------------
--    (a BEFORE trigger, so it cannot be bypassed from the app), and completing it
--    stamps its remaining days so the per-day record stays complete.
create or replace function public.ee_bookings_completion_guard()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_today date := (now() at time zone 'Africa/Cairo')::date;
begin
  if new.status = 'completed' and old.status is distinct from 'completed' then
    if exists (select 1 from public.ee_booking_days d where d.booking_id = new.id and d.service_date > v_today) then
      raise exception 'This booking still has days that have not happened yet. Move or remove them before marking it completed.';
    end if;
  end if;
  return new;
end
$$;
drop trigger if exists ee_bookings_completion_guard_trg on public.ee_bookings;
create trigger ee_bookings_completion_guard_trg before update on public.ee_bookings
  for each row execute function public.ee_bookings_completion_guard();

create or replace function public.ee_bookings_stamp_days()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.status = 'completed' and old.status is distinct from 'completed' then
    update public.ee_booking_days
       set completed_at = now(), completed_by = auth.uid(), completed_by_name = coalesce(public.ee_actor_name(), 'Database')
     where booking_id = new.id and completed_at is null;
  end if;
  return null;
end
$$;
drop trigger if exists ee_bookings_stamp_days_trg on public.ee_bookings;
create trigger ee_bookings_stamp_days_trg after update on public.ee_bookings
  for each row execute function public.ee_bookings_stamp_days();

-- 5. Completed Services for people who may not read bookings (Marketing, Photo
--    Editor): the finished work with no surname, phone, money or notes. -----------
create or replace function public.ee_completed_services(p_from date default null, p_to date default null)
returns table (
  day_id uuid,
  ref text,
  first_name text,
  service_date date,
  service_type text,
  location text,
  photo_status text,
  booking_done boolean
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select d.id, b.ref, split_part(btrim(c.name), ' ', 1), d.service_date, b.service_type, d.location, b.photo_status::text,
         b.status = 'completed'
  from public.ee_booking_days d
  join public.ee_bookings b on b.id = d.booking_id
  left join public.ee_clients c on c.id = b.client_id
  where public.ee_role() in ('admin', 'reservations', 'operations', 'marketing', 'inspector', 'photo_editor')
    and (d.completed_at is not null or b.status = 'completed')
    and (p_from is null or d.service_date >= p_from)
    and (p_to is null or d.service_date <= p_to)
  order by d.service_date desc, b.ref
  limit 1000
$$;
revoke all on function public.ee_completed_services(date, date) from public, anon;
grant execute on function public.ee_completed_services(date, date) to authenticated;
