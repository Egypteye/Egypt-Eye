"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/auth";
import { friendlyError } from "@/lib/errors";
import { done, fail, safeReturnTo } from "@/lib/flash";
import { isUuid } from "@/lib/queries";
import { canEditClients } from "@/lib/roles";

function text(form: FormData, key: string): string | null {
  const value = String(form.get(key) ?? "").trim();
  return value ? value : null;
}

function fieldsFrom(form: FormData) {
  return {
    name: text(form, "name"),
    phone: text(form, "phone"),
    email: text(form, "email"),
    country: text(form, "country"),
    source: text(form, "source"),
    preferences: text(form, "preferences"),
    special_requests: text(form, "special_requests"),
    notes: text(form, "notes"),
  };
}

export async function createClientAction(formData: FormData) {
  const { supabase, staff } = await requireStaff();
  const back = safeReturnTo(formData.get("returnTo"), "/clients/new");
  if (!canEditClients(staff.role)) fail(back, "Your role can't add clients.");

  const fields = fieldsFrom(formData);
  if (!fields.name) fail(back, "A name is required.");

  const { data, error } = await supabase.from("ee_clients").insert(fields).select("id").single();
  if (error || !data) fail(back, friendlyError(error ?? { message: "no row returned" }));

  revalidatePath("/clients");
  // Started from "new booking": carry straight on to that booking.
  const next = formData.get("next") === "booking" ? `/bookings/new?client=${data.id}` : `/clients/${data.id}`;
  done(next, "Client added.");
}

export async function updateClientAction(id: string, formData: FormData) {
  const { supabase, staff } = await requireStaff();
  const back = `/clients/${id}`;
  if (!isUuid(id)) fail("/clients", "That client doesn't exist.");
  if (!canEditClients(staff.role)) fail(back, "Your role can't change client details.");

  const fields = fieldsFrom(formData);
  if (!fields.name) fail(back, "A name is required.");

  const { data, error } = await supabase.from("ee_clients").update(fields).eq("id", id).select("id");
  if (error) fail(back, friendlyError(error));
  // A change the database quietly refuses affects zero rows rather than failing.
  if (!data?.length) fail(back, "That change wasn't saved. You may not have permission.");

  revalidatePath("/clients");
  revalidatePath(back);
  done(back, "Saved.");
}

/** Clients are archived, never deleted, so their booking history always has a name on it. */
export async function archiveClientAction(id: string, archived: boolean) {
  const { supabase, staff } = await requireStaff();
  const back = `/clients/${id}`;
  if (!isUuid(id)) fail("/clients", "That client doesn't exist.");
  if (!canEditClients(staff.role)) fail(back, "Your role can't archive clients.");

  const { data, error } = await supabase.from("ee_clients").update({ archived }).eq("id", id).select("id");
  if (error) fail(back, friendlyError(error));
  if (!data?.length) fail(back, "That change wasn't saved. You may not have permission.");

  revalidatePath("/clients");
  revalidatePath(back);
  done(back, archived ? "Client archived." : "Client restored.");
}
