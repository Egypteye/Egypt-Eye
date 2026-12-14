// The customer profile: pure helpers (no database, no server-only code), so
// scripts/check.mts can test every rule here directly.
//
// One profile per person. It is created from very little (a name is enough) and
// filled in over time by whoever learns something. Nothing here may demand a
// complete profile, and nothing here decides who is a duplicate: the database
// does that from phone, WhatsApp, email and social handles, never from a name.

import { isIsoDate } from "./dates";
import { digitsOf } from "./phone";
import type { Role } from "./roles";
import type { Client, CustomerRow } from "./types";

// ---------------------------------------------------------------------------
// Where a customer is in their journey. Worked out by the database from the
// real bookings and follow-up records (ee_customers_v), never typed in.
// ---------------------------------------------------------------------------

export const STAGES = ["new_lead", "inquiring", "followup", "booked", "traveling", "completed", "returning", "inactive"] as const;
export type Stage = (typeof STAGES)[number];

export const STAGE_LABELS: Record<Stage, string> = {
  new_lead: "New lead",
  inquiring: "Inquiring",
  followup: "Follow-up required",
  booked: "Booked",
  traveling: "Traveling now",
  completed: "Completed",
  returning: "Returning",
  inactive: "Inactive / lost",
};

export const STAGE_HINTS: Record<Stage, string> = {
  new_lead: "Known to us, no inquiry or booking yet",
  inquiring: "Has an open inquiry or a quote out",
  followup: "An open inquiry whose follow-up date has come",
  booked: "Has a confirmed trip coming up",
  traveling: "A trip is happening today",
  completed: "Has finished a trip with us",
  returning: "Has finished a trip and booked again",
  inactive: "Every inquiry was closed without a booking",
};

export function isStage(value: unknown): value is Stage {
  return typeof value === "string" && (STAGES as readonly string[]).includes(value);
}

// ---------------------------------------------------------------------------
// Notes
// ---------------------------------------------------------------------------

export const NOTE_CATEGORIES = ["general", "inquiry", "preference", "feedback", "complaint", "review", "on_ground", "marketing", "photos"] as const;
export type NoteCategory = (typeof NOTE_CATEGORIES)[number];

export const NOTE_LABELS: Record<NoteCategory, string> = {
  general: "General note",
  inquiry: "Inquiry",
  preference: "Preference",
  feedback: "Feedback",
  complaint: "Complaint",
  review: "Review",
  on_ground: "On the ground",
  marketing: "Marketing",
  photos: "Photos",
};

export function isNoteCategory(value: unknown): value is NoteCategory {
  return typeof value === "string" && (NOTE_CATEGORIES as readonly string[]).includes(value);
}

/** The category a person most likely wants, so a quick note is one tap. */
export function defaultNoteCategory(role: Role): NoteCategory {
  if (role === "operations") return "on_ground";
  if (role === "marketing") return "marketing";
  if (role === "reservations") return "inquiry";
  return "general";
}

export const NOTE_MAX = 4000;

// ---------------------------------------------------------------------------
// The profile's fields
// ---------------------------------------------------------------------------

/** Every free-text column, with how long it may be. Everything but `name` is optional. */
export const TEXT_LIMITS = {
  name: 200,
  first_name: 100,
  last_name: 100,
  phone: 120,
  whatsapp: 120,
  email: 200,
  instagram: 200,
  other_socials: 300,
  nationality: 100,
  country: 100,
  language: 100,
  source: 100,
  travel_dates: 200,
  arrival_info: 300,
  departure_info: 300,
  destinations: 300,
  interests: 300,
  preferences: NOTE_MAX,
  special_requests: NOTE_MAX,
  notes: NOTE_MAX,
} as const;
export type TextField = keyof typeof TEXT_LIMITS;
export const TEXT_FIELDS = Object.keys(TEXT_LIMITS) as TextField[];

