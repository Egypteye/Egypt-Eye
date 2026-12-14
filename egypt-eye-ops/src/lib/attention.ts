import type { BookingStatus } from "./options";

// Pure helpers for "what needs attention". No database and no server-only code,
// so scripts/check.mts can test them directly. Nothing here changes a record:
// they only decide whether to show a hint.

/**
 * A deposit is recorded but the booking is still Inquiry or Quoted. By the
 * team's own rule a booking is Confirmed once its deposit is received, and only
 * Confirmed bookings reach the daily operations view, so this is worth a look.
 * It is a hint: the status is never changed automatically.
 */
export function depositNotConfirmed(b: { status: BookingStatus | string; deposit_cents: number | null | undefined }): boolean {
  return (b.status === "inquiry" || b.status === "quoted") && (b.deposit_cents ?? 0) > 0;
}

export const DEPOSIT_HINT = "A deposit is recorded, but this booking is still not Confirmed. If the deposit has been received, change the status to Confirmed so Operations sees it on Today.";
export const DEPOSIT_HINT_SHORT = "Deposit recorded, not confirmed";

/** "3" or "9+" for a menu badge; nothing at all for zero. */
export function badgeText(n: number): string | null {
  if (!Number.isFinite(n) || n <= 0) return null;
  return n > 9 ? "9+" : String(n);
}
