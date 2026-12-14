-- 013_creator.sql
--
-- Who created each Customer, Lead and Booking, and when. Purely additive.
--
-- What already existed (and is NOT duplicated here):
--   * created_by / created_at columns on ee_clients, ee_leads, ee_bookings
--   * the change history: ee_changes (bookings, booking days, leads) and
--     ee_customer_changes (customers), each with who, what, old value, new
--     value and when, written only by triggers
--
-- What was missing:
--   * ee_bookings let a signed-in person type created_by / created_at on
--     insert (table-wide grant), so a booking could be recorded as created by
--     someone else
--   * the leads trigger protected created_at but not created_by
--   * the creator was only an id: Reservations and Operations cannot read other
--     staff rows, so a screen could not show a name, and the id is cleared if
--     the account is ever removed
--
-- What this adds:
--   * created_by_name: the creator's name, copied once when the record is
--     created (the same way the history keeps by_name)
--   * one trigger, ee_creator_guard, on all three tables:
--       insert  -> created_by = the signed-in account, created_at = now(),
--                  created_by_name = that person's name. Whatever the caller
--                  sent for these three columns is discarded.
--       update  -> all three are put back to their old values, so editing a
--                  record, taking a lead over or reassigning it never changes
--                  who created it.
--     Direct database access (no signed-in user: the SQL editor, an import) is
--     trusted and keeps what it gives.
--
-- Records that existed before keep what they had. Where the creator is not
-- known the screens say "not recorded"; nothing is invented.
--
-- Undo notes (nothing here changes or removes existing data):
--   drop trigger ee_creator_guard_trg on public.ee_clients; (and ee_leads, ee_bookings)
--   drop function public.ee_creator_guard();
--   alter table public.ee_clients drop column created_by_name; (and the other two)

alter table public.ee_clients add column if not exists created_by_name text;
alter table public.ee_leads add column if not exists created_by_name text;
alter table public.ee_bookings add column if not exists created_by_name text;

-- Fill the name for records whose creator account is known. The triggers are
-- switched off for these statements only, so no history line is written for a
-- column that is merely being filled in (and so the guard below does not
-- exist yet to put it back).
alter table public.ee_clients disable trigger user;
alter table public.ee_leads disable trigger user;
alter table public.ee_bookings disable trigger user;
update public.ee_clients c set created_by_name = coalesce(nullif(btrim(s.name), ''), s.email)
  from public.ee_staff s where s.user_id = c.created_by and c.created_by_name is null;
update public.ee_leads c set created_by_name = coalesce(nullif(btrim(s.name), ''), s.email)
  from public.ee_staff s where s.user_id = c.created_by and c.created_by_name is null;
update public.ee_bookings c set created_by_name = coalesce(nullif(btrim(s.name), ''), s.email)
  from public.ee_staff s where s.user_id = c.created_by and c.created_by_name is null;
alter table public.ee_clients enable trigger user;
alter table public.ee_leads enable trigger user;
alter table public.ee_bookings enable trigger user;

create or replace function public.ee_creator_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then
      new.created_by := auth.uid();
      new.created_at := now();
      select coalesce(nullif(btrim(s.name), ''), s.email) into new.created_by_name
        from public.ee_staff s where s.user_id = auth.uid();
    elsif new.created_by is not null and new.created_by_name is null then
      select coalesce(nullif(btrim(s.name), ''), s.email) into new.created_by_name
        from public.ee_staff s where s.user_id = new.created_by;
    end if;
  else
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    new.created_by_name := old.created_by_name;
  end if;
  return new;
end;
$$;
revoke all on function public.ee_creator_guard() from public, anon, authenticated;

drop trigger if exists ee_creator_guard_trg on public.ee_clients;
create trigger ee_creator_guard_trg before insert or update on public.ee_clients
  for each row execute function public.ee_creator_guard();
drop trigger if exists ee_creator_guard_trg on public.ee_leads;
create trigger ee_creator_guard_trg before insert or update on public.ee_leads
  for each row execute function public.ee_creator_guard();
drop trigger if exists ee_creator_guard_trg on public.ee_bookings;
create trigger ee_creator_guard_trg before insert or update on public.ee_bookings
  for each row execute function public.ee_creator_guard();

-- The customer page and list read through ee_customers_v, which names its
-- columns, so the creator's name has to be added to it. It goes last (the only
-- place a view can grow), and the view keeps its own "readers only" check.
do $$
declare d text;
begin
  d := pg_get_viewdef('public.ee_customers_v'::regclass, true);
  if d like '%created_by_name%' then
    return;
  end if;
  d := regexp_replace(d, 'END AS stage(\s+)FROM ee_clients c', E'END AS stage,\\1c.created_by_name\\1FROM ee_clients c');
  if d not like '%created_by_name%' then
    raise exception 'ee_customers_v: could not add created_by_name';
  end if;
  execute 'create or replace view public.ee_customers_v as ' || rtrim(btrim(d), ';');
end;
$$;