/** What a person sees for each field, used in the history and in messages. */
export const FIELD_LABELS: Record<string, string> = {
  name: "Name",
  first_name: "First name",
  last_name: "Last name",
  phone: "Phone",
  whatsapp: "WhatsApp",
  email: "Email",
  instagram: "Instagram",
  other_socials: "Other social media",
  nationality: "Nationality",
  country: "Country of residence",
  language: "Preferred language",
  birth_date: "Date of birth",
  age: "Age",
  source: "Original source",
  channels: "Other channels",
  unverified: "Not-yet-confirmed list",
  travel_dates: "Travel dates",
  arrival_info: "Arrival",
  departure_info: "Departure",
  travelers: "Number of travelers",
  destinations: "Destinations",
  interests: "Interests",
  preferences: "Preferences",
  special_requests: "Special requests",
  notes: "Notes",
  archived: "Archived",
};

/** Details that may be written down before they are confirmed. */
export const UNVERIFIABLE = ["phone", "whatsapp", "email", "instagram", "nationality", "country", "birth_date", "age", "travel_dates"] as const;
export type UnverifiableField = (typeof UNVERIFIABLE)[number];

export type CustomerInput = Record<TextField, string | null> & {
  birth_date: string | null;
  age: number | null;
  travelers: number | null;
  channels: string[];
  unverified: string[];
};

function clean(raw: FormDataEntryValue | null | undefined): string | null {
  const value = String(raw ?? "").trim();
  return value ? value : null;
}

/**
 * Reads a customer form. Fields the form does not contain come back as null, so
 * the same function serves the short "add" form and the full profile form.
 * `today` is today's date in Cairo, for the date-of-birth check.
 */
export function parseCustomerForm(form: FormData, today: string): { fields: CustomerInput } | { error: string } {
  const fields = {} as CustomerInput;
  for (const key of TEXT_FIELDS) {
    const value = clean(form.get(key));
    if (value !== null && value.length > TEXT_LIMITS[key]) {
      return { error: `${FIELD_LABELS[key]} is too long (most ${TEXT_LIMITS[key]} characters).` };
    }
    fields[key] = value;
  }

  const email = fields.email;
  if (email && !/^[^\s@]+@[^\s@]+$/.test(email.split(/[;,]/)[0].trim())) {
    return { error: "That email address doesn't look right." };
  }

  const birth = clean(form.get("birth_date"));
  if (birth !== null) {
    if (!isIsoDate(birth)) return { error: "Enter the date of birth as a real date." };
    if (birth > today) return { error: "The date of birth can't be in the future." };
    if (birth < "1900-01-02") return { error: "That date of birth is too far back." };
  }
  fields.birth_date = birth;

  const whole = (key: string, label: string, min: number, max: number): number | null | { error: string } => {
    const raw = clean(form.get(key));
    if (raw === null) return null;
    const n = Number(raw);
    if (!Number.isInteger(n) || n < min || n > max) return { error: `${label} must be a whole number from ${min} to ${max}.` };
    return n;
  };
  const age = whole("age", "Age", 0, 120);
  if (typeof age === "object" && age !== null) return age;
  const travelers = whole("travelers", "Number of travelers", 1, 500);
  if (typeof travelers === "object" && travelers !== null) return travelers;
  fields.age = age as number | null;
  fields.travelers = travelers as number | null;

  fields.channels = cleanList(form.getAll("channels"), 12, 40);
  const flagged = cleanList(form.getAll("unverified"), 20, 40).filter((f) => (UNVERIFIABLE as readonly string[]).includes(f));
  fields.unverified = flagged;
  return { fields };
}

function cleanList(values: FormDataEntryValue[], maxItems: number, maxLength: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of values) {
    const item = String(v).trim().slice(0, maxLength);
    const key = item.toLowerCase();
    if (!item || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length >= maxItems) break;
  }
  return out;
}

/** Is a stored value "filled in"? Mirrors the database rule that protects it. */
export function isFilled(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === "string") return value !== "";
  return true;
}

/**
 * What Marketing and On-Ground may save: only fields that are still empty on the
 * profile. The database refuses any change to a filled field, so this keeps the
 * form from ever asking for one, and a typed value never silently replaces a
 * recorded one.
 */
export function fillOnly(current: Client, input: CustomerInput): Partial<CustomerInput> {
  const out: Partial<CustomerInput> = {};
  for (const key of [...TEXT_FIELDS, "birth_date", "age", "travelers"] as const) {
    const incoming = input[key];
    if (incoming !== null && !isFilled(current[key])) (out as Record<string, unknown>)[key] = incoming;
  }
  out.channels = mergeLists(current.channels, input.channels);
  out.unverified = input.unverified;
  return out;
}

