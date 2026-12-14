"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/auth";
import { checkDateRange, formatDate, isIsoDate, resolveNextDate, todayInCairo } from "@/lib/dates";
import { friendlyError } from "@/lib/errors";
import { done, fail } from "@/lib/flash";
import { LEAD_PLATFORMS, isItineraryStatus } from "@/lib/options";
import { isFollowupOutcome, parseNextAction } from "@/lib/leads";
import { parseUsdInput } from "@/lib/money";
import { isUuid } from "@/lib/queries";
import type { CustomerMatch } from "@/lib/types";
import { canManageFollowups } from "@/lib/roles";

// Every action here is for admin and reservations. The database enforces the
// same thing (row-level security and the guarded functions), so these checks
// are for a clear message, not for safety.

function text(form: FormData, key: string): string | null {
  const value = String(form.get(key) ?? "").trim();
  return value ? value : null;
}

type LeadFields = {
  name: string;
  phone: string | null;
  email: string | null;
  country: string | null;
  instagram: string | null;
  platform: string;
  request_date: string;
  interested_in: string | null;
  travel_timing: string | null;
  pax: number | null;
  itinerary_status: string;
  notes: string | null;
  activity: string | null;
  travel_date: string | null;
  destinations: string | null;
  customer_requests: string | null;
};

function leadFieldsFrom(form: FormData, today: string): { fields: LeadFields } | { error: string } {
  const name = text(form, "name");
  if (!name) return { error: "A name is required." };

  const platform = text(form, "platform");
  if (!platform || !(LEAD_PLATFORMS as readonly string[]).includes(platform)) {
    return { error: "Choose where they contacted us." };
  }

  const requestDate = String(form.get("request_date") ?? "") || today;
  if (!isIsoDate(requestDate)) return { error: "Enter a valid date of request." };
  if (requestDate > today) return { error: "The date of request can't be in the future." };

  const paxText = text(form, "pax");
  let pax: number | null = null;
  if (paxText !== null) {
    const n = Number(paxText);
    if (!Number.isInteger(n) || n < 1 || n > 500) return { error: "Passengers must be a whole number from 1 to 500." };
    pax = n;
  }

  const itinerary = String(form.get("itinerary_status") ?? "not_sent");
  if (!isItineraryStatus(itinerary)) return { error: "Choose an itinerary status from the list." };

  const travelDate = text(form, "travel_date");
  if (travelDate && !isIsoDate(travelDate)) return { error: "Enter a valid travel date." };

  return {
    fields: {
      name,
      phone: text(form, "phone"),
      email: text(form, "email"),
      country: text(form, "country"),
      instagram: text(form, "instagram"),
      platform,
      request_date: requestDate,
      interested_in: text(form, "interested_in"),
      travel_timing: text(form, "travel_timing"),
      pax,
      itinerary_status: itinerary,
      notes: text(form, "notes"),
      activity: text(form, "activity"),
      travel_date: travelDate,
      destinations: text(form, "destinations"),
      customer_requests: text(form, "customer_requests"),
    },
  };
}

function refresh(id?: string) {
  revalidatePath("/followups");
  if (id) revalidatePath(`/followups/${id}`);
  revalidatePath("/");
}

// ---------------------------------------------------------------------------

export type CreateLeadState = {
  error?: string;
  matches?: CustomerMatch[];
  /** What was typed, so the form keeps it while the matches are shown. */
  values?: Record<string, string>;
};

function intText(form: FormData, key: string): string | undefined {
  return text(form, key) ?? undefined;
}

/**
 * The one intake form: customer + inquiry + optional follow-up + optional
 * booking, saved together by the database function `ee_intake` (all or nothing).
 * Matching is by phone, WhatsApp, email and Instagram, never by name; if anyone
 * matches, nothing is saved until the employee says which profile it belongs to.
 * A booking made here is always "quoted": confirming it is a separate, deliberate
 * step on the booking (normally once the deposit has been received).
 */
