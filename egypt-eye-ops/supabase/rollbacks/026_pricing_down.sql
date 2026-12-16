-- Rollback for 026_pricing.sql. NOT applied automatically and not part of the numbered migrations.
-- Run only if 026 has to be taken back, and only with the owner's approval.
--
-- Backup-aware: the three tables 026 created are RENAMED, not dropped, so any pricing requests,
-- history and who-held-the-duty rows stay in the database and can be read or restored. Only the
-- functions and the trigger (which hold no data) are dropped. The quote insert rule goes back to
-- exactly what 015_money.sql set. Existing quotes, leads, customers and bookings are never touched.
begin;

drop trigger if exists ee_quotes_answer_request_trg on public.ee_quotes;
drop function if exists public.ee_quotes_answer_request();

-- The quote insert rule, restored word for word from 015_money.sql
drop policy if exists ee_quotes_insert on public.ee_quotes;
create policy ee_quotes_insert on public.ee_quotes for insert to authenticated
  with check (public.ee_role() in ('admin', 'reservations'));

drop function if exists public.ee_cancel_pricing_request(uuid, text);
drop function if exists public.ee_request_revision(uuid, text);
drop function if exists public.ee_start_pricing(uuid);
drop function if exists public.ee_request_pricing(uuid, text, date, text, text);
drop function if exists public.ee_set_pricing_holder(uuid, boolean);
drop function if exists public.ee_pricing_holders();
drop function if exists public.ee_can_quote();
drop function if exists public.ee_pricing_configured();
drop function if exists public.ee_holds(text);

-- Keep the data: rename instead of drop (the app no longer reads these names).
alter table if exists public.ee_pricing_events rename to ee_pricing_events_rolledback;
alter table if exists public.ee_pricing_requests rename to ee_pricing_requests_rolledback;
alter table if exists public.ee_responsibilities rename to ee_responsibilities_rolledback;

commit;
