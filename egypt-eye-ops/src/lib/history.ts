import { OPS_TIMEZONE, formatDate, isIsoDate } from "./dates";
import { formatUsd } from "./money";
import { ITEM_STATUS_LABELS, isItemStatus } from "./itinerary";
import { PHOTO_LABELS, STATUS_LABELS } from "./options";
import type { BookingStatus, PhotoStatus } from "./options";

// Turns one row of the add-only change history (ee_changes) into a sentence.
// Pure functions, no database, so scripts/check.mts can test them directly.
// The database decides who may read a row (Operations never receives the money
// rows); this file only decides how a row reads.

export type ChangeKind = "created" | "changed" | "status" | "removed";
export type ChangeEntity = "booking" | "day" | "lead" | "activity";

export type ChangeRow = {
  id: string;
  created_at: string;
  entity: ChangeEntity;
  booking_id: string | null;
  lead_id: string | null;
  ref: string | null;
  day_date: string | null;
  kind: ChangeKind;
  field: string | null;
  old_value: string | null;
  new_value: string | null;
  by_name: string | null;
  by_role: string | null;
};

export type RecentChange = ChangeRow & {
  booking_status: BookingStatus | null;
  customer_name: string | null;
  first_date: string | null;
  last_date: string | null;
};

const BOOKING_FIELDS: Record<string, string> = {
  client_id: "Customer",
  status: "Status",
  service_type: "Service",
  guests: "Guests",
  total_cents: "Total price",
  deposit_cents: "Deposit",
  itinerary_url: "Itinerary link",
  notes: "Booking notes",
  ops_notes: "Operations notes",
  cancellation_reason: "Cancellation reason",
  source: "Source",
  photo_status: "Photos",
  camels: "Camels",
  horses: "Horses",
  running_horses: "Running horses",
};

const DAY_FIELDS: Record<string, string> = {
  service_date: "Date",
  pickup_time: "Pickup time",
  pickup_location: "Pickup location",
  location: "Location",
  itinerary: "Itinerary",
  assigned_to: "Assigned to",
  driver: "Driver",
  guide: "Guide",
  notes: "Day notes",
};

const ACTIVITY_FIELDS: Record<string, string> = {
  title: "Activity",
  start_time: "Start time",
  location: "Where",
  pickup_time: "Pickup time",
  pickup_location: "Pickup location",
  description: "Description",
  instructions: "Special instructions",
  status: "Status",
  guide_id: "Guide",
  driver_id: "Driver",
  vehicle_id: "Vehicle",
  supplier_id: "Supplier",
};

const LEAD_FIELDS: Record<string, string> = {
  name: "Name",
  phone: "Phone",
  email: "Email",
  instagram: "Instagram",
  country: "Country",
  platform: "Platform",
  request_date: "Request date",
  received_at: "Received",
  interested_in: "Interested in",
  activity: "Activity",
  travel_timing: "Travel timing",
  travel_date: "Travel date",
  destinations: "Destinations",
  customer_requests: "Customer requests",
  pax: "People",
  itinerary_status: "Itinerary",
  next_action: "Next action",
  followup_reason: "Reason",
  status: "Status",
  closed_reason: "Closed reason",
  notes: "Notes",
  client_id: "Customer profile",
  booking_id: "Booking",
  assigned_to: "Owner",
};

/** The field names on a row that carry money (shown as USD, never as raw cents). */
export const MONEY_FIELDS: readonly string[] = ["total_cents", "deposit_cents"];

export function fieldLabel(entity: ChangeEntity, field: string | null): string {
  if (!field) return "";
  const table = entity === "booking" ? BOOKING_FIELDS : entity === "day" ? DAY_FIELDS : entity === "activity" ? ACTIVITY_FIELDS : LEAD_FIELDS;
  return table[field] ?? field.replace(/_/g, " ");
}

function isBookingStatus(v: string): v is BookingStatus {
  return v in STATUS_LABELS;
}

