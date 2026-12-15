-- 020_messages.sql
--
-- My Desk phase D4: internal direct messages between team members. Purely
-- additive: new tables and functions only; no existing table, column, policy
-- or row is touched.
--
--   * One person to one person. No groups, no channels, no customer messages,
--     no inbox of outside messages (that is deliberately not built).
--   * A message may point at ONE booking or ONE inquiry (lead). The pointer
--     is checked by the database: the sender must be allowed to open that
--     record, and so must the person receiving it, otherwise the message is
--     refused. Only the booking reference, or "Inquiry from <first name>", is
--     copied into the message; nothing else about the record travels with it.
--   * Who may use it: active Admin, Reservations, Operations, Marketing and
--     Photo Editor. The Inspector is read-only and has no messages.
--   * Who reads what: only the sender and the recipient. Admin does NOT read
--     other people's messages (Q3 in docs/my-desk-plan.md is still open).
--   * Messages are never edited or deleted. The only change ever made to a
--     message is the recipient's "read" time, set by a function.
--   * The app has SELECT only. Every write goes through the functions below.
--
-- Undo notes (nothing here changes existing data):
--   drop function public.ee_message_people(); drop function public.ee_mark_read(uuid);
--   drop function public.ee_send_message(uuid, text, text, uuid);
--   drop function public.ee_message_roles(); drop table public.ee_messages;

-- ---------------------------------------------------------------------------
-- 1. Who has messages (one place)
-- ---------------------------------------------------------------------------
create or replace function public.ee_message_roles()
returns text[]
language sql
immutable
set search_path = public, pg_temp
as $$ select array['admin', 'reservations', 'operations', 'marketing', 'photo_editor']::text[] $$;
revoke all on function public.ee_message_roles() from public, anon;
grant execute on function public.ee_message_roles() to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Messages
-- ---------------------------------------------------------------------------
create table if not exists public.ee_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users (id) on delete restrict,
  recipient_id uuid not null references auth.users (id) on delete restrict,
  body text not null check (length(btrim(body)) between 1 and 2000),
  link_kind text check (link_kind in ('booking', 'lead')),
  link_id uuid,
  link_label text check (link_label is null or length(link_label) <= 80),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  constraint ee_messages_not_self check (sender_id <> recipient_id),
  constraint ee_messages_link_pair check ((link_kind is null) = (link_id is null) and (link_kind is null) = (link_label is null))
);
create index if not exists ee_messages_recipient_idx on public.ee_messages (recipient_id, created_at desc);
create index if not exists ee_messages_sender_idx on public.ee_messages (sender_id, created_at desc);
create index if not exists ee_messages_unread_idx on public.ee_messages (recipient_id) where read_at is null;

-- ---------------------------------------------------------------------------
-- 3. Row-level security: read only, and only your own conversations.
-- ---------------------------------------------------------------------------
alter table public.ee_messages enable row level security;
drop policy if exists ee_messages_select on public.ee_messages;
create policy ee_messages_select on public.ee_messages for select to authenticated
  using (public.ee_role() is not null and (sender_id = auth.uid() or recipient_id = auth.uid()));

revoke all on public.ee_messages from public, anon, authenticated;
grant select on public.ee_messages to authenticated;

-- ---------------------------------------------------------------------------
-- 4. The team directory (name and role only, never an email address)
-- ---------------------------------------------------------------------------
create or replace function public.ee_message_people()
returns table (user_id uuid, name text, role text, job_title text)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null or public.ee_role() is null or not (public.ee_role() = any (public.ee_message_roles())) then
    return;
  end if;
  return query
    select s.user_id,
           coalesce(nullif(btrim(s.name), ''), split_part(s.email, '@', 1)),
           s.role::text,
           nullif(btrim(s.job_title), '')
    from public.ee_staff s
    where s.active and s.role = any (public.ee_message_roles()) and s.user_id <> auth.uid()
    order by 2;
end;
$$;
revoke all on function public.ee_message_people() from public, anon;
grant execute on function public.ee_message_people() to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Send a message
-- ---------------------------------------------------------------------------
create or replace function public.ee_send_message(p_to uuid, p_body text, p_kind text default null, p_link uuid default null)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_role text := public.ee_role();
  v_to_role text;
  v_body text := btrim(coalesce(p_body, ''));
  v_label text;
  v_id uuid;
begin
  if auth.uid() is null or v_role is null or not (v_role = any (public.ee_message_roles())) then
    raise exception 'Messages are for active team members.';
  end if;
  if p_to is null or p_to = auth.uid() then
    raise exception 'Choose someone else to message.';
  end if;
  select s.role into v_to_role from public.ee_staff s where s.user_id = p_to and s.active;
  if v_to_role is null or not (v_to_role = any (public.ee_message_roles())) then
    raise exception 'That person cannot receive messages.';
  end if;
  if length(v_body) = 0 then
    raise exception 'Write a message first.';
  end if;
  if length(v_body) > 2000 then
    raise exception 'The message is too long (2000 characters at most).';
  end if;

  if (p_kind is null) <> (p_link is null) then
    raise exception 'A linked record needs both its kind and its id.';
  end if;
  if p_kind is not null then
    if p_kind = 'booking' then
      -- the roles that may open a booking today (same as the bookings read policy, minus the read-only Inspector)
      if not (v_role in ('admin', 'reservations', 'operations')) or not (v_to_role in ('admin', 'reservations', 'operations')) then
        raise exception 'Both people must be able to open a booking to link it.';
      end if;
      select b.ref into v_label from public.ee_bookings b where b.id = p_link;
    elsif p_kind = 'lead' then
      if not (v_role in ('admin', 'reservations')) or not (v_to_role in ('admin', 'reservations')) then
        raise exception 'Both people must be able to open an inquiry to link it.';
      end if;
      select 'Inquiry from ' || split_part(btrim(l.name), ' ', 1) into v_label from public.ee_leads l where l.id = p_link;
    else
      raise exception 'Only a booking or an inquiry can be linked.';
    end if;
    if v_label is null then
      raise exception 'That record does not exist.';
    end if;
    v_label := left(v_label, 80);
  end if;

  insert into public.ee_messages (sender_id, recipient_id, body, link_kind, link_id, link_label)
  values (auth.uid(), p_to, v_body, p_kind, p_link, v_label)
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.ee_send_message(uuid, text, text, uuid) from public, anon;
grant execute on function public.ee_send_message(uuid, text, text, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Mark a person's messages to me as read (only I can, only the read time changes)
-- ---------------------------------------------------------------------------
create or replace function public.ee_mark_read(p_from uuid)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_n integer;
begin
  if auth.uid() is null or public.ee_role() is null or not (public.ee_role() = any (public.ee_message_roles())) then
    raise exception 'Messages are for active team members.';
  end if;
  update public.ee_messages
     set read_at = now()
   where recipient_id = auth.uid() and sender_id = p_from and read_at is null;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke all on function public.ee_mark_read(uuid) from public, anon;
grant execute on function public.ee_mark_read(uuid) to authenticated;
