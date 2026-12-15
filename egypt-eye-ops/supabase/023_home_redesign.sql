-- 023_home_redesign.sql
--
-- Home redesign: the employee's personal and company-culture space. ADDITIVE:
-- nothing is dropped or rewritten, no row is deleted, every existing row keeps
-- its meaning. A backup copy of the tables that are altered was taken first
-- (schema ee_backup_p12).
--
-- What changes, and why:
--   1. ee_announcements: + category, pinned, published (+ published_at,
--      updated_at). Existing announcements stay published. A draft (published =
--      false) is visible to Admin only; the visibility rule is re-created to say
--      so. (Needed: "unpublished announcements must never be visible".)
--   2. ee_events: + kind (event | meeting), start time, place, link, agenda,
--      cancelled_at. The "next company meeting" is an event of kind meeting, so
--      no second calendar table exists. Cancelling keeps the row.
--   3. ee_achievements (new): recognition awarded to one person by Admin. An
--      employee reads only their own; only Admin writes.
--   4. ee_notes (new): private notes. Only the author can read or write them.
--      There is NO admin rule on purpose.
--   5. ee_suggestions + ee_suggestion_comments (new): an employee's idea, its
--      review, and the thread. Employees read only their own suggestion and the
--      PUBLIC comments on it; internal comments are management-only. Nothing is
--      written except through the functions below (each checks the caller).
--      ee_published_suggestions() is the only way anyone else sees a suggestion,
--      and only after Admin published it.
--
-- Undo (comments only; nothing here is run):
--   drop function public.ee_published_suggestions(), public.ee_suggestion_submit(text,text),
--     public.ee_suggestion_reply(uuid,text), public.ee_suggestion_review(uuid,text,text,text),
--     public.ee_suggestion_publish(uuid,boolean,text), public.ee_suggestion_unpublish(uuid),
--     public.ee_suggestion_bonus(uuid,integer,text), public.ee_suggestion_bonus_paid(uuid,boolean);
--   drop table public.ee_suggestion_comments, public.ee_suggestions, public.ee_notes, public.ee_achievements;
--   (the added columns on ee_announcements / ee_events can stay; they are inert.)

-- ---------------------------------------------------------------------------
-- 1. Announcements: pin, category, draft / published
-- ---------------------------------------------------------------------------
alter table public.ee_announcements
  add column if not exists category text,
  add column if not exists pinned boolean not null default false,
  add column if not exists published boolean not null default true,
  add column if not exists published_at timestamptz,
  add column if not exists updated_at timestamptz;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'ee_announcements_category_len') then
    alter table public.ee_announcements add constraint ee_announcements_category_len
      check (category is null or (length(btrim(category)) > 0 and length(category) <= 40));
  end if;
end $$;

-- Everything that exists today was visible; keep it that way and give it a publication date.
update public.ee_announcements set published_at = created_at where published and published_at is null;

create or replace function public.ee_announcement_for_me(a public.ee_announcements)
returns boolean language sql stable security definer set search_path = public, pg_temp
as $$
  select public.ee_role() is not null and (
    public.ee_role() = 'admin'
    or (a.published and not a.archived and (
         a.audience = 'everyone'
         or (a.audience = 'department' and a.department = public.ee_role())
         or (a.audience = 'people' and auth.uid() = any (a.people))))
  )
$$;

