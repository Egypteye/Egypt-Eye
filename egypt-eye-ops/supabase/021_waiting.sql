-- 021_waiting.sql
--
-- My Desk phase D5: "Waiting on others". Purely additive: one new table and
-- three functions; no existing table, column, policy or row is touched.
--
-- Some work is stuck on someone else: the customer's deposit, the photo
-- editor, a decision from management, an outside supplier. Two kinds of
-- "waiting" appear on My Desk:
--   * DERIVED (nothing stored): a quoted booking with no deposit, and photos
--     that are with the editor. They come from the real records and vanish when
--     the record changes. They are read in the app, not here.
--   * MARKED (this file): a person puts a small explicit mark on ONE booking
--     or ONE open inquiry: who it is waiting on (a named team member,
--     management, or someone outside, written by hand) and a short note.
--
-- Rules:
--   * One open mark per record. Marking it again replaces the old mark; the old
--     one is kept, closed, with who closed it and when. Nothing is deleted, so
--     the rows are the history.
--   * Who may mark or clear: for a booking, Admin, Reservations, Operations;
--     for an inquiry, Admin, Reservations. The Inspector may read, not write.
--   * Who may read: whoever may open that kind of record today (same as the
--     bookings and leads read policies).
--   * A finished booking (completed or cancelled) or a closed inquiry cannot be
--     marked, and a mark on a record that has since finished is simply no
--     longer shown on My Desk by the app.
--   * "Waiting on a person" accepts only an active team member; the name is
--     copied from the staff list by the function, never typed by the sender.
--   * The app has SELECT only. Every write goes through the functions below.
--
-- Undo notes (nothing here changes existing data):
--   drop function public.ee_wait_set(text, uuid, text, uuid, text, text);
--   drop function public.ee_wait_clear(uuid, text); drop function public.ee_wait_roles(text);
--   drop table public.ee_waiting;

-- ---------------------------------------------------------------------------
-- 1. Who may use waiting marks on which kind of record (one place)
-- ---------------------------------------------------------------------------
create or replace function public.ee_wait_roles(p_kind text)
returns text[]
language sql
immutable
set search_path = public, pg_temp
as $$
  select case p_kind
    when 'booking' then array['admin', 'reservations', 'operations']::text[]
    when 'lead' then array['admin', 'reservations']::text[]
    else array[]::text[]
  end
