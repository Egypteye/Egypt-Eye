"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/auth";
import { isCostKind } from "@/lib/costs";
import { friendlyError } from "@/lib/errors";
import { done, fail, safeReturnTo } from "@/lib/flash";
import { parseUsdInput } from "@/lib/money";
import { isUuid } from "@/lib/queries";
import { canWriteCost } from "@/lib/roles";

// Cost lines on a booking. Reservations enters ESTIMATES, Operations enters ACTUALS, Admin both.
// A line is never edited: it is VOIDED with a reason and a corrected line is added, so the money
// history is the rows themselves. The database enforces all of this (row-level security and a
// trigger on ee_costs); these checks only give a clear message.

function refresh(ref: string) {
  revalidatePath(`/bookings/${encodeURIComponent(ref)}`);
}

function optionalUuid(form: FormData, key: string): string | null | undefined {
  const raw = String(form.get(key) ?? "");
  if (!raw) return null;
  return isUuid(raw) ? raw : undefined;
}

export async function addCostAction(ref: string, form: FormData) {
  const { supabase, staff } = await requireStaff();
  const back = safeReturnTo(form.get("returnTo"), `/bookings/${encodeURIComponent(ref)}`);
  const kind = String(form.get("kind") ?? "");
  if (!isCostKind(kind)) fail(back, "Choose whether this is an estimate or an actual cost.");
  if (!canWriteCost(staff.role, kind)) fail(back, kind === "actual" ? "Only Operations and Admin enter actual costs." : "Only Reservations and Admin enter estimates.");

  const label = String(form.get("label") ?? "").trim();
  if (!label) fail(back, "Say what the cost is for.");
  if (label.length > 200) fail(back, "That description is too long (200 characters at most).");

  // A blank amount is NOT zero: refuse it, so a forgotten amount can never look like a free service.
  const rawAmount = String(form.get("amount") ?? "").trim();
  if (!rawAmount) fail(back, "Enter the amount (use 0 only if it really costs nothing).");
  const amount = parseUsdInput(rawAmount);
  if (amount === null) fail(back, "Enter the amount like 250 or 250.50.");

  const supplier = optionalUuid(form, "supplier_id");
  const item = optionalUuid(form, "day_item_id");
  if (supplier === undefined) fail(back, "That supplier doesn't exist.");
  if (item === undefined) fail(back, "That activity doesn't exist.");
  const notes = String(form.get("notes") ?? "").trim();
  if (notes.length > 1000) fail(back, "The note is too long (1000 characters at most).");

  const { data: booking } = await supabase.from("ee_bookings").select("id").eq("ref", ref).maybeSingle();
  if (!booking) fail(back, "That booking doesn't exist.");

  const { error } = await supabase
    .from("ee_costs")
    .insert({ booking_id: booking.id, kind, label, amount_cents: amount, supplier_id: supplier, day_item_id: item, notes: notes || null });
  if (error) fail(back, friendlyError(error));
  refresh(ref);
  done(back, kind === "actual" ? "Actual cost added." : "Estimate added.");
}

export async function voidCostAction(ref: string, costId: string, form: FormData) {
  const { supabase, staff } = await requireStaff();
  const back = safeReturnTo(form.get("returnTo"), `/bookings/${encodeURIComponent(ref)}`);
  if (!isUuid(costId)) fail(back, "That cost line doesn't exist.");
  const reason = String(form.get("reason") ?? "").trim();
  if (!reason) fail(back, "Give a reason for voiding a cost line.");
  if (reason.length > 500) fail(back, "That reason is too long (500 characters at most).");
  if (staff.role === "inspector" || staff.role === "marketing" || staff.role === "photo_editor") fail(back, "Your role can't void cost lines.");

  const { data, error } = await supabase.from("ee_costs").update({ status: "void", void_reason: reason }).eq("id", costId).select("id");
  if (error) fail(back, friendlyError(error));
  if (!data?.length) fail(back, "That change wasn't saved. You may not have permission for that line.");
  refresh(ref);
  done(back, "Cost line voided. It stays on file; add a corrected line if needed.");
}