-- ---------------------------------------------------------------------------
-- 2. Events become able to be company meetings
-- ---------------------------------------------------------------------------
alter table public.ee_events
  add column if not exists kind text not null default 'event',
  add column if not exists starts_time time,
  add column if not exists place text,
  add column if not exists link text,
  add column if not exists agenda text,
  add column if not exists cancelled_at timestamptz,
  add column if not exists cancelled_by uuid references auth.users (id) on delete set null,
  add column if not exists updated_at timestamptz;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'ee_events_kind_ok') then
    alter table public.ee_events add constraint ee_events_kind_ok check (kind in ('event', 'meeting'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'ee_events_meeting_fields') then
    alter table public.ee_events add constraint ee_events_meeting_fields check (
      (place is null or length(place) <= 200)
      and (agenda is null or length(agenda) <= 1000)
      and (link is null or (length(link) <= 500 and link ~* '^https?://')));
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 3. Achievements
-- ---------------------------------------------------------------------------
create table if not exists public.ee_achievements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.ee_staff (user_id) on delete cascade,
  title text not null check (length(btrim(title)) > 0 and length(title) <= 120),
  description text check (description is null or length(description) <= 1000),
  awarded_on date not null default public.ee_cairo_today(),
  -- Who or what recognised it ("Management", a client, a colleague), where it applies.
  source text check (source is null or length(source) <= 80),
  archived boolean not null default false,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz
);
create index if not exists ee_achievements_person_idx on public.ee_achievements (user_id, awarded_on desc);

alter table public.ee_achievements enable row level security;
drop policy if exists ee_achievements_select on public.ee_achievements;
create policy ee_achievements_select on public.ee_achievements for select to authenticated
  using (public.ee_role() = 'admin' or (public.ee_role() is not null and user_id = auth.uid() and not archived));
drop policy if exists ee_achievements_insert on public.ee_achievements;
create policy ee_achievements_insert on public.ee_achievements for insert to authenticated with check (public.ee_role() = 'admin');
drop policy if exists ee_achievements_update on public.ee_achievements;
create policy ee_achievements_update on public.ee_achievements for update to authenticated
  using (public.ee_role() = 'admin') with check (public.ee_role() = 'admin');
revoke all on public.ee_achievements from anon;
revoke delete on public.ee_achievements from authenticated;

-- ---------------------------------------------------------------------------
-- 4. Private notes (no admin rule, on purpose)
-- ---------------------------------------------------------------------------
create table if not exists public.ee_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.ee_staff (user_id) on delete cascade,
  body text not null check (length(btrim(body)) > 0 and length(body) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ee_notes_person_idx on public.ee_notes (user_id, updated_at desc);

create or replace function public.ee_my_note_count()
returns integer language sql stable security definer set search_path = public, pg_temp
as $$ select count(*)::integer from public.ee_notes where user_id = auth.uid() $$;
revoke all on function public.ee_my_note_count() from public, anon;
grant execute on function public.ee_my_note_count() to authenticated;

alter table public.ee_notes enable row level security;
drop policy if exists ee_notes_select on public.ee_notes;
create policy ee_notes_select on public.ee_notes for select to authenticated
  using (public.ee_role() is not null and user_id = auth.uid());
drop policy if exists ee_notes_insert on public.ee_notes;
create policy ee_notes_insert on public.ee_notes for insert to authenticated
  with check (public.ee_role() is not null and user_id = auth.uid() and public.ee_my_note_count() < 100);
drop policy if exists ee_notes_update on public.ee_notes;
create policy ee_notes_update on public.ee_notes for update to authenticated
  using (public.ee_role() is not null and user_id = auth.uid())
  with check (public.ee_role() is not null and user_id = auth.uid());
drop policy if exists ee_notes_delete on public.ee_notes;
create policy ee_notes_delete on public.ee_notes for delete to authenticated
  using (public.ee_role() is not null and user_id = auth.uid());
revoke all on public.ee_notes from anon;

-- ---------------------------------------------------------------------------
-- 5. Suggestions
-- ---------------------------------------------------------------------------
create table if not exists public.ee_suggestions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.ee_staff (user_id) on delete cascade,
  title text not null check (length(btrim(title)) > 0 and length(title) <= 120),
  body text not null check (length(btrim(body)) > 0 and length(body) <= 2000),
  status text not null default 'submitted'
    check (status in ('submitted', 'under_review', 'needs_clarification', 'approved', 'rejected', 'published')),
  -- Management's latest answer to the employee (the employee can read it).
  response text check (response is null or length(response) <= 1000),
  -- Decided by Admin when publishing: put the employee's name on the published version?
  show_name boolean not null default false,
  published_at timestamptz,
  published_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users (id) on delete set null,
  -- Optional recognition and bonus. A bonus is approved by Admin when assigned, then marked paid.
  recognition text check (recognition is null or length(recognition) <= 200),
  bonus_egp integer check (bonus_egp is null or (bonus_egp >= 0 and bonus_egp <= 10000000)),
  bonus_approved_at timestamptz,
  bonus_approved_by uuid references auth.users (id) on delete set null,
  bonus_paid_at timestamptz,
  bonus_paid_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ee_suggestions_published_fits check ((status = 'published') = (published_at is not null)),
  constraint ee_suggestions_bonus_approved_fits check (bonus_approved_at is null or bonus_egp is not null),
  constraint ee_suggestions_paid_needs_approval check (bonus_paid_at is null or bonus_approved_at is not null)
);
create index if not exists ee_suggestions_person_idx on public.ee_suggestions (user_id, created_at desc);
create index if not exists ee_suggestions_status_idx on public.ee_suggestions (status, created_at desc);

