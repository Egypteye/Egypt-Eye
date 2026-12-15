import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { buildAnalytics, type AnBooking, type AnFollowup, type AnLead, type Analytics, type AnalyticsFilters } from "./analytics";
import { listLeadOwners } from "./queries";

// Reads for the lead analytics page. Everything goes through the signed-in person's own session, so the
// database decides what they may read. Nothing is written. Every part that fails is named, and a cut-off
// list says so: a number is never shown as complete when it is not.

const LEADS_LIMIT = 3000;
const CHUNK = 40;
const PAGE_CAP = 1000;

export type AnalyticsResult = {
  analytics: Analytics;
  /** People who can be picked as an owner filter (name only). */
  owners: { user_id: string; name: string }[];
  failed: string[];
  /** True when the range holds more inquiries than the page loads. */
  truncated: boolean;
};

/** Reads a query page by page (the server hands out at most 1000 rows at once), up to `cap` rows. */
async function readAll<T>(
  make: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: unknown }>,
  cap: number,
): Promise<{ rows: T[]; error: boolean; capped: boolean }> {
  const rows: T[] = [];
  for (let from = 0; from < cap; from += PAGE_CAP) {
    const { data, error } = await make(from, from + PAGE_CAP - 1);
    if (error) return { rows, error: true, capped: false };
    const got = (data ?? []) as T[];
    rows.push(...got);
    if (got.length < PAGE_CAP) return { rows, error: false, capped: false };
  }
  return { rows, error: false, capped: true };
}

function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export async function loadAnalytics(db: SupabaseClient, filters: AnalyticsFilters): Promise<AnalyticsResult> {
  const failed: string[] = [];
  let truncated = false;

  let ownerRows: { user_id: string; name: string }[] = [];
  try {
    ownerRows = await listLeadOwners(db);
  } catch {
    failed.push("team names");
  }
  const names = new Map(ownerRows.map((o) => [o.user_id, o.name]));

  const [leadsRes, rangeRes] = await Promise.all([
    readAll<AnLead>((a, b) => {
      let q = db
        .from("ee_leads")
        .select("id, platform, interested_in, assigned_to, status, closed_reason, request_date, received_at, created_at, booking_id")
        .gte("request_date", filters.from)
        .lte("request_date", filters.to)
        .order("request_date", { ascending: false })
        .order("id")
        .range(a, b);
      if (filters.owner === "none") q = q.is("assigned_to", null);
      else if (filters.owner !== "all") q = q.eq("assigned_to", filters.owner);
      return q;
    }, LEADS_LIMIT),
    readAll<AnFollowup>((a, b) => {
      let q = db
        .from("ee_lead_followups")
        .select("lead_id, created_at, by_user, by_name")
        .eq("kind", "followup")
        .gte("done_on", filters.from)
        .lte("done_on", filters.to)
        .order("created_at")
        .order("id")
        .range(a, b);
      if (filters.owner === "none") q = q.is("by_user", null);
      else if (filters.owner !== "all") q = q.eq("by_user", filters.owner);
      return q;
    }, 10000),
  ]);
  if (leadsRes.error) failed.push("inquiries");
  const leads = leadsRes.rows;
  truncated = leadsRes.capped;
  if (rangeRes.error) failed.push("follow-ups");
  else if (rangeRes.capped) failed.push("follow-ups (more than 10000, so the counts are cut off)");
  const rangeFollowups = rangeRes.rows;

  const bookingIds = [...new Set(leads.map((l) => l.booking_id).filter((x): x is string => !!x))];
  const [bookingParts, followupParts] = await Promise.all([
    Promise.all(
      chunks(bookingIds, 100).map((ids) =>
        db.from("ee_bookings").select("id, status, quoted_at, confirmed_at").in("id", ids),
      ),
    ),
    Promise.all(
      chunks(
        leads.filter((l) => l.received_at).map((l) => l.id),
        CHUNK,
      ).map((ids) =>
        db
          .from("ee_lead_followups")
          .select("lead_id, created_at, by_user, by_name")
          .eq("kind", "followup")
          .in("lead_id", ids)
          .order("created_at", { ascending: true })
          .limit(PAGE_CAP),
      ),
    ),
  ]);

  const bookings: AnBooking[] = [];
  for (const part of bookingParts) {
    if (part.error) {
      if (!failed.includes("bookings")) failed.push("bookings");
    } else bookings.push(...((part.data ?? []) as AnBooking[]));
  }
  const firstFollowups: AnFollowup[] = [];
  for (const part of followupParts) {
    if (part.error) {
      if (!failed.includes("response times")) failed.push("response times");
    } else {
      const rows = (part.data ?? []) as AnFollowup[];
      if (rows.length >= PAGE_CAP && !failed.includes("response times")) failed.push("response times");
      firstFollowups.push(...rows);
    }
  }

  const analytics = buildAnalytics({ leads, bookings, firstFollowups, rangeFollowups, names });
  return { analytics, owners: ownerRows.map((o) => ({ user_id: o.user_id, name: o.name })), failed, truncated };
}
