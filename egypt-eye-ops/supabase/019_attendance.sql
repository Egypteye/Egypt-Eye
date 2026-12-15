-- 019_attendance.sql
--
-- My Desk phase D3: attendance. Purely additive: new tables and functions only;
-- no existing table, column, policy or row is touched.
--
--   * A login is NOT attendance. A person checks in and checks out on purpose
--     (two buttons). No location, no device or IP capture, no screenshots.
--   * ee_attendance: one row per session (check-in .. check-out). A person may
--     have several sessions in a day (a break). Rows are never deleted or edited
--     in place by anyone: the app has SELECT only; every write goes through the
--     functions below.
--   * Self check-in / check-out: only for an active Admin, Reservations,
--     Operations, Marketing or Photo Editor person, only for themselves, only at
--     the database's own clock. A check-in left open for more than 16 hours is
--     "stale": it counts for nothing and only Admin can fix it (a correction,
--     with a reason). The system never guesses a check-out time.
--   * Corrections: Admin only, a reason is required, the old and new times are
--     kept in ee_attendance_edits (add-only). Admin can add a missed session,
--     correct a session, or void a wrong one (kept, marked void, excluded from
--     totals).
--   * Who sees what: a person sees only their own sessions and corrections;
--     Admin sees all; the Inspector reads all and changes nothing; nobody else
--     sees anyone else's attendance. Enforced by row-level security.
--   * Day off: which weekday is the day off has NOT been confirmed by the
--     business. ee_attendance_settings holds it per person (Admin sets it);
--     a person with no row uses ee_default_day_off() (Friday, from 016).
--     Hours expected (7 per working day, 6 days = 42 a week) are shown in the
--     app as information only; nothing is enforced or deducted.
--
-- Undo notes (nothing here changes existing data):
--   drop function public.ee_attendance_people(); drop function public.ee_attendance_set_day_off(uuid, smallint);
--   drop function public.ee_attendance_void(uuid, text); drop function public.ee_attendance_correct(uuid, timestamptz, timestamptz, text);
--   drop function public.ee_attendance_add(uuid, timestamptz, timestamptz, text);
--   drop function public.ee_check_out(); drop function public.ee_check_in();
--   drop function public.ee_attendance_open_limit(); drop function public.ee_attendance_roles();
--   drop table public.ee_attendance_edits; drop table public.ee_attendance_settings; drop table public.ee_attendance;

-- ---------------------------------------------------------------------------
-- 1. Two small rules in one place each
-- ---------------------------------------------------------------------------
create or replace function public.ee_attendance_roles()
returns text[]
language sql
immutable
set search_path = public, pg_temp
as $$ select array['admin', 'reservations', 'operations', 'marketing', 'photo_editor']::text[] $$;
revoke all on function public.ee_attendance_roles() from public, anon;
grant execute on function public.ee_attendance_roles() to authenticated;

-- A check-in still open after this long is "stale" (the person forgot to check out).
create or replace function public.ee_attendance_open_limit()
returns interval
language sql
immutable
set search_path = public, pg_temp
as $$ select interval '16 hours' $$;
revoke all on function public.ee_attendance_open_limit() from public, anon;
grant execute on function public.ee_attendance_open_limit() to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Sessions
-- ---------------------------------------------------------------------------
create table if not exists public.ee_attendance (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete restrict,
  -- The Cairo date of the check-in. A session that runs past midnight counts on the day it began.
  work_date date not null,
  checked_in_at timestamptz not null,
  checked_out_at timestamptz,
  source text not null default 'self' check (source in ('self', 'admin')),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  voided_at timestamptz,
  voided_by uuid references auth.users (id) on delete set null,
  void_reason text check (void_reason is null or length(btrim(void_reason)) between 1 and 300),
  constraint ee_attendance_order check (checked_out_at is null or checked_out_at > checked_in_at)
);
create index if not exists ee_attendance_person_idx on public.ee_attendance (user_id, work_date);
create index if not exists ee_attendance_open_idx on public.ee_attendance (user_id) where checked_out_at is null and voided_at is null;

