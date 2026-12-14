"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/auth";
import {
  SHORT_FORM_FIELDS,
  fillOnly,
  isNoteCategory,
  parseCustomerForm,
  NOTE_MAX,
  type CreateCustomerState,
  type CustomerInput,
} from "@/lib/customers";
import { todayInCairo } from "@/lib/dates";
import { friendlyError } from "@/lib/errors";
import { done, fail } from "@/lib/flash";
import { findCustomerMatches, getClient, isUuid } from "@/lib/queries";
import { canCorrectCustomers, canCreateCustomers, canFillCustomers, canMergeCustomers } from "@/lib/roles";

// Every action here starts with requireStaff and a role check for a clear
// message. The checks that matter are the database's: only reservations and
// admins can create a profile, and a Marketing or On-Ground save that tries to
// overwrite a recorded detail is refused by a trigger, whatever this code says.

function refresh(id?: string) {
  revalidatePath("/customers");
  if (id) revalidatePath(`/customers/${id}`);
}

/** The database stores a customer's details as typed; empty strings are not stored. */
function toRow(input: CustomerInput): Record<string, unknown> {
  return { ...input };
}

/**
 * Adds a customer, but first looks for the same person by phone, WhatsApp,
 * email and social handles. If anyone matches, nothing is created: the matches
 * come back so the employee can open the right profile, or confirm it is a
 * different person ("force").
 */
export async function createCustomerAction(_previous: CreateCustomerState, formData: FormData): Promise<CreateCustomerState> {
  const { supabase, staff } = await requireStaff();
  const values: Record<string, string> = {};
  for (const key of SHORT_FORM_FIELDS) values[key] = String(formData.get(key) ?? "");
  if (!canCreateCustomers(staff.role)) return { error: "Your role can't add customers. Ask Reservations.", values };

  const parsed = parseCustomerForm(formData, todayInCairo());
  if ("error" in parsed) return { error: parsed.error, values };
  const fields = parsed.fields;
  if (!fields.name) return { error: "A name is required. Everything else can wait.", values };

  if (formData.get("force") !== "1") {
    let matches;
    try {
      matches = await findCustomerMatches(supabase, {
        phone: fields.phone,
        whatsapp: fields.whatsapp,
        email: fields.email,
        instagram: fields.instagram,
        other: fields.other_socials,
      });
    } catch {
      return { error: "Couldn't check for an existing customer. Try again.", values };
    }
    if (matches.length > 0) return { matches, values };
  }

  const { data, error } = await supabase.from("ee_clients").insert(toRow(fields)).select("id").single();
  if (error || !data) return { error: friendlyError(error ?? { message: "no row returned" }), values };

  refresh();
  const next = formData.get("next") === "booking" ? `/bookings/new?client=${data.id}` : `/customers/${data.id}`;
  done(next, "Customer added.");
}

/**
 * Saves the profile form. Admin and Reservations may change anything. Anyone
 * else only adds what is still empty: the form never offers the filled fields,
 * and the database would refuse an overwrite even if it did.
 */