create table if not exists public.ee_suggestion_comments (
  id uuid primary key default gen_random_uuid(),
  suggestion_id uuid not null references public.ee_suggestions (id) on delete cascade,
  author uuid default auth.uid() references auth.users (id) on delete set null,
  from_management boolean not null,
  -- Internal comments are management's own notes: the employee never receives them.
  internal boolean not null default false,
  body text not null check (length(btrim(body)) > 0 and length(body) <= 1000),
  created_at timestamptz not null default now(),
  constraint ee_suggestion_comments_internal_is_management check (not internal or from_management)
);
create index if not exists ee_suggestion_comments_idx on public.ee_suggestion_comments (suggestion_id, created_at);

alter table public.ee_suggestions enable row level security;
alter table public.ee_suggestion_comments enable row level security;

-- Read rules only. There is NO insert / update / delete rule: every write goes through the functions below.
drop policy if exists ee_suggestions_select on public.ee_suggestions;
create policy ee_suggestions_select on public.ee_suggestions for select to authenticated
  using (public.ee_role() = 'admin' or (public.ee_role() is not null and user_id = auth.uid()));

drop policy if exists ee_suggestion_comments_select on public.ee_suggestion_comments;
create policy ee_suggestion_comments_select on public.ee_suggestion_comments for select to authenticated
  using (
    public.ee_role() = 'admin'
    or (public.ee_role() is not null and not internal
        and exists (select 1 from public.ee_suggestions s where s.id = suggestion_id and s.user_id = auth.uid()))
  );

revoke all on public.ee_suggestions, public.ee_suggestion_comments from anon;
revoke insert, update, delete on public.ee_suggestions, public.ee_suggestion_comments from authenticated;

create or replace function public.ee_suggestion_submit(p_title text, p_body text)
returns uuid language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_id uuid; v_recent integer;
begin
  if public.ee_role() is null then raise exception 'Sign in with a staff account to send a suggestion.'; end if;
  if p_title is null or length(btrim(p_title)) = 0 then raise exception 'Give your suggestion a short title.'; end if;
  if p_body is null or length(btrim(p_body)) = 0 then raise exception 'Write your suggestion.'; end if;
  if length(btrim(p_title)) > 120 then raise exception 'Keep the title to 120 characters.'; end if;
  if length(btrim(p_body)) > 2000 then raise exception 'Keep the suggestion to 2000 characters.'; end if;
  select count(*) into v_recent from public.ee_suggestions where user_id = auth.uid() and created_at > now() - interval '1 day';
  if v_recent >= 10 then raise exception 'You have sent 10 suggestions today. Please try again tomorrow.'; end if;
  insert into public.ee_suggestions (user_id, title, body) values (auth.uid(), btrim(p_title), btrim(p_body)) returning id into v_id;
  return v_id;
end $$;

