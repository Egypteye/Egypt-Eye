// Suggestions for free-text fields, offered as typing aids only: every one of
// these columns accepts whatever is actually true. Each value comes from the
// team's own sheets and chats. Nothing here is invented, because a suggestion
// is not neutral: tapping it puts it in front of a guest and a crew.

export const BOOKING_STATUSES = ["inquiry", "quoted", "confirmed", "completed", "cancelled"] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const STATUS_LABELS: Record<BookingStatus, string> = {
  inquiry: "Inquiry",
  quoted: "Quoted",
  confirmed: "Confirmed",
  completed: "Completed",
  cancelled: "Cancelled",
};

// A booking is confirmed once the deposit has been received (your workflow).
export const STATUS_HINTS: Record<BookingStatus, string> = {
  inquiry: "Someone has asked; nothing sent yet",
  quoted: "Itinerary and price sent, waiting",
  confirmed: "Deposit received — appears on the daily operations view",
  completed: "The service has happened",
  cancelled: "Kept for the record, with a reason",
};

/** Statuses that appear on the daily operations view. */
export const OPS_STATUSES: BookingStatus[] = ["confirmed", "completed"];

export function isBookingStatus(value: unknown): value is BookingStatus {
  return typeof value === "string" && (BOOKING_STATUSES as readonly string[]).includes(value);
}

export const SOURCE_SUGGESTIONS = [
  "WhatsApp",
  "Instagram",
  "TikTok",
  "Facebook",
  "Email",
  "Website",
  "Booking.com",
  "Airbnb",
  "TripAdvisor",
] as const;

export const SERVICE_TYPE_SUGGESTIONS = ["Tour", "Photoshoot", "Transfer", "Arrival", "Departure"] as const;

export const LOCATION_SUGGESTIONS = ["Pyramids of Giza", "Old Cairo", "Luxor", "Fayoum", "Airport"] as const;
