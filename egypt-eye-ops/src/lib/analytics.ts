// Lead analytics (Phase 10): pure functions over inquiries, their bookings and their follow-ups.
//
// The rules, in plain words (they are also shown on the page):
//  * Only what was recorded is measured. A missing value is "n/a" or "not recorded", never 0.
//  * Every rate shows its counts ("12 of 40"). Fewer than MIN_SAMPLE finished leads: "too few to compare",
//    and no percentage is printed.
//  * Open leads are never counted as lost; they are shown next to the rate.
//  * People are listed A to Z with counts. There is no ranking and no league table.
//  * No money figures: currency handling is still undecided, so nothing financial is calculated here.

import type { Role } from "./roles";

/** Fewer finished leads than this are "too few to compare". */
export const MIN_SAMPLE = 10;
/** The longest range the page will take, so one page never loads years of rows. */
export const MAX_RANGE_DAYS = 366;
export const DEFAULT_RANGE_DAYS = 90;

export function canSeeAnalytics(role: Role): boolean {
  return role === "admin" || role === "inspector";
}

export type AnLead = {
  id: string;
  platform: string | null;
  interested_in: string | null;
  assigned_to: string | null;
  status: "open" | "booked" | "closed";
  closed_reason: string | null;
  request_date: string;
  received_at: string | null;
  created_at: string;
  booking_id: string | null;
};

export type AnBooking = {
  id: string;
  status: "inquiry" | "quoted" | "confirmed" | "completed" | "cancelled";
  quoted_at: string | null;
  confirmed_at: string | null;
};

export type AnFollowup = {
  lead_id: string;
  created_at: string;
  by_user: string | null;
  by_name: string | null;
};

export type Outcome = "converted" | "lost" | "open";

/** A lead's booking decides first (it is the later fact); otherwise the lead's own status. */
export function outcomeOf(lead: Pick<AnLead, "status">, booking: Pick<AnBooking, "status"> | null): Outcome {
  if (booking) {
    if (booking.status === "confirmed" || booking.status === "completed") return "converted";
    if (booking.status === "cancelled") return "lost";
    return "open";
  }
  if (lead.status === "closed") return "lost";
  return "open";
}

export type Rate = {
  converted: number;
  lost: number;
  open: number;
  /** Finished leads: converted + lost. Open leads are left out on purpose. */
  finished: number;
  /** "n/a", "too few to compare" or a percentage; always followed by the counts on screen. */
  text: string;
  enough: boolean;
};

export function rateOf(converted: number, lost: number, open: number): Rate {
  const finished = converted + lost;
  if (finished === 0) return { converted, lost, open, finished, text: "n/a", enough: false };
  if (finished < MIN_SAMPLE) return { converted, lost, open, finished, text: "too few to compare", enough: false };
  return { converted, lost, open, finished, text: `${Math.round((converted / finished) * 100)}%`, enough: true };
}

export type GroupRow = {
  key: string;
  label: string;
  total: number;
  rate: Rate;
};

export type Stat = {
  /** How many were measured. */
  measured: number;
  /** How many could not be (not recorded). Shown, never hidden. */
  notRecorded: number;
  /** Median in milliseconds; null when nothing was measured. */
  medianMs: number | null;
};

export type Analytics = {
  total: number;
  rate: Rate;
  byPlatform: GroupRow[];
  byService: GroupRow[];
  byEmployee: GroupRow[];
  lostReasons: { reason: string; count: number }[];
  toQuote: Stat;
  toConfirmed: Stat;
  /** Inquiries with a received time and a logged follow-up: first follow-up minus received time. */
  response: Stat & { noFollowupYet: number };
  /** Contacts logged by each person in the range, A to Z. */
  followupsBy: { key: string; label: string; count: number }[];
  followupsTotal: number;
};

export type AnalyticsInput = {
  leads: AnLead[];
  bookings: AnBooking[];
  /** Follow-ups of those leads, any date (used for the response time). */
  firstFollowups: AnFollowup[];
  /** Follow-ups logged inside the range (kind "followup" only). */
  rangeFollowups: AnFollowup[];
  /** user id -> display name. */
  names: Map<string, string>;
};