-- The employee answers a question from management.
create or replace function public.ee_suggestion_reply(p_id uuid, p_body text)
returns void language plpgsql security definer set search_path = public, pg_temp
as $$
declare s public.ee_suggestions;
begin
  if public.ee_role() is null then raise exception 'Sign in with a staff account.'; end if;
  select * into s from public.ee_suggestions where id = p_id and user_id = auth.uid();
  if not found then raise exception 'That suggestion was not found.'; end if;
  if s.status not in ('submitted', 'under_review', 'needs_clarification') then raise exception 'This suggestion is closed for replies.'; end if;
  if p_body is null or length(btrim(p_body)) = 0 then raise exception 'Write your reply.'; end if;
  if length(btrim(p_body)) > 1000 then raise exception 'Keep the reply to 1000 characters.'; end if;
  insert into public.ee_suggestion_comments (suggestion_id, author, from_management, internal, body)
    values (p_id, auth.uid(), false, false, btrim(p_body));
  update public.ee_suggestions set status = case when status = 'needs_clarification' then 'under_review' else status end, updated_at = now() where id = p_id;
end $$;

-- Management reviews: a status, an optional answer to the employee, an optional internal comment.
create or replace function public.ee_suggestion_review(p_id uuid, p_status text, p_response text, p_internal text)
returns void language plpgsql security definer set search_path = public, pg_temp
as $$
declare s public.ee_suggestions; v_resp text := nullif(btrim(coalesce(p_response, '')), ''); v_int text := nullif(btrim(coalesce(p_internal, '')), '');
begin
  if public.ee_role() is distinct from 'admin' then raise exception 'Only management can review suggestions.'; end if;
  select * into s from public.ee_suggestions where id = p_id;
  if not found then raise exception 'That suggestion was not found.'; end if;
  if p_status not in ('under_review', 'needs_clarification', 'approved', 'rejected') then raise exception 'Choose a valid status.'; end if;
  if s.status = 'published' then raise exception 'This suggestion is published. Take it down first to change its status.'; end if;
  if p_status = 'needs_clarification' and v_resp is null then raise exception 'Write the question you need answered.'; end if;
  if p_status = 'rejected' and v_resp is null then raise exception 'Say briefly why, so the person understands.'; end if;
  if v_resp is not null and length(v_resp) > 1000 then raise exception 'Keep the answer to 1000 characters.'; end if;
  if v_int is not null and length(v_int) > 1000 then raise exception 'Keep the internal comment to 1000 characters.'; end if;
  update public.ee_suggestions
     set status = p_status, response = coalesce(v_resp, response), reviewed_at = now(), reviewed_by = auth.uid(), updated_at = now()
   where id = p_id;
  if v_resp is not null then
    insert into public.ee_suggestion_comments (suggestion_id, author, from_management, internal, body) values (p_id, auth.uid(), true, false, v_resp);
  end if;
  if v_int is not null then
    insert into public.ee_suggestion_comments (suggestion_id, author, from_management, internal, body) values (p_id, auth.uid(), true, true, v_int);
  end if;
end $$;

-- Publishing is a separate, deliberate step, and only for an approved suggestion.
create or replace function public.ee_suggestion_publish(p_id uuid, p_show_name boolean, p_response text)
returns void language plpgsql security definer set search_path = public, pg_temp
as $$
declare s public.ee_suggestions; v_resp text := nullif(btrim(coalesce(p_response, '')), '');
begin
  if public.ee_role() is distinct from 'admin' then raise exception 'Only management can publish a suggestion.'; end if;
  select * into s from public.ee_suggestions where id = p_id;
  if not found then raise exception 'That suggestion was not found.'; end if;
  if s.status <> 'approved' then raise exception 'Only an approved suggestion can be published.'; end if;
  if v_resp is not null and length(v_resp) > 1000 then raise exception 'Keep the response to 1000 characters.'; end if;
  update public.ee_suggestions
     set status = 'published', show_name = coalesce(p_show_name, false), response = coalesce(v_resp, response),
         published_at = now(), published_by = auth.uid(), updated_at = now()
   where id = p_id;
