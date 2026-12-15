"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/auth";
import { friendlyError } from "@/lib/errors";
import { done, fail, safeReturnTo } from "@/lib/flash";
import { MAX_BODY, hasMessages, isLinkKind } from "@/lib/messages";
import { isUuid } from "@/lib/queries";

// Internal messages (My Desk D4). The database enforces every rule (migration
// 020: who may send, who may receive, that a linked record must be one both
// people can open, 2000 characters at most, only the recipient marks read).
// These checks only give a clear message first. Nothing is edited or deleted.

function text(form: FormData, key: string): string {
  return String(form.get(key) ?? "").trim();
}

function refresh() {
  revalidatePath("/messages");
  revalidatePath("/desk");
}

/** Send a message to one person, optionally about one booking or inquiry. */
export async function sendMessageAction(form: FormData) {
  const { supabase, staff } = await requireStaff();
  const to = text(form, "to");
  const back = safeReturnTo(form.get("return_to"), isUuid(to) ? `/messages?with=${to}` : "/messages");
  if (!hasMessages(staff.role)) fail(back, "Messages are for Admin, Reservations, Operations, Marketing and Photo Editor.");
  if (!isUuid(to)) fail(back, "Choose someone to message.");
  const body = text(form, "body");
  if (!body) fail(back, "Write a message first.");
  if (body.length > MAX_BODY) fail(back, `The message is too long (${MAX_BODY} characters at most).`);
  const kind = text(form, "link_kind");
  const link = text(form, "link_id");
  if ((kind || link) && !(isLinkKind(kind) && isUuid(link))) fail(back, "That record could not be linked.");
  const { error } = await supabase.rpc("ee_send_message", {
    p_to: to,
    p_body: body,
    p_kind: kind || null,
    p_link: link || null,
  });
  if (error) fail(back, friendlyError(error));
  refresh();
  done(`/messages?with=${to}`, "Sent.");
}

/** The signed-in person marks everything from one person as read. */
export async function markReadAction(form: FormData) {
  const { supabase, staff } = await requireStaff();
  const from = text(form, "from");
  const back = safeReturnTo(form.get("return_to"), isUuid(from) ? `/messages?with=${from}` : "/messages");
  if (!hasMessages(staff.role)) fail(back, "Messages are for Admin, Reservations, Operations, Marketing and Photo Editor.");
  if (!isUuid(from)) fail(back, "Choose a conversation.");
  const { error } = await supabase.rpc("ee_mark_read", { p_from: from });
  if (error) fail(back, friendlyError(error));
  refresh();
  done(back, "Marked as read.");
}
