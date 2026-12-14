-- 008: the inquiry record grows into the unified lead, and one function
-- ("ee_intake") creates customer + lead + optional booking in one step.
--
-- Additive. Nothing is dropped. Existing leads keep every value; the new
-- columns are nullable.
--
--  * ee_leads gains: assigned_to (the employee who owns it), received_at,
--    activity, travel_date, destinations, customer_requests, followup_reason,
--    and original_platform (the source the inquiry first arrived from).
--  * created_at and original_platform can never be changed after insert, so the
--    original date and source are always preserved (a trigger resets them).
--  * ee_lead_followups gains `outcome`: what happened after the contact
--    (ready / again / not_interested / waiting / other).
--  * ee_log_followup takes the outcome and reason. The old six-argument calls
--    still work (the new arguments have defaults).
--  * ee_intake(jsonb): one function that creates customer + lead + optional
--    booking atomically. SECURITY DEFINER with its own Reservations/Admin check
--    (a lead's client link is not directly writable by the app's users, so an
--    invoker function could not set it). It never confirms a booking.
--
-- Undo (comments only; nothing is deleted by this file):
--   alter table ee_leads drop column ...; drop function ee_intake(jsonb);
--   restore ee_log_followup(uuid,date,text,text,date,text) from 006.

alter table public.ee_leads
  add column if not exists assigned_to uuid references auth.users (id) on delete set null,
  add column if not exists received_at timestamptz,
  add column if not exists activity text,
  add column if not exists travel_date date,
  add column if not exists destinations text,
  add column if not exists customer_requests text,
  add column if not exists followup_reason text,
  add column if not exists original_platform text;

alter table public.ee_leads drop constraint if exists ee_leads_text_limits;
alter table public.ee_leads add constraint ee_leads_text_limits check (
  length(coalesce(activity, '')) <= 200 and length(coalesce(destinations, '')) <= 1000
  and length(coalesce(customer_requests, '')) <= 2000 and length(coalesce(followup_reason, '')) <= 500
);

create index if not exists ee_leads_assigned_idx on public.ee_leads (assigned_to) where status = 'open';

-- Existing rows: the source they were created with is their original source.
update public.ee_leads set original_platform = platform where original_platform is null and platform is not null;

-- Keep the original date and source. Also fills them in on insert.
create or replace function public.ee_leads_preserve()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    new.original_platform := coalesce(new.original_platform, new.platform);
    new.received_at := coalesce(new.received_at, now());
  else
    new.created_at := old.created_at;
    new.original_platform := old.original_platform;
    -- A source typed in later (it was empty at the start) becomes the original.
    if old.original_platform is null and new.platform is not null then
      new.original_platform := new.platform;
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists ee_leads_preserve_trg on public.ee_leads;
create trigger ee_leads_preserve_trg before insert or update on public.ee_leads
  for each row execute function public.ee_leads_preserve();

grant insert (assigned_to, received_at, activity, travel_date, destinations, customer_requests, followup_reason)
  on public.ee_leads to authenticated;
grant update (assigned_to, received_at, activity, travel_date, destinations, customer_requests, followup_reason)
  on public.ee_leads to authenticated;

-- What happened after a contact.
alter table public.ee_lead_followups add column if not exists outcome text;
alter table public.ee_lead_followups drop constraint if exists ee_lead_followups_outcome_check;
alter table public.ee_lead_followups add constraint ee_lead_followups_outcome_check
  check (outcome is null or outcome in ('ready', 'again', 'not_interested', 'waiting', 'other'));
alter table public.ee_lead_followups add column if not exists reason text;

