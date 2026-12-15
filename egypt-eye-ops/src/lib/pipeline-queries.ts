import type { SupabaseClient } from "@supabase/supabase-js";
import type { PipelineBooking, PipelineDay } from "./pipeline";
import type { Lead } from "./types";

type Db = SupabaseClient;

const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null);

type RawBooking = {
  id: string;
  ref: string;
  status: PipelineBooking["status"];
  service_type: string | null;
  guests: number;
  source: string | null;
  deposit_cents: number;
  created_at: string;
  ee_clients: { name: string | null; phone: string | null } | { name: string | null; phone: string | null }[] | null;
  ee_booking_days: PipelineDay[] | null;
};

const LIMIT = 1500;

/**
 * Everything the Leads page needs, read with the signed-in person's own rights: the
 * database decides which leads and bookings they may read (Operations reads bookings but
 * no inquiries; the Inspector reads both and changes neither). A failed half is reported,
 * never silently shown as "nothing".
 */
export async function loadPipeline(db: Db): Promise<{ leads: Lead[]; bookings: PipelineBooking[]; failed: string[] }> {
  const failed: string[] = [];
  const [leadsRes, bookingsRes] = await Promise.all([
    db.from("ee_leads").select("*").order("created_at", { ascending: false }).limit(LIMIT),
    db
      .from("ee_bookings")
      .select("id, ref, status, service_type, guests, source, deposit_cents, created_at, ee_clients(name, phone), ee_booking_days(service_date, pickup_time, location, guide, driver, assigned_to)")
      .neq("status", "completed")
      .order("created_at", { ascending: false })
      .limit(LIMIT),
  ]);
  if (leadsRes.error) failed.push("inquiries");
  if (bookingsRes.error) failed.push("bookings");
  const bookings = ((bookingsRes.data ?? []) as unknown as RawBooking[]).map<PipelineBooking>((b) => {
    const client = one(b.ee_clients);
    return {
      id: b.id,
      ref: b.ref,
      status: b.status,
      client_name: client?.name ?? null,
      client_phone: client?.phone ?? null,
      service_type: b.service_type,
      guests: b.guests,
      source: b.source,
      deposit_cents: b.deposit_cents,
      created_at: b.created_at,
      days: b.ee_booking_days ?? [],
    };
  });
  return { leads: (leadsRes.data ?? []) as Lead[], bookings, failed };
}
