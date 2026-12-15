-- 024_home_redesign_grants.sql
--
-- Follow-up to 023 (found by its rules test): the new tables and columns had
-- row-level rules but no privileges for signed-in staff, so every read or write
-- was refused. This grants exactly what each screen needs. Row-level rules from
-- 023 still decide WHO (Admin only for company content; the author only for
-- notes). Additive; nothing is dropped.
--
-- Undo (comments only): revoke the grants below.

-- Announcements: the new columns join the existing Admin-only write grants.
grant insert (title, body, important, audience, department, people, category, pinned, published, published_at)
  on public.ee_announcements to authenticated;
grant update (title, body, important, archived, category, pinned, published, published_at, updated_at)
  on public.ee_announcements to authenticated;

-- Events / meetings.
grant insert (title, starts_on, note, kind, starts_time, place, link, agenda)
  on public.ee_events to authenticated;
grant update (title, starts_on, note, kind, starts_time, place, link, agenda, cancelled_at, cancelled_by, updated_at)
  on public.ee_events to authenticated;

-- Achievements: everyone signed in may ask (the row rule limits it to their
-- own); only the listed columns can be written, and only Admin passes the rule.
grant select on public.ee_achievements to authenticated;
grant insert (user_id, title, description, awarded_on, source) on public.ee_achievements to authenticated;
grant update (title, description, awarded_on, source, archived, updated_at) on public.ee_achievements to authenticated;

-- Private notes: the owner column is never writable; it defaults to the caller.
grant select, delete on public.ee_notes to authenticated;
grant insert (body) on public.ee_notes to authenticated;
grant update (body, updated_at) on public.ee_notes to authenticated;

-- Suggestions: read only; every write goes through the functions from 023.
grant select on public.ee_suggestions, public.ee_suggestion_comments to authenticated;
