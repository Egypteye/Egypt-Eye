import type { Role } from "./roles";

// Waiting on others (My Desk D5): pure rules, no database, no server-only code,
// so scripts/check.mts can test every rule directly. The database is the real
// lock (migration 021): these functions only decide what the screens offer and
// how a mark is described.
//
// A booking or an inquiry can carry ONE open "waiting" mark: who it is waiting
// on (a team member, management, or someone outside the team) and an optional
// note. A mark is never edited or deleted: clearing it, or putting a new one in
// its place, keeps the old row as history.

export const MAX_NOTE = 300;
export const MAX_NAME = 80;

export const RECORD_KINDS = ["booking", "lead"] as const;
export type RecordKind = (typeof RECORD_KINDS)[number];

export function isRecordKind(value: unknown): value is RecordKind {
  return typeof value === "string" && (RECORD_KINDS as readonly string[]).includes(value);
}

export const ON_KINDS = ["person", "management", "external"] as const;
export type OnKind = (typeof ON_KINDS)[number];

export function isOnKind(value: unknown): value is OnKind {
  return typeof value === "string" && (ON_KINDS as readonly string[]).includes(value);
}

export const ON_KIND_LABELS: Record<OnKind, string> = {
  person: "A team member",
  management: "Management",
  external: "Someone outside the team",
};

/** Who may put a mark on, or clear one from, each kind of record (the same as ee_wait_roles in the database). */
const WRITERS: Record<RecordKind, readonly Role[]> = {
  booking: ["admin", "reservations", "operations"],
  lead: ["admin", "reservations"],
};

/** Who may read the marks: the writers, plus the read-only Inspector. */
const READERS: Record<RecordKind, readonly Role[]> = {
  booking: ["admin", "reservations", "operations", "inspector"],
  lead: ["admin", "reservations", "inspector"],
};

export function canMarkWaiting(role: Role, kind: RecordKind): boolean {
  return WRITERS[kind].includes(role);
}

export function canSeeWaiting(role: Role, kind: RecordKind): boolean {
  return READERS[kind].includes(role);
}

export type WaitRow = {
  id: string;
  record_kind: RecordKind;
  record_id: string;
  record_label: string;
  on_kind: OnKind;
  on_user: string | null;
  on_label: string;
  note: string | null;
  set_by: string;
  set_at: string;
  cleared_by: string | null;
  cleared_at: string | null;
  clear_note: string | null;
};
export const WAIT_COLUMNS = "id, record_kind, record_id, record_label, on_kind, on_user, on_label, note, set_by, set_at, cleared_by, cleared_at, clear_note";

/** The one open mark on a record, if there is one. */
export function openMark(rows: readonly WaitRow[]): WaitRow | null {
  return rows.find((r) => r.cleared_at === null) ?? null;
}

/** Marks that were cleared or replaced, newest first. */
export function pastMarks(rows: readonly WaitRow[]): WaitRow[] {
  return rows.filter((r) => r.cleared_at !== null).sort((a, b) => (a.set_at < b.set_at ? 1 : a.set_at > b.set_at ? -1 : 0));
}

/** Where a marked record opens. A booking opens by its reference (which is its label), an inquiry by its id. */
export function waitHref(kind: RecordKind, id: string, label: string): string {
  return kind === "booking" ? `/bookings/${encodeURIComponent(label)}` : `/followups/${id}`;
}

/** "Management" / "Hotel Nile" / "Dina": the words used for who it is waiting on. */
export function waitingOnText(mark: Pick<WaitRow, "on_label">): string {
  return mark.on_label;
}

/** A record is live (can carry a mark) while it is not finished. */
export function isLiveRecord(kind: RecordKind, status: string | null | undefined): boolean {
  if (!status) return false;
  return kind === "booking" ? status === "inquiry" || status === "quoted" || status === "confirmed" : status === "open";
}

/**
 * The first problem with a mark the person is about to put on, or null. The
 * database says the same things; this only lets the form answer first.
 */
export function markProblem(input: { onKind: string; onUser: string | null; label: string; note: string }): string | null {
  if (!isOnKind(input.onKind)) return "Choose a team member, management or someone outside.";
  if (input.note.length > MAX_NOTE) return `The note is too long (${MAX_NOTE} characters at most).`;
  if (input.onKind === "person" && !input.onUser) return "Choose who it is waiting on.";
  if (input.onKind === "external") {
    const name = input.label.trim();
    if (!name) return "Write who it is waiting on.";
    if (name.length > MAX_NAME) return `The name is too long (${MAX_NAME} characters at most).`;
  }
  return null;
}
