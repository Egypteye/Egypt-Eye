import type { BookingStatus, HistoryKind, ItineraryStatus, LeadStatus, PhotoStatus } from "./options";

export type Lead = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  country: string | null;
  platform: string | null;
  request_date: string;
  interested_in: string | null;
  travel_timing: string | null;
  pax: number | null;
  itinerary_status: ItineraryStatus;
  last_followup_on: string | null;
  next_followup_on: string | null;
  status: LeadStatus;
  closed_reason: string | null;
  notes: string | null;
  client_id: string | null;
  booking_id: string | null;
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
  by_name: string | null;
  created_at: string;
};

export type Client = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  country: string | null;
  source: string | null;
  preferences: string | null;
  special_requests: string | null;
  notes: string | null;
  archived: boolean;
  created_at: string;
  updated_at: string;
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
  created_at: string;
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
