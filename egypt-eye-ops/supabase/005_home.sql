-- Egypt Eye Simple Ops — the Home page (migration 005)
--
-- Run AFTER 001 to 004. Everything here is new (or an added optional column);
-- nothing from the website, the old OS or earlier migrations is dropped.
--
-- WHAT THE HOME PAGE NEEDS
--   * a job title and a photo for each person (two optional columns on ee_staff)
--   * the company vision for 2027 (one row, written by management)
--   * objectives, for everyone / a department / one person, each person ticking
--     off their own
--   * announcements, for everyone / a department / chosen people
--   * extra missions with an optional bonus, taken by employees and reviewed by
--     management
--   * company events
--
-- WHO MAY DO WHAT (enforced here, not just on the screens)
--   * Everyone on the active team reads the vision and events, and sees only the
--     objectives, announcements and missions that are FOR them (everyone, their
--     department, or them by name).
--   * Only an admin ("management") writes vision, objectives, announcements,
--     missions and events, reviews missions and records bonus payment.
--   * An employee can only: tick or untick their OWN objective, take / show interest
--     in / withdraw from / submit a mission that is open to them, and set their OWN
--     photo. Those happen through the guarded functions at the bottom; the tables
--     themselves refuse a direct write.
--   * Nothing is deleted. Objectives, announcements and missions are closed or
--     archived. Bonus amounts are whole Egyptian pounds.
--   * "Department" is the person's role: admin = Management, reservations,
--     operations = On-Ground, marketing.

-- ---------------------------------------------------------------------------
-- 1. Job title and photo (both optional)
-- ---------------------------------------------------------------------------
alter table public.ee_staff
  add column if not exists job_title text check (job_title is null or length(job_title) <= 80),
  add column if not exists avatar_path text check (avatar_path is null or length(avatar_path) <= 200);

-- ---------------------------------------------------------------------------
-- 2. Vision (a single row)
-- ---------------------------------------------------------------------------
create table if not exists public.ee_vision (
  id smallint primary key default 1 check (id = 1),
  title text check (title is null or length(title) <= 120),
  body text check (body is null or length(body) <= 2000),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into public.ee_vision (id) values (1) on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- 3. Objectives (and who has ticked them off)
-- ---------------------------------------------------------------------------
create table if not exists public.ee_objectives (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) > 0 and length(title) <= 120),
  description text check (description is null or length(description) <= 600),
  scope text not null check (scope in ('company', 'department', 'person')),
  department text check (department in ('admin', 'reservations', 'operations', 'marketing')),
  assignee uuid references public.ee_staff (user_id) on delete cascade,
  due_on date,
  closed boolean not null default false,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  -- The audience columns must say exactly what the scope says.
  constraint ee_objectives_scope_fits check (
    (scope = 'company' and department is null and assignee is null)
    or (scope = 'department' and department is not null and assignee is null)
    or (scope = 'person' and assignee is not null and department is null)
  )
);
create index if not exists ee_objectives_open_idx on public.ee_objectives (closed, due_on);

create table if not exists public.ee_objective_done (
  objective_id uuid not null references public.ee_objectives (id) on delete cascade,
  user_id uuid not null references public.ee_staff (user_id) on delete cascade,
  done_at timestamptz not null default now(),
  primary key (objective_id, user_id)
);

-- ---------------------------------------------------------------------------
-- 4. Announcements
-- ---------------------------------------------------------------------------
create table if not exists public.ee_announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) > 0 and length(title) <= 120),
  body text not null check (length(btrim(body)) > 0 and length(body) <= 2000),
  important boolean not null default false,
  audience text not null check (audience in ('everyone', 'department', 'people')),
  department text check (department in ('admin', 'reservations', 'operations', 'marketing')),
  people uuid[] not null default '{}',
  archived boolean not null default false,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint ee_announcements_audience_fits check (
    (audience = 'everyone' and department is null and cardinality(people) = 0)
    or (audience = 'department' and department is not null and cardinality(people) = 0)
    or (audience = 'people' and department is null and cardinality(people) between 1 and 100)
  )
);
create index if not exists ee_announcements_recent_idx on public.ee_announcements (archived, created_at desc);

