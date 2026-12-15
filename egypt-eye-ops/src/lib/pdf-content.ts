// Booking PDFs: the pure part (no database, no PDF library), so scripts/check.mts
// can test it directly.
//
// TWO documents, and they are built from DIFFERENT sources on purpose:
//   * the CUSTOMER itinerary is built only from what `ee_customer_itinerary`
//     returns. That function never selects a price, a cost, a note, a supplier
//     or a staff name, so this file has nothing of the sort to leak. As a second
//     lock, `customerModel` copies only the fields listed here and ignores any
//     other key it is handed.
//   * the INTERNAL Operations sheet is for staff only. It carries the working
//     detail (pickups, who drives, suppliers, notes) and still no money: what a
//     booking costs or earns is kept out of every PDF until the money rules are
//     decided.
//
// Text can mix scripts (a guest called "Sarah محمد علي"). The PDF library needs
// one font per script, so `scriptRuns` cuts text into runs, each tagged with the
// font that has its letters.

import { formatDate, formatTime } from "./dates";

export type FontKey = "latin" | "latinExt" | "arabic";
export type Run = { text: string; font: FontKey };

const ARABIC = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/;
// What the bundled "latin" font file covers (Basic Latin, Latin-1, a few marks).
const LATIN = /^[\u0000-ÿıŒœʻʼˆ˚˜ -⁯€™↑↓−∕﻿]$/;
// What the bundled "latin-ext" font file covers (Central/Eastern European, Vietnamese, ...).
const LATIN_EXT = /^[Ā-ʯḀ-ỿⱠ-Ɀ꜠-ꟿ]$/;
const NEUTRAL = /^[\s\d\p{P}\p{S}]$/u;

/** One character's font, or null if no bundled font has it. */
function fontOf(ch: string): FontKey | null {
  if (ARABIC.test(ch)) return "arabic";
  if (LATIN.test(ch)) return "latin";
  if (LATIN_EXT.test(ch)) return "latinExt";
  return null;
}

/**
 * Cut text into runs that each use one font. Spaces, digits and punctuation
 * stay with the run before them, so "Sarah محمد 08:30" is three runs, not seven.
 * A character no bundled font can draw becomes "?" (never a blank box), so a
 * name written in, say, Chinese is visibly incomplete rather than silently lost.
 */
export function scriptRuns(text: string): Run[] {
  const runs: Run[] = [];
  let pending = ""; // neutral characters seen before the first letter
  for (const raw of text.normalize("NFC")) {
    let ch = raw;
    let font = fontOf(ch);
    if (font === null) ch = "?";
    const neutral = font === null || (font === "latin" && NEUTRAL.test(ch));
    if (neutral) {
      const last = runs[runs.length - 1];
      if (last) last.text += ch;
      else pending += ch;
      continue;
    }
    font = font as FontKey;
    const last = runs[runs.length - 1];
    if (last && last.font === font) {
      last.text += pending + ch;
      pending = "";
    } else {
      runs.push({ text: pending + ch, font });
      pending = "";
    }
  }
  if (pending) runs.push({ text: pending, font: "latin" });
  return runs;
}

/** True when any of the text is Arabic (so a block can be right-aligned). */
export function hasArabic(text: string): boolean {
  return ARABIC.test(text);
}

// ---------------------------------------------------------------------------
// The customer itinerary
// ---------------------------------------------------------------------------

export type CustomerActivity = {
  title: string;
  startTime: string | null;
  place: string | null;
  description: string | null;
  pickupTime: string | null;
  pickupPlace: string | null;
};

export type CustomerDay = {
  date: string;
  dateLabel: string;
  place: string | null;
  plan: string | null;
  pickupTime: string | null;
  pickupPlace: string | null;
  activities: CustomerActivity[];
};

export type CustomerModel = {
  ref: string;
  service: string | null;
  guests: number;
  guestName: string | null;
  days: CustomerDay[];
};

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const time = (v: unknown): string | null => (typeof v === "string" ? formatTime(v) : null);

function byTime<T extends { startTime: string | null }>(list: T[]): T[] {
  // Timed activities first by time, untimed after; the order the database gave
  // is kept among equals (Array.prototype.sort is stable).
  return [...list].sort((a, b) => {
    if (a.startTime && b.startTime) return a.startTime < b.startTime ? -1 : a.startTime > b.startTime ? 1 : 0;
    if (a.startTime) return -1;
    if (b.startTime) return 1;
    return 0;
  });
}

/**
 * What the database function returned, as the model the PDF draws. Reads ONLY
 * the fields named here: anything else in the input (a price someone added to
 * the function later, a note, a supplier) is never copied across. Returns null
 * if the input is not an itinerary at all.
 */
export function customerModel(raw: unknown): CustomerModel | null {
  if (!isObj(raw)) return null;
  const ref = text(raw.ref);
  if (!ref || !Array.isArray(raw.days)) return null;
  const guests = typeof raw.guests === "number" && Number.isFinite(raw.guests) ? Math.max(0, Math.floor(raw.guests)) : 0;
  const days: CustomerDay[] = [];
  for (const d of raw.days) {
    if (!isObj(d)) continue;
    const date = text(d.date);
    if (!date) continue;
    const activities: CustomerActivity[] = [];
    if (Array.isArray(d.activities)) {
      for (const a of d.activities) {
        if (!isObj(a)) continue;
        const title = text(a.title);
        if (!title) continue;
        activities.push({
          title,
          startTime: time(a.start_time),
          place: text(a.place),
          description: text(a.description),
          pickupTime: time(a.pickup_time),
          pickupPlace: text(a.pickup_place),
        });
      }
    }
    days.push({
      date,
      dateLabel: formatDate(date),
      place: text(d.place),
      plan: text(d.plan),
      pickupTime: time(d.pickup_time),
      pickupPlace: text(d.pickup_place),
      activities: byTime(activities),
    });
  }
  days.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return { ref, service: text(raw.service_type), guests, guestName: text(raw.guest_name), days };
}

