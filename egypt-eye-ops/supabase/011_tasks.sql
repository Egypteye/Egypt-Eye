-- 011_tasks.sql
--
-- Phase 4: department tasks. Purely additive.
--
-- A task is for work that has NO home on a record ("prepare content for
-- Tuesday's shoot"). Follow-ups, service days and photo jobs are not tasks;
-- they already live on their records and show on the calendar from there.
--
--   * ee_tasks: department, title, optional date and time, assignee, status
--     (todo / done / cancelled), optional links to a lead, booking or customer.
--   * A person sees and works their OWN department's tasks. Admin sees and
--     works all of them; the Inspector reads all and changes nothing; the Photo
--     Editor sees none. Enforced by row-level security, not by the screens.
--   * Nobody deletes a task: it is cancelled, and stays on file.
--   * Who completed it and when is stamped by the database, never typed.
--   * A task never changes a booking or a lead (it holds links only).
--
-- Undo notes (nothing here changes existing data):
--   drop function public.ee_task_assignees(text);
--   drop table public.ee_tasks;
--   drop function public.ee_tasks_guard(); drop function public.ee_my_department();

-- The department a signed-in person works in: the one set on their staff row,
-- else the one that matches their role. Null for Inspector, Photo Editor, and
-- anyone whose department is Sales (which has no tasks yet).
create or replace function public.ee_my_department()
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(s.department, case when s.role in ('reservations', 'operations', 'marketing') then s.role end)
  from public.ee_staff s
  where s.user_id = auth.uid() and s.active
$$;
revoke all on function public.ee_my_department() from public, anon;
grant execute on function public.ee_my_department() to authenticated;

create table if not exists public.ee_tasks (
  id uuid primary key default gen_random_uuid(),
  department text not null check (department in ('reservations', 'operations', 'marketing')),
  title text not null check (length(btrim(title)) between 1 and 200),
  notes text check (notes is null or length(notes) <= 2000),
  due_on date,
  due_time time,
  assigned_to uuid references auth.users (id) on delete set null,
  status text not null default 'todo' check (status in ('todo', 'done', 'cancelled')),
  -- Links only. Deleting the other record never deletes the task.
  lead_id uuid references public.ee_leads (id) on delete set null,
  booking_id uuid references public.ee_bookings (id) on delete set null,
  client_id uuid references public.ee_clients (id) on delete set null,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_by uuid references auth.users (id) on delete set null,
  completed_at timestamptz,
  constraint ee_tasks_time_needs_date check (due_time is null or due_on is not null)
);
create index if not exists ee_tasks_dept_due_idx on public.ee_tasks (department, due_on);
create index if not exists ee_tasks_assignee_idx on public.ee_tasks (assigned_to) where status = 'todo';

-- What nobody may type, and the rules that keep a task honest.
create or replace function public.ee_tasks_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  new.title := btrim(new.title);
  new.notes := nullif(btrim(coalesce(new.notes, '')), '');
  if new.assigned_to is not null then
    -- Only an active person of the task's own department (or an Admin) can be given it.
    if not exists (
      select 1 from public.ee_staff s
      where s.user_id = new.assigned_to and s.active
        and s.role in ('admin', 'reservations', 'operations', 'marketing')
        and (s.role = 'admin' or coalesce(s.department, s.role) = new.department)
    ) then
      raise exception 'A task can only be given to an active person in its own department.';
    end if;
  end if;
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.created_at := now();
    new.updated_at := now();
    new.status := 'todo';
    new.completed_by := null;
    new.completed_at := null;
    return new;
  end if;
  new.department := old.department;
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  new.updated_at := now();
  if new.status is distinct from old.status then
    if new.status = 'done' then
      new.completed_by := auth.uid();
      new.completed_at := now();
    else
      new.completed_by := null;
      new.completed_at := null;
    end if;
  else
    new.completed_by := old.completed_by;
    new.completed_at := old.completed_at;
  end if;
  return new;
end;
$$;
drop trigger if exists ee_tasks_guard_trg on public.ee_tasks;
create trigger ee_tasks_guard_trg before insert or update on public.ee_tasks
  for each row execute function public.ee_tasks_guard();
revoke all on function public.ee_tasks_guard() from public, anon, authenticated;

-- The people a task in this department can be given to (names only).
-- Callable by Admin and by members of that department.
create or replace function public.ee_task_assignees(p_department text)
returns table (user_id uuid, name text)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if p_department is null or p_department not in ('reservations', 'operations', 'marketing') then
    raise exception 'Unknown department.';
  end if;
  if public.ee_role() is distinct from 'admin' and public.ee_my_department() is distinct from p_department then
    return;
  end if;
  return query
    select s.user_id, coalesce(nullif(btrim(s.name), ''), s.email)
    from public.ee_staff s
    where s.active
      and s.role in ('admin', 'reservations', 'operations', 'marketing')
      and (s.role = 'admin' or coalesce(s.department, s.role) = p_department)
    order by 2;
end;
$$;
revoke all on function public.ee_task_assignees(text) from public, anon;
grant execute on function public.ee_task_assignees(text) to authenticated;

-- Row-level security. No delete policy: a task is cancelled, never erased.
alter table public.ee_tasks enable row level security;
drop policy if exists ee_tasks_select on public.ee_tasks;
create policy ee_tasks_select on public.ee_tasks for select to authenticated
  using (
    public.ee_role() in ('admin', 'inspector')
    or (public.ee_role() in ('reservations', 'operations', 'marketing') and department = public.ee_my_department())
  );
drop policy if exists ee_tasks_insert on public.ee_tasks;
create policy ee_tasks_insert on public.ee_tasks for insert to authenticated
  with check (
    public.ee_role() = 'admin'
    or (public.ee_role() in ('reservations', 'operations', 'marketing') and department = public.ee_my_department())
  );
drop policy if exists ee_tasks_update on public.ee_tasks;
create policy ee_tasks_update on public.ee_tasks for update to authenticated
  using (
    public.ee_role() = 'admin'
    or (public.ee_role() in ('reservations', 'operations', 'marketing') and department = public.ee_my_department())
  )
  with check (
    public.ee_role() = 'admin'
    or (public.ee_role() in ('reservations', 'operations', 'marketing') and department = public.ee_my_department())
  );

revoke all on public.ee_tasks from public, anon, authenticated;
grant select, insert, update on public.ee_tasks to authenticated;