export async function createLeadAction(_previous: CreateLeadState, formData: FormData): Promise<CreateLeadState> {
  const { supabase, staff } = await requireStaff();
  const values: Record<string, string> = {};
  for (const [key, value] of formData.entries()) if (typeof value === "string" && !key.startsWith("$ACTION")) values[key] = value;
  if (!canManageFollowups(staff.role)) return { error: "Your role can't use the follow-up list.", values };

  const today = todayInCairo();
  const platform = text(formData, "platform");
  if (!platform || !(LEAD_PLATFORMS as readonly string[]).includes(platform)) return { error: "Choose where they contacted us.", values };

  const requestDate = String(formData.get("request_date") ?? "") || today;
  if (!isIsoDate(requestDate)) return { error: "Enter a valid date of request.", values };
  if (requestDate > today) return { error: "The date of request can't be in the future.", values };

  const paxText = text(formData, "pax");
  let pax: number | undefined;
  if (paxText !== null) {
    const n = Number(paxText);
    if (!Number.isInteger(n) || n < 1 || n > 500) return { error: "Passengers must be a whole number from 1 to 500.", values };
    pax = n;
  }

  const birth = text(formData, "birth_date");
  if (birth && (!isIsoDate(birth) || birth > today)) return { error: "Enter a valid date of birth.", values };
  const travelDate = text(formData, "travel_date");
  if (travelDate && !isIsoDate(travelDate)) return { error: "Enter a valid travel date.", values };

  // The next follow-up is optional here. Without a date, a typed next action is still kept.
  const preset = String(formData.get("next_preset") ?? "");
  let nextDate: string | undefined;
  if (preset) {
    const next = resolveNextDate(preset, String(formData.get("next_date") ?? ""), today);
    if ("error" in next) return { error: next.error, values };
    nextDate = next.date;
  }
  const action = parseNextAction(formData.get("next_action"));
  if ("error" in action) return { error: action.error, values };

  const assignedTo = text(formData, "assigned_to");
  if (assignedTo && !isUuid(assignedTo)) return { error: "Choose the owner from the list.", values };

  // Section C is optional. Only what was typed is sent.
  const booking: Record<string, string | number> = {};
  const service = intText(formData, "b_service_type");
  const location = intText(formData, "b_location");
  const bNotes = intText(formData, "b_notes");
  const start = intText(formData, "b_start");
  const end = intText(formData, "b_end");
  const guestsText = text(formData, "b_guests");
  const total = parseUsdInput(formData.get("b_total"));
  const deposit = parseUsdInput(formData.get("b_deposit"));
  if (total === null || deposit === null) return { error: "Enter amounts like 1250 or 1250.50.", values };
  if (deposit > total) return { error: "The deposit is larger than the total. Check both amounts.", values };
  if (service) booking.service_type = service;
  if (location) booking.location = location;
  if (bNotes) booking.notes = bNotes;
  if (total) booking.total_cents = total;
  if (deposit) booking.deposit_cents = deposit;
  if (guestsText !== null) {
    const g = Number(guestsText);
    if (!Number.isInteger(g) || g < 1 || g > 500) return { error: "Guests must be a whole number from 1 to 500.", values };
    booking.guests = g;
  }
  if (start) {
    if (!isIsoDate(start)) return { error: "Enter a valid service date.", values };
    const last = end && isIsoDate(end) ? end : start;
    const rangeError = checkDateRange(start, last);
    if (rangeError) return { error: rangeError, values };
    booking.start = start;
    booking.end = last;
  }
  if (Object.keys(booking).length > 0 && !start) {
    return { error: "To create a booking, enter the service date. Or clear the booking section and save the inquiry only.", values };
  }

  // Which profile does this belong to? "" = not asked yet, "new" = a new person, or an id.
  const choice = String(formData.get("customer") ?? "");
  if (choice && choice !== "new" && !isUuid(choice)) return { error: "That customer doesn't exist.", values };

  const payload: Record<string, unknown> = {
    name: intText(formData, "name"),
    phone: intText(formData, "phone"),
    whatsapp: intText(formData, "whatsapp"),
    email: intText(formData, "email"),
    instagram: intText(formData, "instagram"),
    other_socials: intText(formData, "other_socials"),
    country: intText(formData, "country"),
    nationality: intText(formData, "nationality"),
    birth_date: birth ?? undefined,
    platform,
    request_date: requestDate,
    interested_in: intText(formData, "interested_in"),
    activity: intText(formData, "activity"),
    travel_date: travelDate ?? undefined,
    travel_timing: intText(formData, "travel_timing"),
    pax,
    destinations: intText(formData, "destinations"),
    customer_requests: intText(formData, "customer_requests"),
    notes: intText(formData, "notes"),
    assigned_to: assignedTo ?? undefined,
    next_followup_on: nextDate,
    next_action: action.value ?? undefined,
    followup_reason: intText(formData, "followup_reason"),
  };
  if (Object.keys(booking).length > 0) payload.booking = booking;
  if (isUuid(choice)) payload.client_id = choice;
  else if (choice === "new") payload.confirm_new = true;

  const { data, error } = await supabase.rpc("ee_intake", { p: payload });
  if (error) return { error: friendlyError(error), values };
  const result = data as { outcome: string; matches?: CustomerMatch[]; lead_id?: string; booking_ref?: string | null; created_client?: boolean } | null;
  if (!result) return { error: "That could not be saved. Please try again.", values };
  if (result.outcome === "duplicates") return { matches: result.matches ?? [], values };
  if (!result.lead_id) return { error: "That could not be saved. Please try again.", values };

  refresh();
  revalidatePath("/customers");
  revalidatePath("/bookings");
  const parts = [result.created_client ? "Customer and inquiry saved." : "Inquiry added to the customer's profile."];
  if (result.booking_ref) parts.push(`Booking ${result.booking_ref} created as Quoted. Confirm it on the booking once the deposit is received.`);
  if (nextDate) parts.push(`Next follow-up: ${formatDate(nextDate)}.`);
  done(`/followups/${result.lead_id}`, parts.join(" "));
}