function mergeLists(a: string[], b: string[]): string[] {
  const out = [...a];
  for (const item of b) if (!out.some((x) => x.toLowerCase() === item.toLowerCase())) out.push(item);
  return out;
}

// ---------------------------------------------------------------------------
// Search and filters (the list is searched in the app so that "0101 234",
// "+20 101 234" and "@Sarah.J" all find the right person)
// ---------------------------------------------------------------------------

export function normalizeText(value: string | null | undefined): string {
  return (value ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

/** Everything a person might type to find this customer, as one lowercase string. */
export function searchText(c: Pick<Client, "name" | "first_name" | "last_name" | "email" | "instagram" | "other_socials" | "phone" | "whatsapp">): string {
  const parts = [c.name, c.first_name, c.last_name, c.email, c.instagram, c.other_socials].map(normalizeText).join(" ");
  // Once as typed (so a whole email address is found) and once without the @ (so "@handle" and "handle" both are).
  return `${parts} ${parts.replace(/@/g, " ")}`;
}

/** What someone typed as a number, as digits comparable with stored ones: no "00" prefix, no local leading zero. */
function typedDigits(raw: string): string {
  let d = raw.replace(/\D/g, "").replace(/^00/, "");
  if (d.length >= 8 && d.startsWith("0")) d = d.slice(1);
  return d;
}

function phoneDigits(c: Pick<Client, "phone" | "whatsapp">): string {
  return `${digitsOf(c.phone)} ${digitsOf(c.whatsapp)}`;
}

/**
 * Every word typed must be found somewhere on the profile. Something that looks
 * like a phone number ("81 234 5678", "+66 812") is matched, whole, against the
 * digits of the phone and WhatsApp numbers, however those were typed.
 */
export function matchesSearch(c: Parameters<typeof searchText>[0], query: string): boolean {
  const whole = query.trim();
  if (!whole) return true;
  const digits = phoneDigits(c);
  if (/^[+\d\s().-]+$/.test(whole) && whole.replace(/\D/g, "").length >= 3) {
    return digits.includes(typedDigits(whole));
  }
  const text = searchText(c);
  return normalizeText(whole)
    .split(/\s+/)
    .filter(Boolean)
    .every((raw) => {
      const term = raw.replace(/^@/, "");
      if (!term) return true;
      if (text.includes(term)) return true;
      const onlyDigits = term.replace(/\D/g, "");
      return onlyDigits.length >= 3 && /^[+\d().-]+$/.test(term) && digits.includes(typedDigits(term));
    });
}

export const BOOKED_FILTERS = ["any", "yes", "no"] as const;
export type BookedFilter = (typeof BOOKED_FILTERS)[number];
export const BOOKED_LABELS: Record<BookedFilter, string> = {
  any: "Anyone",
  yes: "Has booked before",
  no: "Never booked (not converted)",
};
export function isBookedFilter(value: unknown): value is BookedFilter {
  return typeof value === "string" && (BOOKED_FILTERS as readonly string[]).includes(value);
}

export type CustomerFilters = {
  q?: string;
  stage?: string;
  country?: string;
  source?: string;
  booked?: string;
  archived?: boolean;
};

export function filterCustomers(rows: CustomerRow[], f: CustomerFilters): CustomerRow[] {
  const country = normalizeText(f.country).trim();
  const source = normalizeText(f.source).trim();
  return rows.filter((c) => {
    if (c.merged_into) return false;
    if (!f.archived && c.archived) return false;
    if (f.q && !matchesSearch(c, f.q)) return false;
    if (f.stage && isStage(f.stage) && c.stage !== f.stage) return false;
    if (country && !normalizeText(c.country).includes(country) && !normalizeText(c.nationality).includes(country)) return false;
    if (source && normalizeText(c.source) !== source) return false;
    if (f.booked === "yes" && c.bookings_count < 1) return false;
    if (f.booked === "no" && c.bookings_count > 0) return false;
    return true;
  });
}

/** Distinct values for the filter menus, as the team has actually typed them. */
export function distinctValues(rows: CustomerRow[], pick: (c: CustomerRow) => string | null): string[] {
  const seen = new Map<string, string>();
  for (const c of rows) {
    const v = pick(c)?.trim();
    if (v && !seen.has(v.toLowerCase())) seen.set(v.toLowerCase(), v);
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}

// ---------------------------------------------------------------------------
// The activity timeline
// ---------------------------------------------------------------------------

/** One line in the timeline, whatever it came from. */
export type TimelineEntry = {
  at: string;
  kind: "note" | "change" | "booking" | "inquiry" | "created" | "merged";
  title: string;
  body?: string | null;
  by?: string | null;
  href?: string;
};

/**
 * Several fields saved together are written by the database as several rows with
 * (nearly) the same time. Show them as one line: "Updated phone, email".
 */
export function groupChanges(
  rows: { kind: string; field: string | null; old_value: string | null; new_value: string | null; by_name: string | null; by_role: string | null; created_at: string }[],
): TimelineEntry[] {
  const out: TimelineEntry[] = [];
  const sorted = [...rows].sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  const groups: { at: number; by: string | null; fields: string[]; entry: TimelineEntry }[] = [];
  for (const r of sorted) {
    const by = r.by_name ? `${r.by_name}${r.by_role ? ` (${r.by_role})` : ""}` : null;
    if (r.kind === "created") {
      out.push({ at: r.created_at, kind: "created", title: "Profile created", by });
      continue;
    }
    if (r.kind === "merged") {
      out.push({ at: r.created_at, kind: "merged", title: `Merged in "${r.old_value ?? "another profile"}"`, by });
      continue;
    }
    const label = FIELD_LABELS[r.field ?? ""] ?? r.field ?? "a detail";
    const t = Date.parse(r.created_at);
    // The same person's fields, saved within a few seconds, are one save.
    const group = groups.find((g) => g.by === by && Math.abs(g.at - t) <= 3000);
    if (group) {
      if (!group.fields.includes(label)) group.fields.push(label);
      group.entry.title = `Updated ${group.fields.join(", ")}`;
      group.at = t;
      continue;
    }
    const entry: TimelineEntry = { at: r.created_at, kind: "change", title: `Updated ${label}`, by };
    groups.push({ at: t, by, fields: [label], entry });
    out.push(entry);
  }
  return out;
}

export function sortTimeline(entries: TimelineEntry[]): TimelineEntry[] {
  return [...entries].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}

// ---------------------------------------------------------------------------
// A short description of how complete the profile is, to nudge, never to block
// ---------------------------------------------------------------------------

const BASIC_CHECKS: [string, (c: Client) => boolean][] = [
  ["a phone or WhatsApp number", (c) => isFilled(c.phone) || isFilled(c.whatsapp)],
  ["an email", (c) => isFilled(c.email)],
  ["an Instagram or other social", (c) => isFilled(c.instagram) || isFilled(c.other_socials)],
  ["their country", (c) => isFilled(c.country) || isFilled(c.nationality)],
  ["how they found us", (c) => isFilled(c.source)],
];

/** What would help to learn next. Purely a suggestion. */
export function missingDetails(c: Client): string[] {
  return BASIC_CHECKS.filter(([, ok]) => !ok(c)).map(([label]) => label);
}

/** Who the profile belongs to, for headings and messages. */
export function displayName(c: Pick<Client, "name" | "first_name" | "last_name">): string {
  return c.name?.trim() || [c.first_name, c.last_name].filter(Boolean).join(" ") || "Customer";
}

// ---------------------------------------------------------------------------
// The "add customer" form answers with this: either an error, or the people it
// may already be (so the employee can open the right profile instead).
// ---------------------------------------------------------------------------

export type CreateCustomerState = {
  error?: string;
  matches?: import("./types").CustomerMatch[];
  /** What was typed, so the form keeps it while the matches are shown. */
  values?: Record<string, string>;
};

/** The short form's fields (only the name is required). */
export const SHORT_FORM_FIELDS = ["name", "phone", "email", "instagram", "country", "source", "notes"] as const;

/** The first Instagram handle written in a box ("@sarah.j", a link, or "sarah.j \ other"), if it is safe to link. */
export function instagramHandle(text: string | null | undefined): string | null {
  const raw = (text ?? "")
    .toLowerCase()
    .replace(/https?:\/\/[a-z0-9.]*instagram\.com\//, " ")
    .replace(/\?[^\s]*/g, " ");
  const m = /[a-z0-9._]{3,30}/.exec(raw);
  return m ? m[0] : null;
}