const NOT_RECORDED = "Not recorded";

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}

function stat(values: number[], notRecorded: number): Stat {
  return { measured: values.length, notRecorded, medianMs: median(values) };
}

/** "45 minutes", "7 hours", "3 days": the unit that reads naturally for the size. */
export function formatDuration(ms: number | null): string {
  if (ms === null) return "n/a";
  const minutes = Math.round(ms / 60000);
  if (minutes < 60) return `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
  const hours = Math.round(ms / 3_600_000);
  if (hours < 48) return `${hours} ${hours === 1 ? "hour" : "hours"}`;
  const days = Math.round(ms / 86_400_000);
  return `${days} days`;
}

function normalise(value: string | null | undefined): string {
  return (value ?? "").trim().replace(/\s+/g, " ");
}

function groupRows(
  leads: AnLead[],
  outcomes: Map<string, Outcome>,
  keyOf: (l: AnLead) => { key: string; label: string },
): GroupRow[] {
  const acc = new Map<string, { label: string; c: number; l: number; o: number }>();
  for (const lead of leads) {
    const { key, label } = keyOf(lead);
    const row = acc.get(key) ?? { label, c: 0, l: 0, o: 0 };
    const out = outcomes.get(lead.id) ?? "open";
    if (out === "converted") row.c += 1;
    else if (out === "lost") row.l += 1;
    else row.o += 1;
    acc.set(key, row);
  }
  return [...acc.entries()].map(([key, r]) => ({ key, label: r.label, total: r.c + r.l + r.o, rate: rateOf(r.c, r.l, r.o) }));
}

export function buildAnalytics(input: AnalyticsInput): Analytics {
  const { leads, names } = input;
  const bookings = new Map(input.bookings.map((b) => [b.id, b]));
  const outcomes = new Map<string, Outcome>();
  for (const l of leads) outcomes.set(l.id, outcomeOf(l, l.booking_id ? bookings.get(l.booking_id) ?? null : null));

  let c = 0;
  let lo = 0;
  let o = 0;
  for (const out of outcomes.values()) {
    if (out === "converted") c += 1;
    else if (out === "lost") lo += 1;
    else o += 1;
  }

  // Sources and services: the biggest first, ties A to Z. These are sources, not people.
  const bySize = (a: GroupRow, b: GroupRow) => b.total - a.total || a.label.localeCompare(b.label);
  const byPlatform = groupRows(leads, outcomes, (l) => {
    const p = normalise(l.platform);
    return { key: p.toLowerCase() || "-", label: p || NOT_RECORDED };
  }).sort(bySize);
  const byService = groupRows(leads, outcomes, (l) => {
    const s = normalise(l.interested_in);
    return { key: s.toLowerCase() || "-", label: s || NOT_RECORDED };
  }).sort(bySize);

  // People: A to Z only, with "Nobody yet" last. Never ordered by results.
  const byEmployee = groupRows(leads, outcomes, (l) =>
    l.assigned_to
      ? { key: l.assigned_to, label: names.get(l.assigned_to) ?? "A former team member" }
      : { key: "-", label: "Nobody yet" },
  ).sort((a, b) => (a.key === "-" ? 1 : b.key === "-" ? -1 : a.label.localeCompare(b.label)));

  const reasons = new Map<string, { reason: string; count: number }>();
  for (const l of leads) {
    if (outcomes.get(l.id) !== "lost") continue;
    const raw = l.status === "closed" ? normalise(l.closed_reason) : "Booking cancelled";
    const reason = raw || NOT_RECORDED;
    const k = reason.toLowerCase();
    const cur = reasons.get(k) ?? { reason, count: 0 };
    cur.count += 1;
    reasons.set(k, cur);
  }
  const lostReasons = [...reasons.values()].sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason));

  // Time to quote and to confirmation. Only leads that have a booking can be measured; a booking from before
  // the timestamps were kept, or an odd order of times, is counted as "not recorded" rather than guessed.
  const quoteMs: number[] = [];
  let quoteMissing = 0;
  const confirmMs: number[] = [];
  let confirmMissing = 0;
  for (const l of leads) {
    const b = l.booking_id ? bookings.get(l.booking_id) : undefined;
    if (!b) continue;
    const start = Date.parse(l.created_at);
    if (b.status !== "inquiry") {
      const q = b.quoted_at ? Date.parse(b.quoted_at) : NaN;
      if (Number.isFinite(q) && q >= start) quoteMs.push(q - start);
      else quoteMissing += 1;
    }
    if (outcomes.get(l.id) === "converted") {
      const k = b.confirmed_at ? Date.parse(b.confirmed_at) : NaN;
      if (Number.isFinite(k) && k >= start) confirmMs.push(k - start);
      else confirmMissing += 1;
    }
  }

  // Response time: only where we know when the inquiry arrived. A first follow-up logged before the
  // arrival time (a back-dated entry) cannot be a response time, so it is "not recorded".
  const firstByLead = new Map<string, number>();
  for (const f of input.firstFollowups) {
    const t = Date.parse(f.created_at);
    const cur = firstByLead.get(f.lead_id);
    if (Number.isFinite(t) && (cur === undefined || t < cur)) firstByLead.set(f.lead_id, t);
  }
  const responseMs: number[] = [];
  let responseMissing = 0;
  let noFollowupYet = 0;
  for (const l of leads) {
    if (!l.received_at) continue;
    const first = firstByLead.get(l.id);
    if (first === undefined) {
      noFollowupYet += 1;
      continue;
    }
    const received = Date.parse(l.received_at);
    if (Number.isFinite(received) && first >= received) responseMs.push(first - received);
    else responseMissing += 1;
  }

  const fu = new Map<string, { label: string; count: number }>();
  for (const f of input.rangeFollowups) {
    const key = f.by_user ?? "-";
    const label = f.by_user ? names.get(f.by_user) ?? normalise(f.by_name) ?? "A former team member" : "Not recorded";
    const cur = fu.get(key) ?? { label: label || "A former team member", count: 0 };
    cur.count += 1;
    fu.set(key, cur);
  }
  const followupsBy = [...fu.entries()]
    .map(([key, v]) => ({ key, label: v.label, count: v.count }))
    .sort((a, b) => (a.key === "-" ? 1 : b.key === "-" ? -1 : a.label.localeCompare(b.label)));

  return {
    total: leads.length,
    rate: rateOf(c, lo, o),
    byPlatform,
    byService,
    byEmployee,
    lostReasons,
    toQuote: stat(quoteMs, quoteMissing),
    toConfirmed: stat(confirmMs, confirmMissing),
    response: { ...stat(responseMs, responseMissing), noFollowupYet },
    followupsBy,
    followupsTotal: input.rangeFollowups.length,
  };
}

// ---- Filters ---------------------------------------------------------------

export type AnalyticsFilters = {
  from: string;
  to: string;
  /** "all", "none" (nobody owns it) or a user id. */
  owner: string;
  /** Said when something the person typed was replaced, so the page never changes it silently. */
  notice: string | null;
};

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Reads the address bar. Anything unusable falls back to the default and says so. */
export function parseFilters(
  raw: { from?: string; to?: string; owner?: string },
  today: string,
  addDays: (d: string, n: number) => string,
  daysBetween: (a: string, b: string) => number,
): AnalyticsFilters {
  let notice: string | null = null;
  let to = raw.to && ISO.test(raw.to) ? raw.to : today;
  let from = raw.from && ISO.test(raw.from) ? raw.from : addDays(to, -(DEFAULT_RANGE_DAYS - 1));
  if (from > to) {
    notice = "The start date was after the end date, so the last 90 days are shown.";
    to = today;
    from = addDays(to, -(DEFAULT_RANGE_DAYS - 1));
  }
  if (daysBetween(from, to) + 1 > MAX_RANGE_DAYS) {
    notice = `The range was longer than ${MAX_RANGE_DAYS} days, so it was cut to the most recent ${MAX_RANGE_DAYS} days before the end date.`;
    from = addDays(to, -(MAX_RANGE_DAYS - 1));
  }
  const owner = raw.owner === "none" ? "none" : raw.owner && /^[0-9a-f-]{36}$/i.test(raw.owner) ? raw.owner : "all";
  return { from, to, owner, notice };
}