export async function updateLeadAction(id: string, formData: FormData) {
  const { supabase, staff } = await requireStaff();
  const back = `/followups/${id}`;
  if (!isUuid(id)) fail("/followups", "That record doesn't exist.");
  if (!canManageFollowups(staff.role)) fail("/", "Your role can't use the follow-up list.");

  const parsed = leadFieldsFrom(formData, todayInCairo());
  if ("error" in parsed) fail(back, parsed.error);

  const { data, error } = await supabase.from("ee_leads").update(parsed.fields).eq("id", id).select("id");
  if (error) fail(back, friendlyError(error));
  // A change the database quietly refuses affects zero rows rather than failing.
  if (!data?.length) fail(back, "That change wasn't saved. You may not have permission.");

  refresh(id);
  done(back, "Saved.");
}

/** Change only the reminder date, without recording that anyone was contacted. */
export async function rescheduleLeadAction(id: string, formData: FormData) {
  const { supabase, staff } = await requireStaff();
  const back = `/followups/${id}`;
  if (!isUuid(id)) fail("/followups", "That record doesn't exist.");
  if (!canManageFollowups(staff.role)) fail("/", "Your role can't use the follow-up list.");

  const next = resolveNextDate(String(formData.get("next_preset") ?? ""), String(formData.get("next_date") ?? ""), todayInCairo());
  if ("error" in next) fail(back, next.error);
  const action = parseNextAction(formData.get("next_action"));
  if ("error" in action) fail(back, action.error);

  const { data, error } = await supabase
    .from("ee_leads")
    .update({ next_followup_on: next.date, next_action: action.value })
    .eq("id", id)
    .eq("status", "open")
    .select("id");
  if (error) fail(back, friendlyError(error));
  if (!data?.length) fail(back, "That change wasn't saved. Only an open record has a next follow-up.");

  refresh(id);
  done(back, `Next follow-up moved to ${formatDate(next.date)}.`);
}

/** Records that the team followed up, what came of it, and when to follow up next, as one step. */
export async function logFollowupAction(id: string, formData: FormData) {
  const { supabase, staff } = await requireStaff();
  const back = `/followups/${id}`;
  if (!isUuid(id)) fail("/followups", "That record doesn't exist.");
  if (!canManageFollowups(staff.role)) fail("/", "Your role can't use the follow-up list.");

  const today = todayInCairo();
  const doneOn = String(formData.get("done_on") ?? "") || today;
  if (!isIsoDate(doneOn)) fail(back, "Enter a valid follow-up date.");
  if (doneOn > today) fail(back, "A follow-up can't be dated in the future.");

  const itinerary = String(formData.get("itinerary_status") ?? "");
  if (!isItineraryStatus(itinerary)) fail(back, "Choose an itinerary status from the list.");

  const outcomeRaw = String(formData.get("outcome") ?? "");
  if (outcomeRaw && !isFollowupOutcome(outcomeRaw)) fail(back, "Choose what came of the follow-up from the list.");
  const outcome = outcomeRaw || null;

  // Not interested ends the follow-ups, so no next date is needed. Otherwise a date is required
  // unless the customer is simply ready to book (then the booking is the next step).
  let nextDate: string | null = null;
  const preset = String(formData.get("next_preset") ?? "");
  if (outcome !== "not_interested" && (preset || (outcome !== "ready" && outcome !== "other"))) {
    const next = resolveNextDate(preset, String(formData.get("next_date") ?? ""), today);
    if ("error" in next) fail(back, next.error);
    nextDate = next.date;
  }
  const action = parseNextAction(formData.get("next_action"));
  if ("error" in action) fail(back, action.error);

  const { error } = await supabase.rpc("ee_log_followup", {
    p_lead: id,
    p_done_on: doneOn,
    p_note: text(formData, "note"),
    p_itinerary: itinerary,
    p_next: nextDate,
    p_next_action: action.value,
    p_outcome: outcome,
    p_reason: text(formData, "outcome_reason"),
  });
  if (error) fail(back, friendlyError(error));

  refresh(id);
  if (outcome === "not_interested") done(back, "Recorded. The record is closed and stays on file with its reason.");
  done(back, nextDate ? `Follow-up recorded. Next: ${formatDate(nextDate)}.` : "Follow-up recorded.");
}

