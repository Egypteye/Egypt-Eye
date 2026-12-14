-- Egypt Eye Simple Ops — the central customer database (migration 004)
--
-- Run AFTER 001, 002 and 003. Safe to run twice. Nothing is dropped and no row
-- is rewritten except to add the new matching keys.
--
-- THE IDEA
-- ee_clients (already linked from every booking and follow-up) BECOMES the one
-- customer profile. The app calls it "Customers". It grows from a name and
-- one contact detail into a full profile, and nobody types it twice.
--
--  * Duplicate prevention never uses names. Phone, WhatsApp, email and social
--    handles are turned into normalised "match keys" by the database itself
--    (a trigger), so the same person typed two ways ("+20 10 1234 5678" and
--    "010 1234 5678", "@Sarah.J" and "instagram.com/sarah.j/") still matches.
--  * Every change to a profile is written to an add-only history by a trigger:
--    what changed, who changed it, when. No path around it.
--  * Notes are add-only. A mistake is corrected by adding a note.
--  * Marketing and Operations (On-Ground) may FILL IN what is missing and add
--    notes, but not overwrite what is already there. Admin and Reservations
--    can change anything. Enforced by a trigger, not by the screens.
--  * The customer's stage (New lead … Returning) is WORKED OUT from their real
--    bookings and follow-ups every time it is read. It is never typed, so it
--    cannot drift from the truth.
--  * Merging two profiles moves bookings, follow-ups, notes and history to the
--    kept one and archives the other with a pointer. Nothing is deleted.
--  * Marketing sees customers but NOT bookings or money. Their booking history
--    comes from a function that returns no financial column.

-- ---------------------------------------------------------------------------
-- 1. A fourth role: marketing
-- ---------------------------------------------------------------------------
alter table public.ee_staff drop constraint if exists ee_staff_role_check;
alter table public.ee_staff
  add constraint ee_staff_role_check check (role in ('admin', 'reservations', 'operations', 'marketing'));

