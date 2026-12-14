-- Egypt Eye Simple Ops — follow-up list (migration 002)
--
-- The digital version of the paper "Follow Up List": people who have asked
-- about a trip but have not booked yet. Run AFTER 001_schema.sql. Everything
-- here is new (ee_leads, ee_lead_followups and the functions below); nothing
-- from 001, the website or the old OS is changed or dropped.
--
-- WHO MAY SEE IT: admin and reservations only. Operations works from confirmed
-- bookings and has no reason to see sales enquiries, so the database shows
-- them nothing.
--
-- HOW THE RECORDS BEHAVE
--  * A follow-up record (ee_leads) is open, booked or closed. Nothing is ever
--    deleted: a record that did not book stays on file and can be reopened.
--  * Every follow-up is a row in ee_lead_followups. That table can only be
--    ADDED TO. No one can edit or delete a past entry, so the history is
--    what actually happened. A mistake is corrected by adding a new entry.
--  * "Last follow-up" is worked out by the database from that history; it is
--    never typed in, so it cannot disagree with it.
--  * Status, client link and booking link can only be changed through the
--    functions at the bottom, which also write the history entry. The tables'
--    column permissions do not allow a direct change.

-- ---------------------------------------------------------------------------
-- Follow-up records
-- ---------------------------------------------------------------------------
create table if not exists public.ee_leads (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) > 0),
  phone text,
  email text,
  country text,
  -- WhatsApp, Instagram, Facebook, Email, Website… (the app offers the list)
  platform text,
  -- The date of the request. Defaults to today in Cairo, not in UTC.
  request_date date not null default ((now() at time zone 'Africa/Cairo')::date),
  interested_in text,
  -- "September, 10 days": when they want to travel and for how long. Free text
  -- because that is how people say it ("TBD 2027").
  travel_timing text,
  pax integer check (pax is null or (pax >= 1 and pax <= 500)),
  itinerary_status text not null default 'not_sent'
    check (itinerary_status in ('not_sent', 'sent', 'revised')),
  -- Worked out from ee_lead_followups by a trigger; never written directly.
  last_followup_on date,
  next_followup_on date,
  status text not null default 'open' check (status in ('open', 'booked', 'closed')),
  closed_reason text,
  notes text,
  client_id uuid references public.ee_clients (id) on delete restrict,
  booking_id uuid references public.ee_bookings (id) on delete restrict,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Closing a record without saying why leaves nobody able to explain it later.
  constraint ee_leads_closed_needs_reason
    check (status <> 'closed' or nullif(btrim(closed_reason), '') is not null),
  -- "Booked" means a real booking and its client are attached.
  constraint ee_leads_booked_needs_links
    check (status <> 'booked' or (client_id is not null and booking_id is not null)),
  -- Only an open record has a reminder date; a finished one must not nag.
  constraint ee_leads_only_open_has_next
    check (status = 'open' or next_followup_on is null)
);
create index if not exists ee_leads_next_idx on public.ee_leads (next_followup_on) where status = 'open';
create index if not exists ee_leads_status_idx on public.ee_leads (status);
create index if not exists ee_leads_name_idx on public.ee_leads (lower(name));
create index if not exists ee_leads_client_idx on public.ee_leads (client_id);
-- One booking belongs to at most one follow-up record.
create unique index if not exists ee_leads_one_per_booking on public.ee_leads (booking_id) where booking_id is not null;

drop trigger if exists ee_leads_touch on public.ee_leads;
create trigger ee_leads_touch before update on public.ee_leads
  for each row execute function public.ee_touch();

-- ---------------------------------------------------------------------------
-- Follow-up history: add-only.
-- ---------------------------------------------------------------------------
create table if not exists public.ee_lead_followups (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.ee_leads (id) on delete restrict,
  -- followup: the team contacted them. The others record what happened to the
  -- record itself, so the history tells the whole story in one list.
  kind text not null default 'followup'
    check (kind in ('followup', 'closed', 'reopened', 'client', 'booked')),
  done_on date not null,
  note text,
  itinerary_status text check (itinerary_status is null or itinerary_status in ('not_sent', 'sent', 'revised')),
  -- The next follow-up date that was set at the time.
  next_followup_on date,
  by_user uuid default auth.uid() references auth.users (id) on delete set null,
  -- Who, as a name that survives even if the login is later removed.
  by_name text,
  created_at timestamptz not null default now()
);
create index if not exists ee_lead_followups_lead_idx on public.ee_lead_followups (lead_id, done_on desc, created_at desc);

