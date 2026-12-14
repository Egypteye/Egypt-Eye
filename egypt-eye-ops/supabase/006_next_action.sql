-- Egypt Eye Simple Ops — "next action" on follow-ups (migration 006)
--
-- A follow-up has always had a DATE (next_followup_on). This adds the TASK that
-- goes with it ("Send quotation", "Follow up about the itinerary"...): free
-- text, optional, never required.
--
-- ADDITIVE ONLY. Nothing is dropped, renamed or rewritten and no existing row
-- changes (the new columns start empty). To undo: drop the two columns and the
-- trigger (see the bottom of this file).
--
--  * ee_leads.next_action          the current planned task for an OPEN record.
--  * ee_lead_followups.next_action the task that was planned at the time a
--                                  follow-up was recorded (history, add-only,
--                                  like the date beside it).
--  * A closed or booked record has no planned task: a trigger clears it, the
--    same way the existing rule already clears the reminder date.
--  * ee_log_followup gains one OPTIONAL last argument, so a caller that still
--    sends the old five arguments keeps working (it simply plans no task).

alter table public.ee_leads add column if not exists next_action text;
alter table public.ee_lead_followups add column if not exists next_action text;

alter table public.ee_leads drop constraint if exists ee_leads_next_action_len;
alter table public.ee_leads add constraint ee_leads_next_action_len
  check (next_action is null or length(next_action) <= 200);
alter table public.ee_lead_followups drop constraint if exists ee_lead_followups_next_action_len;
alter table public.ee_lead_followups add constraint ee_lead_followups_next_action_len
  check (next_action is null or length(next_action) <= 200);

-- Empty text is stored as "nothing planned", and a record that is no longer
-- open carries no planned task.
create or replace function public.ee_leads_next_action_tidy()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.next_action := nullif(btrim(new.next_action), '');
  if new.status <> 'open' then
    new.next_action := null;
  end if;
  return new;
end;
$$;
drop trigger if exists ee_leads_next_action_tidy_trg on public.ee_leads;
create trigger ee_leads_next_action_tidy_trg before insert or update on public.ee_leads
  for each row execute function public.ee_leads_next_action_tidy();

-- Same people who may already edit the other follow-up columns (the row-level
-- policies still decide who: admin and reservations only).
grant insert (next_action) on public.ee_leads to authenticated;
grant update (next_action) on public.ee_leads to authenticated;

-- Record a follow-up: the 5-argument version is replaced by one with an
-- optional 6th argument. Named-argument callers (the app, and the previous
-- release of the app) resolve to it either way.
drop function if exists public.ee_log_followup(uuid, date, text, text, date);
create or replace function public.ee_log_followup(
  p_lead uuid,
  p_done_on date,
  p_note text,
  p_itinerary text,
  p_next date,
  p_next_action text default null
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
  v_action text := nullif(btrim(p_next_action), '');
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

  select coalesce(nullif(btrim(s.name), ''), s.email) into v_name from public.ee_staff s where s.user_id = auth.uid();

  insert into public.ee_lead_followups (lead_id, kind, done_on, note, itinerary_status, next_followup_on, next_action, by_name)
  values (p_lead, 'followup', p_done_on, nullif(btrim(p_note), ''), coalesce(p_itinerary, v_lead.itinerary_status), p_next, v_action, v_name);

  update public.ee_leads
     set itinerary_status = coalesce(p_itinerary, itinerary_status),
         next_followup_on = p_next,
         next_action = v_action
   where id = p_lead;
end;
$$;

revoke all on function public.ee_log_followup(uuid, date, text, text, date, text) from public, anon;
grant execute on function public.ee_log_followup(uuid, date, text, text, date, text) to authenticated;

-- ---------------------------------------------------------------------------
-- UNDO (only if ever needed; nothing else depends on these):
--   drop trigger if exists ee_leads_next_action_tidy_trg on public.ee_leads;
--   drop function if exists public.ee_leads_next_action_tidy();
--   alter table public.ee_leads drop column if exists next_action;
--   alter table public.ee_lead_followups drop column if exists next_action;
--   (and re-run the ee_log_followup definition from 002_followups.sql)
-- ---------------------------------------------------------------------------
