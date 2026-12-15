import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { WAIT_COLUMNS, type RecordKind, type WaitRow } from "./waiting";

// Reads for waiting marks. Everything goes through the signed-in person's own
// session, so row-level security decides what comes back (a booking's marks
// for Admin, Reservations, Operations and the Inspector; an inquiry's marks
// for Admin, Reservations and the Inspector). Nothing here writes: marking and
// clearing are database functions.

/** Every mark ever put on one record, newest first. Never throws: a failed read is reported, not shown as "no marks". */
export async function marksFor(db: SupabaseClient, kind: RecordKind, id: string): Promise<{ rows: WaitRow[]; failed: boolean }> {
  const { data, error } = await db
    .from("ee_waiting")
    .select(WAIT_COLUMNS)
    .eq("record_kind", kind)
    .eq("record_id", id)
    .order("set_at", { ascending: false })
    .limit(50);
  if (error) return { rows: [], failed: true };
  return { rows: (data ?? []) as WaitRow[], failed: false };
}

/** Every open mark this person can read (for My Desk). */
export async function openMarks(db: SupabaseClient): Promise<{ rows: WaitRow[]; failed: boolean }> {
  const { data, error } = await db.from("ee_waiting").select(WAIT_COLUMNS).is("cleared_at", null).order("set_at", { ascending: false }).limit(500);
  if (error) return { rows: [], failed: true };
  return { rows: (data ?? []) as WaitRow[], failed: false };
}
