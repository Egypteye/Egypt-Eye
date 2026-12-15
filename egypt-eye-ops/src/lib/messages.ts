import type { Role } from "./roles";

// Internal messages (My Desk D4): pure rules, no database, no server-only code,
// so scripts/check.mts can test every rule directly. The database is the real
// lock (migration 020): these functions only decide what the screens offer and
// how a list of messages is grouped.
//
// One person to one person. A message may point at ONE booking or ONE inquiry.
// Only the sender and the recipient can read a message; Admin does not read
// other people's messages. Nothing is ever edited or deleted.

export const MAX_BODY = 2000;

/** Who has messages. The Inspector is read-only and has none. */
export const MESSAGE_ROLES: readonly Role[] = ["admin", "reservations", "operations", "marketing", "photo_editor"];

export function hasMessages(role: Role): boolean {
  return MESSAGE_ROLES.includes(role);
}

export const LINK_KINDS = ["booking", "lead"] as const;
export type LinkKind = (typeof LINK_KINDS)[number];

export function isLinkKind(value: unknown): value is LinkKind {
  return typeof value === "string" && (LINK_KINDS as readonly string[]).includes(value);
}

/** The roles that may open each kind of record (the same as the read rules in the database, minus the Inspector). */
const OPENERS: Record<LinkKind, readonly Role[]> = {
  booking: ["admin", "reservations", "operations"],
  lead: ["admin", "reservations"],
};

export function canOpenLinked(role: Role, kind: LinkKind): boolean {
  return OPENERS[kind].includes(role);
}

/** A record may be linked only when BOTH people can open it. */
export function canLinkBetween(senderRole: Role, recipientRole: Role, kind: LinkKind): boolean {
  return canOpenLinked(senderRole, kind) && canOpenLinked(recipientRole, kind);
}

/** Where a linked record opens. A booking opens by its reference (which is its label), an inquiry by its id. */
export function linkHref(kind: LinkKind, id: string, label: string): string {
  return kind === "booking" ? `/bookings/${encodeURIComponent(label)}` : `/followups/${id}`;
}

export type MessageRow = {
  id: string;
  sender_id: string;
  recipient_id: string;
  body: string;
  link_kind: LinkKind | null;
  link_id: string | null;
  link_label: string | null;
  created_at: string;
  read_at: string | null;
};
export const MESSAGE_COLUMNS = "id, sender_id, recipient_id, body, link_kind, link_id, link_label, created_at, read_at";

export type MessagePerson = { user_id: string; name: string; role: string; job_title: string | null };

export type Conversation = { with: string; last: MessageRow; unread: number };

/** The other person in a message, from my point of view. */
export function otherOf(m: MessageRow, me: string): string {
  return m.sender_id === me ? m.recipient_id : m.sender_id;
}

/** Messages to me that I have not marked read. */
export function isUnread(m: MessageRow, me: string): boolean {
  return m.recipient_id === me && m.read_at === null;
}

export function unreadCount(rows: readonly MessageRow[], me: string): number {
  return rows.filter((m) => isUnread(m, me)).length;
}

/** One entry per person I have talked to, newest conversation first. */
export function conversations(rows: readonly MessageRow[], me: string): Conversation[] {
  const by = new Map<string, Conversation>();
  for (const m of rows) {
    if (m.sender_id !== me && m.recipient_id !== me) continue;
    const who = otherOf(m, me);
    const c = by.get(who);
    if (!c) by.set(who, { with: who, last: m, unread: isUnread(m, me) ? 1 : 0 });
    else {
      if (m.created_at > c.last.created_at) c.last = m;
      if (isUnread(m, me)) c.unread += 1;
    }
  }
  return [...by.values()].sort((a, b) => b.last.created_at.localeCompare(a.last.created_at));
}

/** My messages with one person, oldest first (the order people read a conversation in). */
export function threadWith(rows: readonly MessageRow[], me: string, other: string): MessageRow[] {
  return rows
    .filter((m) => (m.sender_id === me && m.recipient_id === other) || (m.sender_id === other && m.recipient_id === me))
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
}

/** A short single-line preview of a message. */
export function preview(body: string, max = 80): string {
  const one = body.replace(/\s+/g, " ").trim();
  return one.length <= max ? one : `${one.slice(0, max - 1)}…`;
}
