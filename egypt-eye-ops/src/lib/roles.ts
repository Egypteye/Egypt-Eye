// Who may do what, as pure functions over a role string.
//
// IMPORTANT: this file only decides what the SCREENS offer. It is a courtesy
// that avoids showing someone a button that would be refused. The real lock is
// the database (row-level security and triggers in supabase/001_schema.sql),
// which refuses the same actions even if someone bypasses the app entirely.
// scripts/check.mts keeps the two in step.

export const ROLES = ["admin", "reservations", "operations", "marketing"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  admin: "Admin",
  reservations: "Reservations",
  operations: "Operations",
  marketing: "Marketing",
};

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

/** Create and edit clients; create bookings; change guests, dates, status and money. */
export function canEditBookings(role: Role): boolean {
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

// ---- Customers ------------------------------------------------------------
// One profile per person, shared by every department. Everybody on the team may
// search and read profiles and add notes. Admin and Reservations create and
// correct profiles. Marketing and Operations (On-Ground) may fill in what is
// still missing but never overwrite what is there (the database refuses it).

/** Start a new customer profile. */
export function canCreateCustomers(role: Role): boolean {
  return role === "admin" || role === "reservations";
}

/** Change or clear any detail on a profile, archive it, restore it. */
export function canCorrectCustomers(role: Role): boolean {
  return role === "admin" || role === "reservations";
}

/** Add details that are still empty on a profile, and notes. Everyone on the team. */
export function canFillCustomers(role: Role): boolean {
  return role === "admin" || role === "reservations" || role === "operations" || role === "marketing";
}

/** Combine two profiles of the same person into one. */
export function canMergeCustomers(role: Role): boolean {
  return role === "admin" || role === "reservations";
}

/** Download the customer list (CSV or Excel). Management only. */
export function canExportCustomers(role: Role): boolean {
  return role === "admin";
}

/** Bookings, the register, the daily view. Marketing sees customers only. */
export function canSeeBookings(role: Role): boolean {
  return role === "admin" || role === "reservations" || role === "operations";
}

/** Prices, deposits and balances on a customer's profile. */
export function canSeeCustomerMoney(role: Role): boolean {
  return role === "admin" || role === "reservations";
}

// ---- Home page ------------------------------------------------------------
// Everyone on the team reads Home and sees what is for them. Management (admin)
// writes the vision, objectives, announcements, missions and events, reviews
// missions and records bonus payments. The database enforces the same split.

/** Write and manage Home content, review missions, record bonus payments. */
export function canManageHome(role: Role): boolean {
  return role === "admin";
}