-- ---------------------------------------------------------------------------
-- 5. Extra missions, and each person's claim on one
-- ---------------------------------------------------------------------------
create table if not exists public.ee_missions (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) > 0 and length(title) <= 120),
  description text check (description is null or length(description) <= 1000),
  eligible text not null check (eligible in ('everyone', 'department', 'people')),
  department text check (department in ('admin', 'reservations', 'operations', 'marketing')),
  people uuid[] not null default '{}',
  -- Whole Egyptian pounds. Null = no bonus.
  bonus_egp integer check (bonus_egp is null or (bonus_egp >= 0 and bonus_egp <= 10000000)),
  deadline date,
  -- How many people may take it at once (a one-person job stays one person).
  max_takers smallint not null default 1 check (max_takers between 1 and 50),
  status text not null default 'open' check (status in ('open', 'closed')),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint ee_missions_eligible_fits check (
    (eligible = 'everyone' and department is null and cardinality(people) = 0)
    or (eligible = 'department' and department is not null and cardinality(people) = 0)
    or (eligible = 'people' and department is null and cardinality(people) between 1 and 100)
  )
);

create table if not exists public.ee_mission_claims (
  mission_id uuid not null references public.ee_missions (id) on delete cascade,
  user_id uuid not null references public.ee_staff (user_id) on delete cascade,
  state text not null check (state in ('interested', 'accepted', 'submitted', 'approved', 'rejected')),
  submission_note text check (submission_note is null or length(submission_note) <= 1000),
  review_note text check (review_note is null or length(review_note) <= 600),
  submitted_at timestamptz,
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users (id) on delete set null,
  bonus_paid_at timestamptz,
  bonus_paid_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (mission_id, user_id),
  -- A bonus can only have been paid on an approved mission.
  constraint ee_claims_paid_needs_approval check (bonus_paid_at is null or state = 'approved')
);

-- ---------------------------------------------------------------------------
-- 6. Events
-- ---------------------------------------------------------------------------
create table if not exists public.ee_events (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) > 0 and length(title) <= 120),
  starts_on date not null,
  note text check (note is null or length(note) <= 300),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists ee_events_date_idx on public.ee_events (starts_on);

-- ---------------------------------------------------------------------------
-- 7. Who may see what (helpers used by the rules below)
-- ---------------------------------------------------------------------------
create or replace function public.ee_cairo_today()
returns date language sql stable set search_path = public, pg_temp
as $$ select (now() at time zone 'Africa/Cairo')::date $$;

create or replace function public.ee_objective_for_me(o public.ee_objectives)
returns boolean language sql stable security definer set search_path = public, pg_temp
as $$
  select public.ee_role() is not null and (
    public.ee_role() = 'admin'
    or o.scope = 'company'
    or (o.scope = 'department' and o.department = public.ee_role())
    or (o.scope = 'person' and o.assignee = auth.uid())
  )
$$;

create or replace function public.ee_announcement_for_me(a public.ee_announcements)
returns boolean language sql stable security definer set search_path = public, pg_temp
as $$
  select public.ee_role() is not null and (
    public.ee_role() = 'admin'
    or (not a.archived and (
         a.audience = 'everyone'
         or (a.audience = 'department' and a.department = public.ee_role())
         or (a.audience = 'people' and auth.uid() = any (a.people))))
  )
$$;

create or replace function public.ee_mission_for_me(m public.ee_missions)
returns boolean language sql stable security definer set search_path = public, pg_temp
as $$
  select public.ee_role() is not null and (
    m.eligible = 'everyone'
    or (m.eligible = 'department' and m.department = public.ee_role())
    or (m.eligible = 'people' and auth.uid() = any (m.people))
  )
