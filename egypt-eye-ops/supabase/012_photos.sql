-- 012_photos.sql
--
-- Phase 5: photo delivery. Additive: one new table, three new triggers on
-- ee_bookings, two new functions. Nothing is dropped or rewritten.
--
--   * ee_photo_jobs: one job per booking, with its own status (Not required,
--     Photos pending, Waiting for editing, Editing, Ready for review, Delivered),
--     a Google Drive link (just a URL: no photos live in the database), an
--     editor, notes and dates.
--   * The dates are stamped by the database when the status changes. Nobody types them.
--   * The Photo Editor has NO access to the table. They read and write through
--     two restricted functions that expose only: booking reference, customer
--     FIRST NAME, service dates and type, and the job's own fields. Never a
--     surname, phone, email, price, deposit or booking notes.
--   * ee_bookings.photo_status (pending/delivered, used by the Register and
--     the booking page) stays and is kept in step with the job both ways, so
--     no existing screen changes behaviour.
--   * A job is created when a booking becomes Confirmed or Completed. Existing
--     confirmed/completed bookings get one now (Delivered if they were already
--     marked delivered). Dates of the past are NOT invented: they show "not recorded".
--   * Nobody deletes a job.
--
-- Undo notes (nothing here changes existing data except photo_status mirroring):
--   drop trigger ee_bookings_photo_job_trg on public.ee_bookings;
--   drop trigger ee_bookings_photo_sync_trg on public.ee_bookings;
--   drop function public.ee_photo_update(uuid, text, text, text);
--   drop function public.ee_photo_queue();
--   drop table public.ee_photo_jobs;
--   drop function public.ee_photo_jobs_guard(); drop function public.ee_photo_jobs_mirror();
--   drop function public.ee_bookings_photo_sync(); drop function public.ee_bookings_photo_job();

create table if not exists public.ee_photo_jobs (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null unique references public.ee_bookings (id) on delete cascade,
  status text not null default 'photos_pending'
    check (status in ('not_required', 'photos_pending', 'waiting_for_editing', 'editing', 'ready_for_review', 'delivered')),
  drive_link text,
  editor_id uuid references auth.users (id) on delete set null,
  notes text check (notes is null or length(notes) <= 2000),
  editing_started_at timestamptz,
  completed_at timestamptz,
  delivered_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint ee_photo_jobs_drive_link_check
    check (drive_link is null or (length(drive_link) <= 500 and drive_link ~* '^https?://[^[:space:]]+$'))
);
create index if not exists ee_photo_jobs_status_idx on public.ee_photo_jobs (status);

-- What nobody may type, and the rules that keep a job honest.
create or replace function public.ee_photo_jobs_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  new.notes := nullif(btrim(coalesce(new.notes, '')), '');
  new.drive_link := nullif(btrim(coalesce(new.drive_link, '')), '');
  if new.editor_id is not null and (tg_op = 'INSERT' or new.editor_id is distinct from old.editor_id) then
    if not exists (select 1 from public.ee_staff s where s.user_id = new.editor_id and s.active and s.role = 'photo_editor') then
      raise exception 'The editor must be an active Photo Editor.';
    end if;
  end if;
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.created_at := now();
    new.updated_by := auth.uid();
    new.updated_at := now();
    -- Born with the status it was created with; the past is not invented.
    new.editing_started_at := null;
    new.completed_at := null;
    new.delivered_at := null;
    return new;
  end if;
  new.booking_id := old.booking_id;
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  new.updated_by := auth.uid();
  new.updated_at := now();
  new.editing_started_at := old.editing_started_at;
  new.completed_at := old.completed_at;
  new.delivered_at := old.delivered_at;
  if new.status is distinct from old.status then
    if new.status = 'editing' then
      new.editing_started_at := coalesce(old.editing_started_at, now());
      new.completed_at := null;
      if new.editor_id is null and public.ee_role() = 'photo_editor' then
        new.editor_id := auth.uid();
      end if;
    elsif new.status = 'ready_for_review' then
      new.completed_at := now();
    end if;
    if new.status = 'delivered' then
      new.delivered_at := now();
    else
      new.delivered_at := null;
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists ee_photo_jobs_guard_trg on public.ee_photo_jobs;
create trigger ee_photo_jobs_guard_trg before insert or update on public.ee_photo_jobs
  for each row execute function public.ee_photo_jobs_guard();
