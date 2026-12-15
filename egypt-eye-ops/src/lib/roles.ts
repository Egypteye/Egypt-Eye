// Who may do what, as pure functions over a role string.
//
// IMPORTANT: this file only decides what the SCREENS offer. It is a courtesy
// that avoids showing someone a button that would be refused. The real lock is
// the database (row-level security and triggers in supabase/001_schema.sql),
// which refuses the same actions even if someone bypasses the app entirely.
// scripts/check.mts keeps the two in step.

import type { TaskDepartment } from "./tasks";

export const ROLES = ["admin", "reservations", "operations", "marketing", "inspector", "photo_editor"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  admin: "Admin",
  reservations: "Reservations",
  operations: "Operations",
  marketing: "Marketing",
  inspector: "Inspector",
  photo_editor: "Photo Editor",
};

/** The four roles Home speaks to as "teams" (announcements, objectives, missions). */
export const HOME_TEAM_ROLES = ["admin", "reservations", "operations", "marketing"] as const;

// ---- Departments ----------------------------------------------------------
// A department decides which dashboard, calendar and task list someone works
// in. It is separate from the role (which decides what the database allows).
// Sales exists as a value only: it has no role, screens or workflows yet.

export const DEPARTMENTS = ["reservations", "operations", "marketing", "sales"] as const;
export type Department = (typeof DEPARTMENTS)[number];
export const DEPARTMENT_NAMES: Record<Department, string> = {
  reservations: "Reservations",
  operations: "Operations",
  marketing: "Marketing",
  sales: "Sales (not active yet)",
};
/** Departments that have working screens today. */
export const ACTIVE_DEPARTMENTS: readonly Department[] = ["reservations", "operations", "marketing"];

export function isDepartmentValue(value: unknown): value is Department {
  return typeof value === "string" && (DEPARTMENTS as readonly string[]).includes(value);
}

/** The department a person's screens default to: their own, else from their role. */
export function homeDepartment(role: Role, department: string | null | undefined): Department | null {
  if (isDepartmentValue(department) && ACTIVE_DEPARTMENTS.includes(department)) return department;
  if (role === "reservations" || role === "operations" || role === "marketing") return role;
  return null;
}

/** Inspector: reads everything, changes nothing. The database enforces it; this hides the buttons. */
export function isReadOnly(role: Role): boolean {
  return role === "inspector";
}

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
  return role === "admin" || role === "reservations" || role === "operations" || role === "inspector";
}

/** Read the follow-up records. (Acting on them is canManageFollowups.) */
export function canSeeFollowups(role: Role): boolean {
  return role === "admin" || role === "reservations" || role === "inspector";
}

/** Customer profiles. A Photo Editor sees none: they work from a narrow photo view. */
export function canSeeCustomers(role: Role): boolean {
  return role !== "photo_editor";
}

/** Prices, deposits and balances on a customer's profile. */
export function canSeeCustomerMoney(role: Role): boolean {
  return role === "admin" || role === "reservations" || role === "inspector";
}

// ---- Home page ------------------------------------------------------------
// Everyone on the team reads Home and sees what is for them. Management (admin)
// writes the vision, objectives, announcements, missions and events, reviews
// missions and records bonus payments. The database enforces the same split.

/** Write and manage Home content, review missions, record bonus payments. */
export function canManageHome(role: Role): boolean {
  return role === "admin";
}

// ---- Tasks and calendars ---------------------------------------------------
// A task belongs to one department. A person works their own department's tasks;
// Admin works all of them; the Inspector reads all and changes nothing; the Photo
// Editor has neither tasks nor a calendar. The database enforces the same rules
// (row-level security on ee_tasks); these only decide what the screens offer.

/** Open the calendar and the task list. Everyone except the Photo Editor. */
export function canSeeCalendar(role: Role): boolean {
  return role !== "photo_editor";
}