$$;

-- ---------------------------------------------------------------------------
-- 8. Row-level security
-- ---------------------------------------------------------------------------
alter table public.ee_vision enable row level security;
alter table public.ee_objectives enable row level security;
alter table public.ee_objective_done enable row level security;
alter table public.ee_announcements enable row level security;
alter table public.ee_missions enable row level security;
alter table public.ee_mission_claims enable row level security;
alter table public.ee_events enable row level security;

-- Vision: everyone on the team reads; admin writes.
drop policy if exists ee_vision_select on public.ee_vision;
create policy ee_vision_select on public.ee_vision for select to authenticated using (public.ee_role() is not null);
drop policy if exists ee_vision_update on public.ee_vision;
create policy ee_vision_update on public.ee_vision for update to authenticated
  using (public.ee_role() = 'admin') with check (public.ee_role() = 'admin');

-- Objectives: you see yours; admin sees and writes all.
drop policy if exists ee_objectives_select on public.ee_objectives;
create policy ee_objectives_select on public.ee_objectives for select to authenticated using (public.ee_objective_for_me(ee_objectives));
drop policy if exists ee_objectives_insert on public.ee_objectives;
create policy ee_objectives_insert on public.ee_objectives for insert to authenticated with check (public.ee_role() = 'admin');
drop policy if exists ee_objectives_update on public.ee_objectives;
create policy ee_objectives_update on public.ee_objectives for update to authenticated
  using (public.ee_role() = 'admin') with check (public.ee_role() = 'admin');

-- Who has ticked what: you see your own ticks, admin sees all. Written only by
-- ee_set_objective_done().
drop policy if exists ee_objective_done_select on public.ee_objective_done;
create policy ee_objective_done_select on public.ee_objective_done for select to authenticated
  using (user_id = auth.uid() or public.ee_role() = 'admin');

-- Announcements.
drop policy if exists ee_announcements_select on public.ee_announcements;
create policy ee_announcements_select on public.ee_announcements for select to authenticated using (public.ee_announcement_for_me(ee_announcements));
drop policy if exists ee_announcements_insert on public.ee_announcements;
create policy ee_announcements_insert on public.ee_announcements for insert to authenticated with check (public.ee_role() = 'admin');
drop policy if exists ee_announcements_update on public.ee_announcements;
create policy ee_announcements_update on public.ee_announcements for update to authenticated
  using (public.ee_role() = 'admin') with check (public.ee_role() = 'admin');

-- Missions: you see the ones open to you (admin sees all). Claims: your own, admin all.
drop policy if exists ee_missions_select on public.ee_missions;
create policy ee_missions_select on public.ee_missions for select to authenticated
  using (public.ee_role() = 'admin' or public.ee_mission_for_me(ee_missions));
drop policy if exists ee_missions_insert on public.ee_missions;
create policy ee_missions_insert on public.ee_missions for insert to authenticated with check (public.ee_role() = 'admin');
drop policy if exists ee_missions_update on public.ee_missions;
create policy ee_missions_update on public.ee_missions for update to authenticated
  using (public.ee_role() = 'admin') with check (public.ee_role() = 'admin');
drop policy if exists ee_mission_claims_select on public.ee_mission_claims;
create policy ee_mission_claims_select on public.ee_mission_claims for select to authenticated
  using (user_id = auth.uid() or public.ee_role() = 'admin');

-- Events.
drop policy if exists ee_events_select on public.ee_events;
create policy ee_events_select on public.ee_events for select to authenticated using (public.ee_role() is not null);
drop policy if exists ee_events_insert on public.ee_events;
create policy ee_events_insert on public.ee_events for insert to authenticated with check (public.ee_role() = 'admin');
drop policy if exists ee_events_update on public.ee_events;
create policy ee_events_update on public.ee_events for update to authenticated
  using (public.ee_role() = 'admin') with check (public.ee_role() = 'admin');
