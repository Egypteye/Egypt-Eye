import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sortPhotoRows, type PhotoJobStatus, type PhotoQueueRow } from "./photos";

// Every read goes through the signed-in person's own database session.

type Db = SupabaseClient;

/**
 * The photo list as this person's role allows (see ee_photo_queue): the Photo
 * Editor gets first names only and no 'Not required' jobs.
 */
export async function photoQueue(db: Db): Promise<PhotoQueueRow[]> {
  const { data, error } = await db.rpc("ee_photo_queue");
  if (error) throw new Error(`Could not load the photo list: ${error.message}`);
  return sortPhotoRows((data ?? []) as PhotoQueueRow[]);
}

/** For a small card: a failed read must never stop the page it sits on from opening. */
export async function photoQueueSafe(db: Db): Promise<PhotoQueueRow[]> {
  try {
    return await photoQueue(db);
  } catch {
    return [];
  }
}

export type PhotoJob = {
  id: string;
  booking_id: string;
  status: PhotoJobStatus;
  drive_link: string | null;
  notes: string | null;
  editing_started_at: string | null;
  completed_at: string | null;
  delivered_at: string | null;
};

/** The job of one booking, read from the table (admin, Reservations, Operations, Inspector). */
export async function photoJobForBooking(db: Db, bookingId: string): Promise<PhotoJob | null> {
  const { data, error } = await db
    .from("ee_photo_jobs")
    .select("id, booking_id, status, drive_link, notes, editing_started_at, completed_at, delivered_at")
    .eq("booking_id", bookingId)
    .maybeSingle();
  if (error) throw new Error(`Could not load the photo job: ${error.message}`);
  return (data as PhotoJob | null) ?? null;
}
