"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/auth";
import { checkDateRange, isIsoDate } from "@/lib/dates";
import { friendlyError } from "@/lib/errors";
import { done, fail, safeReturnTo } from "@/lib/flash";
import { parseUsdInput } from "@/lib/money";
import { ANIMAL_FIELDS, MAX_ANIMALS, isBookingStatus, isPhotoStatus } from "@/lib/options";
import { isUuid } from "@/lib/queries";
import { parseAnimalCount } from "@/lib/register";
import { canEditBookings, canEditDays, canEditOps } from "@/lib/roles";

function text(form: FormData, key: string): string | null {
  const value = String(form.get(key) ?? "").trim();
  return value ? value : null;
}

function guestsFrom(form: FormData): number | null {
  const n = Number(String(form.get("guests") ?? "").trim());
  return Number.isInteger(n) && n >= 1 && n <= 500 ? n : null;
}

/** Only an http(s) link is kept, so a stored link can never be a script. */
function urlFrom(form: FormData, key: string): string | null | undefined {
  const value = text(form, key);
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

/** Where the booking came from: short free text, so a typo can't store an essay. */
function sourceFrom(form: FormData): string | null | undefined {
  const value = text(form, "source");
  return value && value.length > 80 ? undefined : value;
}

/** Camels, horses and running horses: whole numbers 0 to 999, blank meaning none. */
function animalsFrom(form: FormData): { camels: number; horses: number; running_horses: number } | string {
  const out = { camels: 0, horses: 0, running_horses: 0 };
  for (const f of ANIMAL_FIELDS) {
    const n = parseAnimalCount(form.get(f.key));
    if (n === null) return `${f.label} must be a whole number from 0 to ${MAX_ANIMALS}.`;
    out[f.key] = n;
  }
  return out;
}

function moneyFrom(form: FormData): { total: number; deposit: number } | string {
  const total = parseUsdInput(form.get("total"));
  const deposit = parseUsdInput(form.get("deposit"));
  if (total === null) return "The total isn't a valid amount. Use numbers like 1250 or 1250.50.";
  if (deposit === null) return "The deposit isn't a valid amount. Use numbers like 300 or 300.50.";
  if (deposit > total) return "The deposit is larger than the total. Check both amounts.";
  return { total, deposit };
}

// ---------------------------------------------------------------------------

export async function createBookingAction(formData: FormData) {
  const { supabase, staff } = await requireStaff();
  const clientId = String(formData.get("client_id") ?? "");
  // Started from a follow-up record: the booking and the "booked" mark are made together.
  const leadRaw = String(formData.get("lead") ?? "");
  const leadId = isUuid(leadRaw) ? leadRaw : null;
  const back = leadId ? `/bookings/new?lead=${leadId}` : isUuid(clientId) ? `/bookings/new?client=${clientId}` : "/bookings/new";
  if (!canEditBookings(staff.role)) fail("/bookings", "Your role can't create bookings.");
  if (!isUuid(clientId)) fail(back, "Choose a client first.");

  const guests = guestsFrom(formData);
  if (guests === null) fail(back, "Guests must be a whole number from 1 to 500.");
  const money = moneyFrom(formData);
  if (typeof money === "string") fail(back, money);

  const start = String(formData.get("start") ?? "");
  const end = String(formData.get("end") ?? "") || start;
  const rangeError = checkDateRange(start, end);
  if (rangeError) fail(back, rangeError);

  const link = urlFrom(formData, "itinerary_url");
  if (link === undefined) fail(back, "The itinerary link must start with https://");

  const status = String(formData.get("status") ?? "quoted");
  if (!isBookingStatus(status) || status === "completed" || status === "cancelled") {
    fail(back, "Choose Inquiry, Quoted or Confirmed for a new booking.");
  }

  // The register's details: where it came from, who is assigned, animals used.
  const source = sourceFrom(formData);
  if (source === undefined) fail(back, "The booking source is too long. Keep it to a few words.");
  const assigned = text(formData, "assigned_to");
  if (assigned && assigned.length > 120) fail(back, "The assigned name is too long.");
  const animals = animalsFrom(formData);
  if (typeof animals === "string") fail(back, animals);

  const args = {
    p_client: clientId,
    p_status: status,
    p_service_type: text(formData, "service_type"),
    p_guests: guests,
    p_total_cents: money.total,
    p_deposit_cents: money.deposit,
    p_start: start,
    p_end: end,
    p_location: text(formData, "location"),
    p_itinerary_url: link,
    p_notes: text(formData, "notes"),
  };
  const { data, error } = leadId
    ? await supabase.rpc("ee_create_booking_for_lead", { p_lead: leadId, ...args })
    : await supabase.rpc("ee_create_booking", args);
  if (error || typeof data !== "string") fail(back, friendlyError(error ?? { message: "no reference returned" }));

  // The booking exists. Now the register details, on the same record. If this
  // part fails the booking is still safe, and the person is told what to redo.
  const wantsExtras = source !== null || assigned !== null || animals.camels + animals.horses + animals.running_horses > 0;
  if (wantsExtras) {
    const created = `/bookings/${data}`;
    const { data: row, error: findError } = await supabase.from("ee_bookings").select("id").eq("ref", data).maybeSingle();
    if (findError || !row) fail(created, `Booking ${data} was created, but its register details weren't saved. Add them here.`);
    const patch: Record<string, string | number> = { ...animals };
    if (source) patch.source = source;
    const { error: extraError } = await supabase.from("ee_bookings").update(patch).eq("id", row.id);
    if (extraError) fail(created, `Booking ${data} was created, but its register details weren't saved: ${friendlyError(extraError)}`);
    if (assigned) {
      const { error: dayError } = await supabase.from("ee_booking_days").update({ assigned_to: assigned }).eq("booking_id", row.id);
      if (dayError) fail(created, `Booking ${data} was created, but the assigned name wasn't saved: ${friendlyError(dayError)}`);
    }
  }

  revalidatePath("/bookings");
  revalidatePath("/register");
  revalidatePath("/ops");
  revalidatePath("/");
  if (leadId) {
    revalidatePath("/followups");
    revalidatePath(`/followups/${leadId}`);
  }
  done(`/bookings/${data}`, leadId ? `Booking ${data} created and the follow-up record marked as booked.` : `Booking ${data} created.`);
}

export async function updateBookingAction(ref: string, formData: FormData) {
  const { supabase, staff } = await requireStaff();
  const back = `/bookings/${encodeURIComponent(ref)}`;
  if (!canEditBookings(staff.role)) fail(back, "Your role can't change booking details.");

  const guests = guestsFrom(formData);
  if (guests === null) fail(back, "Guests must be a whole number from 1 to 500.");
  const money = moneyFrom(formData);
  if (typeof money === "string") fail(back, money);
  const link = urlFrom(formData, "itinerary_url");
  if (link === undefined) fail(back, "The itinerary link must start with https://");

  const { data, error } = await supabase
    .from("ee_bookings")
    .update({
      service_type: text(formData, "service_type"),
      guests,
      total_cents: money.total,
      deposit_cents: money.deposit,
      itinerary_url: link,
      notes: text(formData, "notes"),
    })
    .eq("ref", ref)
    .select("id");
  if (error) fail(back, friendlyError(error));
  if (!data?.length) fail(back, "That change wasn't saved. You may not have permission.");

  revalidatePath(back);
  revalidatePath("/bookings");
  revalidatePath("/register");
  revalidatePath("/ops");
  revalidatePath("/");
  done(back, "Saved.");
}

export async function updateOpsNotesAction(ref: string, formData: FormData) {
  const { supabase, staff } = await requireStaff();
  const back = `/bookings/${encodeURIComponent(ref)}`;
  if (!canEditOps(staff.role)) fail(back, "Your role can't change operations notes.");

  const { data, error } = await supabase
    .from("ee_bookings")
    .update({ ops_notes: text(formData, "ops_notes") })
    .eq("ref", ref)
    .select("id");
  if (error) fail(back, friendlyError(error));
  if (!data?.length) fail(back, "That change wasn't saved. You may not have permission.");

  revalidatePath(back);
  revalidatePath("/ops");
  done(back, "Operations notes saved.");
}

/**
 * The register details on a booking: photo delivery and animal counts (any
 * team member who works on the day), and where the booking came from
 * (reservations and admins only). The database enforces the same split.
 */
export async function updateRegisterDetailsAction(ref: string, formData: FormData) {
  const { supabase, staff } = await requireStaff();
  const back = `/bookings/${encodeURIComponent(ref)}`;
  if (!canEditOps(staff.role)) fail(back, "Your role can't change these details.");

  const photo = String(formData.get("photo_status") ?? "");
  if (!isPhotoStatus(photo)) fail(back, "Choose Pending or Delivered for the photos.");
  const animals = animalsFrom(formData);
  if (typeof animals === "string") fail(back, animals);

  const patch: Record<string, string | number | null> = { photo_status: photo, ...animals };
  if (canEditBookings(staff.role)) {
    const source = sourceFrom(formData);
    if (source === undefined) fail(back, "The booking source is too long. Keep it to a few words.");
    patch.source = source;
  }

  const { data, error } = await supabase.from("ee_bookings").update(patch).eq("ref", ref).select("id");
  if (error) fail(back, friendlyError(error));
  if (!data?.length) fail(back, "That change wasn't saved. You may not have permission.");

  revalidatePath(back);
  revalidatePath("/register");
  done(back, "Register details saved.");
}

/**
 * Status changes. Operations can only move between Confirmed and Completed;
 * the database enforces that whatever this function does. A cancellation needs
 * a reason, and nothing is ever deleted: the booking keeps its history.
 */
export async function setStatusAction(ref: string, formData: FormData) {
  const { supabase, staff } = await requireStaff();
  const back = `/bookings/${encodeURIComponent(ref)}`;
  const status = String(formData.get("status") ?? "");
  if (!isBookingStatus(status)) fail(back, "Choose a status.");

  if (staff.role === "operations") {
    if (status !== "completed" && status !== "confirmed") fail(back, "Your role can only mark a booking Completed.");
  } else if (!canEditBookings(staff.role)) {
    fail(back, "Your role can't change the status.");
  }

  const patch: Record<string, string | null> = { status };
  if (status === "cancelled") {
    const reason = text(formData, "reason");
    if (!reason) fail(back, "Give a reason when cancelling a booking.");
    patch.cancellation_reason = reason;
  }

  const { data, error } = await supabase.from("ee_bookings").update(patch).eq("ref", ref).select("id");
  if (error) fail(back, friendlyError(error));
  if (!data?.length) fail(back, "That change wasn't saved. You may not have permission.");

  revalidatePath(back);
  revalidatePath("/bookings");
  revalidatePath("/ops");
  revalidatePath("/");
  done(safeReturnTo(formData.get("returnTo"), back), `Marked ${status}.`);
}

// ---------------------------------------------------------------------------
// Completion, one service day at a time
// ---------------------------------------------------------------------------

/** Record that one service day was delivered. The booking becomes completed
 *  only when no open day is left (the database decides). */
export async function completeDayAction(dayId: string, ref: string, formData: FormData) {
  const { supabase, staff } = await requireStaff();
  const back = safeReturnTo(formData.get("returnTo"), `/bookings/${encodeURIComponent(ref)}`);
  if (!isUuid(dayId)) fail(back, "That day doesn't exist.");
  if (!canEditOps(staff.role)) fail(back, "Your role can't record a service as completed.");

  const { data, error } = await supabase.rpc("ee_complete_service_day", { p_day: dayId });
  if (error) fail(back, friendlyError(error));

  for (const path of [`/bookings/${encodeURIComponent(ref)}`, "/ops", "/completed", "/leads", "/calendar", "/"]) revalidatePath(path);
  done(back, data === "booking" ? "That was the last day: the booking is now completed." : "Day recorded as completed.");
}

/** Admin only: undo a completion, with a reason that is kept in the history. */
export async function reopenDayAction(dayId: string, ref: string, formData: FormData) {
  const { supabase, staff } = await requireStaff();
  const back = safeReturnTo(formData.get("returnTo"), `/bookings/${encodeURIComponent(ref)}`);
  if (!isUuid(dayId)) fail(back, "That day doesn't exist.");
  if (staff.role !== "admin") fail(back, "Only an admin can reopen a completed day.");
  const reason = text(formData, "reason");
  if (!reason) fail(back, "Give a reason for reopening this day.");

  const { error } = await supabase.rpc("ee_reopen_service_day", { p_day: dayId, p_reason: reason });
  if (error) fail(back, friendlyError(error));

  for (const path of [`/bookings/${encodeURIComponent(ref)}`, "/ops", "/completed", "/leads", "/calendar", "/"]) revalidatePath(path);
  done(back, "Day reopened.");
}

// ---------------------------------------------------------------------------
// Days
// ---------------------------------------------------------------------------

function timeFrom(form: FormData): string | null | undefined {
  const value = text(form, "pickup_time");
  if (!value) return null;
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : undefined;
}

export async function updateDayAction(ref: string, dayId: string, formData: FormData) {
  const { supabase, staff } = await requireStaff();
  const back = safeReturnTo(formData.get("returnTo"), `/bookings/${encodeURIComponent(ref)}`);
  if (!isUuid(dayId)) fail(back, "That day doesn't exist.");
  if (!canEditOps(staff.role)) fail(back, "Your role can't change day details.");

  const time = timeFrom(formData);
  if (time === undefined) fail(back, "Enter the pickup time like 08:30.");

  const patch: Record<string, string | null> = {
    pickup_time: time,
    pickup_location: text(formData, "pickup_location"),
    location: text(formData, "location"),
    itinerary: text(formData, "itinerary"),
    assigned_to: text(formData, "assigned_to"),
    driver: text(formData, "driver"),
    guide: text(formData, "guide"),
    notes: text(formData, "notes"),
  };
  // Only reservations and admins move a day to another date; operations keep it.
  const newDate = String(formData.get("service_date") ?? "");
  if (canEditDays(staff.role) && newDate) {
    if (!isIsoDate(newDate)) fail(back, "Enter a valid date.");
    patch.service_date = newDate;
  }

  const { data, error } = await supabase.from("ee_booking_days").update(patch).eq("id", dayId).select("id");
  if (error) fail(back, friendlyError(error));
  if (!data?.length) fail(back, "That change wasn't saved. You may not have permission.");

  revalidatePath(`/bookings/${encodeURIComponent(ref)}`);
  revalidatePath("/ops");
  revalidatePath("/");
  done(back, "Day saved.");
}

export async function addDayAction(ref: string, bookingId: string, formData: FormData) {
  const { supabase, staff } = await requireStaff();
  const back = `/bookings/${encodeURIComponent(ref)}`;
  if (!canEditDays(staff.role)) fail(back, "Your role can't add days.");
  if (!isUuid(bookingId)) fail(back, "That booking doesn't exist.");
  const date = String(formData.get("service_date") ?? "");
  if (!isIsoDate(date)) fail(back, "Enter a valid date.");

  const { error } = await supabase
    .from("ee_booking_days")
    .insert({ booking_id: bookingId, service_date: date, location: text(formData, "location") });
  if (error) fail(back, friendlyError(error));

  revalidatePath(back);
  revalidatePath("/ops");
  revalidatePath("/");
  done(back, "Day added.");
}

export async function removeDayAction(ref: string, dayId: string) {
  const { supabase, staff } = await requireStaff();
  const back = `/bookings/${encodeURIComponent(ref)}`;
  if (!canEditDays(staff.role)) fail(back, "Your role can't remove days.");
  if (!isUuid(dayId)) fail(back, "That day doesn't exist.");

  const { data, error } = await supabase.from("ee_booking_days").delete().eq("id", dayId).select("id");
  if (error) fail(back, friendlyError(error));
  if (!data?.length) fail(back, "That day wasn't removed. You may not have permission.");

  revalidatePath(back);
  revalidatePath("/ops");
  revalidatePath("/");
  done(back, "Day removed.");
}