drop policy if exists ee_events_delete on public.ee_events;
create policy ee_events_delete on public.ee_events for delete to authenticated using (public.ee_role() = 'admin');

-- ---------------------------------------------------------------------------
-- 9. Privileges: reads for everyone signed in (the policies above narrow them),
--    writes only on the columns that may change.
-- ---------------------------------------------------------------------------
revoke all on public.ee_vision, public.ee_objectives, public.ee_objective_done,
              public.ee_announcements, public.ee_missions, public.ee_mission_claims, public.ee_events
  from public, anon, authenticated;

grant select on public.ee_vision, public.ee_objectives, public.ee_objective_done,
                public.ee_announcements, public.ee_missions, public.ee_mission_claims, public.ee_events
  to authenticated;

grant update (title, body, updated_by, updated_at) on public.ee_vision to authenticated;
-- The audience of an objective, announcement or mission is fixed when it is
-- created (to change it, close it and make a new one), so the update grants
-- below leave the audience columns out.
grant insert (title, description, scope, department, assignee, due_on) on public.ee_objectives to authenticated;
grant update (title, description, due_on, closed) on public.ee_objectives to authenticated;
grant insert (title, body, important, audience, department, people) on public.ee_announcements to authenticated;
grant update (title, body, important, archived) on public.ee_announcements to authenticated;
grant insert (title, description, eligible, department, people, bonus_egp, deadline, max_takers) on public.ee_missions to authenticated;
grant update (title, description, bonus_egp, deadline, max_takers, status) on public.ee_missions to authenticated;
grant insert (title, starts_on, note) on public.ee_events to authenticated;
grant update (title, starts_on, note) on public.ee_events to authenticated;
grant delete on public.ee_events to authenticated;

-- ---------------------------------------------------------------------------
-- 10. Guarded functions: the only way an employee changes anything
-- ---------------------------------------------------------------------------

-- Tick or untick your own objective.
create or replace function public.ee_set_objective_done(p_objective uuid, p_done boolean)
returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
declare o public.ee_objectives;
begin
  if public.ee_role() is null then raise exception 'You are not on the team.'; end if;
  select * into o from public.ee_objectives where id = p_objective;
  if not found or not public.ee_objective_for_me(o) then
    raise exception 'That objective is not assigned to you.';
  end if;
  if o.closed then raise exception 'That objective has been closed by management.'; end if;
  if p_done then
    insert into public.ee_objective_done (objective_id, user_id) values (p_objective, auth.uid())
    on conflict (objective_id, user_id) do nothing;
  else
    delete from public.ee_objective_done where objective_id = p_objective and user_id = auth.uid();
  end if;
end;
$$;

-- How many people have taken each mission (so "taken" can be shown without
-- showing who). Only for missions the caller can see.
create or replace function public.ee_missions_taken(p_ids uuid[])
returns table (mission_id uuid, taken integer)
language sql stable security definer set search_path = public, pg_temp
as $$
  select m.id, count(c.user_id)::int
  from public.ee_missions m
  left join public.ee_mission_claims c
    on c.mission_id = m.id and c.state in ('accepted', 'submitted', 'approved')
  where m.id = any (p_ids)
    and public.ee_role() is not null
    and (public.ee_role() = 'admin' or public.ee_mission_for_me(m))
  group by m.id
$$;

