import type { BookingStatus, HistoryKind, ItineraryStatus, LeadStatus, PhotoStatus } from "./options";
import type { NoteCategory, Stage } from "./customers";

export type Lead = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  country: string | null;
  instagram: string | null;
  platform: string | null;
  request_date: string;
  interested_in: string | null;
  travel_timing: string | null;
  pax: number | null;
  itinerary_status: ItineraryStatus;
  last_followup_on: string | null;
  next_followup_on: string | null;
  /** What to do on that date (free text, optional). Only an open record has one. */
  next_action: string | null;
  status: LeadStatus;
  closed_reason: string | null;
  notes: string | null;
  client_id: string | null;
  booking_id: string | null;
  /** The employee who owns this lead (an admin or a Reservations employee). */
  assigned_to: string | null;
  /** When the inquiry reached us (set once, never rewritten). */
  received_at: string | null;
  activity: string | null;
  travel_date: string | null;
  destinations: string | null;
  customer_requests: string | null;
  followup_reason: string | null;
  /** The platform of the very first contact; stays even if `platform` is corrected. */
  original_platform: string | null;
  /** Who first entered it. Set by the database; never changes. Null for records from before this was kept. */
  created_by?: string | null;
  created_by_name?: string | null;
  created_at: string;
  updated_at: string;
};

export type LeadHistoryEntry = {
  id: string;
  lead_id: string;
  kind: HistoryKind;
  done_on: string;
  note: string | null;
  itinerary_status: ItineraryStatus | null;
  next_followup_on: string | null;
  next_action: string | null;
  outcome: string | null;
  reason: string | null;
  by_name: string | null;
  created_at: string;
};

/** The one permanent profile of a person. Only the name is required; everything else grows over time. */
export type Client = {
  id: string;
  name: string;
  first_name: string | null;
  last_name: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  instagram: string | null;
  other_socials: string | null;
  nationality: string | null;
  /** Country of residence. */
  country: string | null;
  language: string | null;
  birth_date: string | null;
  age: number | null;
  /** Original source, plus any other channels they have used since. */
  source: string | null;
  channels: string[];
  /** Names of fields recorded but not confirmed with the customer. */
  unverified: string[];
  travel_dates: string | null;
  arrival_info: string | null;
  departure_info: string | null;
  travelers: number | null;
  destinations: string | null;
  interests: string | null;
  preferences: string | null;
  special_requests: string | null;
  notes: string | null;
  archived: boolean;
  merged_into: string | null;
  /** Who first entered it. Set by the database; never changes. Null for records from before this was kept. */
  created_by?: string | null;
  created_by_name?: string | null;
  created_at: string;
  updated_at: string;
};

/** A profile with its journey worked out from real bookings and follow-ups. */
export type CustomerRow = Client & {
  bookings_count: number;
  finished_count: number;
  upcoming_count: number;
  traveling_count: number;
  pending_count: number;
  first_travel: string | null;
  last_travel: string | null;
  next_travel: string | null;
  open_leads: number;
  due_leads: number;
  closed_leads: number;
  stage: Stage;
};

export type CustomerNote = {
  id: string;
  customer_id: string;
  category: NoteCategory;
  body: string;
  by_name: string | null;
  by_role: string | null;
  created_at: string;
};

export type CustomerChange = {
  id: string;
  customer_id: string;
  kind: "created" | "changed" | "merged";
  field: string | null;
  old_value: string | null;
  new_value: string | null;
  by_name: string | null;
  by_role: string | null;
  created_at: string;
};

/** A trip as Marketing and On-Ground may see it: no prices. */
export type CustomerTrip = {
  ref: string;
  status: BookingStatus;
  service_type: string | null;
  guests: number;
  photo_status: PhotoStatus;
  first_date: string | null;
  last_date: string | null;
  created_at: string;
};

/** A possible duplicate, found only from contact details, never from a name. */
export type CustomerMatch = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  instagram: string | null;
  archived: boolean;
  matched: string[];
};

export type Booking = {
  id: string;
  ref: string;
  client_id: string;
  status: BookingStatus;
  service_type: string | null;
  guests: number;
  total_cents: number;
  deposit_cents: number;
  balance_cents: number;
  itinerary_url: string | null;
  notes: string | null;
  ops_notes: string | null;
  cancellation_reason: string | null;
  source: string | null;
  photo_status: PhotoStatus;
  camels: number;
  horses: number;
  running_horses: number;
  /** Who first entered it. Set by the database; never changes. Null for records from before this was kept. */
  created_by?: string | null;
  created_by_name?: string | null;
  created_at: string;
  // Stamped by the database when the status changes. Null = not recorded (older bookings).
  quoted_at: string | null;
  confirmed_at: string | null;
  completed_at: string | null;
  cancelled_at: string | null;
};

/** One row of the Central Booking Register: a read-only summary of a real booking. */
export type RegisterRow = {
  id: string;
  ref: string;
  status: BookingStatus;
  client_id: string;
  customer_name: string;
  source: string | null;
  service_type: string | null;
  guests: number;
  photo_status: PhotoStatus;
  camels: number;
  horses: number;
  running_horses: number;
  first_date: string | null;
  last_date: string | null;
  day_count: number;
  assigned: string | null;
  created_at: string;
};

export type Day = {
  id: string;
  booking_id: string;
  service_date: string;
  pickup_time: string | null;
  pickup_location: string | null;
  location: string | null;
  itinerary: string | null;
  assigned_to: string | null;
  driver: string | null;
  guide: string | null;
  notes: string | null;
  completed_at: string | null;
  completed_by_name: string | null;
};

/** One day of service, with the booking and client it belongs to. */
export type OpsRow = Day & {
  booking: Pick<
    Booking,
    "ref" | "status" | "guests" | "total_cents" | "deposit_cents" | "balance_cents" | "notes" | "ops_notes" | "service_type"
  >;
  client: Pick<Client, "name" | "phone" | "special_requests">;
};

export type BookingRow = Booking & {
  client: Pick<Client, "id" | "name" | "phone"> | null;
  first_date: string | null;
  last_date: string | null;
  day_count: number;
};