$$;
revoke all on function public.ee_wait_roles(text) from public, anon;
grant execute on function public.ee_wait_roles(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. The marks (history kept: a mark is closed, never deleted)
-- ---------------------------------------------------------------------------
create table if not exists public.ee_waiting (
  id uuid primary key default gen_random_uuid(),
  record_kind text not null check (record_kind in ('booking', 'lead')),
  record_id uuid not null,
  record_label text not null check (length(record_label) between 1 and 80),
  on_kind text not null check (on_kind in ('person', 'management', 'external')),
  on_user uuid references auth.users (id) on delete restrict,
  on_label text not null check (length(btrim(on_label)) between 1 and 80),
  note text check (note is null or length(btrim(note)) between 1 and 300),
  set_by uuid not null references auth.users (id) on delete restrict,
  set_at timestamptz not null default now(),
  cleared_by uuid references auth.users (id) on delete restrict,
  cleared_at timestamptz,
  clear_note text check (clear_note is null or length(btrim(clear_note)) between 1 and 300),
  constraint ee_waiting_person_has_user check ((on_kind = 'person') = (on_user is not null)),
  constraint ee_waiting_cleared_pair check ((cleared_at is null) = (cleared_by is null))
);
create unique index if not exists ee_waiting_one_open on public.ee_waiting (record_kind, record_id) where cleared_at is null;
create index if not exists ee_waiting_record_idx on public.ee_waiting (record_kind, record_id, set_at desc);

-- ---------------------------------------------------------------------------
-- 3. Row-level security: read only, by the same rule as the record itself.
-- ---------------------------------------------------------------------------
alter table public.ee_waiting enable row level security;
drop policy if exists ee_waiting_select on public.ee_waiting;
create policy ee_waiting_select on public.ee_waiting for select to authenticated
  using (
    public.ee_role() is not null
    and (
      (record_kind = 'booking' and public.ee_role() in ('admin', 'reservations', 'operations', 'inspector'))
      or (record_kind = 'lead' and public.ee_role() in ('admin', 'reservations', 'inspector'))
    )
  );

revoke all on public.ee_waiting from public, anon, authenticated;
grant select on public.ee_waiting to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Mark a record as waiting (replaces an open mark, keeping the old one)
-- ---------------------------------------------------------------------------
create or replace function public.ee_wait_set(
  p_kind text,
  p_record uuid,
  p_on_kind text,
  p_on_user uuid default null,
  p_label text default null,
  p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_role text := public.ee_role();
  v_record_label text;
  v_on_label text;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_id uuid;
begin
  if auth.uid() is null or v_role is null then
    raise exception 'Only active team members can mark work as waiting.';
  end if;
  if p_kind is null or p_kind not in ('booking', 'lead') then
    raise exception 'Only a booking or an inquiry can be marked as waiting.';
  end if;
  if not (v_role = any (public.ee_wait_roles(p_kind))) then
    raise exception 'Your role cannot mark this kind of record as waiting.';
  end if;
  if v_note is not null and length(v_note) > 300 then
    raise exception 'The note is too long (300 characters at most).';
  end if;

  if p_kind = 'booking' then
    select b.ref into v_record_label from public.ee_bookings b where b.id = p_record and b.status not in ('completed', 'cancelled');
  else
    select 'Inquiry from ' || split_part(btrim(l.name), ' ', 1) into v_record_label from public.ee_leads l where l.id = p_record and l.status = 'open';
  end if;
  if v_record_label is null then
    raise exception 'That record does not exist or is already finished.';
  end if;

  if p_on_kind = 'person' then
    if p_on_user is null then
      raise exception 'Choose who it is waiting on.';
    end if;
    select coalesce(nullif(btrim(s.name), ''), split_part(s.email, '@', 1)) into v_on_label
      from public.ee_staff s where s.user_id = p_on_user and s.active;
    if v_on_label is null then
      raise exception 'That person is not an active team member.';
    end if;
  elsif p_on_kind = 'management' then
    if p_on_user is not null then
      raise exception 'Management is not a named person.';
    end if;
    v_on_label := 'Management';
  elsif p_on_kind = 'external' then
    if p_on_user is not null then
      raise exception 'Someone outside the team is written by name, not chosen from the team.';
    end if;
    v_on_label := nullif(btrim(coalesce(p_label, '')), '');
    if v_on_label is null then
      raise exception 'Write who it is waiting on.';
    end if;
    if length(v_on_label) > 80 then
      raise exception 'The name is too long (80 characters at most).';
    end if;
  else
    raise exception 'Choose a team member, management or someone outside.';
  end if;

  -- One open mark per record: close the old one (kept as history), then add the new one.
  update public.ee_waiting
     set cleared_at = now(), cleared_by = auth.uid(), clear_note = 'Replaced by a new mark'
   where record_kind = p_kind and record_id = p_record and cleared_at is null;

  insert into public.ee_waiting (record_kind, record_id, record_label, on_kind, on_user, on_label, note, set_by)
  values (p_kind, p_record, left(v_record_label, 80), p_on_kind, case when p_on_kind = 'person' then p_on_user end, left(v_on_label, 80), v_note, auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.ee_wait_set(text, uuid, text, uuid, text, text) from public, anon;
grant execute on function public.ee_wait_set(text, uuid, text, uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Clear a mark (the row stays, closed, with who and when)
-- ---------------------------------------------------------------------------
create or replace function public.ee_wait_clear(p_id uuid, p_note text default null)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_role text := public.ee_role();
  v_kind text;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if auth.uid() is null or v_role is null then
    raise exception 'Only active team members can clear a waiting mark.';
  end if;
  select w.record_kind into v_kind from public.ee_waiting w where w.id = p_id and w.cleared_at is null;
  if v_kind is null then
    raise exception 'This is no longer marked as waiting.';
  end if;
  if not (v_role = any (public.ee_wait_roles(v_kind))) then
    raise exception 'Your role cannot clear this kind of waiting mark.';
  end if;
  if v_note is not null and length(v_note) > 300 then
    raise exception 'The note is too long (300 characters at most).';
  end if;
  update public.ee_waiting
     set cleared_at = now(), cleared_by = auth.uid(), clear_note = v_note
   where id = p_id and cleared_at is null;
end;
$$;
revoke all on function public.ee_wait_clear(uuid, text) from public, anon;
grant execute on function public.ee_wait_clear(uuid, text) to authenticated;