/** One stored value as a person would say it. */
export function displayValue(entity: ChangeEntity, field: string | null, value: string | null): string {
  if (value === null || value === "") return "empty";
  if (field && MONEY_FIELDS.includes(field)) {
    const cents = Number(value);
    return Number.isFinite(cents) ? formatUsd(cents) : value;
  }
  if (entity === "booking" && field === "status" && isBookingStatus(value)) return STATUS_LABELS[value];
  if (entity === "booking" && field === "photo_status" && value in PHOTO_LABELS) return PHOTO_LABELS[value as PhotoStatus];
  if (entity === "lead" && field === "status") {
    return value === "booked" ? "Booking created" : value === "closed" ? "Closed" : value === "open" ? "Open" : value;
  }
  if ((field === "service_date" || field === "travel_date" || field === "request_date") && isIsoDate(value)) return formatDate(value);
  if (entity === "activity" && field === "status" && isItemStatus(value)) return ITEM_STATUS_LABELS[value];
  if (field === "pickup_time" || (entity === "activity" && field === "start_time")) return value.slice(0, 5);
  if (field === "assigned_to" && entity === "lead") return "another person";
  return value;
}

/** A short sentence for one row, without the who and when. */
export function describeChange(c: Pick<ChangeRow, "entity" | "kind" | "field" | "old_value" | "new_value" | "day_date">): string {
  if (c.entity === "booking" && c.kind === "created") {
    return `Booking created${c.new_value && isBookingStatus(c.new_value) ? ` as ${STATUS_LABELS[c.new_value]}` : ""}`;
  }
  if (c.entity === "lead" && c.kind === "created") return "Inquiry recorded";
  if (c.entity === "activity" && c.kind === "created") return `Activity added${c.day_date ? ` on ${formatDate(c.day_date)}` : ""}: ${c.new_value ?? ""}`.trim();
  if (c.entity === "activity" && c.kind === "removed") return `Activity removed${c.day_date ? ` from ${formatDate(c.day_date)}` : ""}: ${c.old_value ?? ""}`.trim();
  if (c.entity === "day" && c.kind === "created") return `Day added: ${c.day_date ? formatDate(c.day_date) : ""}`.trim();
  if (c.entity === "day" && c.kind === "removed") return `Day removed: ${c.day_date ? formatDate(c.day_date) : ""}`.trim();
  const label = fieldLabel(c.entity, c.field);
  const from = displayValue(c.entity, c.field, c.old_value);
  const to = displayValue(c.entity, c.field, c.new_value);
  const prefix = (c.entity === "day" || c.entity === "activity") && c.day_date ? `${formatDate(c.day_date)}: ` : "";
  if (c.kind === "status") return `${prefix}${label} changed from ${from} to ${to}`;
  if (c.old_value === null && c.new_value !== null) return `${prefix}${label} set to ${to}`;
  if (c.new_value === null) return `${prefix}${label} cleared (was ${from})`;
  return `${prefix}${label} changed from ${from} to ${to}`;
}

/** "14 Dec 2026, 21:05" in Cairo time, whatever the server's zone is. */
export function formatStamp(iso: string | null | undefined): string {
  if (!iso) return "not recorded";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "not recorded";
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: OPS_TIMEZONE,
  }).format(d);
}

/** The window for "recent changes" on the Operations page. */
export const RECENT_HOURS = 48;

/** Cut-off timestamp (ISO) for "recent". */
export function recentSince(now: Date = new Date(), hours: number = RECENT_HOURS): string {
  return new Date(now.getTime() - hours * 3_600_000).toISOString();
}

/**
 * Which changes Operations should be told about: something on a booking that
 * is still to be delivered (confirmed, not yet past its last day), made by
 * someone else, not just "created" and not the booking's own completion.
 */
export function worthTellingOperations(c: RecentChange, today: string, myName: string | null): boolean {
  if (c.booking_status !== "confirmed") return false;
  if (c.last_date && c.last_date < today) return false;
  if (c.by_role === "operations" && c.by_name && c.by_name === myName) return false;
  if (c.entity === "booking" && c.kind === "created") return false;
  return true;
}
