// Pure helpers for the Home page: greeting, quote of the day, who a piece of
// content is for, and reading the management forms. No database in here, so
// scripts/check.mts can test all of it.

import { QUOTES } from "./quotes";
import { OPS_TIMEZONE, daysBetween, isIsoDate } from "./dates";
import { HOME_TEAM_ROLES, ROLE_LABELS, type Role } from "./roles";

// ---- Greeting and quote ---------------------------------------------------

/** The hour (0-23) in Cairo. */
export function cairoHour(now: Date = new Date()): number {
  const h = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: OPS_TIMEZONE }).format(now);
  return Number(h) % 24;
}

export function greetingForHour(hour: number): string {
  if (hour < 5) return "Good night";
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

/**
 * The quote for a Cairo date ("2026-12-14"). Chosen from the date alone (days
 * since a fixed day, modulo the list), so every employee sees the same line
 * all day and it changes at Cairo midnight. No clock, no randomness.
 */
export function quoteForDate(date: string): string {
  const n = isIsoDate(date) ? daysBetween("2026-01-01", date) : 0;
  const i = ((n % QUOTES.length) + QUOTES.length) % QUOTES.length;
  return QUOTES[i];
}

// ---- Departments ----------------------------------------------------------

/** Department = the person's role, in words people use. */
export const DEPARTMENT_LABELS: Record<Role, string> = {
  admin: "Management",
  reservations: "Reservations",
  operations: "On-Ground",
  marketing: "Marketing",
  inspector: "Inspection",
  photo_editor: "Photo Editing",
};

export function departmentLabel(role: Role): string {
  return DEPARTMENT_LABELS[role];
}

export function isDepartment(value: unknown): value is Role {
  return typeof value === "string" && (HOME_TEAM_ROLES as readonly string[]).includes(value);
}

// ---- Audience: who a piece of content is for -------------------------------

export type Audience =
  | { kind: "everyone" }
  | { kind: "department"; department: Role }
  | { kind: "people"; people: string[] }
  | { kind: "person"; person: string };

export type AudienceRow = {
  audience?: string | null;
  eligible?: string | null;
  scope?: string | null;
  department: string | null;
  people?: string[] | null;
  assignee?: string | null;
};

/** The single drop-down value for a "who is this for?" box. */
export const AUDIENCE_PEOPLE = "people";
export const AUDIENCE_PERSON = "person";
export const AUDIENCE_EVERYONE = "everyone";
export const DEPT_PREFIX = "dept:";

export function audienceOptions(opts: { allowPeople: boolean; allowPerson: boolean }) {
  const out: { value: string; label: string }[] = [{ value: AUDIENCE_EVERYONE, label: "Everyone" }];
  for (const r of HOME_TEAM_ROLES) out.push({ value: `${DEPT_PREFIX}${r}`, label: `${DEPARTMENT_LABELS[r]} team` });
  if (opts.allowPerson) out.push({ value: AUDIENCE_PERSON, label: "One person (choose below)" });
  if (opts.allowPeople) out.push({ value: AUDIENCE_PEOPLE, label: "Selected people (tick below)" });
  return out;
}

/** Reads the "who is this for?" drop-down plus its extras. */
export function parseAudience(
  choice: string,
  extras: { people: string[]; person: string | null },
  isId: (v: unknown) => v is string,
): { audience: Audience } | { error: string } {
  if (choice === AUDIENCE_EVERYONE) return { audience: { kind: "everyone" } };
  if (choice.startsWith(DEPT_PREFIX)) {
    const d = choice.slice(DEPT_PREFIX.length);
    if (!isDepartment(d)) return { error: "Choose who it is for." };
    return { audience: { kind: "department", department: d } };
  }
  if (choice === AUDIENCE_PEOPLE) {
    const people = [...new Set(extras.people.filter(isId))];
    if (people.length === 0) return { error: "Tick at least one person." };
    if (people.length > 100) return { error: "That is too many people. Choose a department instead." };
    return { audience: { kind: "people", people } };
  }
  if (choice === AUDIENCE_PERSON) {
    if (!extras.person || !isId(extras.person)) return { error: "Choose the person." };
    return { audience: { kind: "person", person: extras.person } };
  }
  return { error: "Choose who it is for." };
}

/** A short label such as "Everyone", "Marketing team", "3 people", "Hm Ops". */
export function audienceLabel(row: AudienceRow, nameOf: (id: string) => string | null = () => null): string {
  const kind = row.audience ?? row.eligible ?? row.scope;
  if (kind === "everyone" || kind === "company") return "Everyone";
  if (kind === "department" && isDepartment(row.department)) return `${DEPARTMENT_LABELS[row.department]} team`;
  if (kind === "person" && row.assignee) return nameOf(row.assignee) ?? "One person";
  if (kind === "people") {
    const n = row.people?.length ?? 0;
    if (n === 1) return nameOf(row.people![0]) ?? "1 person";
    return `${n} people`;
  }
  return "Everyone";
}

// ---- Objectives -------------------------------------------------------------

export type ObjectiveStatus = "done" | "overdue" | "due_today" | "open";

/** Per person: done if they ticked it; otherwise how close the due date is. */
export function objectiveStatus(done: boolean, dueOn: string | null, today: string): ObjectiveStatus {
  if (done) return "done";
  if (!dueOn) return "open";
  if (dueOn < today) return "overdue";
  if (dueOn === today) return "due_today";
  return "open";
}

/** "3 of 5 done" for management. */
export function progressLabel(done: number, total: number): string {
  if (total <= 0) return "nobody assigned";
  return `${done} of ${total} done`;
}

// ---- Missions ---------------------------------------------------------------

export type ClaimState = "interested" | "accepted" | "submitted" | "approved" | "rejected";
export const CLAIM_LABELS: Record<ClaimState, string> = {
  interested: "Interested",
  accepted: "Taken",
  submitted: "Waiting for review",
  approved: "Approved",
  rejected: "Needs another look",
};

export type MissionStatus = "open" | "full" | "closed" | "expired";

/** What a mission looks like to someone who has not taken it. */
export function missionStatus(
  m: { status: string; deadline: string | null; max_takers: number },
  taken: number,
  today: string,
): MissionStatus {
  if (m.status === "closed") return "closed";
  if (m.deadline && m.deadline < today) return "expired";
  if (taken >= m.max_takers) return "full";
  return "open";
}

export const MISSION_STATUS_LABELS: Record<MissionStatus, string> = {
  open: "Open",
  full: "Taken",
  closed: "Closed",
  expired: "Past deadline",
};

/** Whole Egyptian pounds, e.g. "EGP 1,500". */
export function formatEgp(amount: number | null | undefined): string | null {
  if (amount === null || amount === undefined) return null;
  return `EGP ${amount.toLocaleString("en-US")}`;
}

// ---- Reading the management forms -------------------------------------------

function clean(form: FormData, key: string): string | null {
  const v = String(form.get(key) ?? "").trim();
  return v ? v : null;
}

export function parseTitleBody(
  form: FormData,
  opts: { bodyRequired: boolean; bodyKey?: string; bodyMax: number },
): { title: string; body: string | null } | { error: string } {
  const title = clean(form, "title");
  if (!title) return { error: "A title is required." };
  if (title.length > 120) return { error: "Keep the title under 120 characters." };
  const body = clean(form, opts.bodyKey ?? "body");
  if (opts.bodyRequired && !body) return { error: "Write the message." };
  if (body && body.length > opts.bodyMax) return { error: `Keep the text under ${opts.bodyMax} characters.` };
  return { title, body };
}

export function parseOptionalDate(form: FormData, key: string, label: string): { date: string | null } | { error: string } {
  const raw = clean(form, key);
  if (!raw) return { date: null };
  if (!isIsoDate(raw)) return { error: `Enter a valid ${label}.` };
  return { date: raw };
}

/** Bonus in whole pounds. Blank means no bonus. */
export function parseBonus(form: FormData, key = "bonus"): { bonus: number | null } | { error: string } {
  const raw = clean(form, key);
  if (!raw) return { bonus: null };
  const cleaned = raw.replace(/[,\s]/g, "");
  if (!/^\d{1,8}$/.test(cleaned)) return { error: "The bonus must be a whole number of pounds, such as 500." };
  const n = Number(cleaned);
  if (n > 10_000_000) return { error: "That bonus is too large." };
  return { bonus: n };
}

export function parseMaxTakers(form: FormData, key = "max_takers"): { max: number } | { error: string } {
  const raw = clean(form, key);
  if (!raw) return { max: 1 };
  if (!/^\d{1,2}$/.test(raw) || Number(raw) < 1 || Number(raw) > 50) {
    return { error: "How many people can take it must be a whole number from 1 to 50." };
  }
  return { max: Number(raw) };
}

// ---- Photos -----------------------------------------------------------------

export const AVATAR_MAX_BYTES = 512 * 1024;
export const AVATAR_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

/** The file name a photo is stored under: always inside the person's own folder. */
export function avatarPathFor(userId: string, ext: "jpg" | "png" | "webp", stamp: number): string {
  return `${userId}/avatar-${stamp}.${ext}`;
}

export function isOwnAvatarPath(userId: string, path: string | null | undefined): boolean {
  return typeof path === "string" && path.startsWith(`${userId}/`) && !path.includes("..");
}

export function avatarExt(type: string): "jpg" | "png" | "webp" | null {
  if (type === "image/jpeg") return "jpg";
  if (type === "image/png") return "png";
  if (type === "image/webp") return "webp";
  return null;
}

/** Two letters for the circle shown when someone has no photo yet. */
export function initialsOf(name: string | null | undefined, email: string): string {
  const source = (name ?? "").trim() || email.split("@")[0];
  const parts = source.split(/[\s._-]+/).filter(Boolean);
  const letters = parts.length >= 2 ? parts[0][0] + parts[1][0] : source.slice(0, 2);
  return letters.toUpperCase();
}

export { ROLE_LABELS };