create or replace function public.ee_add_staff(p_email text, p_name text, p_role text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare v_user uuid;
begin
  if public.ee_role() is distinct from 'admin' then
    raise exception 'Only an admin can manage the team.';
  end if;
  if p_role not in ('admin', 'reservations', 'operations', 'marketing') then
    raise exception 'Unknown role.';
  end if;
  select u.id into v_user from auth.users u where lower(u.email) = lower(btrim(p_email)) limit 1;
  if v_user is null then
    raise exception 'No login exists for that email yet. Create the login first (Supabase > Authentication > Users > Add user), then add them here.';
  end if;
  insert into public.ee_staff (user_id, email, name, role, active)
  values (v_user, lower(btrim(p_email)), nullif(btrim(p_name), ''), p_role, true)
  on conflict (user_id) do update
    set role = excluded.role,
        active = true,
        name = coalesce(excluded.name, public.ee_staff.name);
end;
$$;

create or replace function public.ee_set_staff(p_user uuid, p_role text, p_active boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if public.ee_role() is distinct from 'admin' then
    raise exception 'Only an admin can manage the team.';
  end if;
  if p_role not in ('admin', 'reservations', 'operations', 'marketing') then
    raise exception 'Unknown role.';
  end if;
  update public.ee_staff set role = p_role, active = p_active where user_id = p_user;
  if not found then
    raise exception 'That person is not on the team.';
  end if;
  if not exists (select 1 from public.ee_staff where role = 'admin' and active) then
    raise exception 'There must always be at least one active admin.';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. The profile's new fields. All optional: only the name is required.
--    (country = country of residence; the existing columns keep their meaning.)
-- ---------------------------------------------------------------------------
alter table public.ee_clients
  add column if not exists first_name text,
  add column if not exists last_name text,
  add column if not exists whatsapp text,
  add column if not exists instagram text,
  add column if not exists other_socials text,
  add column if not exists nationality text,
  add column if not exists language text,
  add column if not exists birth_date date,
  add column if not exists age integer,
  add column if not exists travel_dates text,
  add column if not exists arrival_info text,
  add column if not exists departure_info text,
  add column if not exists travelers integer,
  add column if not exists destinations text,
  add column if not exists interests text,
  -- Other channels the customer also uses with us (the original is `source`).
  add column if not exists channels text[] not null default '{}',
  -- Names of fields that are not confirmed yet ("phone", "email" …).
  add column if not exists unverified text[] not null default '{}',
  -- Set only by ee_merge_customers: this profile was merged into another.
  add column if not exists merged_into uuid references public.ee_clients (id) on delete restrict,
  -- Worked out by a trigger from the contact fields; never typed.
  add column if not exists match_keys text[] not null default '{}';

alter table public.ee_clients drop constraint if exists ee_clients_age_check;
alter table public.ee_clients add constraint ee_clients_age_check check (age is null or (age >= 0 and age <= 120));
alter table public.ee_clients drop constraint if exists ee_clients_travelers_check;
alter table public.ee_clients add constraint ee_clients_travelers_check check (travelers is null or (travelers >= 1 and travelers <= 500));
alter table public.ee_clients drop constraint if exists ee_clients_birth_check;
alter table public.ee_clients add constraint ee_clients_birth_check check (birth_date is null or (birth_date > date '1900-01-01' and birth_date <= current_date));
alter table public.ee_clients drop constraint if exists ee_clients_not_merged_into_self;
alter table public.ee_clients add constraint ee_clients_not_merged_into_self check (merged_into is null or merged_into <> id);

create index if not exists ee_clients_match_keys_idx on public.ee_clients using gin (match_keys);
create index if not exists ee_clients_instagram_idx on public.ee_clients (lower(instagram));

-- ---------------------------------------------------------------------------
-- 3. Matching keys. The ONLY place that decides "same phone / email / handle".
-- ---------------------------------------------------------------------------

-- Phone numbers: the last 8 digits of anything with at least 7 digits, so
-- "+216 20 123 456", "0020-123-456" and "20123456" all match. A field may hold
-- several numbers separated by , ; / \ | or a new line.
create or replace function public.ee_phone_keys(p text)
returns text[]
language sql
immutable
as $$
  select coalesce(array_agg(distinct 'p:' || right(d, 8)) filter (where length(d) >= 7), '{}')
  from (
    select regexp_replace(t, '\D', '', 'g') as d
    from unnest(regexp_split_to_array(coalesce(p, ''), '[,;/\\|\n]+')) as t
  ) x
$$;

create or replace function public.ee_email_keys(p text)
returns text[]
language sql
immutable
as $$
  select coalesce(array_agg(distinct 'e:' || m[1]), '{}')
  from regexp_matches(lower(coalesce(p, '')), '([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})', 'g') as m
$$;

-- Social handles: "@Sarah.J", "instagram.com/sarah.j/" and "sarah.j" are the
-- same handle. Several may be listed (the team writes "one \ two").
create or replace function public.ee_handle_keys(p text, prefix text)
returns text[]
language sql
immutable
as $$
  select coalesce(array_agg(distinct prefix || ':' || m[1]), '{}')
  from regexp_matches(
    regexp_replace(
      regexp_replace(lower(coalesce(p, '')), 'https?://[a-z0-9.]*(instagram|tiktok|facebook|twitter|x)\.com/', ' ', 'g'),
      '\?[^\s]*', ' ', 'g'),
    '([a-z0-9._]{3,30})', 'g') as m
  -- Words people write around a handle ("tiktok @sam", "insta: sam") are not handles.
  where m[1] <> all (array['instagram', 'insta', 'tiktok', 'facebook', 'twitter', 'snapchat', 'youtube',
                           'linkedin', 'telegram', 'whatsapp', 'and', 'the', 'his', 'her', 'not', 'none', 'n.a'])
$$;

create or replace function public.ee_clients_keys()
returns trigger
language plpgsql
as $$
begin
  new.match_keys :=
    public.ee_phone_keys(new.phone) || public.ee_phone_keys(new.whatsapp)
    || public.ee_email_keys(new.email)
    || public.ee_handle_keys(new.instagram, 'i')
    || public.ee_handle_keys(new.other_socials, 'o');
  return new;
end;
$$;
drop trigger if exists ee_clients_keys_trg on public.ee_clients;
create trigger ee_clients_keys_trg before insert or update on public.ee_clients
  for each row execute function public.ee_clients_keys();

-- ---------------------------------------------------------------------------
-- 4. Who may change what on a profile
--    Admin and Reservations: anything. Marketing and Operations: add what is
--    missing, never overwrite or clear what is there, and never archive.
-- ---------------------------------------------------------------------------
create or replace function public.ee_clients_guard()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  r text;
  k text;
  o jsonb;
  n jsonb;
begin
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  if auth.uid() is null then
    return new;
  end if;
  r := public.ee_role();
  if r in ('marketing', 'operations') then
    for k in select key from jsonb_each(to_jsonb(new)) loop
      if k in ('updated_at', 'match_keys', 'channels', 'unverified') then
        continue;
      end if;
      o := to_jsonb(old) -> k;
      n := to_jsonb(new) -> k;
      if n is distinct from o and o is not null and o <> 'null'::jsonb and o <> '""'::jsonb then
        raise exception 'Marketing and On-Ground can add missing details and notes, but not change what is already filled in. Ask Reservations to change it.';
      end if;
    end loop;
  end if;
  return new;
end;
$$;
drop trigger if exists ee_clients_guard_trg on public.ee_clients;
create trigger ee_clients_guard_trg before update on public.ee_clients
  for each row execute function public.ee_clients_guard();

-- ---------------------------------------------------------------------------
-- 5. History (add-only) and notes (add-only)
-- ---------------------------------------------------------------------------
create table if not exists public.ee_customer_changes (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.ee_clients (id) on delete restrict,
  kind text not null default 'changed' check (kind in ('created', 'changed', 'merged')),
  field text,
  old_value text,
  new_value text,
  by_user uuid default auth.uid() references auth.users (id) on delete set null,
  by_name text,
  by_role text,
  created_at timestamptz not null default now()
);
create index if not exists ee_customer_changes_customer_idx on public.ee_customer_changes (customer_id, created_at desc);

create table if not exists public.ee_customer_notes (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.ee_clients (id) on delete restrict,
  category text not null default 'general'
    check (category in ('general', 'inquiry', 'preference', 'feedback', 'complaint', 'review', 'on_ground', 'marketing', 'photos')),
  body text not null check (length(btrim(body)) > 0 and length(body) <= 4000),
  by_user uuid default auth.uid() references auth.users (id) on delete set null,
  by_name text,
  by_role text,
  created_at timestamptz not null default now()
);
create index if not exists ee_customer_notes_customer_idx on public.ee_customer_notes (customer_id, created_at desc);

-- Who is acting, as a name that survives even if the login is later removed.
create or replace function public.ee_actor_name()
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(nullif(btrim(s.name), ''), s.email) from public.ee_staff s where s.user_id = auth.uid()
$$;

create or replace function public.ee_notes_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  new.by_user := auth.uid();
  new.by_name := coalesce(public.ee_actor_name(), 'Database');
  new.by_role := public.ee_role();
  new.created_at := now();
  return new;
end;
$$;
drop trigger if exists ee_customer_notes_before_insert_trg on public.ee_customer_notes;
create trigger ee_customer_notes_before_insert_trg before insert on public.ee_customer_notes
  for each row execute function public.ee_notes_before_insert();

-- Writes the history. SECURITY DEFINER because no one may write it directly.
create or replace function public.ee_clients_history()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_name text := coalesce(public.ee_actor_name(), 'Database');
  v_role text := public.ee_role();
  k text;
  v jsonb;
  o jsonb;
begin
  if tg_op = 'INSERT' then
    insert into public.ee_customer_changes (customer_id, kind, by_user, by_name, by_role)
    values (new.id, 'created', auth.uid(), v_name, v_role);
    return null;
  end if;
  o := to_jsonb(old);
  for k, v in select key, value from jsonb_each(to_jsonb(new)) loop
    if k in ('updated_at', 'match_keys') then
      continue;
    end if;
    if o -> k is distinct from v then
      insert into public.ee_customer_changes (customer_id, kind, field, old_value, new_value, by_user, by_name, by_role)
      values (new.id, 'changed', k, nullif(o ->> k, ''), nullif(v #>> '{}', ''), auth.uid(), v_name, v_role);
    end if;
  end loop;
  return null;
end;
$$;
drop trigger if exists ee_clients_history_ins_trg on public.ee_clients;
create trigger ee_clients_history_ins_trg after insert on public.ee_clients
  for each row execute function public.ee_clients_history();
drop trigger if exists ee_clients_history_upd_trg on public.ee_clients;
create trigger ee_clients_history_upd_trg after update on public.ee_clients
  for each row execute function public.ee_clients_history();

-- ---------------------------------------------------------------------------
-- 6. The customer list, with the journey stage worked out. Reads bookings and
--    follow-ups regardless of the caller's role (so a Marketing person sees the
--    right stage), but exposes only counts and dates, never money or notes, and
--    returns nothing at all unless the caller is active staff.
-- ---------------------------------------------------------------------------
create or replace view public.ee_customers_v as
select
  c.*,
  coalesce(s.bookings_count, 0) as bookings_count,
  coalesce(s.finished_count, 0) as finished_count,
  coalesce(s.upcoming_count, 0) as upcoming_count,
  coalesce(s.traveling_count, 0) as traveling_count,
  coalesce(s.pending_count, 0) as pending_count,
  s.first_travel,
  s.last_travel,
  s.next_travel,
  coalesce(l.open_leads, 0) as open_leads,
  coalesce(l.due_leads, 0) as due_leads,
  coalesce(l.closed_leads, 0) as closed_leads,
  case
    when coalesce(s.traveling_count, 0) > 0 then 'traveling'
    when coalesce(s.finished_count, 0) >= 1 and coalesce(s.bookings_count, 0) >= 2 then 'returning'
    when coalesce(s.upcoming_count, 0) > 0 then 'booked'
    when coalesce(s.finished_count, 0) >= 1 then 'completed'
    when coalesce(l.due_leads, 0) > 0 then 'followup'
    when coalesce(l.open_leads, 0) > 0 or coalesce(s.pending_count, 0) > 0 then 'inquiring'
    when coalesce(l.closed_leads, 0) > 0 then 'inactive'
    else 'new_lead'
  end as stage
from public.ee_clients c
cross join (select (now() at time zone 'Africa/Cairo')::date as today) t
left join lateral (
  select
    count(*) filter (where x.status in ('confirmed', 'completed'))::int as bookings_count,
    count(*) filter (where x.status = 'completed' or (x.status = 'confirmed' and x.last_date < t.today))::int as finished_count,
    count(*) filter (where x.status = 'confirmed' and x.last_date >= t.today)::int as upcoming_count,
    count(*) filter (where x.status = 'confirmed' and x.first_date <= t.today and x.last_date >= t.today)::int as traveling_count,
    count(*) filter (where x.status in ('inquiry', 'quoted'))::int as pending_count,
    min(x.first_date) filter (where x.status in ('confirmed', 'completed')) as first_travel,
    max(x.last_date) filter (where x.status in ('confirmed', 'completed')) as last_travel,
    min(x.first_date) filter (where x.status = 'confirmed' and x.last_date >= t.today) as next_travel
  from (
    select b.status,
           (select min(d.service_date) from public.ee_booking_days d where d.booking_id = b.id) as first_date,
           (select max(d.service_date) from public.ee_booking_days d where d.booking_id = b.id) as last_date
    from public.ee_bookings b
    where b.client_id = c.id
  ) x
) s on true
left join lateral (
  select
    count(*) filter (where ld.status = 'open')::int as open_leads,
    count(*) filter (where ld.status = 'open' and ld.next_followup_on <= t.today)::int as due_leads,
    count(*) filter (where ld.status = 'closed')::int as closed_leads
  from public.ee_leads ld
  where ld.client_id = c.id
) l on true
where public.ee_role() is not null;

-- A customer's trips, with no money in it (this is what Marketing sees).
create or replace function public.ee_customer_bookings(p_customer uuid)
returns table (
  ref text,
  status text,
  service_type text,
  guests integer,
  photo_status text,
  first_date date,
  last_date date,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select b.ref, b.status, b.service_type, b.guests, b.photo_status,
         (select min(d.service_date) from public.ee_booking_days d where d.booking_id = b.id),
         (select max(d.service_date) from public.ee_booking_days d where d.booking_id = b.id),
         b.created_at
  from public.ee_bookings b
  where b.client_id = p_customer and public.ee_role() is not null
  order by 6 desc nulls last, b.created_at desc
$$;

-- ---------------------------------------------------------------------------
-- 7. Possible duplicates. Never by name: only contact details.
-- ---------------------------------------------------------------------------
create or replace function public.ee_find_customer_matches(
  p_phone text,
  p_whatsapp text,
  p_email text,
  p_instagram text,
  p_other text,
  p_exclude uuid default null
)
returns table (
  id uuid,
  name text,
  phone text,
  email text,
  instagram text,
  archived boolean,
  matched text[]
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with k as (
    select public.ee_phone_keys(p_phone) || public.ee_phone_keys(p_whatsapp)
           || public.ee_email_keys(p_email)
           || public.ee_handle_keys(p_instagram, 'i')
           || public.ee_handle_keys(p_other, 'o') as keys
  )
  select c.id, c.name, c.phone, c.email, c.instagram, c.archived,
         array(
           select distinct case left(x, 1) when 'p' then 'phone' when 'e' then 'email' when 'i' then 'Instagram' else 'social' end
           from unnest(c.match_keys) x
           where x = any (k.keys)
         ) as matched
  from public.ee_clients c, k
  where cardinality(k.keys) > 0
    and c.match_keys && k.keys
    and c.merged_into is null
    and (p_exclude is null or c.id <> p_exclude)
  order by cardinality(array(select x from unnest(c.match_keys) x where x = any (k.keys))) desc, c.created_at
  limit 10
$$;

-- ---------------------------------------------------------------------------
-- 8. Merge two profiles of the same person. Nothing is lost: the kept profile
--    gets the other's bookings, follow-ups, notes and history, fills its own
--    empty fields from it, and lists any details that differed in a note. The
--    other profile is archived with a pointer to the kept one.
-- ---------------------------------------------------------------------------
create or replace function public.ee_merge_customers(p_keep uuid, p_remove uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  k public.ee_clients;
  r public.ee_clients;
  v_name text := coalesce(public.ee_actor_name(), 'Database');
  nb int;
  nl int;
  nn int;
  nc int;
  extra text := '';
begin
  if coalesce(public.ee_role(), '') not in ('admin', 'reservations') then
    raise exception 'Only reservations or an admin can merge customer profiles.';
  end if;
  if p_keep is null or p_remove is null or p_keep = p_remove then
    raise exception 'Choose two different profiles to merge.';
  end if;
  -- Lock both in id order, so two people merging the same pair cannot deadlock.
  perform 1 from public.ee_clients where id in (p_keep, p_remove) order by id for update;
  select * into k from public.ee_clients where id = p_keep;
  select * into r from public.ee_clients where id = p_remove;
  if k.id is null or r.id is null then
    raise exception 'One of those profiles does not exist.';
  end if;
  if k.merged_into is not null or r.merged_into is not null then
    raise exception 'One of those profiles was already merged into another.';
  end if;

  -- Details that differ are kept in a note rather than silently dropped.
  if r.phone is not null and k.phone is not null and r.phone <> k.phone then extra := extra || ' phone ' || r.phone || ';'; end if;
  if r.whatsapp is not null and k.whatsapp is not null and r.whatsapp <> k.whatsapp then extra := extra || ' WhatsApp ' || r.whatsapp || ';'; end if;
  if r.email is not null and k.email is not null and lower(r.email) <> lower(k.email) then extra := extra || ' email ' || r.email || ';'; end if;
  if r.instagram is not null and k.instagram is not null and lower(r.instagram) <> lower(k.instagram) then extra := extra || ' Instagram ' || r.instagram || ';'; end if;
  if r.other_socials is not null and k.other_socials is not null and r.other_socials <> k.other_socials then extra := extra || ' other social ' || r.other_socials || ';'; end if;
  if r.nationality is not null and k.nationality is not null and r.nationality <> k.nationality then extra := extra || ' nationality ' || r.nationality || ';'; end if;
  if r.country is not null and k.country is not null and r.country <> k.country then extra := extra || ' country ' || r.country || ';'; end if;
  if r.name <> k.name then extra := extra || ' name "' || r.name || '";'; end if;

  update public.ee_clients c set
    first_name = coalesce(c.first_name, r.first_name),
    last_name = coalesce(c.last_name, r.last_name),
    phone = coalesce(c.phone, r.phone),
    whatsapp = coalesce(c.whatsapp, r.whatsapp),
    email = coalesce(c.email, r.email),
    instagram = coalesce(c.instagram, r.instagram),
    other_socials = coalesce(c.other_socials, r.other_socials),
    nationality = coalesce(c.nationality, r.nationality),
    country = coalesce(c.country, r.country),
    language = coalesce(c.language, r.language),
    birth_date = coalesce(c.birth_date, r.birth_date),
    age = coalesce(c.age, r.age),
    source = coalesce(c.source, r.source),
    travel_dates = coalesce(c.travel_dates, r.travel_dates),
    arrival_info = coalesce(c.arrival_info, r.arrival_info),
    departure_info = coalesce(c.departure_info, r.departure_info),
    travelers = coalesce(c.travelers, r.travelers),
    destinations = coalesce(c.destinations, r.destinations),
    interests = coalesce(c.interests, r.interests),
    preferences = case when r.preferences is null then c.preferences when c.preferences is null then r.preferences
                       when c.preferences = r.preferences then c.preferences else c.preferences || E'\n\n' || r.preferences end,
    special_requests = case when r.special_requests is null then c.special_requests when c.special_requests is null then r.special_requests
                       when c.special_requests = r.special_requests then c.special_requests else c.special_requests || E'\n\n' || r.special_requests end,
    notes = case when r.notes is null then c.notes when c.notes is null then r.notes
                       when c.notes = r.notes then c.notes else c.notes || E'\n\n' || r.notes end,
    channels = (
      select coalesce(array_agg(distinct x), '{}')
      from unnest(c.channels || r.channels || case when r.source is not null and c.source is not null and r.source <> c.source then array[r.source] else '{}'::text[] end) x
    ),
    unverified = (select coalesce(array_agg(distinct x), '{}') from unnest(c.unverified || r.unverified) x)
  where c.id = k.id;

  update public.ee_bookings set client_id = k.id where client_id = r.id;
  get diagnostics nb = row_count;
  update public.ee_leads set client_id = k.id where client_id = r.id;
  get diagnostics nl = row_count;
  update public.ee_customer_notes set customer_id = k.id where customer_id = r.id;
  get diagnostics nn = row_count;
  update public.ee_customer_changes set customer_id = k.id where customer_id = r.id;
  get diagnostics nc = row_count;

  update public.ee_clients set archived = true, merged_into = k.id where id = r.id;

  insert into public.ee_customer_notes (customer_id, category, body)
  values (k.id, 'general',
    'Merged in the profile "' || r.name || '" (' || nb || ' booking(s), ' || nl || ' follow-up record(s), ' || nn || ' note(s) moved).'
    || case when extra <> '' then ' Other details it had:' || extra else '' end);
  insert into public.ee_customer_changes (customer_id, kind, field, old_value, new_value, by_user, by_name, by_role)
  values (k.id, 'merged', null, r.name, k.name, auth.uid(), v_name, public.ee_role());
end;
$$;

-- ---------------------------------------------------------------------------
-- 9. The follow-up list feeds the customer profile. A record may now carry an
--    Instagram username, and linking or creating the profile fills in whatever
--    the profile was missing (nothing is overwritten, nothing typed twice).
-- ---------------------------------------------------------------------------
alter table public.ee_leads add column if not exists instagram text;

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
    insert into public.ee_clients (name, phone, email, country, source, instagram)
    values (v_lead.name, v_lead.phone, v_lead.email, v_lead.country, v_lead.platform, v_lead.instagram)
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
    -- Fill in what the profile was missing; never overwrite.
    update public.ee_clients c set
      phone = coalesce(c.phone, v_lead.phone),
      email = coalesce(c.email, v_lead.email),
      instagram = coalesce(c.instagram, v_lead.instagram),
      country = coalesce(c.country, v_lead.country),
      source = coalesce(c.source, v_lead.platform),
      channels = case when v_lead.platform is null or c.source is null or v_lead.platform = c.source or v_lead.platform = any (c.channels)
                      then c.channels else c.channels || v_lead.platform end
    where c.id = p_client;
  end if;

  update public.ee_leads set client_id = v_id where id = p_lead;
  insert into public.ee_lead_followups (lead_id, kind, done_on, note, by_name)
  values (p_lead, 'client', (now() at time zone 'Africa/Cairo')::date, v_note, v_name);
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 10. Row-level security and privileges
-- ---------------------------------------------------------------------------
alter table public.ee_customer_changes enable row level security;
alter table public.ee_customer_notes enable row level security;

-- Marketing reads customers but not bookings or their money.
drop policy if exists ee_bookings_select on public.ee_bookings;
create policy ee_bookings_select on public.ee_bookings for select to authenticated
  using (public.ee_role() in ('admin', 'reservations', 'operations'));
drop policy if exists ee_days_select on public.ee_booking_days;
create policy ee_days_select on public.ee_booking_days for select to authenticated
  using (public.ee_role() in ('admin', 'reservations', 'operations'));

-- Every staff role may update a profile; the guard trigger limits Marketing and
-- Operations to filling in what is missing.
drop policy if exists ee_clients_update on public.ee_clients;
create policy ee_clients_update on public.ee_clients for update to authenticated
  using (public.ee_role() in ('admin', 'reservations', 'operations', 'marketing'))
  with check (public.ee_role() in ('admin', 'reservations', 'operations', 'marketing'));

drop policy if exists ee_customer_changes_select on public.ee_customer_changes;
create policy ee_customer_changes_select on public.ee_customer_changes for select to authenticated
  using (public.ee_role() is not null);
-- No insert, update or delete policy on the history: only the trigger writes it.

drop policy if exists ee_customer_notes_select on public.ee_customer_notes;
create policy ee_customer_notes_select on public.ee_customer_notes for select to authenticated
  using (public.ee_role() is not null);
drop policy if exists ee_customer_notes_insert on public.ee_customer_notes;
create policy ee_customer_notes_insert on public.ee_customer_notes for insert to authenticated
  with check (public.ee_role() is not null);
-- No update or delete policy: a note is corrected by adding another.

revoke all on public.ee_customer_changes, public.ee_customer_notes from public, anon, authenticated;
grant select on public.ee_customer_changes to authenticated;
grant select on public.ee_customer_notes to authenticated;
grant insert (customer_id, category, body) on public.ee_customer_notes to authenticated;

-- Column-level: the matching keys, merge pointer, creator and times are never
-- writable directly, only by triggers and the merge function.
revoke insert, update on public.ee_clients from public, anon, authenticated;
grant insert (name, phone, email, country, source, preferences, special_requests, notes,
              first_name, last_name, whatsapp, instagram, other_socials, nationality, language,
              birth_date, age, travel_dates, arrival_info, departure_info, travelers, destinations,
              interests, channels, unverified)
  on public.ee_clients to authenticated;
grant update (name, phone, email, country, source, preferences, special_requests, notes, archived,
              first_name, last_name, whatsapp, instagram, other_socials, nationality, language,
              birth_date, age, travel_dates, arrival_info, departure_info, travelers, destinations,
              interests, channels, unverified)
  on public.ee_clients to authenticated;

-- A follow-up record may carry an Instagram username.
grant insert (instagram) on public.ee_leads to authenticated;
grant update (instagram) on public.ee_leads to authenticated;

revoke all on public.ee_customers_v from public, anon, authenticated;
grant select on public.ee_customers_v to authenticated;

-- Trigger functions are only ever fired by the database, never called.
revoke all on function public.ee_clients_keys() from public, anon, authenticated;
revoke all on function public.ee_clients_guard() from public, anon, authenticated;
revoke all on function public.ee_clients_history() from public, anon, authenticated;
revoke all on function public.ee_notes_before_insert() from public, anon, authenticated;
revoke all on function public.ee_actor_name() from public, anon, authenticated;

revoke all on function public.ee_customer_bookings(uuid) from public, anon;
revoke all on function public.ee_find_customer_matches(text, text, text, text, text, uuid) from public, anon;
revoke all on function public.ee_merge_customers(uuid, uuid) from public, anon;
revoke all on function public.ee_set_lead_client(uuid, uuid) from public, anon;
revoke all on function public.ee_add_staff(text, text, text) from public, anon;
revoke all on function public.ee_set_staff(uuid, text, boolean) from public, anon;
grant execute on function public.ee_customer_bookings(uuid) to authenticated;
grant execute on function public.ee_find_customer_matches(text, text, text, text, text, uuid) to authenticated;
grant execute on function public.ee_merge_customers(uuid, uuid) to authenticated;
grant execute on function public.ee_set_lead_client(uuid, uuid) to authenticated;
grant execute on function public.ee_add_staff(text, text, text) to authenticated;
grant execute on function public.ee_set_staff(uuid, text, boolean) to authenticated;
-- The pure key helpers are harmless but are not part of the app's surface.
revoke all on function public.ee_phone_keys(text) from public, anon;
revoke all on function public.ee_email_keys(text) from public, anon;
revoke all on function public.ee_handle_keys(text, text) from public, anon;
grant execute on function public.ee_phone_keys(text) to authenticated;
grant execute on function public.ee_email_keys(text) to authenticated;
grant execute on function public.ee_handle_keys(text, text) to authenticated;

-- Fill in the matching keys for profiles that already exist.
update public.ee_clients set name = name;
