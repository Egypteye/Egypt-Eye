"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/auth";
import { friendlyError } from "@/lib/errors";
import { done, fail, safeReturnTo } from "@/lib/flash";
import { isUuid } from "@/lib/queries";
import { MAX_NOTE, canMarkWaiting, isRecordKind, markProblem } from "@/lib/waiting";

// Waiting on others (My Desk D5). The database enforces every rule (migration
// 021: who may mark or clear which kind of record, that the record is still
// open, that a named person is an active team member, lengths, and that a
// mark is never edited or deleted). These checks only give a clear message
// first.

function text(form: FormData, key: string): string {
  return String(form.get(key) ?? "").trim();
}

function refresh() {
  revalidatePath("/desk");
  revalidatePath("/desk/work");
  revalidatePath("/bookings", "layout");
  revalidatePath("/followups", "layout");
}

/** Mark a booking or an inquiry as waiting on someone. A new mark replaces the old one, which stays as history. */
export async function setWaitingAction(form: FormData) {
  const { supabase, staff } = await requireStaff();
  const back = safeReturnTo(form.get("return_to"), "/desk");
  const kind = text(form, "record_kind");
  const id = text(form, "record_id");
  if (!isRecordKind(kind) || !isUuid(id)) fail(back, "That record could not be marked.");
  if (!canMarkWaiting(staff.role, kind)) fail(back, "Your role cannot mark this kind of record as waiting.");
  const onKind = text(form, "on_kind");
  const onUserRaw = text(form, "on_user");
  const onUser = onUserRaw && isUuid(onUserRaw) ? onUserRaw : null;
  const label = text(form, "label");
  const note = text(form, "note");
  const problem = markProblem({ onKind, onUser, label, note });
  if (problem) fail(back, problem);
  const { error } = await supabase.rpc("ee_wait_set", {
    p_kind: kind,
    p_record: id,
    p_on_kind: onKind,
    p_on_user: onKind === "person" ? onUser : null,
    p_label: onKind === "external" ? label : null,
    p_note: note || null,
  });
  if (error) fail(back, friendlyError(error));
  refresh();
  done(back, "Marked as waiting.");
}

/** Clear the open mark: whoever it was waiting on has answered. The row stays as history. */
export async function clearWaitingAction(form: FormData) {
  const { supabase } = await requireStaff();
  const back = safeReturnTo(form.get("return_to"), "/desk");
  const id = text(form, "mark_id");
  if (!isUuid(id)) fail(back, "That mark could not be found.");
  const note = text(form, "clear_note");
  if (note.length > MAX_NOTE) fail(back, `The note is too long (${MAX_NOTE} characters at most).`);
  const { error } = await supabase.rpc("ee_wait_clear", { p_id: id, p_note: note || null });
  if (error) fail(back, friendlyError(error));
  refresh();
  done(back, "No longer waiting.");
}
