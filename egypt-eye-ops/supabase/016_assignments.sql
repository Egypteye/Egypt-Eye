-- 016_assignments.sql
--
-- My Desk phase D2: tasks that ADMIN assigns to a person, once or on a
-- Daily / Weekly / Monthly schedule. Purely additive: no existing table,
-- column, policy or row is touched.
--
--   * ee_assignments: the task and its schedule (title, description, who, start
--     date, due date or end date, priority, recurrence). Only Admin creates or
--     edits one. Nobody deletes one: it is cancelled and stays on file.
--     The schedule (who, start, recurrence, weekday, month day) is frozen after
--     creation, so history can never be rewritten; to change a schedule, cancel
--     the task and add a new one.
--   * ee_assignment_done: ONE row per assignment per occurrence date = "this
--     person did it on that day". Add-only. The database stamps who and when.
--     Occurrences are COMPUTED from the schedule, never generated as rows, so a
--     recurring task can never be duplicated. Admin can void a mistaken
--     completion (reason required); the void is kept, and a fresh completion
--     becomes possible.
--   * A person sees only their own assignments and completions. Admin sees and
--     manages all; the Inspector reads all and changes nothing; the Photo Editor
--     and anyone not assigned sees nothing. Enforced by row-level security.
--   * Working days: a task never falls on the day off. Which weekday that is
--     has NOT been confirmed by the business yet, so it lives in ONE function
--     (ee_default_day_off, currently Friday) and is replaced by a per-person
--     setting in the attendance phase.
--
-- Undo notes (nothing here changes existing data):
--   drop function public.ee_assignment_people();
--   drop table public.ee_assignment_done; drop table public.ee_assignments;
--   drop function public.ee_assignment_done_guard(); drop function public.ee_assignments_guard();
--   drop function public.ee_assignment_occurs(text, date, smallint, smallint, date, date, date);
--   drop function public.ee_working_day_on_or_after(date); drop function public.ee_default_day_off();

-- ---------------------------------------------------------------------------
-- 1. Working days
-- ---------------------------------------------------------------------------
-- Weekday numbers follow Postgres: 0 = Sunday ... 6 = Saturday. Friday = 5.
create or replace function public.ee_default_day_off()
returns smallint
language sql
immutable
set search_path = public, pg_temp
as $$ select 5::smallint $$;
revoke all on function public.ee_default_day_off() from public, anon;
grant execute on function public.ee_default_day_off() to authenticated;

-- A date moved forward to the next working day (the same date if it is one).
create or replace function public.ee_working_day_on_or_after(p date)
returns date
language sql
immutable
set search_path = public, pg_temp
as $$
  select case when extract(dow from p)::smallint = public.ee_default_day_off() then p + 1 else p end
$$;
revoke all on function public.ee_working_day_on_or_after(date) from public, anon;
grant execute on function public.ee_working_day_on_or_after(date) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Does a schedule fall on this date? (the single place that decides)
-- ---------------------------------------------------------------------------
--   none:    exactly one date, the due date (or the start date if no due date)
--   daily:   every working day from the start date to the end date
--   weekly:  the chosen weekday (never the day off)
--   monthly: the chosen day of the month (a short month uses its last day);
--            a day off moves to the next working day
create or replace function public.ee_assignment_occurs(
  p_recurrence text, p_day date, p_weekday smallint, p_month_day smallint,
  p_start date, p_due date, p_ends date
)
returns boolean
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v_first date;
  v_prev date;
  v_sched date;
begin
  if p_day is null or p_start is null or p_day < p_start then return false; end if;
  if p_recurrence = 'none' then
    return p_day = coalesce(p_due, p_start);
  end if;
  if p_ends is not null and p_day > p_ends then return false; end if;
  if p_recurrence = 'daily' then
    return extract(dow from p_day)::smallint <> public.ee_default_day_off();
  elsif p_recurrence = 'weekly' then
    return p_weekday is not null and extract(dow from p_day)::smallint = p_weekday
       and p_weekday <> public.ee_default_day_off();
  elsif p_recurrence = 'monthly' then
    if p_month_day is null then return false; end if;
    -- This month's date, and last month's date if a day off pushed it over the month end.
    v_first := date_trunc('month', p_day)::date;
    v_sched := public.ee_working_day_on_or_after(
      v_first + (least(p_month_day, extract(day from (v_first + interval '1 month' - interval '1 day'))::int) - 1));
    if v_sched = p_day then return true; end if;
    v_first := (v_first - interval '1 month')::date;
    v_prev := public.ee_working_day_on_or_after(
      v_first + (least(p_month_day, extract(day from (v_first + interval '1 month' - interval '1 day'))::int) - 1));
    return v_prev = p_day;
  end if;
  return false;