-- Keeps ee_leads.last_followup_on equal to the newest real follow-up.
-- SECURITY DEFINER because the column is not writable by the app's users.
create or replace function public.ee_lead_followup_after_insert()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.ee_leads l
     set last_followup_on = (
       select max(f.done_on) from public.ee_lead_followups f
        where f.lead_id = new.lead_id and f.kind = 'followup')
   where l.id = new.lead_id;
  return null;
end;
$$;
drop trigger if exists ee_lead_followups_after_insert_trg on public.ee_lead_followups;
create trigger ee_lead_followups_after_insert_trg after insert on public.ee_lead_followups
  for each row execute function public.ee_lead_followup_after_insert();

-- ---------------------------------------------------------------------------
-- Functions the app calls. All are SECURITY DEFINER with the role check at the
-- top, because the app's users are deliberately not allowed to write status,
-- links or history directly.
-- ---------------------------------------------------------------------------

-- Record a follow-up: adds the history entry and sets the next date, in one go.
create or replace function public.ee_log_followup(
  p_lead uuid,
  p_done_on date,
  p_note text,
  p_itinerary text,
  p_next date
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_lead public.ee_leads;
  v_today date := (now() at time zone 'Africa/Cairo')::date;
  v_name text;
begin
  if coalesce(public.ee_role(), '') not in ('admin', 'reservations') then
    raise exception 'Only reservations or an admin can record follow-ups.';
  end if;
  select * into v_lead from public.ee_leads where id = p_lead for update;
  if not found then
    raise exception 'That follow-up record does not exist.';
  end if;
  if v_lead.status = 'booked' then
    raise exception 'This record is already booked, so it needs no more follow-ups.';
  elsif v_lead.status <> 'open' then
    raise exception 'This record is closed, so it cannot take a new follow-up. Reopen it first.';
  end if;
  if p_done_on is null then
    raise exception 'The follow-up date is required.';
  end if;
  if p_done_on > v_today then
    raise exception 'A follow-up cannot be dated in the future.';
  end if;
  if p_next is not null and p_next < p_done_on then
    raise exception 'The next follow-up cannot be before this one.';
  end if;
  if p_itinerary is not null and p_itinerary not in ('not_sent', 'sent', 'revised') then
    raise exception 'Unknown itinerary status.';
  end if;

  select coalesce(nullif(btrim(s.name), ''), s.email) into v_name from public.ee_staff s where s.user_id = auth.uid();

  insert into public.ee_lead_followups (lead_id, kind, done_on, note, itinerary_status, next_followup_on, by_name)
  values (p_lead, 'followup', p_done_on, nullif(btrim(p_note), ''), coalesce(p_itinerary, v_lead.itinerary_status), p_next, v_name);

  update public.ee_leads
     set itinerary_status = coalesce(p_itinerary, itinerary_status),
         next_followup_on = p_next
   where id = p_lead;
end;
$$;

-- The customer is not going ahead (for now). Kept on file; can be reopened.
create or replace function public.ee_close_lead(p_lead uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_lead public.ee_leads;
  v_name text;
begin
  if coalesce(public.ee_role(), '') not in ('admin', 'reservations') then
    raise exception 'Only reservations or an admin can close a follow-up record.';
  end if;
  if nullif(btrim(p_reason), '') is null then
    raise exception 'Give a reason when closing a follow-up record.';
  end if;
  select * into v_lead from public.ee_leads where id = p_lead for update;
  if not found then
    raise exception 'That follow-up record does not exist.';
  end if;
  if v_lead.status <> 'open' then
    raise exception 'Only an open record can be closed.';
  end if;
  select coalesce(nullif(btrim(s.name), ''), s.email) into v_name from public.ee_staff s where s.user_id = auth.uid();

  update public.ee_leads
     set status = 'closed', closed_reason = btrim(p_reason), next_followup_on = null
   where id = p_lead;
  insert into public.ee_lead_followups (lead_id, kind, done_on, note, by_name)
  values (p_lead, 'closed', (now() at time zone 'Africa/Cairo')::date, btrim(p_reason), v_name);
end;
$$;

-- Back on the list, with a new reminder date.
create or replace function public.ee_reopen_lead(p_lead uuid, p_next date)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_lead public.ee_leads;
  v_name text;
begin
  if coalesce(public.ee_role(), '') not in ('admin', 'reservations') then
    raise exception 'Only reservations or an admin can reopen a follow-up record.';
  end if;
  select * into v_lead from public.ee_leads where id = p_lead for update;
  if not found then
    raise exception 'That follow-up record does not exist.';
  end if;
  if v_lead.status <> 'closed' then
    raise exception 'Only a closed record can be reopened.';
  end if;
  select coalesce(nullif(btrim(s.name), ''), s.email) into v_name from public.ee_staff s where s.user_id = auth.uid();

  update public.ee_leads
     set status = 'open', closed_reason = null, next_followup_on = p_next
   where id = p_lead;
  insert into public.ee_lead_followups (lead_id, kind, done_on, note, next_followup_on, by_name)
  values (p_lead, 'reopened', (now() at time zone 'Africa/Cairo')::date, null, p_next, v_name);
end;
$$;

-- Attach a client profile: an existing one (p_client), or, if p_client is null,
-- a new one made from this record so nothing is typed twice.
create or replace function public.ee_set_lead_client(p_lead uuid, p_client uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_lead public.ee_leads;
  v_client public.ee_clients;
  v_id uuid;
  v_name text;
  v_note text;
begin
  if coalesce(public.ee_role(), '') not in ('admin', 'reservations') then
    raise exception 'Only reservations or an admin can link a client profile.';
  end if;
  select * into v_lead from public.ee_leads where id = p_lead for update;
  if not found then
    raise exception 'That follow-up record does not exist.';
  end if;
  if v_lead.booking_id is not null then
    raise exception 'This record is already booked, so its client cannot be changed.';
  end if;
  if p_client is null and v_lead.client_id is not null then
    return v_lead.client_id;
  end if;
  select coalesce(nullif(btrim(s.name), ''), s.email) into v_name from public.ee_staff s where s.user_id = auth.uid();

  if p_client is null then
    insert into public.ee_clients (name, phone, email, country, source)
    values (v_lead.name, v_lead.phone, v_lead.email, v_lead.country, v_lead.platform)
    returning id into v_id;
    v_note := 'Client profile created from this record.';
  else
    select * into v_client from public.ee_clients where id = p_client;
    if not found then
      raise exception 'That client does not exist.';
    end if;
    if v_client.archived then
      raise exception 'That client is archived. Restore them first, or choose another.';
    end if;
    v_id := p_client;
    v_note := 'Linked to the existing client profile: ' || v_client.name || '.';
  end if;

  update public.ee_leads set client_id = v_id where id = p_lead;
  insert into public.ee_lead_followups (lead_id, kind, done_on, note, by_name)
  values (p_lead, 'client', (now() at time zone 'Africa/Cairo')::date, v_note, v_name);
  return v_id;
end;
$$;

-- Mark the record Booked and connect it to a booking (by reference, EE-0001).
create or replace function public.ee_link_lead_booking(p_lead uuid, p_ref text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_lead public.ee_leads;
  v_booking public.ee_bookings;
  v_name text;
begin
  if coalesce(public.ee_role(), '') not in ('admin', 'reservations') then
    raise exception 'Only reservations or an admin can link a booking.';
  end if;
  select * into v_lead from public.ee_leads where id = p_lead for update;
  if not found then
    raise exception 'That follow-up record does not exist.';
  end if;
  if v_lead.status = 'booked' then
    raise exception 'This record is already marked as booked.';
  end if;
  select * into v_booking from public.ee_bookings where ref = upper(btrim(p_ref));
  if not found then
    raise exception 'No booking has the reference %.', btrim(p_ref);
  end if;
  if v_lead.client_id is not null and v_lead.client_id <> v_booking.client_id then
    raise exception 'That booking belongs to a different client than the one linked to this record.';
  end if;
  if exists (select 1 from public.ee_leads where booking_id = v_booking.id) then
    raise exception 'That booking is already linked to another follow-up record.';
  end if;
  select coalesce(nullif(btrim(s.name), ''), s.email) into v_name from public.ee_staff s where s.user_id = auth.uid();

  update public.ee_leads
     set status = 'booked', booking_id = v_booking.id, client_id = v_booking.client_id,
         closed_reason = null, next_followup_on = null
   where id = p_lead;
  insert into public.ee_lead_followups (lead_id, kind, done_on, note, by_name)
  values (p_lead, 'booked', (now() at time zone 'Africa/Cairo')::date, 'Booked: ' || v_booking.ref, v_name);
end;
$$;

-- Create a booking and mark the record booked, as ONE all-or-nothing step: if
-- either half fails, neither happens, so there is never a booking the follow-up
-- list does not know about. SECURITY INVOKER: ee_create_booking checks the role.
create or replace function public.ee_create_booking_for_lead(
  p_lead uuid,
  p_client uuid,
  p_status text,
  p_service_type text,
  p_guests integer,
  p_total_cents integer,
  p_deposit_cents integer,
  p_start date,
  p_end date,
  p_location text,
  p_itinerary_url text,
  p_notes text
)
returns text
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare v_ref text;
begin
  v_ref := public.ee_create_booking(
    p_client, p_status, p_service_type, p_guests, p_total_cents, p_deposit_cents,
    p_start, p_end, p_location, p_itinerary_url, p_notes);
  perform public.ee_link_lead_booking(p_lead, v_ref);
  return v_ref;
end;
$$;

-- ---------------------------------------------------------------------------
-- Row-level security: admin and reservations only.
-- ---------------------------------------------------------------------------
alter table public.ee_leads enable row level security;
alter table public.ee_lead_followups enable row level security;

drop policy if exists ee_leads_select on public.ee_leads;
create policy ee_leads_select on public.ee_leads for select to authenticated
  using (public.ee_role() in ('admin', 'reservations'));
drop policy if exists ee_leads_insert on public.ee_leads;
create policy ee_leads_insert on public.ee_leads for insert to authenticated
  with check (public.ee_role() in ('admin', 'reservations'));
drop policy if exists ee_leads_update on public.ee_leads;
create policy ee_leads_update on public.ee_leads for update to authenticated
  using (public.ee_role() in ('admin', 'reservations'))
  with check (public.ee_role() in ('admin', 'reservations'));

drop policy if exists ee_lead_followups_select on public.ee_lead_followups;
create policy ee_lead_followups_select on public.ee_lead_followups for select to authenticated
  using (public.ee_role() in ('admin', 'reservations'));
-- No insert, update or delete policy: history is written only by the functions.

-- ---------------------------------------------------------------------------
-- Privileges. Column-level, so status, links and "last follow-up" cannot be
-- written directly even by someone who is allowed to edit the other columns.
-- ---------------------------------------------------------------------------
revoke all on public.ee_leads, public.ee_lead_followups from public, anon, authenticated;

grant select on public.ee_leads to authenticated;
grant insert (name, phone, email, country, platform, request_date, interested_in, travel_timing,
              pax, itinerary_status, next_followup_on, notes)
  on public.ee_leads to authenticated;
grant update (name, phone, email, country, platform, request_date, interested_in, travel_timing,
              pax, itinerary_status, next_followup_on, notes)
  on public.ee_leads to authenticated;
grant select on public.ee_lead_followups to authenticated;

revoke all on function public.ee_lead_followup_after_insert() from public, anon, authenticated;
revoke all on function public.ee_log_followup(uuid, date, text, text, date) from public, anon;
revoke all on function public.ee_close_lead(uuid, text) from public, anon;
revoke all on function public.ee_reopen_lead(uuid, date) from public, anon;
revoke all on function public.ee_set_lead_client(uuid, uuid) from public, anon;
revoke all on function public.ee_link_lead_booking(uuid, text) from public, anon;
revoke all on function public.ee_create_booking_for_lead(uuid, uuid, text, text, integer, integer, integer, date, date, text, text, text) from public, anon;
grant execute on function public.ee_log_followup(uuid, date, text, text, date) to authenticated;
grant execute on function public.ee_close_lead(uuid, text) to authenticated;
grant execute on function public.ee_reopen_lead(uuid, date) to authenticated;
grant execute on function public.ee_set_lead_client(uuid, uuid) to authenticated;
grant execute on function public.ee_link_lead_booking(uuid, text) to authenticated;
grant execute on function public.ee_create_booking_for_lead(uuid, uuid, text, text, integer, integer, integer, date, date, text, text, text) to authenticated;
