-- 022_customer_itinerary.sql
--
-- Phase 11 (PDFs): the source for the CUSTOMER itinerary. Purely additive: one
-- new function; no table, column, policy or row is touched.
--
-- Why a function and not a template that hides things: the customer document
-- must never be able to show a cost, a profit, an internal note, a supplier
-- or a staff member's name, so it is built from a source that never has them.
-- This function returns ONLY the fields listed below. Nothing else is read, so
-- nothing else can leak, whatever the page or the PDF code does later.
--
-- What it returns (and nothing more):
--   * the booking reference, the service type, the number of guests
--   * the guest's NAME (not phone, e-mail or any other contact detail)
--   * per day: the date, the place, the written plan, the pickup time and place
--   * per activity of that day (cancelled ones left out): title, start time,
--     place, description, pickup time and place
--
-- What it never returns: prices, deposits, balance, costs, quotes, the notes
-- and operations notes, the itinerary link, the status history, the staff who
-- work on the day (guide, driver, assigned person), suppliers and their
-- phones, an activity's internal instructions.
--
-- Who may call it: Admin, Reservations and Operations (the people who prepare
-- and send itineraries). A cancelled booking has no itinerary to send.
-- SECURITY DEFINER because the guest's name lives in the customers table, which
-- Reservations and Operations cannot read directly; the function reads only
-- that one column and checks the caller itself first.
--
-- Undo (comment only; nothing is deleted by this file):
--   drop function public.ee_customer_itinerary(uuid);

create or replace function public.ee_customer_itinerary(p_booking uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_b public.ee_bookings;
  v_name text;
  v_days jsonb;
begin
  if coalesce(public.ee_role(), '') not in ('admin', 'reservations', 'operations') then
    raise exception 'Only reservations, operations or an admin can prepare a customer itinerary.';
  end if;
  if p_booking is null then
    raise exception 'Choose a booking.';
  end if;
  select * into v_b from public.ee_bookings b where b.id = p_booking;
  if not found then
    raise exception 'That booking does not exist.';
  end if;
  if v_b.status = 'cancelled' then
    raise exception 'A cancelled booking has no itinerary to send.';
  end if;

  select nullif(btrim(c.name), '') into v_name from public.ee_clients c where c.id = v_b.client_id;

  select coalesce(jsonb_agg(
           jsonb_build_object(
             'date', d.service_date::text,
             'place', nullif(btrim(d.location), ''),
             'plan', nullif(btrim(d.itinerary), ''),
             'pickup_time', to_char(d.pickup_time, 'HH24:MI'),
             'pickup_place', nullif(btrim(d.pickup_location), ''),
             'activities', coalesce((
               select jsonb_agg(
                        jsonb_build_object(
                          'title', i.title,
                          'start_time', to_char(i.start_time, 'HH24:MI'),
                          'place', nullif(btrim(i.location), ''),
                          'description', nullif(btrim(i.description), ''),
                          'pickup_time', to_char(i.pickup_time, 'HH24:MI'),
                          'pickup_place', nullif(btrim(i.pickup_location), ''))
                        order by i.sort_order, i.start_time nulls last, i.created_at)
                 from public.ee_day_items i
                where i.day_id = d.id and i.status <> 'cancelled'), '[]'::jsonb))
           order by d.service_date), '[]'::jsonb)
    into v_days
    from public.ee_booking_days d
   where d.booking_id = v_b.id;

  return jsonb_build_object(
    'ref', v_b.ref,
    'service_type', nullif(btrim(v_b.service_type), ''),
    'guests', v_b.guests,
    'guest_name', v_name,
    'days', v_days);
end;
$$;

revoke all on function public.ee_customer_itinerary(uuid) from public, anon;
grant execute on function public.ee_customer_itinerary(uuid) to authenticated;