-- Show interest, take it, or withdraw.
create or replace function public.ee_mission_claim(p_mission uuid, p_action text)
returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
declare m public.ee_missions; c public.ee_mission_claims; v_taken int;
begin
  if public.ee_role() is null then raise exception 'You are not on the team.'; end if;
  if p_action not in ('interested', 'accepted', 'withdraw') then raise exception 'Unknown action.'; end if;
  select * into m from public.ee_missions where id = p_mission;
  if not found or not public.ee_mission_for_me(m) then
    raise exception 'That mission is not open to you.';
  end if;
  select * into c from public.ee_mission_claims where mission_id = p_mission and user_id = auth.uid();

  if p_action = 'withdraw' then
    if not found then return; end if;
    if c.state not in ('interested', 'accepted') then
      raise exception 'You have already handed this one in.';
    end if;
    delete from public.ee_mission_claims where mission_id = p_mission and user_id = auth.uid();
    return;
  end if;

  if m.status <> 'open' then raise exception 'This mission is closed.'; end if;
  if m.deadline is not null and m.deadline < public.ee_cairo_today() then
    raise exception 'The deadline for this mission has passed.';
  end if;
  if found and c.state not in ('interested', 'accepted') then
    raise exception 'You have already taken this one.';
  end if;
  if found and c.state = p_action then return; end if;

  if p_action = 'accepted' then
    select count(*) into v_taken from public.ee_mission_claims
      where mission_id = p_mission and user_id <> auth.uid() and state in ('accepted', 'submitted', 'approved');
    if v_taken >= m.max_takers then raise exception 'This mission is already taken.'; end if;
  end if;
  if found and p_action = 'interested' then
    raise exception 'You have already taken this one.';
  end if;

  insert into public.ee_mission_claims (mission_id, user_id, state) values (p_mission, auth.uid(), p_action)
  on conflict (mission_id, user_id) do update set state = excluded.state;
end;
$$;

-- Hand it in for review (again, after a rejection).
create or replace function public.ee_mission_submit(p_mission uuid, p_note text)
returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
declare c public.ee_mission_claims;
begin
  if public.ee_role() is null then raise exception 'You are not on the team.'; end if;
  select * into c from public.ee_mission_claims where mission_id = p_mission and user_id = auth.uid();
  if not found or c.state not in ('accepted', 'rejected') then
    raise exception 'Take the mission first, then hand it in.';
  end if;
  update public.ee_mission_claims
     set state = 'submitted', submission_note = nullif(btrim(p_note), ''),
         submitted_at = now(), review_note = null, reviewed_at = null, reviewed_by = null
   where mission_id = p_mission and user_id = auth.uid();
end;
$$;

-- Management: approve or reject a hand-in.
create or replace function public.ee_mission_review(p_mission uuid, p_user uuid, p_approve boolean, p_note text)
returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
declare c public.ee_mission_claims;
begin
  if public.ee_role() is distinct from 'admin' then raise exception 'Only management can review missions.'; end if;
  select * into c from public.ee_mission_claims where mission_id = p_mission and user_id = p_user;
  if not found or c.state <> 'submitted' then raise exception 'There is nothing to review there.'; end if;
  if not p_approve and nullif(btrim(p_note), '') is null then
    raise exception 'Say briefly why it was not approved, so they know what to fix.';
  end if;
  update public.ee_mission_claims
     set state = case when p_approve then 'approved' else 'rejected' end,
         review_note = nullif(btrim(p_note), ''), reviewed_at = now(), reviewed_by = auth.uid()
   where mission_id = p_mission and user_id = p_user;
end;
$$;

-- Management: record that the bonus has (or has not) been paid.
create or replace function public.ee_mission_bonus_paid(p_mission uuid, p_user uuid, p_paid boolean)
returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
declare c public.ee_mission_claims; m public.ee_missions;
begin
  if public.ee_role() is distinct from 'admin' then raise exception 'Only management can record bonus payments.'; end if;
  select * into c from public.ee_mission_claims where mission_id = p_mission and user_id = p_user;
  if not found or c.state <> 'approved' then raise exception 'Only an approved mission has a bonus to pay.'; end if;
  select * into m from public.ee_missions where id = p_mission;
  if m.bonus_egp is null then raise exception 'This mission has no bonus.'; end if;
  update public.ee_mission_claims
     set bonus_paid_at = case when p_paid then now() else null end,
         bonus_paid_by = case when p_paid then auth.uid() else null end
   where mission_id = p_mission and user_id = p_user;
