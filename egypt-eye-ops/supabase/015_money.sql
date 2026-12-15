-- 015_money.sql
--
-- Phase 7: quotes, costs and profit. Purely additive: no existing table or column changes.
--
--   * ee_quotes: the price(s) quoted on an inquiry. Append-only (a new price is a
--     new version; an old one is never overwritten or deleted).
--   * ee_costs: what a booking costs us, one line each (an estimate or an actual,
--     optionally tied to a supplier and an activity). A separate table, because
--     column grants cannot hide one column from some roles. A line is never
--     edited or deleted: it is VOIDED with a reason and a corrected line is added,
--     so the money history is the rows themselves.
--   * Profit is NOT stored. It is selling price minus cost, worked out when shown.
--
-- Who (enforced here, not by the screens):
--   quotes  read: admin, reservations, inspector.   add: admin, reservations.
--   costs   Admin: reads and adds every line.  Reservations: reads and adds
--           ESTIMATE lines only.  Operations: reads and adds ACTUAL lines only.
--           Inspector: reads every line, changes nothing.  Marketing and Photo
--           Editor: nothing.  Voiding follows the same split.
--   Profit is shown to Admin and the Inspector only (they are the only ones who
--   can read both kinds of line).
--
-- Currency: NOT handled here. Amounts stay in the one currency the app documents
-- (USD) until the currencies are decided; no conversion exists anywhere.
--
-- Undo notes (nothing here changes existing data):
--   drop table public.ee_costs; drop table public.ee_quotes;
--   drop function public.ee_costs_guard(); drop function public.ee_quotes_guard();

-- ---------------------------------------------------------------------------
-- 1. Quotes (append-only versions on a lead)
-- ---------------------------------------------------------------------------
create table if not exists public.ee_quotes (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.ee_leads (id) on delete restrict,
  version integer not null,
  amount_cents integer not null check (amount_cents > 0),
  note text check (note is null or length(note) <= 1000),
  created_by uuid references auth.users (id) on delete set null,
  created_by_name text,
  created_at timestamptz not null default now(),
  unique (lead_id, version)
);

create or replace function public.ee_quotes_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  new.note := nullif(btrim(coalesce(new.note, '')), '');
  new.version := coalesce((select max(q.version) from public.ee_quotes q where q.lead_id = new.lead_id), 0) + 1;
  new.created_by := auth.uid();
  new.created_by_name := public.ee_actor_name();
  new.created_at := now();
  return new;
end;
$$;
drop trigger if exists ee_quotes_guard_trg on public.ee_quotes;
create trigger ee_quotes_guard_trg before insert on public.ee_quotes
  for each row execute function public.ee_quotes_guard();
revoke all on function public.ee_quotes_guard() from public, anon, authenticated;

alter table public.ee_quotes enable row level security;
drop policy if exists ee_quotes_select on public.ee_quotes;
create policy ee_quotes_select on public.ee_quotes for select to authenticated
  using (public.ee_role() in ('admin', 'reservations', 'inspector'));
drop policy if exists ee_quotes_insert on public.ee_quotes;
create policy ee_quotes_insert on public.ee_quotes for insert to authenticated
  with check (public.ee_role() in ('admin', 'reservations'));
-- No update or delete policy and no such grant: a quote is never changed or removed.
revoke all on public.ee_quotes from public, anon, authenticated;
grant select, insert on public.ee_quotes to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Costs (restricted; voided, never edited or deleted)
-- ---------------------------------------------------------------------------
create table if not exists public.ee_costs (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.ee_bookings (id) on delete restrict,
  kind text not null check (kind in ('estimate', 'actual')),
  label text not null check (length(btrim(label)) between 1 and 200),
  amount_cents integer not null check (amount_cents >= 0),
  supplier_id uuid references public.ee_suppliers (id) on delete restrict,
  day_item_id uuid references public.ee_day_items (id) on delete set null,
  notes text check (notes is null or length(notes) <= 1000),
  status text not null default 'active' check (status in ('active', 'void')),
  void_reason text check (void_reason is null or length(void_reason) <= 500),
  voided_by uuid references auth.users (id) on delete set null,
  voided_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_by_name text,
  created_at timestamptz not null default now(),
  constraint ee_costs_void_needs_reason check (status = 'active' or (void_reason is not null and voided_at is not null))
);
create index if not exists ee_costs_booking_idx on public.ee_costs (booking_id, created_at);
create index if not exists ee_costs_supplier_idx on public.ee_costs (supplier_id) where supplier_id is not null;