/** Create, complete, reopen and cancel tasks (in their own department; Admin in any). */
export function canWorkTasks(role: Role): boolean {
  return role === "admin" || role === "reservations" || role === "operations" || role === "marketing";
}

/** Customer birthdays on the calendar: the people who greet and market to customers, plus oversight. */
export function canSeeBirthdays(role: Role): boolean {
  return role === "admin" || role === "reservations" || role === "marketing" || role === "inspector";
}

/** The task departments a role may see: all for Admin and Inspector, else only their own. */
export function taskDepartmentsFor(role: Role, department: Department | null): TaskDepartment[] {
  if (role === "admin" || role === "inspector") return ["reservations", "operations", "marketing"];
  if (role === "photo_editor") return [];
  // The same rule as the database (ee_my_department): a department set on the staff row wins, else the role's.
  // A person placed in Sales has no tasks yet, even if their role would otherwise give them some.
  if (department) return department === "reservations" || department === "operations" || department === "marketing" ? [department] : [];
  return role === "reservations" || role === "operations" || role === "marketing" ? [role] : [];
}

// Photo delivery. Everyone with a role can open the photo list; what each sees is
// decided by the database function ee_photo_queue (the Photo Editor gets first
// names only). The Photo Editor writes only through ee_photo_update.

export function canSeePhotos(role: Role): boolean {
  return isRole(role);
}

/** Change any job, with any status: the team that works bookings. */
export function canManagePhotos(role: Role): boolean {
  return role === "admin" || role === "reservations" || role === "operations";
}

export function isPhotoEditor(role: Role): boolean {
  return role === "photo_editor";
}

/** Read the booking's own photo job on the booking page (the table itself). */
export function canReadPhotoJobs(role: Role): boolean {
  return role === "admin" || role === "reservations" || role === "operations" || role === "inspector";
}

// Itinerary and suppliers. Activities on a service day are worked by the team that
// works bookings; the supplier directory is kept by Operations (and Admin) and read
// by Reservations and the Inspector. Marketing and the Photo Editor have neither.
// The database enforces the same (row-level security on ee_suppliers / ee_day_items).

export function canSeeSuppliers(role: Role): boolean {
  return role === "admin" || role === "reservations" || role === "operations" || role === "inspector";
}

export function canManageSuppliers(role: Role): boolean {
  return role === "admin" || role === "operations";
}

// Money: quotes and costs. Quotes are prices offered on an inquiry (Admin and
// Reservations add them; the Inspector reads). Costs are what a booking costs us,
// one line each: Reservations enters ESTIMATES, Operations enters ACTUALS (what was
// really paid), Admin both; the Inspector reads every line and changes none.
// Profit needs both kinds of line, so only Admin and the Inspector ever see it.
// The database enforces the same (row-level security on ee_quotes / ee_costs).

export type CostKindForRole = "estimate" | "actual";

export function canSeeQuotes(role: Role): boolean {
  return role === "admin" || role === "reservations" || role === "inspector";
}

export function canAddQuotes(role: Role): boolean {
  return role === "admin" || role === "reservations";
}

export function canSeeCosts(role: Role): boolean {
  return role === "admin" || role === "reservations" || role === "operations" || role === "inspector";
}

/** Which kinds of cost line a role may read, add and void. */
export function costKindsFor(role: Role): readonly CostKindForRole[] {
  if (role === "admin") return ["estimate", "actual"];
  if (role === "reservations") return ["estimate"];
  if (role === "operations") return ["actual"];
  return [];
}

export function canWriteCost(role: Role, kind: string): boolean {
  return (costKindsFor(role) as readonly string[]).includes(kind);
}

export function canSeeProfit(role: Role): boolean {
  return role === "admin" || role === "inspector";
}

/** Reads cost lines of this kind (the Inspector reads both; Reservations only estimates; Operations only actuals). */
export function canReadCostKind(role: Role, kind: string): boolean {
  return role === "inspector" || canWriteCost(role, kind);
}