end $$;

create or replace function public.ee_suggestion_unpublish(p_id uuid)
returns void language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if public.ee_role() is distinct from 'admin' then raise exception 'Only management can take a suggestion down.'; end if;
  update public.ee_suggestions set status = 'approved', published_at = null, published_by = null, show_name = false, updated_at = now()
   where id = p_id and status = 'published';
  if not found then raise exception 'That suggestion is not published.'; end if;
end $$;

-- A bonus: Admin assigns it (that is the approval), later marks it paid. A paid bonus cannot be changed.
create or replace function public.ee_suggestion_bonus(p_id uuid, p_bonus_egp integer, p_recognition text)
returns void language plpgsql security definer set search_path = public, pg_temp
as $$
declare s public.ee_suggestions; v_rec text := nullif(btrim(coalesce(p_recognition, '')), '');
begin
  if public.ee_role() is distinct from 'admin' then raise exception 'Only management can assign a bonus or recognition.'; end if;
  select * into s from public.ee_suggestions where id = p_id;
  if not found then raise exception 'That suggestion was not found.'; end if;
  if s.status not in ('approved', 'published') then raise exception 'Approve the suggestion before assigning a bonus or recognition.'; end if;
  if s.bonus_paid_at is not null then raise exception 'The bonus has already been paid and cannot be changed.'; end if;
  if p_bonus_egp is not null and (p_bonus_egp < 0 or p_bonus_egp > 10000000) then raise exception 'That bonus amount is not valid.'; end if;
  if v_rec is not null and length(v_rec) > 200 then raise exception 'Keep the recognition to 200 characters.'; end if;
  update public.ee_suggestions
     set bonus_egp = p_bonus_egp,
         bonus_approved_at = case when p_bonus_egp is null then null else now() end,
         bonus_approved_by = case when p_bonus_egp is null then null else auth.uid() end,
         recognition = v_rec, updated_at = now()
   where id = p_id;
end $$;

create or replace function public.ee_suggestion_bonus_paid(p_id uuid, p_paid boolean)
returns void language plpgsql security definer set search_path = public, pg_temp
as $$
declare s public.ee_suggestions;
begin
  if public.ee_role() is distinct from 'admin' then raise exception 'Only management can record a payment.'; end if;
  select * into s from public.ee_suggestions where id = p_id;
  if not found then raise exception 'That suggestion was not found.'; end if;
  if s.bonus_approved_at is null then raise exception 'There is no approved bonus on this suggestion.'; end if;
  update public.ee_suggestions
     set bonus_paid_at = case when p_paid then coalesce(bonus_paid_at, now()) else null end,
         bonus_paid_by = case when p_paid then coalesce(bonus_paid_by, auth.uid()) else null end,
         updated_at = now()
   where id = p_id;
end $$;

-- What everyone may see of a suggestion: only the ones Admin published, and the name only if Admin chose to show it.
create or replace function public.ee_published_suggestions()
returns table (id uuid, title text, body text, response text, author_name text, published_at timestamptz)
language sql stable security definer set search_path = public, pg_temp
as $$
  select s.id, s.title, s.body, s.response,
         case when s.show_name then coalesce(nullif(btrim(st.name), ''), 'A colleague') else null end,
         s.published_at
    from public.ee_suggestions s
    left join public.ee_staff st on st.user_id = s.user_id
   where public.ee_role() is not null and s.status = 'published'
   order by s.published_at desc
   limit 20
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'ee_suggestion_submit(text,text)', 'ee_suggestion_reply(uuid,text)', 'ee_suggestion_review(uuid,text,text,text)',
    'ee_suggestion_publish(uuid,boolean,text)', 'ee_suggestion_unpublish(uuid)', 'ee_suggestion_bonus(uuid,integer,text)',
    'ee_suggestion_bonus_paid(uuid,boolean)', 'ee_published_suggestions()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