create or replace function public.ee_costs_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_item_booking uuid;
begin
  if tg_op = 'INSERT' then
    new.label := btrim(new.label);
    new.notes := nullif(btrim(coalesce(new.notes, '')), '');
    if new.day_item_id is not null then
      select i.booking_id into v_item_booking from public.ee_day_items i where i.id = new.day_item_id;
      if v_item_booking is distinct from new.booking_id then
        raise exception 'That activity belongs to a different booking.';
      end if;
    end if;
    new.status := 'active';
    new.void_reason := null;
    new.voided_by := null;
    new.voided_at := null;
    new.created_by := auth.uid();
    new.created_by_name := public.ee_actor_name();
    new.created_at := now();
    return new;
  end if;
  -- Update: the only change ever allowed is voiding an active line, with a reason.
  if old.status = 'void' then
    raise exception 'A voided cost line cannot be changed.';
  end if;
  if (new.booking_id, new.kind, new.label, new.amount_cents, new.supplier_id, new.day_item_id, new.notes, new.created_by, new.created_by_name, new.created_at)
     is distinct from
     (old.booking_id, old.kind, old.label, old.amount_cents, old.supplier_id, old.day_item_id, old.notes, old.created_by, old.created_by_name, old.created_at) then
    raise exception 'A cost line cannot be edited. Void it and add a corrected line.';
  end if;
  if new.status is distinct from 'void' then
    raise exception 'A cost line can only be voided.';
  end if;
  new.void_reason := nullif(btrim(coalesce(new.void_reason, '')), '');
  if new.void_reason is null then
    raise exception 'Give a reason for voiding a cost line.';
  end if;
  new.voided_by := auth.uid();
  new.voided_at := now();
  return new;
end;
$$;
drop trigger if exists ee_costs_guard_trg on public.ee_costs;
create trigger ee_costs_guard_trg before insert or update on public.ee_costs
  for each row execute function public.ee_costs_guard();
revoke all on function public.ee_costs_guard() from public, anon, authenticated;

alter table public.ee_costs enable row level security;
drop policy if exists ee_costs_select on public.ee_costs;
create policy ee_costs_select on public.ee_costs for select to authenticated
  using (
    public.ee_role() in ('admin', 'inspector')
    or (public.ee_role() = 'reservations' and kind = 'estimate')
    or (public.ee_role() = 'operations' and kind = 'actual')
  );
drop policy if exists ee_costs_insert on public.ee_costs;
create policy ee_costs_insert on public.ee_costs for insert to authenticated
  with check (
    public.ee_role() = 'admin'
    or (public.ee_role() = 'reservations' and kind = 'estimate')
    or (public.ee_role() = 'operations' and kind = 'actual')
  );
drop policy if exists ee_costs_update on public.ee_costs;
create policy ee_costs_update on public.ee_costs for update to authenticated
  using (
    public.ee_role() = 'admin'
    or (public.ee_role() = 'reservations' and kind = 'estimate')
    or (public.ee_role() = 'operations' and kind = 'actual')
  )
  with check (
    public.ee_role() = 'admin'
    or (public.ee_role() = 'reservations' and kind = 'estimate')
    or (public.ee_role() = 'operations' and kind = 'actual')
  );
-- No delete policy and no delete grant: a cost line is voided, never erased.
revoke all on public.ee_costs from public, anon, authenticated;
grant select, insert, update on public.ee_costs to authenticated;
