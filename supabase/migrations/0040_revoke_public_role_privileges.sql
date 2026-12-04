-- Taking back privileges the public roles should never have held.
--
-- =========================================================================
-- WHAT WAS GRANTED, AND WHY IT MATTERED
-- =========================================================================
-- Measured on 3 December 2026 from information_schema.role_table_grants:
-- `anon` and `authenticated` each held TRUNCATE, TRIGGER and REFERENCES on
-- 38 tables in public — among them enquiries, payment_attempts,
-- payment_events, reservations, profiles, discount_codes and
-- newsletter_subscribers.
--
-- The data-modifying grants had been revoked properly: `anon` could SELECT
-- exactly six public reference tables and had no INSERT, UPDATE or DELETE
-- anywhere. So somebody did this carefully. What the careful pass missed is
-- that Postgres's `GRANT ALL` includes three privileges that are not DML,
-- and one of them is the dangerous one:
--
--   ROW-LEVEL SECURITY DOES NOT APPLY TO TRUNCATE.
--
-- RLS filters SELECT, INSERT, UPDATE and DELETE. TRUNCATE is gated by the
-- table privilege alone, it ignores every policy on the table, and it cannot
-- be undone. Every row of every enquiry, payment and reservation sat behind
-- a privilege held by the role whose key ships in the page source of a public
-- website.
--
-- =========================================================================
-- IT WAS NOT REACHABLE, AND THAT IS NOT A REASON TO LEAVE IT
-- =========================================================================
-- Each route was checked rather than assumed, and all three were closed:
-- PostgREST exposes no TRUNCATE verb; `anon` and `authenticated` both have
-- CREATE = false on public, auth and storage, so neither can define a
-- function or trigger of its own; and no SECURITY DEFINER function in public
-- truncates anything. There is no path from the publishable key to arbitrary
-- SQL today.
--
-- So this is a loaded weapon with no trigger attached. The next helper
-- function that takes a table name, or the next migration that widens a
-- grant, attaches one — and the failure mode is irreversible loss of the
-- business's entire customer record. Removing a privilege nothing uses costs
-- nothing; the alternative is remembering this for the life of the project.
--
-- =========================================================================
-- THE FOUR FUNCTIONS
-- =========================================================================
-- os_grant, os_grant_everything, os_pulse and os_search_knowledge were
-- EXECUTE-able by `anon`, which means PostgREST served them as public RPC
-- endpoints. All four are SECURITY INVOKER, so every table they touch is
-- read as the caller and `anon` holds no grant on any os_* table — verified
-- by `set role anon; select … from public.enquiries`, which fails at the
-- grant layer with 42501 before RLS is even consulted. Not exploitable.
--
-- They are revoked anyway because of what os_grant_everything('admin') does:
-- it inserts every permission in the catalogue into os_role_permissions. Its
-- only protection is the absence of one grant on one table. A future
-- migration that gives `authenticated` write access there turns a public
-- endpoint into privilege escalation, with nothing in the function itself to
-- stop it. None of the four is referenced anywhere in src/ — they are
-- migration-era seeding helpers — so nothing loses anything.
--
-- =========================================================================
-- WHAT IS DELIBERATELY NOT TOUCHED
-- =========================================================================
-- The grants the site runs on. `anon` keeps SELECT on the six public
-- reference tables (hotels, hotel_rooms, hotel_rates, trip_departures,
-- game_campaigns, game_tiers). `authenticated` keeps SELECT on its sixteen,
-- INSERT on concierge_requests, journeys and journey_items, UPDATE on
-- profiles, journeys and journey_items, and DELETE on the two journey
-- tables — that is the journey planner and the account pages, and revoking
-- any of it would break a live feature.
--
-- Reversible in one statement if anything does turn out to need it:
--   grant truncate, trigger, references on all tables in schema public
--     to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 1. The three non-DML privileges, on everything that exists now.
revoke truncate, trigger, references on all tables in schema public
  from anon, authenticated;

-- 2. And on everything created later, so the next migration cannot quietly
--    put them back. This is the half that makes the fix hold: without it the
--    very next `create table` inherits the defaults again.
alter default privileges in schema public
  revoke truncate, trigger, references on tables from anon, authenticated;

-- Default privileges are recorded per granting role, so the line above only
-- covers objects created by the role running this migration. Repeat it for
-- postgres explicitly, which owns the tables created by every earlier
-- migration, in case this runs as a different role.
alter default privileges for role postgres in schema public
  revoke truncate, trigger, references on tables from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. The four internal functions, off the public API surface.
revoke execute on function public.os_grant(text, text, text[])
  from anon, authenticated;
revoke execute on function public.os_grant_everything(text)
  from anon, authenticated;
revoke execute on function public.os_pulse(uuid)
  from anon, authenticated;
revoke execute on function public.os_search_knowledge(uuid, text, integer)
  from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. CORRECTION, applied as a second statement after the first run.
--
-- The four revokes above did nothing. EXECUTE on a function is granted to
-- PUBLIC by default, so taking it from anon and authenticated by name leaves
-- the PUBLIC grant standing and has_function_privilege('anon', …) stays true
-- — which is exactly what the verification query showed. This repository has
-- met the same trap once before: see the note in scripts/check-privacy.mts
-- about the rate-limiter cleanup function.
--
-- postgres owns these four and keeps EXECUTE as the owner, so the migrations
-- that seed roles still work. service_role loses it too, which is correct:
-- nothing in src/ references any of the four.
revoke execute on function public.os_grant(text, text, text[]) from public;
revoke execute on function public.os_grant_everything(text) from public;
revoke execute on function public.os_pulse(uuid) from public;
revoke execute on function public.os_search_knowledge(uuid, text, integer) from public;