end;
$$;
revoke all on function public.ee_assignment_occurs(text, date, smallint, smallint, date, date, date) from public, anon;
grant execute on function public.ee_assignment_occurs(text, date, smallint, smallint, date, date, date) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. The assignment
-- ---------------------------------------------------------------------------
create table if not exists public.ee_assignments (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 1 and 200),
  description text check (description is null or length(description) <= 2000),
  assigned_to uuid references auth.users (id) on delete set null,
  start_on date not null,
  -- One-off tasks: the due date. Recurring tasks: no due date, an optional end date.
  due_on date,
  ends_on date,
  priority text not null default 'normal' check (priority in ('urgent', 'high', 'normal', 'low')),
  recurrence text not null default 'none' check (recurrence in ('none', 'daily', 'weekly', 'monthly')),
  weekday smallint check (weekday is null or weekday between 0 and 6),
  month_day smallint check (month_day is null or month_day between 1 and 31),
  status text not null default 'active' check (status in ('active', 'cancelled')),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  cancelled_by uuid references auth.users (id) on delete set null,
  cancelled_at timestamptz,
  constraint ee_assignments_shape check (
    (recurrence = 'none'    and ends_on is null and weekday is null and month_day is null)
 or (recurrence = 'daily'   and due_on is null and weekday is null and month_day is null)
 or (recurrence = 'weekly'  and due_on is null and weekday is not null and month_day is null)
 or (recurrence = 'monthly' and due_on is null and weekday is null and month_day is not null)
  ),
  constraint ee_assignments_dates check (
    (due_on is null or due_on >= start_on) and (ends_on is null or ends_on >= start_on)
  )
);
create index if not exists ee_assignments_person_idx on public.ee_assignments (assigned_to) where status = 'active';

create or replace function public.ee_assignments_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  new.title := btrim(new.title);
  new.description := nullif(btrim(coalesce(new.description, '')), '');
  if tg_op = 'INSERT' then
    if new.assigned_to is null or not exists (
      select 1 from public.ee_staff s
      where s.user_id = new.assigned_to and s.active
        and s.role in ('admin', 'reservations', 'operations', 'marketing')
    ) then
      raise exception 'A task can only be given to an active Admin, Reservations, Operations or Marketing person.';
    end if;
    if new.recurrence = 'weekly' and new.weekday = public.ee_default_day_off() then
      raise exception 'A weekly task cannot fall on the day off.';
    end if;
    new.created_by := auth.uid();
    new.created_at := now();
    new.updated_at := now();
    new.status := 'active';
    new.cancelled_by := null;
    new.cancelled_at := null;
    return new;
  end if;
  -- The schedule and the person are frozen: history must stay true.
  if new.assigned_to is distinct from old.assigned_to and not (new.assigned_to is null and old.assigned_to is not null) then
    raise exception 'A task cannot be given to someone else. Cancel it and add a new one.';
  end if;
  if new.start_on is distinct from old.start_on
     or new.recurrence is distinct from old.recurrence
     or new.weekday is distinct from old.weekday
     or new.month_day is distinct from old.month_day then
    raise exception 'The schedule of a task cannot be changed. Cancel it and add a new one.';
  end if;
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  new.updated_at := now();
  if old.status = 'cancelled' and new.status <> 'cancelled' then
    raise exception 'A cancelled task stays cancelled. Add a new one.';
  end if;
  if new.status = 'cancelled' and old.status <> 'cancelled' then
    new.cancelled_by := auth.uid();
    new.cancelled_at := now();
  else
    new.cancelled_by := old.cancelled_by;
    new.cancelled_at := old.cancelled_at;
  end if;
  return new;
end;
$$;
drop trigger if exists ee_assignments_guard_trg on public.ee_assignments;
create trigger ee_assignments_guard_trg before insert or update on public.ee_assignments
  for each row execute function public.ee_assignments_guard();
revoke all on function public.ee_assignments_guard() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Completions (add-only; one per person per occurrence)
-- ---------------------------------------------------------------------------
create table if not exists public.ee_assignment_done (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.ee_assignments (id) on delete restrict,
  occurrence_on date not null,
  note text check (note is null or length(note) <= 500),
  done_by uuid default auth.uid() references auth.users (id) on delete set null,
  done_at timestamptz not null default now(),
  voided_at timestamptz,
  voided_by uuid references auth.users (id) on delete set null,
  void_reason text check (void_reason is null or length(btrim(void_reason)) between 1 and 300)
);
-- The duplicate-proof: at most one live completion per occurrence.
create unique index if not exists ee_assignment_done_once_idx
  on public.ee_assignment_done (assignment_id, occurrence_on) where voided_at is null;
create index if not exists ee_assignment_done_lookup_idx on public.ee_assignment_done (assignment_id, occurrence_on);

create or replace function public.ee_assignment_done_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  a public.ee_assignments;
  v_today date := (now() at time zone 'Africa/Cairo')::date;
