import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { MESSAGE_COLUMNS, type MessagePerson, type MessageRow } from "./messages";

// Reads for internal messages. Everything goes through the signed-in person's
// own session, so row-level security decides what comes back: only messages
// they sent or received. Nothing here writes: sending and marking read are
// database functions.

/** My most recent messages (sent and received). Never throws: a failed read is reported, not shown as "no messages". */
export async function myMessages(db: SupabaseClient, limit = 400): Promise<{ rows: MessageRow[]; failed: boolean }> {
  const { data, error } = await db.from("ee_messages").select(MESSAGE_COLUMNS).order("created_at", { ascending: false }).limit(limit);
  if (error) return { rows: [], failed: true };
  return { rows: (data ?? []) as MessageRow[], failed: false };
}

/** The active team members I can message: name, role and job title, never an email address. */
export async function messagePeople(db: SupabaseClient): Promise<{ people: MessagePerson[]; failed: boolean }> {
  const { data, error } = await db.rpc("ee_message_people");
  if (error) return { people: [], failed: true };
  return { people: (data ?? []) as MessagePerson[], failed: false };
}

/** What a record to be linked is called, read with the signed-in person's own rights (nothing comes back for a record they cannot open). */
export async function linkLabel(db: SupabaseClient, kind: "booking" | "lead", id: string): Promise<string | null> {
  if (kind === "booking") {
    const { data } = await db.from("ee_bookings").select("ref").eq("id", id).maybeSingle();
    return (data as { ref: string } | null)?.ref ?? null;
  }
  const { data } = await db.from("ee_leads").select("name").eq("id", id).maybeSingle();
  const name = (data as { name: string } | null)?.name;
  return name ? `Inquiry from ${name.trim().split(" ")[0]}` : null;
}
