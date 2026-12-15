import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CostLine, Quote } from "./costs";
import { isUuid } from "./queries";

// Reads run as the signed-in person; the database returns only the lines their role may see
// (Reservations: estimates, Operations: actuals, Admin and Inspector: all, others: none).

type Db = SupabaseClient;

const COST_COLUMNS =
  "id, booking_id, kind, label, amount_cents, supplier_id, day_item_id, notes, status, void_reason, voided_by, voided_at, created_by, created_by_name, created_at";

export async function costsForBooking(db: Db, bookingId: string): Promise<CostLine[]> {
  if (!isUuid(bookingId)) return [];
  const { data, error } = await db.from("ee_costs").select(COST_COLUMNS).eq("booking_id", bookingId).order("created_at", { ascending: true });
  if (error) throw new Error(`Could not load the costs: ${error.message}`);
  return (data ?? []) as CostLine[];
}

export async function quotesForLead(db: Db, leadId: string): Promise<Quote[]> {
  if (!isUuid(leadId)) return [];
  const { data, error } = await db
    .from("ee_quotes")
    .select("id, lead_id, version, amount_cents, note, created_by_name, created_at")
    .eq("lead_id", leadId)
    .order("version", { ascending: true });
  if (error) throw new Error(`Could not load the quotes: ${error.message}`);
  return (data ?? []) as Quote[];
}