revoke all on function public.ee_photo_jobs_guard() from public, anon, authenticated;

-- Job -> booking: the booking's old photo_status mirrors the job (Delivered, or Pending).
-- 'ee.photo_sync' stops the two directions from calling each other.
create or replace function public.ee_photo_jobs_mirror()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare want text;
begin
  if coalesce(current_setting('ee.photo_sync', true), '') = '1' then
    return new;
  end if;
  want := case when new.status = 'delivered' then 'delivered' else 'pending' end;
  perform set_config('ee.photo_sync', '1', true);
  update public.ee_bookings set photo_status = want where id = new.booking_id and photo_status is distinct from want;
  perform set_config('ee.photo_sync', '', true);
  return new;
end;
$$;
drop trigger if exists ee_photo_jobs_mirror_trg on public.ee_photo_jobs;
create trigger ee_photo_jobs_mirror_trg after insert or update of status on public.ee_photo_jobs
  for each row execute function public.ee_photo_jobs_mirror();
revoke all on function public.ee_photo_jobs_mirror() from public, anon, authenticated;

-- Booking -> job: someone marks photos Delivered/Pending on the Register or the booking page.
create or replace function public.ee_bookings_photo_sync()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare j public.ee_photo_jobs;
begin
  if coalesce(current_setting('ee.photo_sync', true), '') = '1' or new.photo_status is not distinct from old.photo_status then
    return new;
  end if;
  select * into j from public.ee_photo_jobs where booking_id = new.id;
  if not found then
    return new;
  end if;
  perform set_config('ee.photo_sync', '1', true);
  if new.photo_status = 'delivered' and j.status <> 'delivered' then
    update public.ee_photo_jobs set status = 'delivered' where id = j.id;
  elsif new.photo_status = 'pending' and j.status = 'delivered' then
    -- Un-delivering sends the job back to review, not to the start.
    update public.ee_photo_jobs set status = 'ready_for_review' where id = j.id;
  end if;
  perform set_config('ee.photo_sync', '', true);
  return new;
end;
$$;
drop trigger if exists ee_bookings_photo_sync_trg on public.ee_bookings;
create trigger ee_bookings_photo_sync_trg after update of photo_status on public.ee_bookings
  for each row execute function public.ee_bookings_photo_sync();
revoke all on function public.ee_bookings_photo_sync() from public, anon, authenticated;

-- A confirmed (or completed) booking gets its photo job.
create or replace function public.ee_bookings_photo_job()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.status in ('confirmed', 'completed') then
    perform set_config('ee.photo_sync', '1', true);
    insert into public.ee_photo_jobs (booking_id, status)
    values (new.id, case when new.photo_status = 'delivered' then 'delivered' else 'photos_pending' end)
    on conflict (booking_id) do nothing;
    perform set_config('ee.photo_sync', '', true);
  end if;
  return new;
end;
$$;
drop trigger if exists ee_bookings_photo_job_trg on public.ee_bookings;
create trigger ee_bookings_photo_job_trg after insert or update of status on public.ee_bookings
  for each row execute function public.ee_bookings_photo_job();
revoke all on function public.ee_bookings_photo_job() from public, anon, authenticated;

-- Existing confirmed and completed bookings get a job now.
insert into public.ee_photo_jobs (booking_id, status)
select b.id, case when b.photo_status = 'delivered' then 'delivered' else 'photos_pending' end
from public.ee_bookings b
where b.status in ('confirmed', 'completed')
on conflict (booking_id) do nothing;

-- Row-level security: the team that works bookings reads and writes jobs; the Inspector reads.
-- Marketing and the Photo Editor have no table access at all; they use the functions below.
alter table public.ee_photo_jobs enable row level security;
drop policy if exists ee_photo_jobs_select on public.ee_photo_jobs;
create policy ee_photo_jobs_select on public.ee_photo_jobs for select to authenticated
  using (public.ee_role() in ('admin', 'reservations', 'operations', 'inspector'));
