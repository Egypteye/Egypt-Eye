-- 026: Pricing as a configurable responsibility inside Reservations, and a pricing-request queue.
--
-- Additive only. Nothing is dropped; no existing row changes.
--
--  * ee_responsibilities: who currently holds a responsibility (today only 'pricing'). Admin assigns
--    and ends it. An assignment is never deleted: ending it stamps who ended it and when, so the
--    history of who held the duty is the rows themselves.
--  * ee_can_quote(): may the signed-in person add an official quote?
--      - Admin: always.
--      - Reservations: yes while NO active person holds the Pricing responsibility (today's behaviour is
--        preserved until Admin assigns someone), and only the holder once someone does.
--      - everyone else: no.
--    The quote insert policy on ee_quotes now asks this function. SELECT is unchanged, and a quote is
--    still append-only (no update or delete exists).
--  * ee_pricing_requests: one pricing thread per inquiry (requested -> in progress -> quoted ->
--    revision requested -> quoted ...). The quote that answers it is the ordinary ee_quotes row, so a
--    submitted quote returns to the original inquiry and the append-only history is untouched.
--  * ee_pricing_events: append-only history of each step (who, when, note).
--
-- Writes to requests and events happen only through the functions below; the app has no direct write
-- grant on them.
--
-- Pending owner decisions this file deliberately does NOT touch: currency, how the queue is routed
-- when more than one person holds the duty (every holder sees every request), the visible inquiry
-- reference, notifications beyond the in-app queue.
--
-- Undo (nothing is deleted by this file):
--   drop trigger ee_quotes_answer_request_trg on ee_quotes; restore ee_quotes_insert from 015;
--   drop table ee_pricing_events, ee_pricing_requests, ee_responsibilities; drop the functions.

-- ---------------------------------------------------------------------------
-- 1. Responsibilities
-- ---------------------------------------------------------------------------
create table if not exists public.ee_responsibilities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.ee_staff (user_id) on delete restrict,
  kind text not null check (kind in ('pricing')),
  assigned_by uuid references auth.users (id) on delete set null,
  assigned_by_name text,
  assigned_at timestamptz not null default now(),
  ended_by uuid references auth.users (id) on delete set null,
  ended_by_name text,
  ended_at timestamptz,
  constraint ee_responsibilities_end_pair check ((ended_at is null) = (ended_by_name is null))
);
create unique index if not exists ee_responsibilities_one_active
  on public.ee_responsibilities (user_id, kind) where ended_at is null;

alter table public.ee_responsibilities enable row level security;
drop policy if exists ee_responsibilities_select on public.ee_responsibilities;
create policy ee_responsibilities_select on public.ee_responsibilities for select to authenticated
  using (public.ee_role() in ('admin', 'inspector') or user_id = auth.uid());
revoke all on public.ee_responsibilities from public, anon, authenticated;
grant select on public.ee_responsibilities to authenticated;

-- Does the signed-in person hold this responsibility right now?
create or replace function public.ee_holds(p_kind text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.ee_responsibilities r
    join public.ee_staff s on s.user_id = r.user_id and s.active
    where r.user_id = auth.uid() and r.kind = p_kind and r.ended_at is null
  )
$$;

-- Has anyone (an active staff member) been given the pricing duty?
create or replace function public.ee_pricing_configured()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.ee_responsibilities r
    join public.ee_staff s on s.user_id = r.user_id and s.active
    where r.kind = 'pricing' and r.ended_at is null
  )
$$;

create or replace function public.ee_can_quote()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case public.ee_role()
    when 'admin' then true
    when 'reservations' then (not public.ee_pricing_configured()) or public.ee_holds('pricing')
    else false
  end
$$;

