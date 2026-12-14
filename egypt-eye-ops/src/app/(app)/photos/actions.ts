"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/auth";
import { friendlyError } from "@/lib/errors";
import { done, fail, safeReturnTo } from "@/lib/flash";
import { isDriveLink, isPhotoJobStatus } from "@/lib/photos";
import { isUuid } from "@/lib/queries";
import { canManagePhotos, isPhotoEditor } from "@/lib/roles";

// Admin, Reservations and Operations change the job itself. The Photo Editor
// goes through ee_photo_update, which lets them set only the editing statuses,
// the link and the notes. The database enforces both; these checks are for a
// clear message, not for safety.

export async function savePhotoJobAction(form: FormData) {
  const { supabase, staff } = await requireStaff();
  const back = safeReturnTo(form.get("return_to"), "/photos");

  const id = String(form.get("id") ?? "");
  const status = String(form.get("status") ?? "");
  if (!isUuid(id) || !isPhotoJobStatus(status)) fail(back, "That photo job could not be found.");

  const link = String(form.get("drive_link") ?? "").trim();
  if (link && !isDriveLink(link)) fail(back, "Enter the full web address of the photos, starting with http:// or https://.");
  const notes = String(form.get("notes") ?? "").trim();
  if (notes.length > 2000) fail(back, "The notes are too long (2000 characters at most).");

  if (isPhotoEditor(staff.role)) {
    const { error } = await supabase.rpc("ee_photo_update", { p_job: id, p_status: status, p_drive_link: link || null, p_notes: notes || null });
    if (error) fail(back, friendlyError(error));
  } else if (canManagePhotos(staff.role)) {
    const { data, error } = await supabase.from("ee_photo_jobs").update({ status, drive_link: link || null, notes: notes || null }).eq("id", id).select("id");
    if (error) fail(back, friendlyError(error));
    if (!data || data.length === 0) fail(back, "That photo job could not be changed.");
  } else {
    fail(back, "Your role can't change photo jobs.");
  }
  revalidatePath("/photos");
  revalidatePath("/ops");
  revalidatePath("/register");
  done(back, "Photo job saved.");
}