-- ---------------------------------------------------------------------------
-- Logging a contact, now with an outcome. Same name and first six arguments, so
-- old callers keep working. (The previous six-argument version is replaced.)
-- ---------------------------------------------------------------------------
drop function if exists public.ee_log_followup(uuid, date, text, text, date, text);
create or replace function public.ee_log_followup(
  p_lead uuid, p_done_on date, p_note text, p_itinerary text, p_next date,
  p_next_action text default null, p_outcome text default null, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_lead public.ee_leads;
  v_today date := (now() at time zone 'Africa/Cairo')::date;
  v_name text;
  v_action text := nullif(btrim(p_next_action), '');
  v_reason text := nullif(btrim(p_reason), '');
  v_note text := nullif(btrim(p_note), '');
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
  if v_action is not null and length(v_action) > 200 then
    raise exception 'The next action is too long (200 characters at most).';
  end if;
  if v_reason is not null and length(v_reason) > 500 then
    raise exception 'The reason is too long (500 characters at most).';
  end if;
  if p_outcome is not null and p_outcome not in ('ready', 'again', 'not_interested', 'waiting', 'other') then
    raise exception 'Unknown outcome.';
  end if;
  -- What each outcome needs.
  if p_outcome = 'again' and (p_next is null or v_action is null) then
    raise exception 'Another follow-up needs a next date and a next action.';
  elsif p_outcome = 'not_interested' and coalesce(v_reason, v_note) is null then
    raise exception 'Say why they are not interested (a reason or a note).';
  elsif p_outcome = 'other' and v_note is null then
    raise exception 'Add a note describing what happened.';
  end if;

  select coalesce(nullif(btrim(s.name), ''), s.email) into v_name from public.ee_staff s where s.user_id = auth.uid();

  insert into public.ee_lead_followups
    (lead_id, kind, done_on, note, itinerary_status, next_followup_on, next_action, outcome, reason, by_name)
  values
    (p_lead, 'followup', p_done_on, v_note, coalesce(p_itinerary, v_lead.itinerary_status),
     case when p_outcome = 'not_interested' then null else p_next end,
     case when p_outcome = 'not_interested' then null else v_action end,
     p_outcome, v_reason, v_name);

  update public.ee_leads
     set itinerary_status = coalesce(p_itinerary, itinerary_status),
         next_followup_on = case when p_outcome = 'not_interested' then null else p_next end,
         next_action = case when p_outcome = 'not_interested' then null else v_action end,
         followup_reason = coalesce(v_reason, followup_reason)
   where id = p_lead;

  -- Not interested closes the record, with the reason, through the normal function.
  if p_outcome = 'not_interested' then
    perform public.ee_close_lead(p_lead, coalesce(v_reason, v_note));
  end if;
end;
$$;
revoke all on function public.ee_log_followup(uuid, date, text, text, date, text, text, text) from public, anon;
grant execute on function public.ee_log_followup(uuid, date, text, text, date, text, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- ee_intake: customer + lead + optional follow-up + optional booking, atomically.
--
-- SECURITY DEFINER with the same Reservations/Admin check the other lead
-- functions use. It NEVER confirms a booking (a booking made here is always
-- quoted), and it never overwrites an existing customer.
--
-- p keys (all optional unless noted):
--   client_id                      use this existing customer (customer fields are ignored)
--   confirm_new (true)             create a new customer even if matches exist
--   name, phone, whatsapp, email, instagram, other_socials, country, nationality, birth_date
--   platform, request_date, received_at, interested_in, activity, travel_date, travel_timing,
--   pax, destinations, customer_requests, notes, assigned_to
--   next_followup_on, next_action, followup_reason     (the optional follow-up)
--   booking: { service_type, guests, total_cents, deposit_cents, start, end, location, notes }
--
-- Returns {outcome: 'created'|'duplicates', client_id, lead_id, booking_ref, created_client, matches}.
-- 'duplicates' means NOTHING was written: the caller must pick one or confirm_new.
-- ---------------------------------------------------------------------------
create or replace function public.ee_intake(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_client uuid := nullif(p ->> 'client_id', '')::uuid;
  v_created boolean := false;
  v_c public.ee_clients;
  v_lead uuid;
  v_ref text;
  v_matches jsonb;
  v_ident text;
  v_name text;
  v_b jsonb := coalesce(p -> 'booking', '{}'::jsonb);
  v_has_booking boolean;
  v_assignee uuid := nullif(p ->> 'assigned_to', '')::uuid;
  v_platform text := nullif(btrim(p ->> 'platform'), '');
  v_next date := nullif(p ->> 'next_followup_on', '')::date;
  v_action text := nullif(btrim(p ->> 'next_action'), '');
  v_today date := (now() at time zone 'Africa/Cairo')::date;
begin
  if coalesce(public.ee_role(), '') not in ('admin', 'reservations') then
    raise exception 'Only reservations or an admin can create leads and bookings.';
  end if;

  -- A booking exists only if some booking detail was typed.
  v_has_booking := exists (
    select 1 from jsonb_each_text(v_b) e where nullif(btrim(e.value), '') is not null
      and e.key in ('service_type', 'total_cents', 'deposit_cents', 'start', 'end', 'location', 'notes')
      and not (e.key in ('total_cents', 'deposit_cents') and e.value = '0'));
  if v_has_booking and nullif(btrim(v_b ->> 'start'), '') is null then
    raise exception 'To create a booking, enter the service date. Or clear the booking section and save the lead only.';
  end if;
  if v_next is not null and v_next < v_today then
    raise exception 'The follow-up date cannot be in the past.';
  end if;
  if v_assignee is not null and not exists (
       select 1 from public.ee_staff s where s.user_id = v_assignee and s.active and s.role in ('admin', 'reservations')) then
    raise exception 'The lead can only be assigned to an active Reservations employee or an admin.';
  end if;

  if v_client is null then
    -- Something to call the person by. Everything else can wait.
    v_ident := coalesce(nullif(btrim(p ->> 'name'), ''), nullif(btrim(p ->> 'whatsapp'), ''), nullif(btrim(p ->> 'phone'), ''),
                        nullif(btrim(p ->> 'email'), ''), nullif(btrim(p ->> 'instagram'), ''), nullif(btrim(p ->> 'other_socials'), ''));
    if v_ident is null then
      raise exception 'Enter at least one way to identify the customer: a name, phone, WhatsApp, email or social username.';
    end if;
    v_name := coalesce(nullif(btrim(p ->> 'name'), ''), v_ident);

    if coalesce(p ->> 'confirm_new', '') <> 'true' then
      select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'phone', m.phone, 'email', m.email,
                                                   'instagram', m.instagram, 'matched', m.matched)), '[]'::jsonb)
        into v_matches
        from public.ee_find_customer_matches(
          nullif(btrim(p ->> 'phone'), ''), nullif(btrim(p ->> 'whatsapp'), ''), nullif(btrim(p ->> 'email'), ''),
          nullif(btrim(p ->> 'instagram'), ''), nullif(btrim(p ->> 'other_socials'), '')) m;
      if jsonb_array_length(v_matches) > 0 then
        return jsonb_build_object('outcome', 'duplicates', 'matches', v_matches);
      end if;
    end if;

    insert into public.ee_clients (name, phone, whatsapp, email, instagram, other_socials, country, nationality, birth_date, source)
    values (v_name, nullif(btrim(p ->> 'phone'), ''), nullif(btrim(p ->> 'whatsapp'), ''), nullif(btrim(p ->> 'email'), ''),
            nullif(btrim(p ->> 'instagram'), ''), nullif(btrim(p ->> 'other_socials'), ''), nullif(btrim(p ->> 'country'), ''),
            nullif(btrim(p ->> 'nationality'), ''), nullif(p ->> 'birth_date', '')::date, v_platform)
    returning id into v_client;
    v_created := true;
  end if;

  select * into v_c from public.ee_clients where id = v_client;
  if not found then
    raise exception 'That customer does not exist.';
  end if;
  if v_c.merged_into is not null then
    raise exception 'That profile was merged into another. Open the other one.';
  end if;
  if v_c.archived then
    raise exception 'That customer is archived. Restore them first.';
  end if;

  insert into public.ee_leads
    (name, phone, email, instagram, country, platform, request_date, received_at, interested_in, activity, travel_date,
     travel_timing, pax, destinations, customer_requests, notes, client_id, assigned_to,
     next_followup_on, next_action, followup_reason)
  values
    (v_c.name, coalesce(v_c.phone, v_c.whatsapp), v_c.email, v_c.instagram, v_c.country, v_platform,
     coalesce(nullif(p ->> 'request_date', '')::date, v_today), nullif(p ->> 'received_at', '')::timestamptz,
     nullif(btrim(p ->> 'interested_in'), ''), nullif(btrim(p ->> 'activity'), ''), nullif(p ->> 'travel_date', '')::date,
     nullif(btrim(p ->> 'travel_timing'), ''), nullif(p ->> 'pax', '')::int, nullif(btrim(p ->> 'destinations'), ''),
     nullif(btrim(p ->> 'customer_requests'), ''), nullif(btrim(p ->> 'notes'), ''), v_client,
     coalesce(v_assignee, auth.uid()), v_next, v_action, nullif(btrim(p ->> 'followup_reason'), ''))
  returning id into v_lead;

  if v_has_booking then
    -- Always 'quoted'. Confirming is a separate, deliberate step on the booking.
    v_ref := public.ee_create_booking_for_lead(
      v_lead, v_client, 'quoted',
      nullif(btrim(v_b ->> 'service_type'), ''),
      coalesce(nullif(v_b ->> 'guests', '')::int, nullif(p ->> 'pax', '')::int, 1),
      coalesce(nullif(v_b ->> 'total_cents', '')::int, 0),
      coalesce(nullif(v_b ->> 'deposit_cents', '')::int, 0),
      (v_b ->> 'start')::date,
      nullif(v_b ->> 'end', '')::date,
      nullif(btrim(v_b ->> 'location'), ''), null,
      nullif(btrim(v_b ->> 'notes'), ''));
    -- The booking inherits the inquiry's source instead of asking again.
    if v_platform is not null then
      update public.ee_bookings set source = v_platform where ref = v_ref and source is null;
    end if;
  end if;

  return jsonb_build_object('outcome', 'created', 'client_id', v_client, 'lead_id', v_lead,
                            'booking_ref', v_ref, 'created_client', v_created);
end;
$$;
revoke all on function public.ee_intake(jsonb) from public, anon;
grant execute on function public.ee_intake(jsonb) to authenticated;
