"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/auth";
import { friendlyError } from "@/lib/errors";
import { done, fail, safeReturnTo } from "@/lib/flash";
import { parseUsdInput } from "@/lib/money";
import { isUuid } from "@/lib/queries";
import { canAddQuotes } from "@/lib/roles";

// A quote is the price offered on an inquiry. Each one is a new version; an earlier quote is
// never changed or removed (the database has no update or delete for it). The booking's own
// total stays the agreed price; quotes only record what was offered along the way.

export async function addQuoteAction(leadId: string, form: FormData) {
  const { supabase, staff } = await requireStaff();
  const back = safeReturnTo(form.get("returnTo"), `/followups/${leadId}`);
  if (!canAddQuotes(staff.role)) fail(back, "Your role can't add quotes.");
  if (!isUuid(leadId)) fail(back, "That follow-up record doesn't exist.");
  const rawAmount = String(form.get("amount") ?? "").trim();
  if (!rawAmount) fail(back, "Enter the quoted price.");
  const amount = parseUsdInput(rawAmount);
  if (amount === null || amount <= 0) fail(back, "Enter the quoted price like 1250 or 1250.50 (more than zero).");
  const note = String(form.get("note") ?? "").trim();
  if (note.length > 1000) fail(back, "The note is too long (1000 characters at most).");

  const { error } = await supabase.from("ee_quotes").insert({ lead_id: leadId, amount_cents: amount, note: note || null });
  if (error) fail(back, friendlyError(error));
  revalidatePath(`/followups/${leadId}`);
  done(back, "Quote saved.");
}
