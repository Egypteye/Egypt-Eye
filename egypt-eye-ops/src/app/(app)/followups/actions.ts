"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/auth";
import { formatDate, isIsoDate, resolveNextDate, todayInCairo } from "@/lib/dates";
import { friendlyError } from "@/lib/errors";
import { done, fail } from "@/lib/flash";
import { LEAD_PLATFORMS, isItineraryStatus } from "@/lib/options";
import { parseNextAction } from "@/lib/leads";
import { findCustomerMatches, isUuid } from "@/lib/queries";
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

/**
 * Adds an inquiry to the follow-up list AND to the customer database: the
 * inquiry is connected to the customer's one permanent profile (an existing one
 * the team picks, or a new one made from the inquiry). Matching is by phone,
 * email and Instagram, never by name; if anyone matches, nothing is saved until
 * the employee says which profile it belongs to.
 */
export async function createLeadAction(_previous: CreateLeadState, formData: FormData): Promise<CreateLeadState> {
  const { supabase, staff } = await requireStaff();
  const values: Record<string, string> = {};
  for (const [key, value] of formData.entries()) if (typeof value === "string" && !key.startsWith("$ACTION")) values[key] = value;
  if (!canManageFollowups(staff.role)) return { error: "Your role can't use the follow-up list.", values };

  const today = todayInCairo();
  const parsed = leadFieldsFrom(formData, today);
  if ("error" in parsed) return { error: parsed.error, values };
  const next = resolveNextDate(String(formData.get("next_preset") ?? ""), String(formData.get("next_date") ?? ""), today);
  if ("error" in next) return { error: next.error, values };
  const action = parseNextAction(formData.get("next_action"));
  if ("error" in action) return { error: action.error, values };

  // Which profile does this belong to? "" = not asked yet, "new" = a new person, or an id.
  const choice = String(formData.get("customer") ?? "");
  if (choice && choice !== "new" && !isUuid(choice)) return { error: "That customer doesn't exist.", values };
  if (!choice) {
    let matches;
    try {
      matches = await findCustomerMatches(supabase, { phone: parsed.fields.phone, email: parsed.fields.email, instagram: parsed.fields.instagram });
    } catch {
      return { error: "Couldn't check for an existing customer. Try again.", values };
    }
    if (matches.length > 0) return { matches, values };
  }

  const { data, error } = await supabase
    .from("ee_leads")
    .insert({ ...parsed.fields, next_followup_on: next.date, next_action: action.value })
    .select("id")
    .single();
  if (error || !data) return { error: friendlyError(error ?? { message: "no row returned" }), values };

  const { error: linkError } = await supabase.rpc("ee_set_lead_client", { p_lead: data.id, p_client: isUuid(choice) ? choice : null });

  refresh();
  revalidatePath("/customers");
  if (linkError) {
    done(`/followups/${data.id}`, `Added, but the customer profile wasn't connected (${friendlyError(linkError)}). Connect it below.`);
  }
  done(`/followups/${data.id}`, `Added, and connected to the customer database. Next follow-up: ${formatDate(next.date)}.`);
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

/** Records that the team followed up, and when to follow up next, as one step. */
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

  const next = resolveNextDate(String(formData.get("next_preset") ?? ""), String(formData.get("next_date") ?? ""), today);
  if ("error" in next) fail(back, next.error);
  const action = parseNextAction(formData.get("next_action"));
  if ("error" in action) fail(back, action.error);

  const { error } = await supabase.rpc("ee_log_followup", {
    p_lead: id,
    p_done_on: doneOn,
    p_note: text(formData, "note"),
    p_itinerary: itinerary,
    p_next: next.date,
    p_next_action: action.value,
  });
  if (error) fail(back, friendlyError(error));

  refresh(id);
  done(back, `Follow-up recorded. Next: ${formatDate(next.date)}.`);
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