-- The names of the people who currently hold the pricing duty, for the people who may see them.
create or replace function public.ee_pricing_holders()
returns table (user_id uuid, name text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select s.user_id, coalesce(nullif(btrim(s.name), ''), s.email)
  from public.ee_responsibilities r
  join public.ee_staff s on s.user_id = r.user_id and s.active
  where r.kind = 'pricing' and r.ended_at is null
    and public.ee_role() in ('admin', 'reservations', 'inspector')
  order by 2
$$;

-- Admin gives or takes back the pricing duty. Only a Reservations person can hold it (pricing is a
-- Reservations responsibility, not a department); Admin may always quote regardless.
create or replace function public.ee_set_pricing_holder(p_user uuid, p_on boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_target public.ee_staff;
begin
  if public.ee_role() is distinct from 'admin' then
    raise exception 'Only an admin can assign the pricing responsibility.';
  end if;
  select * into v_target from public.ee_staff s where s.user_id = p_user;
  if not found then
    raise exception 'That person is not on the team.';
  end if;
  if p_on then
    if not v_target.active or v_target.role <> 'reservations' then
      raise exception 'The pricing responsibility can be given to an active Reservations person.';
    end if;
    if not exists (select 1 from public.ee_responsibilities r where r.user_id = p_user and r.kind = 'pricing' and r.ended_at is null) then
      insert into public.ee_responsibilities (user_id, kind, assigned_by, assigned_by_name)
      values (p_user, 'pricing', auth.uid(), public.ee_actor_name());
    end if;
  else
    update public.ee_responsibilities
       set ended_at = now(), ended_by = auth.uid(), ended_by_name = public.ee_actor_name()
     where user_id = p_user and kind = 'pricing' and ended_at is null;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Who may add an official quote (the one permission this file tightens)
-- ---------------------------------------------------------------------------
drop policy if exists ee_quotes_insert on public.ee_quotes;
create policy ee_quotes_insert on public.ee_quotes for insert to authenticated
  with check (public.ee_can_quote());

-- ---------------------------------------------------------------------------
-- 3. Pricing requests and their history
-- ---------------------------------------------------------------------------
create table if not exists public.ee_pricing_requests (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.ee_leads (id) on delete restrict,
  status text not null default 'requested'
    check (status in ('requested', 'in_progress', 'quoted', 'revision_requested', 'cancelled')),
  priority text not null default 'normal' check (priority in ('normal', 'high', 'urgent')),
  needed_by date,
  requirements text check (requirements is null or length(requirements) <= 2000),
  itinerary_note text check (itinerary_note is null or length(itinerary_note) <= 1000),
  requested_by uuid references auth.users (id) on delete set null,
  requested_by_name text,
  requested_at timestamptz not null default now(),
  picked_by uuid references auth.users (id) on delete set null,
  picked_by_name text,
  picked_at timestamptz,
  quote_id uuid references public.ee_quotes (id) on delete restrict,
  quoted_at timestamptz,
  revision_count integer not null default 0,
  cancelled_reason text check (cancelled_reason is null or length(cancelled_reason) <= 500),
  updated_at timestamptz not null default now(),
  constraint ee_pricing_cancel_needs_reason check (status <> 'cancelled' or nullif(btrim(coalesce(cancelled_reason, '')), '') is not null)
);
-- One pricing thread per inquiry: a second price is a revision of the same request, not a new one.
create unique index if not exists ee_pricing_requests_one_per_lead
  on public.ee_pricing_requests (lead_id) where status <> 'cancelled';
create index if not exists ee_pricing_requests_queue_idx
  on public.ee_pricing_requests (status, needed_by) where status in ('requested', 'in_progress', 'revision_requested');

drop trigger if exists ee_pricing_requests_touch on public.ee_pricing_requests;
create trigger ee_pricing_requests_touch before update on public.ee_pricing_requests
  for each row execute function public.ee_touch();

create table if not exists public.ee_pricing_events (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.ee_pricing_requests (id) on delete restrict,
  kind text not null check (kind in ('requested', 'started', 'quoted', 'revision_requested', 'cancelled')),
  note text check (note is null or length(note) <= 2000),
  by_user uuid references auth.users (id) on delete set null,
  by_name text,
  at timestamptz not null default clock_timestamp()  -- real time, so steps in one transaction still order correctly
);
create index if not exists ee_pricing_events_request_idx on public.ee_pricing_events (request_id, at);

alter table public.ee_pricing_requests enable row level security;
alter table public.ee_pricing_events enable row level security;
drop policy if exists ee_pricing_requests_select on public.ee_pricing_requests;
create policy ee_pricing_requests_select on public.ee_pricing_requests for select to authenticated
  using (public.ee_role() in ('admin', 'reservations', 'inspector'));
drop policy if exists ee_pricing_events_select on public.ee_pricing_events;
create policy ee_pricing_events_select on public.ee_pricing_events for select to authenticated
  using (public.ee_role() in ('admin', 'reservations', 'inspector'));
revoke all on public.ee_pricing_requests, public.ee_pricing_events from public, anon, authenticated;
grant select on public.ee_pricing_requests, public.ee_pricing_events to authenticated;

-- Reservations or Admin asks for a price on an open inquiry.
create or replace function public.ee_request_pricing(
  p_lead uuid, p_priority text default 'normal', p_needed_by date default null,
  p_requirements text default null, p_itinerary_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_lead public.ee_leads;
  v_id uuid;
  v_req text := nullif(btrim(coalesce(p_requirements, '')), '');
  v_note text := nullif(btrim(coalesce(p_itinerary_note, '')), '');
begin
  if coalesce(public.ee_role(), '') not in ('admin', 'reservations') then
    raise exception 'Only Reservations or an admin can request a price.';
  end if;
  select * into v_lead from public.ee_leads l where l.id = p_lead;
  if not found then
    raise exception 'That inquiry does not exist.';
  end if;
  if v_lead.status <> 'open' then
    raise exception 'Prices can only be requested on an open inquiry.';
  end if;
  if coalesce(p_priority, 'normal') not in ('normal', 'high', 'urgent') then
    raise exception 'Unknown priority.';
  end if;
  if exists (select 1 from public.ee_pricing_requests r where r.lead_id = p_lead and r.status <> 'cancelled') then
    raise exception 'A pricing request already exists for this inquiry. Ask for a revision instead.';
  end if;
  insert into public.ee_pricing_requests (lead_id, priority, needed_by, requirements, itinerary_note, requested_by, requested_by_name)
  values (p_lead, coalesce(p_priority, 'normal'), p_needed_by, v_req, v_note, auth.uid(), public.ee_actor_name())
  returning id into v_id;
  insert into public.ee_pricing_events (request_id, kind, note, by_user, by_name)
  values (v_id, 'requested', v_req, auth.uid(), public.ee_actor_name());
  return v_id;
end;
$$;

-- The person who prices picks the request up (so the others can see it is being handled).
create or replace function public.ee_start_pricing(p_request uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v public.ee_pricing_requests;
begin
  if not public.ee_can_quote() then
    raise exception 'Only the person responsible for pricing, or an admin, can work on a pricing request.';
  end if;
  select * into v from public.ee_pricing_requests r where r.id = p_request for update;
  if not found then
    raise exception 'That pricing request does not exist.';
  end if;
  if v.status not in ('requested', 'revision_requested') then
    raise exception 'This request is not waiting to be started.';
  end if;
  update public.ee_pricing_requests
     set status = 'in_progress', picked_by = auth.uid(), picked_by_name = public.ee_actor_name(), picked_at = now()
   where id = p_request;
  insert into public.ee_pricing_events (request_id, kind, by_user, by_name)
  values (p_request, 'started', auth.uid(), public.ee_actor_name());
end;
$$;

-- Reservations (or Admin) asks for a revised price after the customer answered.
create or replace function public.ee_request_revision(p_request uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v public.ee_pricing_requests;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if coalesce(public.ee_role(), '') not in ('admin', 'reservations') then
    raise exception 'Only Reservations or an admin can ask for a revision.';
  end if;
  if v_note is null then
    raise exception 'Say what should change in the price.';
  end if;
  if length(v_note) > 2000 then
    raise exception 'The note is too long (2000 characters at most).';
  end if;
  select * into v from public.ee_pricing_requests r where r.id = p_request for update;
  if not found then
    raise exception 'That pricing request does not exist.';
  end if;
  if v.status <> 'quoted' then
    raise exception 'A revision can be requested once a price has been returned.';
  end if;
  update public.ee_pricing_requests
     set status = 'revision_requested', revision_count = revision_count + 1, picked_by = null, picked_by_name = null, picked_at = null
   where id = p_request;
  insert into public.ee_pricing_events (request_id, kind, note, by_user, by_name)
  values (p_request, 'revision_requested', v_note, auth.uid(), public.ee_actor_name());
end;
$$;

-- The requester (or Admin) withdraws a request that has not been answered yet; the reason is kept.
create or replace function public.ee_cancel_pricing_request(p_request uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v public.ee_pricing_requests;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if coalesce(public.ee_role(), '') not in ('admin', 'reservations') then
    raise exception 'Only Reservations or an admin can withdraw a pricing request.';
  end if;
  if v_reason is null then
    raise exception 'Give a reason for withdrawing the request.';
  end if;
  if length(v_reason) > 500 then
    raise exception 'The reason is too long (500 characters at most).';
  end if;
  select * into v from public.ee_pricing_requests r where r.id = p_request for update;
  if not found then
    raise exception 'That pricing request does not exist.';
  end if;
  if v.status not in ('requested', 'in_progress', 'revision_requested') then
    raise exception 'Only a request that has not been answered can be withdrawn.';
  end if;
  if public.ee_role() = 'reservations' and v.requested_by is distinct from auth.uid() then
    raise exception 'Only the person who asked, or an admin, can withdraw this request.';
  end if;
  update public.ee_pricing_requests set status = 'cancelled', cancelled_reason = v_reason where id = p_request;
  insert into public.ee_pricing_events (request_id, kind, note, by_user, by_name)
  values (p_request, 'cancelled', v_reason, auth.uid(), public.ee_actor_name());
end;
$$;

-- A quote saved on an inquiry answers its pricing request automatically, whichever screen saved it.
create or replace function public.ee_quotes_answer_request()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
begin
  select r.id into v_id
    from public.ee_pricing_requests r
   where r.lead_id = new.lead_id and r.status <> 'cancelled'
   for update;
  if v_id is null then
    return new;
  end if;
  update public.ee_pricing_requests
     set status = 'quoted', quote_id = new.id, quoted_at = now()
   where id = v_id;
  insert into public.ee_pricing_events (request_id, kind, note, by_user, by_name)
  values (v_id, 'quoted', new.note, new.created_by, new.created_by_name);
  return new;
end;
$$;
drop trigger if exists ee_quotes_answer_request_trg on public.ee_quotes;
create trigger ee_quotes_answer_request_trg after insert on public.ee_quotes
  for each row execute function public.ee_quotes_answer_request();

-- ---------------------------------------------------------------------------
-- 4. Permissions on the functions
-- ---------------------------------------------------------------------------
revoke all on function public.ee_holds(text) from public, anon;
revoke all on function public.ee_pricing_configured() from public, anon;
revoke all on function public.ee_can_quote() from public, anon;
revoke all on function public.ee_pricing_holders() from public, anon;
revoke all on function public.ee_set_pricing_holder(uuid, boolean) from public, anon;
revoke all on function public.ee_request_pricing(uuid, text, date, text, text) from public, anon;
revoke all on function public.ee_start_pricing(uuid) from public, anon;
revoke all on function public.ee_request_revision(uuid, text) from public, anon;
revoke all on function public.ee_cancel_pricing_request(uuid, text) from public, anon;
revoke all on function public.ee_quotes_answer_request() from public, anon, authenticated;
grant execute on function public.ee_holds(text) to authenticated;
grant execute on function public.ee_pricing_configured() to authenticated;
grant execute on function public.ee_can_quote() to authenticated;
grant execute on function public.ee_pricing_holders() to authenticated;
grant execute on function public.ee_set_pricing_holder(uuid, boolean) to authenticated;
grant execute on function public.ee_request_pricing(uuid, text, date, text, text) to authenticated;
grant execute on function public.ee_start_pricing(uuid) to authenticated;
grant execute on function public.ee_request_revision(uuid, text) to authenticated;
grant execute on function public.ee_cancel_pricing_request(uuid, text) to authenticated;