-- Every correction, add and void: add-only.
create table if not exists public.ee_attendance_edits (
  id uuid primary key default gen_random_uuid(),
  attendance_id uuid not null references public.ee_attendance (id) on delete restrict,
  kind text not null check (kind in ('add', 'correct', 'void')),
  old_in timestamptz,
  old_out timestamptz,
  new_in timestamptz,
  new_out timestamptz,
  reason text not null check (length(btrim(reason)) between 1 and 300),
  by_user uuid references auth.users (id) on delete set null,
  at timestamptz not null default now()
);
create index if not exists ee_attendance_edits_idx on public.ee_attendance_edits (attendance_id, at);

create table if not exists public.ee_attendance_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  day_off smallint not null check (day_off between 0 and 6),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 3. Row-level security: read only. All writes go through the functions.
-- ---------------------------------------------------------------------------
alter table public.ee_attendance enable row level security;
drop policy if exists ee_attendance_select on public.ee_attendance;
create policy ee_attendance_select on public.ee_attendance for select to authenticated
  using (public.ee_role() in ('admin', 'inspector') or (user_id = auth.uid() and public.ee_role() is not null));

alter table public.ee_attendance_edits enable row level security;
drop policy if exists ee_attendance_edits_select on public.ee_attendance_edits;
create policy ee_attendance_edits_select on public.ee_attendance_edits for select to authenticated
  using (
    public.ee_role() in ('admin', 'inspector')
    or exists (select 1 from public.ee_attendance a where a.id = attendance_id and a.user_id = auth.uid())
  );

alter table public.ee_attendance_settings enable row level security;
drop policy if exists ee_attendance_settings_select on public.ee_attendance_settings;
create policy ee_attendance_settings_select on public.ee_attendance_settings for select to authenticated
  using (public.ee_role() in ('admin', 'inspector') or user_id = auth.uid());

revoke all on public.ee_attendance from public, anon, authenticated;
revoke all on public.ee_attendance_edits from public, anon, authenticated;
revoke all on public.ee_attendance_settings from public, anon, authenticated;
grant select on public.ee_attendance to authenticated;
grant select on public.ee_attendance_edits to authenticated;
grant select on public.ee_attendance_settings to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Check in / check out (a person, for themselves)
-- ---------------------------------------------------------------------------
create or replace function public.ee_check_in()
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_role text := public.ee_role();
  v_now timestamptz := clock_timestamp();
  v_id uuid;
