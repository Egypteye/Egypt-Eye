// Pure helpers for the personal / company-culture side of Home: announcements,
// the next company meeting, achievements, private notes and suggestions. No
// database in here, so scripts/check.mts can test all of it.

import { OPS_TIMEZONE, isIsoDate } from "./dates";

// ---- Dates ------------------------------------------------------------------

/** "Tuesday, 15 December" for a Cairo date string. */
export function longDateLine(date: string): string {
  if (!isIsoDate(date)) return "";
  const [y, m, d] = date.split("-").map(Number);
  // Noon UTC is the same calendar day in Cairo whatever the season.
  const parts = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: OPS_TIMEZONE }).formatToParts(new Date(Date.UTC(y, m - 1, d, 12)));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("weekday")}, ${get("day")} ${get("month")}`;
}

// ---- Text -------------------------------------------------------------------

/** A short preview of longer text, cut on a word and ended with an ellipsis. */
export function snippet(text: string | null | undefined, max = 140): string {
  const flat = (text ?? "").replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,.;:-]+$/, "")}…`;
}

function clean(form: FormData, key: string): string {
  return String(form.get(key) ?? "").trim();
}

// ---- Announcements ----------------------------------------------------------

export type AnnouncementLike = { pinned: boolean; published_at: string | null; created_at: string };

/** Pinned ones first, then newest first. Does not change the list it is given. */
export function pinnedFirst<T extends AnnouncementLike>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    const ad = a.published_at ?? a.created_at;
    const bd = b.published_at ?? b.created_at;
    return ad < bd ? 1 : ad > bd ? -1 : 0;
  });
}

export const CATEGORY_MAX = 40;

export function parseCategory(form: FormData, key = "category"): { category: string | null } | { error: string } {
  const raw = clean(form, key);
  if (!raw) return { category: null };
  if (raw.length > CATEGORY_MAX) return { error: `Keep the category under ${CATEGORY_MAX} characters.` };
  return { category: raw };
}

export type AnnouncementState = "draft" | "published" | "archived";
export function announcementState(a: { published: boolean; archived: boolean }): AnnouncementState {
  return a.archived ? "archived" : a.published ? "published" : "draft";
}

// ---- Meetings ---------------------------------------------------------------

export type MeetingLike = { id: string; kind: string; starts_on: string; starts_time: string | null; cancelled_at: string | null };

function startKey(m: Pick<MeetingLike, "starts_on" | "starts_time">): string {
  return `${m.starts_on} ${m.starts_time ?? "99:99"}`;
}

/**
 * The one meeting to show: the earliest meeting that is today or later and
 * not cancelled. If a cancelled meeting would have come first, it is returned
 * as `cancelled` so the page can say so instead of quietly dropping it.
 * Meetings that already started today are still "next" until the day ends:
 * the page shows the date, so nobody is misled.
 */
export function pickNextMeeting<T extends MeetingLike>(events: readonly T[], today: string): { next: T | null; cancelled: T | null } {
  const upcoming = events.filter((e) => e.kind === "meeting" && e.starts_on >= today).sort((a, b) => (startKey(a) < startKey(b) ? -1 : startKey(a) > startKey(b) ? 1 : 0));
  const next = upcoming.find((m) => !m.cancelled_at) ?? null;
  const cancelled = upcoming.find((m) => m.cancelled_at && (!next || startKey(m) < startKey(next))) ?? null;
  return { next, cancelled };
}

/** "HH:MM" (24 hour) or empty. Anything else is an error. */
export function parseTime(form: FormData, key = "starts_time"): { time: string | null } | { error: string } {
  const raw = clean(form, key);
  if (!raw) return { time: null };
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(raw);
  if (!m) return { error: "Enter the start time as hours and minutes, such as 14:30." };
  return { time: `${m[1]}:${m[2]}` };
}

/** A link must be a full web address. Anything else (javascript:, mailto:, a bare word) is refused. */
export function parseLink(form: FormData, key = "link"): { link: string | null } | { error: string } {
  const raw = clean(form, key);
  if (!raw) return { link: null };
  if (raw.length > 500) return { error: "That link is too long." };
  if (!/^https?:\/\/[^\s]+$/i.test(raw)) return { error: "A link must start with http:// or https://." };
  return { link: raw };
}

export type MeetingFields = { title: string; starts_on: string; starts_time: string | null; place: string | null; link: string | null; agenda: string | null; kind: "meeting" | "event" };

export function parseMeeting(form: FormData): MeetingFields | { error: string } {
  const title = clean(form, "title");
  if (!title) return { error: "Give the meeting a title." };
  if (title.length > 120) return { error: "Keep the title under 120 characters." };
  const date = clean(form, "starts_on");
  if (!isIsoDate(date)) return { error: "Enter the date." };
  const time = parseTime(form);
  if ("error" in time) return time;
  const link = parseLink(form);
  if ("error" in link) return link;
  const place = clean(form, "place") || null;
  if (place && place.length > 200) return { error: "Keep the place under 200 characters." };
  const agenda = clean(form, "agenda") || null;
  if (agenda && agenda.length > 1000) return { error: "Keep the agenda under 1000 characters." };
  const kind = clean(form, "kind") === "event" ? "event" : "meeting";
  return { title, starts_on: date, starts_time: time.time, place, link: link.link, agenda, kind };
}

// ---- Achievements -----------------------------------------------------------

export type AchievementFields = { title: string; description: string | null; awarded_on: string | null; source: string | null };