end;
$$;

-- Management: a person's job title (shown on their welcome card).
create or replace function public.ee_set_staff_title(p_user uuid, p_title text)
returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if public.ee_role() is distinct from 'admin' then raise exception 'Only an admin can manage the team.'; end if;
  update public.ee_staff set job_title = nullif(btrim(p_title), '') where user_id = p_user;
  if not found then raise exception 'That person is not on the team.'; end if;
end;
$$;

-- Your own photo. The file itself lives in the private ee-avatars bucket, in a
-- folder named after you; this only records which file is yours.
create or replace function public.ee_set_my_avatar(p_path text)
returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if public.ee_role() is null then raise exception 'You are not on the team.'; end if;
  if p_path is not null and p_path not like auth.uid()::text || '/%' then
    raise exception 'That is not your photo.';
  end if;
  update public.ee_staff set avatar_path = p_path where user_id = auth.uid();
end;
$$;

revoke all on function public.ee_set_objective_done(uuid, boolean) from public, anon;
revoke all on function public.ee_missions_taken(uuid[]) from public, anon;
revoke all on function public.ee_mission_claim(uuid, text) from public, anon;
revoke all on function public.ee_mission_submit(uuid, text) from public, anon;
revoke all on function public.ee_mission_review(uuid, uuid, boolean, text) from public, anon;
revoke all on function public.ee_mission_bonus_paid(uuid, uuid, boolean) from public, anon;
revoke all on function public.ee_set_staff_title(uuid, text) from public, anon;
revoke all on function public.ee_set_my_avatar(text) from public, anon;
grant execute on function public.ee_set_objective_done(uuid, boolean) to authenticated;
grant execute on function public.ee_missions_taken(uuid[]) to authenticated;
grant execute on function public.ee_mission_claim(uuid, text) to authenticated;
grant execute on function public.ee_mission_submit(uuid, text) to authenticated;
grant execute on function public.ee_mission_review(uuid, uuid, boolean, text) to authenticated;
grant execute on function public.ee_mission_bonus_paid(uuid, uuid, boolean) to authenticated;
grant execute on function public.ee_set_staff_title(uuid, text) to authenticated;
grant execute on function public.ee_set_my_avatar(text) to authenticated;
-- The visibility helpers are used by the rules above, not called by the app.
revoke all on function public.ee_objective_for_me(public.ee_objectives) from public, anon;
revoke all on function public.ee_announcement_for_me(public.ee_announcements) from public, anon;
revoke all on function public.ee_mission_for_me(public.ee_missions) from public, anon;
grant execute on function public.ee_objective_for_me(public.ee_objectives) to authenticated;
grant execute on function public.ee_announcement_for_me(public.ee_announcements) to authenticated;
grant execute on function public.ee_mission_for_me(public.ee_missions) to authenticated;
revoke all on function public.ee_cairo_today() from public, anon;
grant execute on function public.ee_cairo_today() to authenticated;

-- ---------------------------------------------------------------------------
-- 11. Photos: a private bucket, a small file size, one folder per person.
--     Staff can look at photos; you can only add or remove your own.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ee-avatars', 'ee-avatars', false, 524288, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false, file_size_limit = 524288, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists ee_avatars_select on storage.objects;
create policy ee_avatars_select on storage.objects for select to authenticated
  using (bucket_id = 'ee-avatars' and public.ee_role() is not null);
drop policy if exists ee_avatars_insert on storage.objects;
create policy ee_avatars_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'ee-avatars' and public.ee_role() is not null and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists ee_avatars_update on storage.objects;
create policy ee_avatars_update on storage.objects for update to authenticated
  using (bucket_id = 'ee-avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'ee-avatars' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists ee_avatars_delete on storage.objects;
create policy ee_avatars_delete on storage.objects for delete to authenticated
  using (bucket_id = 'ee-avatars' and (storage.foldername(name))[1] = auth.uid()::text);
