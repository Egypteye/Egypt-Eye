// Who may do what, as pure functions over a role string.
//
// IMPORTANT: this file only decides what the SCREENS offer. It is a courtesy
// that avoids showing someone a button that would be refused. The real lock is
// the database (row-level security and triggers in supabase/001_schema.sql),
// which refuses the same actions even if someone bypasses the app entirely.
// scripts/check.mts keeps the two in step.

export const ROLES = ["admin", "reservations", "operations"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  admin: "Admin",
  reservations: "Reservations",
  operations: "Operations",
};

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

/** Create and edit clients; create bookings; change guests, dates, status and money. */
export function canEditBookings(role: Role): boolean {
  return role === "admin" || role === "reservations";
}

export function canEditClients(role: Role): boolean {
  return role === "admin" || role === "reservations";
}

/** Change a day's pickup, assignment, itinerary and notes; write operations notes; mark completed. */
export function canEditOps(role: Role): boolean {
  return role === "admin" || role === "reservations" || role === "operations";
}

/** Add or remove a day on a booking. */
export function canEditDays(role: Role): boolean {
  return role === "admin" || role === "reservations";
}

/** See and work the follow-up list. Operations has no access to sales enquiries. */
export function canManageFollowups(role: Role): boolean {
  return role === "admin" || role === "reservations";
}

export function canManageTeam(role: Role): boolean {
  return role === "admin";
}
