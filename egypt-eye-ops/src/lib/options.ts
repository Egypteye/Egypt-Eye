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
  "Referral",
  "Booking.com",
  "Airbnb",
  "TripAdvisor",
] as const;

// ---------------------------------------------------------------------------
// Follow-up list
// ---------------------------------------------------------------------------

/** Where the request came from: the same list as clients, plus "Other". */
export const LEAD_PLATFORMS = [...SOURCE_SUGGESTIONS, "Other"] as const;

/** Typing aids for "Next action": every box also accepts anything the team actually means. */
export const NEXT_ACTION_SUGGESTIONS = [
  "Send quotation",
  "Follow up about the itinerary",
  "Contact the customer again",
  "Wait for customer confirmation",
  "Send payment instructions",
] as const;
export const NEXT_ACTION_MAX = 200;

export const LEAD_STATUSES = ["open", "booked", "closed"] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];
export const LEAD_STATUS_LABELS: Record<LeadStatus, string> = {
  open: "Open",
  booked: "Booking created",
  closed: "Closed",
};
export function isLeadStatus(value: unknown): value is LeadStatus {
  return typeof value === "string" && (LEAD_STATUSES as readonly string[]).includes(value);
}

export const ITINERARY_STATUSES = ["not_sent", "sent", "revised"] as const;
export type ItineraryStatus = (typeof ITINERARY_STATUSES)[number];
export const ITINERARY_LABELS: Record<ItineraryStatus, string> = {
  not_sent: "Not sent yet",
  sent: "Itinerary sent",
  revised: "Revised itinerary sent",
};
export function isItineraryStatus(value: unknown): value is ItineraryStatus {
  return typeof value === "string" && (ITINERARY_STATUSES as readonly string[]).includes(value);
}

/** How the history lists each kind of entry. */
export const HISTORY_LABELS = {
  followup: "Follow-up",
  closed: "Closed",
  reopened: "Reopened",
  client: "Client profile",
  booked: "Booked",
} as const;
export type HistoryKind = keyof typeof HISTORY_LABELS;

export const SERVICE_TYPE_SUGGESTIONS =["Tour", "Photoshoot", "Transfer", "Arrival", "Departure"] as const;

export const LOCATION_SUGGESTIONS = ["Pyramids of Giza", "Old Cairo", "Luxor", "Fayoum", "Airport"] as const;

// ---------------------------------------------------------------------------
// Central Booking Register
// ---------------------------------------------------------------------------

/** Photo delivery, as on the paper checklist's tick: delivered or still to do. */
export const PHOTO_STATUSES = ["pending", "delivered"] as const;
export type PhotoStatus = (typeof PHOTO_STATUSES)[number];

export const PHOTO_LABELS: Record<PhotoStatus, string> = {
  pending: "Pending",
  delivered: "Delivered",
};

export function isPhotoStatus(value: unknown): value is PhotoStatus {
  return typeof value === "string" && (PHOTO_STATUSES as readonly string[]).includes(value);
}

/** Animals supplied by outside suppliers, counted per booking (the old "D.Date" boxes). */
export const ANIMAL_FIELDS = [
  { key: "camels", label: "Camels", short: "Camels" },
  { key: "horses", label: "Horses", short: "Horses" },
  { key: "running_horses", label: "Running horses", short: "Running" },
] as const;
export type AnimalKey = (typeof ANIMAL_FIELDS)[number]["key"];
export const MAX_ANIMALS = 999;
