-- 009: who can own a lead. Additive; changes no existing data.
--
-- Reservations employees cannot read each other's staff rows (privacy), but the
-- owner select and the "Owner" label on a lead need names. This function
-- returns ONLY id, display name and active flag of the people who can own
-- leads (admin and reservations), and only to people who work with leads.

create or replace function public.ee_lead_owners()
returns table (user_id uuid, name text, active boolean)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select s.user_id,
         coalesce(nullif(btrim(s.name), ''), split_part(s.email, '@', 1)) as name,
         s.active
    from public.ee_staff s
   where s.role in ('admin', 'reservations')
     and coalesce(public.ee_role(), '') in ('admin', 'reservations', 'inspector')
   order by s.active desc, 2;
$$;
revoke all on function public.ee_lead_owners() from public, anon;
grant execute on function public.ee_lead_owners() to authenticated;

-- A lead can only be handed to an active admin/reservations employee (or cleared).
create or replace function public.ee_leads_assignee_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.assigned_to is not null and new.assigned_to is distinct from old.assigned_to then
    if not exists (select 1 from public.ee_staff where user_id = new.assigned_to and active and role in ('admin', 'reservations')) then
      raise exception 'The lead can only be assigned to an active Reservations employee or an admin.';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists ee_leads_assignee_guard_trg on public.ee_leads;
create trigger ee_leads_assignee_guard_trg before update of assigned_to on public.ee_leads
  for each row execute function public.ee_leads_assignee_guard();