drop policy if exists ee_photo_jobs_insert on public.ee_photo_jobs;
create policy ee_photo_jobs_insert on public.ee_photo_jobs for insert to authenticated
  with check (public.ee_role() in ('admin', 'reservations', 'operations'));
drop policy if exists ee_photo_jobs_update on public.ee_photo_jobs;
create policy ee_photo_jobs_update on public.ee_photo_jobs for update to authenticated
  using (public.ee_role() in ('admin', 'reservations', 'operations'))
  with check (public.ee_role() in ('admin', 'reservations', 'operations'));
revoke all on public.ee_photo_jobs from public, anon, authenticated;
grant select, insert, update on public.ee_photo_jobs to authenticated;

-- The photo list. Everyone with a role may open it; each sees what their role allows:
--   * Photo Editor: every job except 'Not required', and ONLY the fields below
--     (first name, never a surname, phone or email).
--   * Marketing and the Inspector: all jobs, read only.
--   * Admin, Reservations, Operations: all jobs.
-- Cancelled bookings are left out. 'overdue' = the last service day has passed and the photos are not delivered.
create or replace function public.ee_photo_queue()
returns table (
  job_id uuid, ref text, first_name text, service_type text, first_date date, last_date date,
  booking_status text, status text, drive_link text, notes text, editor_name text,
  editing_started_at timestamptz, completed_at timestamptz, delivered_at timestamptz, overdue boolean
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare r text := public.ee_role();
begin
  if r is null then
    return;
  end if;
  return query
    select j.id, b.ref,
      case
        when c.name ~ '[0-9]{6,}' or position('@' in c.name) > 0 then 'Customer'
        else coalesce(nullif(split_part(btrim(c.name), ' ', 1), ''), 'Customer')
      end,
      b.service_type, d.first_date, d.last_date, b.status, j.status, j.drive_link, j.notes,
      nullif(btrim(coalesce(e.name, '')), ''),
      j.editing_started_at, j.completed_at, j.delivered_at,
      (d.last_date is not null and d.last_date < (now() at time zone 'Africa/Cairo')::date
        and j.status not in ('delivered', 'not_required'))
    from public.ee_photo_jobs j
    join public.ee_bookings b on b.id = j.booking_id
    join public.ee_clients c on c.id = b.client_id
    left join public.ee_staff e on e.user_id = j.editor_id
    left join lateral (
      select min(x.service_date) as first_date, max(x.service_date) as last_date
      from public.ee_booking_days x where x.booking_id = b.id
    ) d on true
    where b.status <> 'cancelled'
      and (r <> 'photo_editor' or j.status <> 'not_required')
    order by d.first_date nulls last, b.ref;
end;
$$;
revoke all on function public.ee_photo_queue() from public, anon;
grant execute on function public.ee_photo_queue() to authenticated;

-- What the Photo Editor can do. The only way they write anything.
create or replace function public.ee_photo_update(p_job uuid, p_status text, p_drive_link text, p_notes text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare j public.ee_photo_jobs; bstatus text;
begin
  if public.ee_role() is distinct from 'photo_editor' then
    raise exception 'Only the Photo Editor uses this.';
  end if;
  select * into j from public.ee_photo_jobs pj where pj.id = p_job;
  if found then
    select b.status into bstatus from public.ee_bookings b where b.id = j.booking_id;
  end if;
  if not found or bstatus = 'cancelled' or j.status = 'not_required' then
    raise exception 'That photo job could not be found.';
  end if;
  if j.status = 'delivered' then
    raise exception 'These photos are already delivered. Ask the team if something needs to change.';
  end if;
  if j.status = 'photos_pending' then
    raise exception 'The photos have not been received yet.';
  end if;
  if p_status is null or p_status not in ('waiting_for_editing', 'editing', 'ready_for_review') then
    raise exception 'You can set Waiting for editing, Editing or Ready for review. The team confirms delivery.';
  end if;
  update public.ee_photo_jobs set status = p_status, drive_link = p_drive_link, notes = p_notes where id = p_job;
end;
$$;
revoke all on function public.ee_photo_update(uuid, text, text, text) from public, anon;
grant execute on function public.ee_photo_update(uuid, text, text, text) to authenticated;
