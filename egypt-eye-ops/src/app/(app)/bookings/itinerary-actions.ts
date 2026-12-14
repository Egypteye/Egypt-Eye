"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/auth";
import { friendlyError } from "@/lib/errors";
import { done, fail, safeReturnTo } from "@/lib/flash";
import { ITEM_SLOTS, isItemStatus, parseTimeInput } from "@/lib/itinerary";
import { isUuid } from "@/lib/queries";
import { canEditOps } from "@/lib/roles";

// Activities on a service day. Admin, Reservations and Operations work them; the
// database enforces the same (row-level security on ee_day_items) and also keeps
// the rules the screen cannot be trusted with (a guide must be a guide, an
// archived supplier cannot be newly picked, the booking always comes from the
// day). These checks are for a clear message, not for safety.

function text(form: FormData, key: string, max: number): string | null | undefined {
  const value = String(form.get(key) ?? "").trim();
  if (!value) return null;
  return value.length > max ? undefined : value;
}

function refresh(ref: string) {
  revalidatePath(`/bookings/${encodeURIComponent(ref)}`);
  revalidatePath("/ops");
  revalidatePath("/");
}

/** One quick field: the title (and optionally a time). Everything else is added afterwards. */
export async function addItemAction(ref: string, dayId: string, form: FormData) {
  const { supabase, staff } = await requireStaff();
  const back = safeReturnTo(form.get("returnTo"), `/bookings/${encodeURIComponent(ref)}`);
  if (!canEditOps(staff.role)) fail(back, "Your role can't add activities.");
  if (!isUuid(dayId)) fail(back, "That day doesn't exist.");
  const title = text(form, "title", 200);
  if (!title) fail(back, title === undefined ? "The activity name is too long (200 characters at most)." : "Give the activity a name.");
  const start = parseTimeInput(form.get("start_time"));
  if (start === undefined) fail(back, "Enter the start time like 08:30.");
  const { error } = await supabase.from("ee_day_items").insert({ day_id: dayId, title, start_time: start });
  if (error) fail(back, friendlyError(error));
  refresh(ref);
  done(back, "Activity added.");
}

export async function saveItemAction(ref: string, itemId: string, form: FormData) {
  const { supabase, staff } = await requireStaff();
  const back = safeReturnTo(form.get("returnTo"), `/bookings/${encodeURIComponent(ref)}`);
  if (!canEditOps(staff.role)) fail(back, "Your role can't change activities.");
  if (!isUuid(itemId)) fail(back, "That activity doesn't exist.");

  const title = text(form, "title", 200);
  if (!title) fail(back, title === undefined ? "The activity name is too long (200 characters at most)." : "Give the activity a name.");
  const start = parseTimeInput(form.get("start_time"));
  if (start === undefined) fail(back, "Enter the start time like 08:30.");
  const pickup = parseTimeInput(form.get("pickup_time"));
  if (pickup === undefined) fail(back, "Enter the pickup time like 08:30.");
  const status = String(form.get("status") ?? "");
  if (!isItemStatus(status)) fail(back, "Pick a status for the activity.");
  const location = text(form, "location", 300);
  const pickupLocation = text(form, "pickup_location", 300);
  const description = text(form, "description", 2000);
  const instructions = text(form, "instructions", 2000);
  if (location === undefined || pickupLocation === undefined) fail(back, "A place is too long (300 characters at most).");
  if (description === undefined || instructions === undefined) fail(back, "That text is too long (2000 characters at most).");

  const patch: Record<string, string | null> = {
    title,
    start_time: start,
    pickup_time: pickup,
    location,
    pickup_location: pickupLocation,
    description,
    instructions,
    status,
  };
  for (const slot of ITEM_SLOTS) {
    const raw = String(form.get(slot.field) ?? "");
    if (raw && !isUuid(raw)) fail(back, "That supplier doesn't exist.");
    patch[slot.field] = raw || null;
  }

  const { data, error } = await supabase.from("ee_day_items").update(patch).eq("id", itemId).select("id");
  if (error) fail(back, friendlyError(error));
  if (!data?.length) fail(back, "That change wasn't saved. You may not have permission.");
  refresh(ref);
  done(back, "Activity saved.");
}

export async function removeItemAction(ref: string, itemId: string, form: FormData) {
  const { supabase, staff } = await requireStaff();
  const back = safeReturnTo(form.get("returnTo"), `/bookings/${encodeURIComponent(ref)}`);
  if (!canEditOps(staff.role)) fail(back, "Your role can't remove activities.");
  if (!isUuid(itemId)) fail(back, "That activity doesn't exist.");
  const { data, error } = await supabase.from("ee_day_items").delete().eq("id", itemId).select("id");
  if (error) fail(back, friendlyError(error));
  if (!data?.length) fail(back, "That activity could not be removed.");
  refresh(ref);
  done(back, "Activity removed. The history keeps a note of it.");
}
