// Database errors are written for engineers. These are the ones a person on
// the team can actually hit, in words they can act on.

type DbError = { code?: string; message: string; details?: string | null };

export function friendlyError(error: DbError): string {
  const text = `${error.message} ${error.details ?? ""}`;
  if (text.includes("ee_bookings_deposit_within_total")) return "The deposit is larger than the total. Check both amounts.";
  if (text.includes("ee_bookings_cancel_needs_reason")) return "Give a reason when cancelling a booking.";
  if (text.includes("ee_booking_days_one_per_date")) return "This booking already has a row for that date.";
  if (text.includes("ee_leads_closed_needs_reason")) return "Give a reason when closing a follow-up record.";
  if (text.includes("ee_leads_one_per_booking")) return "That booking is already linked to another follow-up record.";
  if (text.includes("ee_leads_pax_check")) return "Passengers must be a whole number from 1 to 500.";
  if (text.includes("ee_photo_jobs_drive_link_check")) return "Enter the full web address of the photos, starting with http:// or https://.";
  if (error.code === "42501" || text.includes("row-level security")) return "Your role isn't allowed to do that.";
  if (error.code === "23505") return "That already exists.";
  if (error.code === "23503") return "That record is linked to something that no longer exists.";
  if (error.code === "22P02") return "One of the values isn't in the right format.";
  // Messages the database raises on purpose are already written for people.
  if (error.code === "P0001") return error.message;
  return "That could not be saved. Please try again, and tell an admin if it keeps happening.";
}