begin
  if auth.uid() is null or v_role is null or not (v_role = any (public.ee_attendance_roles())) then
    raise exception 'Attendance is for active team members.';
  end if;
  -- Two taps at once must never make two open sessions.
  perform pg_advisory_xact_lock(hashtext('ee_attendance:' || auth.uid()::text));
  if exists (
    select 1 from public.ee_attendance a
    where a.user_id = auth.uid() and a.checked_out_at is null and a.voided_at is null
      and a.checked_in_at > v_now - public.ee_attendance_open_limit()
  ) then
    raise exception 'You are already checked in.';
  end if;
  insert into public.ee_attendance (user_id, work_date, checked_in_at, source, created_by)
  values (auth.uid(), (v_now at time zone 'Africa/Cairo')::date, v_now, 'self', auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.ee_check_in() from public, anon;
grant execute on function public.ee_check_in() to authenticated;

create or replace function public.ee_check_out()
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_role text := public.ee_role();
  v_now timestamptz := clock_timestamp();
  r public.ee_attendance;
begin
  if auth.uid() is null or v_role is null or not (v_role = any (public.ee_attendance_roles())) then
    raise exception 'Attendance is for active team members.';
  end if;
  perform pg_advisory_xact_lock(hashtext('ee_attendance:' || auth.uid()::text));
  select * into r from public.ee_attendance a
  where a.user_id = auth.uid() and a.checked_out_at is null and a.voided_at is null
    and a.checked_in_at > v_now - public.ee_attendance_open_limit()
  order by a.checked_in_at desc limit 1 for update;
  if r.id is null then
    if exists (
      select 1 from public.ee_attendance a
      where a.user_id = auth.uid() and a.checked_out_at is null and a.voided_at is null
    ) then
      raise exception 'Your last check-in is more than 16 hours old. Ask Admin to correct it.';
    end if;
    raise exception 'You are not checked in.';
  end if;
  update public.ee_attendance
     set checked_out_at = greatest(v_now, r.checked_in_at + interval '1 millisecond')
   where id = r.id;
  return r.id;
end;
$$;
revoke all on function public.ee_check_out() from public, anon;
grant execute on function public.ee_check_out() to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Admin: add a missed session, correct one, void one, set a day off
-- ---------------------------------------------------------------------------
-- No two live, finished sessions of one person may overlap.
create or replace function public.ee_attendance_overlaps(p_user uuid, p_in timestamptz, p_out timestamptz, p_except uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.ee_attendance a
    where a.user_id = p_user and a.voided_at is null and a.checked_out_at is not null
      and a.id is distinct from p_except
      and a.checked_in_at < p_out and a.checked_out_at > p_in
  )
$$;
revoke all on function public.ee_attendance_overlaps(uuid, timestamptz, timestamptz, uuid) from public, anon, authenticated;

create or replace function public.ee_attendance_add(p_user uuid, p_in timestamptz, p_out timestamptz, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if public.ee_role() is distinct from 'admin' then
    raise exception 'Only Admin can add a missed session.';
  end if;
  if length(v_reason) = 0 then raise exception 'Give a reason.'; end if;
  if p_in is null or p_out is null or p_out <= p_in then
    raise exception 'The check-out must be after the check-in.';
  end if;
  if p_out > now() + interval '5 minutes' then
    raise exception 'A session cannot end in the future.';
  end if;
  if p_out - p_in > interval '24 hours' then
    raise exception 'A session cannot be longer than 24 hours.';
  end if;
  if not exists (select 1 from public.ee_staff s where s.user_id = p_user and s.role = any (public.ee_attendance_roles())) then
    raise exception 'Attendance is kept for Admin, Reservations, Operations, Marketing and Photo Editor people.';
  end if;
  if public.ee_attendance_overlaps(p_user, p_in, p_out, null) then
    raise exception 'That overlaps another session of this person.';
  end if;
  insert into public.ee_attendance (user_id, work_date, checked_in_at, checked_out_at, source, created_by)
  values (p_user, (p_in at time zone 'Africa/Cairo')::date, p_in, p_out, 'admin', auth.uid())
  returning id into v_id;
  insert into public.ee_attendance_edits (attendance_id, kind, new_in, new_out, reason, by_user)
  values (v_id, 'add', p_in, p_out, v_reason, auth.uid());
  return v_id;
end;
$$;
revoke all on function public.ee_attendance_add(uuid, timestamptz, timestamptz, text) from public, anon;
grant execute on function public.ee_attendance_add(uuid, timestamptz, timestamptz, text) to authenticated;

create or replace function public.ee_attendance_correct(p_id uuid, p_in timestamptz, p_out timestamptz, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  r public.ee_attendance;
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if public.ee_role() is distinct from 'admin' then
    raise exception 'Only Admin can correct attendance.';
  end if;
  if length(v_reason) = 0 then raise exception 'Give a reason.'; end if;
  select * into r from public.ee_attendance where id = p_id for update;
  if r.id is null then raise exception 'That session does not exist.'; end if;
  if r.voided_at is not null then raise exception 'A voided session cannot be corrected.'; end if;
  if p_in is null or p_out is null or p_out <= p_in then
    raise exception 'The check-out must be after the check-in.';
  end if;
  if p_out > now() + interval '5 minutes' then
    raise exception 'A session cannot end in the future.';
  end if;
  if p_out - p_in > interval '24 hours' then
    raise exception 'A session cannot be longer than 24 hours.';
  end if;
  if public.ee_attendance_overlaps(r.user_id, p_in, p_out, r.id) then
    raise exception 'That overlaps another session of this person.';
  end if;
  update public.ee_attendance
     set checked_in_at = p_in, checked_out_at = p_out,
         work_date = (p_in at time zone 'Africa/Cairo')::date
   where id = r.id;
  insert into public.ee_attendance_edits (attendance_id, kind, old_in, old_out, new_in, new_out, reason, by_user)
  values (r.id, 'correct', r.checked_in_at, r.checked_out_at, p_in, p_out, v_reason, auth.uid());
  return r.id;
end;
$$;
revoke all on function public.ee_attendance_correct(uuid, timestamptz, timestamptz, text) from public, anon;
grant execute on function public.ee_attendance_correct(uuid, timestamptz, timestamptz, text) to authenticated;

create or replace function public.ee_attendance_void(p_id uuid, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  r public.ee_attendance;
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if public.ee_role() is distinct from 'admin' then
    raise exception 'Only Admin can void a session.';
  end if;
  if length(v_reason) = 0 then raise exception 'Give a reason.'; end if;
  select * into r from public.ee_attendance where id = p_id for update;
  if r.id is null then raise exception 'That session does not exist.'; end if;
  if r.voided_at is not null then raise exception 'This session was already voided.'; end if;
  update public.ee_attendance
     set voided_at = now(), voided_by = auth.uid(), void_reason = v_reason
   where id = r.id;
  insert into public.ee_attendance_edits (attendance_id, kind, old_in, old_out, reason, by_user)
  values (r.id, 'void', r.checked_in_at, r.checked_out_at, v_reason, auth.uid());
  return r.id;
end;
$$;
revoke all on function public.ee_attendance_void(uuid, text) from public, anon;
grant execute on function public.ee_attendance_void(uuid, text) to authenticated;

create or replace function public.ee_attendance_set_day_off(p_user uuid, p_day smallint)
returns smallint
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if public.ee_role() is distinct from 'admin' then
    raise exception 'Only Admin can set a day off.';
  end if;
  if p_day is null or p_day < 0 or p_day > 6 then raise exception 'Pick a weekday.'; end if;
  if not exists (select 1 from public.ee_staff s where s.user_id = p_user and s.role = any (public.ee_attendance_roles())) then
    raise exception 'Attendance is kept for Admin, Reservations, Operations, Marketing and Photo Editor people.';
  end if;
  insert into public.ee_attendance_settings (user_id, day_off, updated_by, updated_at)
  values (p_user, p_day, auth.uid(), now())
  on conflict (user_id) do update set day_off = excluded.day_off, updated_by = auth.uid(), updated_at = now();
  return p_day;
end;
$$;
revoke all on function public.ee_attendance_set_day_off(uuid, smallint) from public, anon;
grant execute on function public.ee_attendance_set_day_off(uuid, smallint) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Who has attendance (names and role only), for Admin and the Inspector
-- ---------------------------------------------------------------------------
create or replace function public.ee_attendance_people()
returns table (user_id uuid, name text, role text, active boolean)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if public.ee_role() is null or public.ee_role() not in ('admin', 'inspector') then
    return;
  end if;
  return query
    select s.user_id, coalesce(nullif(btrim(s.name), ''), s.email), s.role::text, s.active
    from public.ee_staff s
    where s.role = any (public.ee_attendance_roles())
    order by 2;
end;
$$;
revoke all on function public.ee_attendance_people() from public, anon;
grant execute on function public.ee_attendance_people() to authenticated;
