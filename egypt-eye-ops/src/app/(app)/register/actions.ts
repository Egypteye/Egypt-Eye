"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/auth";
import { friendlyError } from "@/lib/errors";
import { done, fail, safeReturnTo } from "@/lib/flash";
import { PHOTO_LABELS, isPhotoStatus } from "@/lib/options";
import { canEditOps } from "@/lib/roles";

/**
 * One tap in the register: photos delivered, or back to pending. Everyone who
 * works on the day can do it; the database applies the same rule.
 */
export async function setPhotoStatusAction(ref: string, formData: FormData) {
  const { supabase, staff } = await requireStaff();
  const back = safeReturnTo(formData.get("returnTo"), "/register");
  if (!canEditOps(staff.role)) fail(back, "Your role can't change photo delivery.");

  const status = String(formData.get("photo_status") ?? "");
  if (!isPhotoStatus(status)) fail(back, "Choose Pending or Delivered.");

  const { data, error } = await supabase.from("ee_bookings").update({ photo_status: status }).eq("ref", ref).select("id");
  if (error) fail(back, friendlyError(error));
  if (!data?.length) fail(back, "That change wasn't saved. You may not have permission.");

  revalidatePath("/register");
  revalidatePath(`/bookings/${encodeURIComponent(ref)}`);
  done(back, `${ref}: photos ${PHOTO_LABELS[status].toLowerCase()}.`);
}