// ---------------------------------------------------------------------------
// The internal Operations sheet
// ---------------------------------------------------------------------------

export type SheetContact = { role: string; name: string; phone: string | null };

export type SheetActivity = {
  title: string;
  status: string;
  startTime: string | null;
  place: string | null;
  description: string | null;
  instructions: string | null;
  pickupTime: string | null;
  pickupPlace: string | null;
  contacts: SheetContact[];
};

export type SheetDay = {
  date: string;
  dateLabel: string;
  completed: boolean;
  place: string | null;
  plan: string | null;
  pickupTime: string | null;
  pickupPlace: string | null;
  assignedTo: string | null;
  driver: string | null;
  guide: string | null;
  notes: string | null;
  activities: SheetActivity[];
};

export type SheetModel = {
  ref: string;
  status: string;
  service: string | null;
  guests: number;
  clientName: string;
  clientPhone: string | null;
  specialRequests: string | null;
  bookingNotes: string | null;
  opsNotes: string | null;
  cancelledReason: string | null;
  days: SheetDay[];
};

/** The booking page's own reads, as the plain values the sheet needs. No money field is accepted. */
export type SheetInput = {
  booking: {
    ref: string;
    status: string;
    service_type: string | null;
    guests: number;
    notes: string | null;
    ops_notes: string | null;
    cancellation_reason: string | null;
  };
  client: { name: string; phone: string | null; special_requests: string | null };
  days: {
    id: string;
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
  }[];
  items: {
    day_id: string;
    sort_order: number;
    title: string;
    start_time: string | null;
    location: string | null;
    pickup_time: string | null;
    pickup_location: string | null;
    description: string | null;
    instructions: string | null;
    status: string;
    guide_id: string | null;
    driver_id: string | null;
    vehicle_id: string | null;
    supplier_id: string | null;
  }[];
  suppliers: { id: string; name: string; phone: string | null }[];
};

const clean = (v: string | null | undefined): string | null => (v && v.trim() ? v.trim() : null);

export function sheetModel(input: SheetInput): SheetModel {
  const supplierById = new Map(input.suppliers.map((s) => [s.id, s]));
  const slots = [
    ["guide_id", "Guide"],
    ["driver_id", "Driver"],
    ["vehicle_id", "Vehicle"],
    ["supplier_id", "Supplier"],
  ] as const;
  const days: SheetDay[] = [...input.days]
    .sort((a, b) => (a.service_date < b.service_date ? -1 : a.service_date > b.service_date ? 1 : 0))
    .map((d) => {
      const items = input.items
        .filter((i) => i.day_id === d.id)
        .map((i) => ({ item: i, startTime: formatTime(i.start_time) }))
        .sort((a, b) => {
          if (a.startTime && b.startTime && a.startTime !== b.startTime) return a.startTime < b.startTime ? -1 : 1;
          if (a.startTime && !b.startTime) return -1;
          if (!a.startTime && b.startTime) return 1;
          return a.item.sort_order - b.item.sort_order;
        });
      return {
        date: d.service_date,
        dateLabel: formatDate(d.service_date),
        completed: Boolean(d.completed_at),
        place: clean(d.location),
        plan: clean(d.itinerary),
        pickupTime: formatTime(d.pickup_time),
        pickupPlace: clean(d.pickup_location),
        assignedTo: clean(d.assigned_to),
        driver: clean(d.driver),
        guide: clean(d.guide),
        notes: clean(d.notes),
        activities: items.map(({ item: i, startTime }) => {
          const contacts: SheetContact[] = [];
          for (const [field, role] of slots) {
            const id = i[field];
            const s = id ? supplierById.get(id) : undefined;
            if (s) contacts.push({ role, name: s.name, phone: clean(s.phone) });
          }
          return {
            title: i.title,
            status: i.status,
            startTime,
            place: clean(i.location),
            description: clean(i.description),
            instructions: clean(i.instructions),
            pickupTime: formatTime(i.pickup_time),
            pickupPlace: clean(i.pickup_location),
            contacts,
          };
        }),
      };
    });
  return {
    ref: input.booking.ref,
    status: input.booking.status,
    service: clean(input.booking.service_type),
    guests: input.booking.guests,
    clientName: input.client.name,
    clientPhone: clean(input.client.phone),
    specialRequests: clean(input.client.special_requests),
    bookingNotes: clean(input.booking.notes),
    opsNotes: clean(input.booking.ops_notes),
    cancelledReason: clean(input.booking.cancellation_reason),
    days,
  };
}

/** A file name that is safe in a header and tells the person what it is. */
export function pdfFileName(ref: string, kind: "customer" | "internal"): string {
  const safe = ref.replace(/[^A-Za-z0-9-]/g, "").slice(0, 30) || "booking";
  return kind === "customer" ? `${safe}-itinerary.pdf` : `${safe}-operations-sheet.pdf`;
}

export const PDF_KINDS = ["customer", "internal"] as const;
export type PdfKind = (typeof PDF_KINDS)[number];
export const isPdfKind = (v: unknown): v is PdfKind => typeof v === "string" && (PDF_KINDS as readonly string[]).includes(v);