/** Hands the lead to another Reservations employee (or an admin). The database checks who may own a lead. */
export async function assignLeadAction(id: string, formData: FormData) {
  const { supabase, staff } = await requireStaff();
  const back = `/followups/${id}`;
  if (!isUuid(id)) fail("/followups", "That record doesn't exist.");
  if (!canManageFollowups(staff.role)) fail("/", "Your role can't use the follow-up list.");

  const owner = String(formData.get("assigned_to") ?? "");
  if (!isUuid(owner)) fail(back, "Choose the owner from the list.");
  const { data, error } = await supabase.from("ee_leads").update({ assigned_to: owner }).eq("id", id).select("id");
  if (error) fail(back, friendlyError(error));
  if (!data?.length) fail(back, "That change wasn't saved. You may not have permission.");

  refresh(id);
  done(back, "Owner changed.");
}

export async function closeLeadAction(id: string, formData: FormData) {
  const { supabase, staff } = await requireStaff();
  const back = `/followups/${id}`;
  if (!isUuid(id)) fail("/followups", "That record doesn't exist.");
  if (!canManageFollowups(staff.role)) fail("/", "Your role can't use the follow-up list.");

  const reason = text(formData, "reason");
  if (!reason) fail(back, "Give a reason when closing a follow-up record.");

  const { error } = await supabase.rpc("ee_close_lead", { p_lead: id, p_reason: reason });
  if (error) fail(back, friendlyError(error));

  refresh(id);
  done(back, "Closed. It stays on file and can be reopened.");
}

export async function reopenLeadAction(id: string, formData: FormData) {
  const { supabase, staff } = await requireStaff();
  const back = `/followups/${id}`;
  if (!isUuid(id)) fail("/followups", "That record doesn't exist.");
  if (!canManageFollowups(staff.role)) fail("/", "Your role can't use the follow-up list.");

  const next = resolveNextDate(String(formData.get("next_preset") ?? ""), String(formData.get("next_date") ?? ""), todayInCairo());
  if ("error" in next) fail(back, next.error);

  const { error } = await supabase.rpc("ee_reopen_lead", { p_lead: id, p_next: next.date });
  if (error) fail(back, friendlyError(error));

  refresh(id);
  done(back, `Reopened. Next follow-up: ${formatDate(next.date)}.`);
}

/**
 * Connects the record to a client profile, then straight on to the booking.
 * With a client_id it links that existing profile; without one it creates a
 * profile from the record's own details, so nothing is typed again.
 */
export async function attachClientAction(id: string, formData: FormData) {
  const { supabase, staff } = await requireStaff();
  const back = `/followups/${id}`;
  if (!isUuid(id)) fail("/followups", "That record doesn't exist.");
  if (!canManageFollowups(staff.role)) fail("/", "Your role can't use the follow-up list.");

  const clientId = String(formData.get("client_id") ?? "");
  if (clientId && !isUuid(clientId)) fail(back, "That client doesn't exist.");

  const { error } = await supabase.rpc("ee_set_lead_client", { p_lead: id, p_client: clientId || null });
  if (error) fail(back, friendlyError(error));

  refresh(id);
  revalidatePath("/customers");
  done(`/bookings/new?lead=${id}`, clientId ? "Linked to the client profile." : "Client profile created from this record.");
}

/** For a customer who already booked: connect the booking by its reference. */
export async function linkBookingAction(id: string, formData: FormData) {
  const { supabase, staff } = await requireStaff();
  const back = `/followups/${id}`;
  if (!isUuid(id)) fail("/followups", "That record doesn't exist.");
  if (!canManageFollowups(staff.role)) fail("/", "Your role can't use the follow-up list.");

  const ref = text(formData, "ref");
  if (!ref) fail(back, "Enter the booking reference, like EE-0001.");

  const { error } = await supabase.rpc("ee_link_lead_booking", { p_lead: id, p_ref: ref });
  if (error) fail(back, friendlyError(error));

  refresh(id);
  revalidatePath("/bookings");
  done(back, "Marked as booked and linked.");
}