export function parseAchievement(form: FormData): AchievementFields | { error: string } {
  const title = clean(form, "title");
  if (!title) return { error: "Give the achievement a title." };
  if (title.length > 120) return { error: "Keep the title under 120 characters." };
  const description = clean(form, "description") || null;
  if (description && description.length > 1000) return { error: "Keep the description under 1000 characters." };
  const source = clean(form, "source") || null;
  if (source && source.length > 80) return { error: "Keep the source under 80 characters." };
  const date = clean(form, "awarded_on");
  if (date && !isIsoDate(date)) return { error: "Enter a valid date." };
  return { title, description, awarded_on: date || null, source };
}

// ---- Private notes ----------------------------------------------------------

export const NOTE_MAX = 2000;
export const NOTE_LIMIT = 100;

export function parseNote(form: FormData, key = "body"): { body: string } | { error: string } {
  const body = clean(form, key);
  if (!body) return { error: "Write something first." };
  if (body.length > NOTE_MAX) return { error: `A note can be up to ${NOTE_MAX} characters.` };
  return { body };
}

// ---- Suggestions ------------------------------------------------------------

export type SuggestionStatus = "submitted" | "under_review" | "needs_clarification" | "approved" | "rejected" | "published";

export const SUGGESTION_STATUSES: readonly SuggestionStatus[] = ["submitted", "under_review", "needs_clarification", "approved", "rejected", "published"];

export const SUGGESTION_LABELS: Record<SuggestionStatus, string> = {
  submitted: "Submitted",
  under_review: "Under review",
  needs_clarification: "Needs clarification",
  approved: "Approved",
  rejected: "Rejected",
  published: "Published",
};

export const SUGGESTION_TONES: Record<SuggestionStatus, string> = {
  submitted: "bg-slate-100 text-slate-700",
  under_review: "bg-sky-100 text-sky-800",
  needs_clarification: "bg-amber-100 text-amber-900",
  approved: "bg-emerald-100 text-emerald-800",
  rejected: "bg-rose-100 text-rose-800",
  published: "bg-violet-100 text-violet-800",
};

export function isSuggestionStatus(v: unknown): v is SuggestionStatus {
  return typeof v === "string" && (SUGGESTION_STATUSES as readonly string[]).includes(v);
}

/** The statuses Admin can set by review. Published is its own deliberate step. */
export const REVIEW_STATUSES = ["under_review", "needs_clarification", "approved", "rejected"] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];
export function isReviewStatus(v: unknown): v is ReviewStatus {
  return typeof v === "string" && (REVIEW_STATUSES as readonly string[]).includes(v);
}

/** Can the author still add to the thread? (Mirrors the database rule.) */
export function canReply(status: SuggestionStatus): boolean {
  return status === "submitted" || status === "under_review" || status === "needs_clarification";
}

/** Does this one need Admin's attention? */
export function needsReview(status: SuggestionStatus): boolean {
  return status === "submitted" || status === "under_review";
}

export function parseSuggestion(form: FormData): { title: string; body: string } | { error: string } {
  const title = clean(form, "title");
  const body = clean(form, "body");
  if (!title) return { error: "Give your suggestion a short title." };
  if (title.length > 120) return { error: "Keep the title under 120 characters." };
  if (!body) return { error: "Write your suggestion." };
  if (body.length > 2000) return { error: "Keep the suggestion under 2000 characters." };
  return { title, body };
}

export function parseReply(form: FormData, key = "body"): { body: string } | { error: string } {
  const body = clean(form, key);
  if (!body) return { error: "Write your answer first." };
  if (body.length > 1000) return { error: "Keep the answer under 1000 characters." };
  return { body };
}

export function parseReview(form: FormData): { status: ReviewStatus; response: string | null; internal: string | null } | { error: string } {
  const status = clean(form, "status");
  if (!isReviewStatus(status)) return { error: "Choose a status." };
  const response = clean(form, "response") || null;
  const internal = clean(form, "internal") || null;
  if ((response && response.length > 1000) || (internal && internal.length > 1000)) return { error: "Keep each message under 1000 characters." };
  if ((status === "needs_clarification" || status === "rejected") && !response) {
    return { error: status === "rejected" ? "Say briefly why, so the person understands." : "Write the question you need answered." };
  }
  return { status, response, internal };
}

/** Recognition text and an optional whole-pound amount. Both blank is an error: there is nothing to assign. */
export function parseSuggestionBonus(form: FormData): { bonus: number | null; recognition: string | null } | { error: string } {
  const recognition = clean(form, "recognition") || null;
  if (recognition && recognition.length > 200) return { error: "Keep the recognition under 200 characters." };
  const raw = clean(form, "bonus").replace(/[,\s]/g, "");
  let bonus: number | null = null;
  if (raw) {
    if (!/^\d{1,8}$/.test(raw) || Number(raw) < 1) return { error: "The bonus must be a whole number of pounds, such as 500." };
    bonus = Number(raw);
  }
  if (bonus === null && !recognition) return { error: "Enter a bonus, a recognition, or both." };
  return { bonus, recognition };
}

export type BonusState = "none" | "approved" | "paid";
export function suggestionBonusState(s: { bonus_egp: number | null; bonus_approved_at: string | null; bonus_paid_at: string | null }): BonusState {
  if (s.bonus_egp === null || !s.bonus_approved_at) return "none";
  return s.bonus_paid_at ? "paid" : "approved";
}