export async function updateCustomerAction(id: string, formData: FormData) {
  const { supabase, staff } = await requireStaff();
  const back = `/customers/${id}`;
  if (!isUuid(id)) fail("/customers", "That customer doesn't exist.");
  if (!canFillCustomers(staff.role)) fail(back, "Your role can't change customer details.");

  const current = await getClient(supabase, id);
  if (!current) fail("/customers", "That customer doesn't exist.");
  if (current.merged_into) fail(back, "This profile was merged into another. Open that one instead.");
  if (current.archived) fail(back, "This customer is archived. Restore them to make changes.");

  const parsed = parseCustomerForm(formData, todayInCairo());
  if ("error" in parsed) fail(back, parsed.error);

  let payload: Record<string, unknown>;
  if (canCorrectCustomers(staff.role)) {
    if (!parsed.fields.name) fail(back, "A name is required.");
    payload = toRow(parsed.fields);
  } else {
    payload = fillOnly(current, parsed.fields) as Record<string, unknown>;
  }

  const { data, error } = await supabase.from("ee_clients").update(payload).eq("id", id).select("id, phone, whatsapp, email, instagram, other_socials");
  if (error) fail(back, friendlyError(error));
  // A change the database quietly refuses affects zero rows rather than failing.
  if (!data?.length) fail(back, "That change wasn't saved. You may not have permission.");

  refresh(id);
  // Typing a number or handle that already belongs to someone else is how two
  // profiles of one person appear. Say so right away.
  const saved = data[0];
  let note = "";
  try {
    const matches = await findCustomerMatches(supabase, { phone: saved.phone, whatsapp: saved.whatsapp, email: saved.email, instagram: saved.instagram, other: saved.other_socials }, id);
    if (matches.length > 0) {
      note = ` Heads up: ${matches[0].matched.join(" and ")} also on the profile of ${matches[0].name}${matches.length > 1 ? ` and ${matches.length - 1} more` : ""}. If it is the same person, merge them.`;
    }
  } catch {
    // The save itself worked; the warning is a courtesy.
  }
  done(back, `Saved.${note}`);
}

/** Customers are archived, never deleted, so their booking history keeps a name. */
export async function archiveCustomerAction(id: string, archived: boolean) {
  const { supabase, staff } = await requireStaff();
  const back = `/customers/${id}`;
  if (!isUuid(id)) fail("/customers", "That customer doesn't exist.");
  if (!canCorrectCustomers(staff.role)) fail(back, "Only reservations and admins can archive customers.");

  const { data, error } = await supabase.from("ee_clients").update({ archived }).eq("id", id).is("merged_into", null).select("id");
  if (error) fail(back, friendlyError(error));
  if (!data?.length) fail(back, "That change wasn't saved. You may not have permission.");

  refresh(id);
  done(back, archived ? "Customer archived." : "Customer restored.");
}

/** A note on the profile: what was asked, said, noticed. Added to, never edited or removed. */
export async function addNoteAction(id: string, formData: FormData) {
  const { supabase, staff } = await requireStaff();
  const back = `/customers/${id}`;
  if (!isUuid(id)) fail("/customers", "That customer doesn't exist.");
  if (!canFillCustomers(staff.role)) fail(back, "Your role can't add notes.");

  const category = String(formData.get("category") ?? "general");
  if (!isNoteCategory(category)) fail(back, "Choose what kind of note this is.");
  const body = String(formData.get("body") ?? "").trim();
  if (!body) fail(back, "Write the note first.");
  if (body.length > NOTE_MAX) fail(back, `That note is too long (most ${NOTE_MAX} characters).`);

  const { error } = await supabase.from("ee_customer_notes").insert({ customer_id: id, category, body });
  if (error) fail(back, friendlyError(error));

  refresh(id);
  done(`${back}#timeline`, "Note added.");
}

/** Folds the other profile into this one: bookings, follow-ups, notes and history all move across. */
export async function mergeCustomersAction(keepId: string, formData: FormData) {
  const { supabase, staff } = await requireStaff();
  const removeId = String(formData.get("remove") ?? "");
  const back = `/customers/${keepId}`;
  if (!isUuid(keepId) || !isUuid(removeId)) fail("/customers", "That customer doesn't exist.");
  if (!canMergeCustomers(staff.role)) fail(back, "Only reservations and admins can merge customers.");
  if (formData.get("confirm") !== "yes") fail(`${back}/merge?with=${removeId}`, "Tick the box to confirm the merge.");

  const { error } = await supabase.rpc("ee_merge_customers", { p_keep: keepId, p_remove: removeId });
  if (error) fail(`${back}/merge?with=${removeId}`, friendlyError(error));

  refresh(keepId);
  refresh(removeId);
  revalidatePath("/followups");
  revalidatePath("/bookings");
  done(back, "Merged. The bookings, follow-ups, notes and history are all on this profile now.");
}
