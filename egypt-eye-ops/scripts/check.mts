// Offline checks: no database, no network. Run with `npm run check`.
// Each rule here guards something that would be costly to get wrong.

import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { addDays, checkDateRange, daysBetween, isIsoDate, todayInCairo } from "../src/lib/dates";
import { safeReturnTo } from "../src/lib/flash";
import { formatUsd, parseUsdInput } from "../src/lib/money";
import { ROLES, canEditBookings, canEditClients, canEditDays, canEditOps, canManageTeam } from "../src/lib/roles";

let failed = 0;
let total = 0;
function check(name: string, ok: boolean, detail = "") {
  total += 1;
  if (!ok) failed += 1;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${!ok && detail ? ` — ${detail}` : ""}`);
}
const eq = <T,>(a: T, b: T) => Object.is(a, b);

// --- Dates -----------------------------------------------------------------
check("a real date is accepted", isIsoDate("2026-12-13"));
check("30 February is rejected", !isIsoDate("2026-02-30"));
check("text is rejected", !isIsoDate("tomorrow"));
check("Cairo is already tomorrow at 22:30 UTC in winter", eq(todayInCairo(new Date("2026-12-13T22:30:00Z")), "2026-12-14"));
check("Cairo is still today at 21:30 UTC in winter", eq(todayInCairo(new Date("2026-12-13T21:30:00Z")), "2026-12-13"));
check("Cairo is on summer time in July (UTC+3)", eq(todayInCairo(new Date("2026-07-10T21:30:00Z")), "2026-07-11"));
check("addDays crosses a year end", eq(addDays("2026-12-31", 1), "2027-01-01"));
check("daysBetween counts across a leap day", eq(daysBetween("2028-02-28", "2028-03-01"), 2));
check("a last day before the first day is refused", checkDateRange("2026-12-10", "2026-12-09") !== null);
check("61 days is refused", checkDateRange("2026-12-01", "2027-01-30") !== null);
check("60 days is accepted", checkDateRange("2026-12-01", "2027-01-29") === null);

// --- Money (whole cents) ---------------------------------------------------
check("1250.50 is 125050 cents", eq(parseUsdInput("1250.50"), 125050));
check("a dollar sign and comma are fine", eq(parseUsdInput("$1,250"), 125000));
check("blank means zero", eq(parseUsdInput("  "), 0));
check("0.1 is 10 cents, not 0.1 cents", eq(parseUsdInput("0.1"), 10));
check("a sub-cent amount is refused", eq(parseUsdInput("25.005"), null));
check("a negative amount is refused", eq(parseUsdInput("-5"), null));
check("text is refused", eq(parseUsdInput("abc"), null));
check("an absurd amount is refused", eq(parseUsdInput("99999999999"), null));
check("whole dollars show without cents", eq(formatUsd(120000), "$1,200"));
check("cents show when present", eq(formatUsd(120050), "$1,200.50"));

// --- Roles (what the screens offer; the database is the real lock) ---------
check("there are exactly three roles", eq(ROLES.join(","), "admin,reservations,operations"));
check("operations cannot edit bookings, clients or days", !canEditBookings("operations") && !canEditClients("operations") && !canEditDays("operations"));
check("operations can edit day details", canEditOps("operations"));
check("operations cannot manage the team", !canManageTeam("operations"));
check("reservations edit bookings, clients, days but not the team", canEditBookings("reservations") && canEditClients("reservations") && canEditDays("reservations") && !canManageTeam("reservations"));
check("admin can do everything", canEditBookings("admin") && canEditOps("admin") && canManageTeam("admin"));

// --- Redirect safety -------------------------------------------------------
check("a same-site path is kept", eq(safeReturnTo("/ops?date=2026-12-13", "/"), "/ops?date=2026-12-13"));
check("//other-site is refused", eq(safeReturnTo("//evil.example", "/"), "/"));
check("https://other-site is refused", eq(safeReturnTo("https://evil.example", "/"), "/"));
check("a backslash trick is refused", eq(safeReturnTo("/\\evil.example", "/"), "/"));
check("a newline is refused", eq(safeReturnTo("/ok\r\nSet-Cookie: x", "/"), "/"));

// --- Source rules ----------------------------------------------------------
function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}
const srcFiles = walk("src").filter((f) => /\.(ts|tsx)$/.test(f));
const read = (f: string) => readFileSync(f, "utf8");

for (const f of srcFiles.filter((f) => read(f).startsWith('"use server"') && !f.endsWith(join("login", "actions.ts")))) {
  const code = read(f);
  const actions = (code.match(/export async function \w+/g) ?? []).length;
  const gated = (code.match(/await requireStaff\(\)/g) ?? []).length;
  check(`every server action in ${f.replace("src/app/", "")} checks who is signed in`, actions > 0 && actions === gated, `${actions} actions, ${gated} checks`);
}
const secretHits = srcFiles.filter((f) => /SERVICE_ROLE|service_role|sb_secret_/.test(read(f)));
check("no secret key is referenced anywhere in src", secretHits.length === 0, secretHits.join(", "));
const scope = [...srcFiles, "supabase/001_schema.sql"].filter((f) => /flying\s*dress|\bhera\b/i.test(read(f)));
check("no Flying Dresses or Hera content", scope.length === 0, scope.join(", "));

// --- Database file facts ---------------------------------------------------
const sql = read("supabase/001_schema.sql");
for (const t of ["ee_staff", "ee_clients", "ee_bookings", "ee_booking_days"]) {
  check(`row-level security is on for ${t}`, sql.includes(`alter table public.${t} enable row level security`));
}
check("no delete policy on clients or bookings", !/create policy \w+ on public\.ee_(clients|bookings)\s+for delete/i.test(sql));
// Only real grant statements count, not comments that talk about them.
const grants = sql
  .replace(/--[^\n]*/g, "")
  .split(";")
  .map((statement) => statement.trim())
  .filter((statement) => /^grant\b/i.test(statement));
check("there are grant statements to inspect", grants.length >= 5, `${grants.length} found`);
check("nothing is granted to anon", !grants.some((g) => /\bto\b[^]*\banon\b/i.test(g)));
check("TRUNCATE, TRIGGER and REFERENCES are never granted", !grants.some((g) => /\b(truncate|trigger|references|all)\b/i.test(g.split(/\bon\b/i)[0])));
check("references are zero-padded and never truncated (greatest(4, …))", sql.includes("greatest(4,"));
check("one row per booking per date", sql.includes("ee_booking_days_one_per_date unique (booking_id, service_date)"));
check("a cancellation needs a reason", sql.includes("ee_bookings_cancel_needs_reason"));
check("a day cannot be moved by operations", sql.includes("ee_days_update_guard"));
const sqlRoles = /role in \(([^)]*)\)\)/.exec(sql)?.[1].replace(/['\s]/g, "").split(",").join(",");
check("roles in the database match roles in the app", eq(sqlRoles, ROLES.join(",")), `${sqlRoles} vs ${ROLES.join(",")}`);

console.log(`\n${total - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