begin
  if tg_op = 'INSERT' then
    select * into a from public.ee_assignments where id = new.assignment_id;
    if a.id is null or a.assigned_to is distinct from auth.uid() then
      raise exception 'Only the person a task is given to can complete it.';
    end if;
    if a.status <> 'active' then
      raise exception 'This task was cancelled.';
    end if;
    if new.occurrence_on > v_today then
      raise exception 'A task cannot be completed before its day.';
    end if;
    if not public.ee_assignment_occurs(a.recurrence, new.occurrence_on, a.weekday, a.month_day, a.start_on, a.due_on, a.ends_on) then
      raise exception 'That date is not one of this task''s days.';
    end if;
    new.note := nullif(btrim(coalesce(new.note, '')), '');
    new.done_by := auth.uid();
    new.done_at := now();
    new.voided_at := null;
    new.voided_by := null;
    new.void_reason := null;
    return new;
  end if;
  -- Update: the ONLY change allowed is an Admin voiding a completion, with a reason.
  if new.assignment_id is distinct from old.assignment_id
     or new.occurrence_on is distinct from old.occurrence_on
     or new.note is distinct from old.note
     or new.done_by is distinct from old.done_by
     or new.done_at is distinct from old.done_at then
    raise exception 'A completion cannot be edited.';
  end if;
  if old.voided_at is not null then
    raise exception 'This completion was already voided.';
  end if;
  if new.void_reason is null or length(btrim(new.void_reason)) = 0 then
    raise exception 'Give a reason for voiding a completion.';
  end if;
  new.void_reason := btrim(new.void_reason);
  new.voided_at := now();
  new.voided_by := auth.uid();
  return new;
end;
$$;
drop trigger if exists ee_assignment_done_guard_trg on public.ee_assignment_done;
create trigger ee_assignment_done_guard_trg before insert or update on public.ee_assignment_done
  for each row execute function public.ee_assignment_done_guard();
revoke all on function public.ee_assignment_done_guard() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. Row-level security. No delete policy anywhere: nothing is erased.
-- ---------------------------------------------------------------------------
alter table public.ee_assignments enable row level security;
drop policy if exists ee_assignments_select on public.ee_assignments;
create policy ee_assignments_select on public.ee_assignments for select to authenticated
  using (public.ee_role() in ('admin', 'inspector') or assigned_to = auth.uid());
drop policy if exists ee_assignments_insert on public.ee_assignments;
create policy ee_assignments_insert on public.ee_assignments for insert to authenticated
  with check (public.ee_role() = 'admin');
drop policy if exists ee_assignments_update on public.ee_assignments;
create policy ee_assignments_update on public.ee_assignments for update to authenticated
  using (public.ee_role() = 'admin') with check (public.ee_role() = 'admin');

alter table public.ee_assignment_done enable row level security;
drop policy if exists ee_assignment_done_select on public.ee_assignment_done;
create policy ee_assignment_done_select on public.ee_assignment_done for select to authenticated
  using (
    public.ee_role() in ('admin', 'inspector')
    or exists (select 1 from public.ee_assignments a where a.id = assignment_id and a.assigned_to = auth.uid())
  );
drop policy if exists ee_assignment_done_insert on public.ee_assignment_done;
create policy ee_assignment_done_insert on public.ee_assignment_done for insert to authenticated
  with check (
    public.ee_role() in ('admin', 'reservations', 'operations', 'marketing')
    and exists (select 1 from public.ee_assignments a where a.id = assignment_id and a.assigned_to = auth.uid())
  );
drop policy if exists ee_assignment_done_update on public.ee_assignment_done;
create policy ee_assignment_done_update on public.ee_assignment_done for update to authenticated
  using (public.ee_role() = 'admin') with check (public.ee_role() = 'admin');

revoke all on public.ee_assignments from public, anon, authenticated;
revoke all on public.ee_assignment_done from public, anon, authenticated;
grant select, insert, update on public.ee_assignments to authenticated;
grant select, insert, update on public.ee_assignment_done to authenticated;

-- ---------------------------------------------------------------------------
-- 6. The people a task can be given to (names only)
-- ---------------------------------------------------------------------------
-- Admin and the Inspector only. The Inspector cannot read the staff table, so
-- this is how an assignment list shows a name instead of an id. It returns no
-- email, role or phone: just who is on the team and whether they are active.
create or replace function public.ee_assignment_people()
returns table (user_id uuid, name text, active boolean)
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
    select s.user_id, coalesce(nullif(btrim(s.name), ''), s.email), s.active
    from public.ee_staff s
    where s.role in ('admin', 'reservations', 'operations', 'marketing')
    order by 2;
end;
$$;
revoke all on function public.ee_assignment_people() from public, anon;
grant execute on function public.ee_assignment_people() to authenticated;
