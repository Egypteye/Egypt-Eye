"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/auth";
import { friendlyError } from "@/lib/errors";
import { done, fail, safeReturnTo } from "@/lib/flash";
import { isSupplierKind } from "@/lib/itinerary";
import { isUuid } from "@/lib/queries";
import { canManageSuppliers } from "@/lib/roles";

// The supplier directory. Admin and Operations keep it; the database enforces the
// same (row-level security on ee_suppliers). A supplier is archived, never deleted,
// so past itineraries still show who was booked.

function clean(form: FormData, key: string, max: number): string | null | undefined {
  const value = String(form.get(key) ?? "").trim();
  if (!value) return null;
  return value.length > max ? undefined : value;
}

function readFields(form: FormData, back: string) {
  const name = clean(form, "name", 120);
  if (!name) fail(back, name === undefined ? "The name is too long (120 characters at most)." : "Give the supplier a name.");
  const kind = String(form.get("kind") ?? "");
  if (!isSupplierKind(kind)) fail(back, "Pick what kind of supplier this is.");
  const phone = clean(form, "phone", 40);
  if (phone === undefined) fail(back, "The phone number is too long.");
  const notes = clean(form, "notes", 1000);
  if (notes === undefined) fail(back, "The notes are too long (1000 characters at most).");
  return { name, kind, phone, notes };
}

export async function addSupplierAction(form: FormData) {
  const { supabase, staff } = await requireStaff();
  const back = safeReturnTo(form.get("returnTo"), "/suppliers");
  if (!canManageSuppliers(staff.role)) fail(back, "Your role can't add suppliers.");
  const fields = readFields(form, back);
  const { error } = await supabase.from("ee_suppliers").insert(fields);
  if (error) fail(back, error.code === "23505" ? "That supplier is already in the directory." : friendlyError(error));
  revalidatePath("/suppliers");
  done(back, "Supplier added.");
}

export async function saveSupplierAction(id: string, form: FormData) {
  const { supabase, staff } = await requireStaff();
  const back = safeReturnTo(form.get("returnTo"), "/suppliers");
  if (!canManageSuppliers(staff.role)) fail(back, "Your role can't change suppliers.");
  if (!isUuid(id)) fail(back, "That supplier doesn't exist.");
  const fields = readFields(form, back);
  const { data, error } = await supabase.from("ee_suppliers").update(fields).eq("id", id).select("id");
  if (error) fail(back, error.code === "23505" ? "That supplier is already in the directory." : friendlyError(error));
  if (!data?.length) fail(back, "That change wasn't saved. You may not have permission.");
  revalidatePath("/suppliers");
  done(back, "Supplier saved.");
}

/** Archive or bring back. Never deletes. */
export async function setSupplierActiveAction(id: string, active: boolean, form: FormData) {
  const { supabase, staff } = await requireStaff();
  const back = safeReturnTo(form.get("returnTo"), "/suppliers");
  if (!canManageSuppliers(staff.role)) fail(back, "Your role can't change suppliers.");
  if (!isUuid(id)) fail(back, "That supplier doesn't exist.");
  const { data, error } = await supabase.from("ee_suppliers").update({ active }).eq("id", id).select("id");
  if (error) fail(back, friendlyError(error));
  if (!data?.length) fail(back, "That change wasn't saved. You may not have permission.");
  revalidatePath("/suppliers");
  done(back, active ? "Supplier is active again." : "Supplier archived. Past itineraries still show them.");
}
