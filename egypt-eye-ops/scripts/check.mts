// Offline checks: no database, no network. Run with `npm run check`.
// Each rule here guards something that would be costly to get wrong.

import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { addDays, checkDateRange, daysBetween, dueBucket, dueLabel, isIsoDate, resolveNextDate, todayInCairo } from "../src/lib/dates";
import { safeReturnTo } from "../src/lib/flash";
import { filterByWhen, groupLeads } from "../src/lib/leads";
import { dateSpan, isRegisterRange, monthBounds, parseAnimalCount, rangeDates, registerTotals, resolveWindow } from "../src/lib/register";
import { formatUsd, parseUsdInput } from "../src/lib/money";
import { digitsOf, sameNumber, telLink, whatsappLink } from "../src/lib/phone";
import type { Lead } from "../src/lib/types";
import { ROLES, canEditBookings, canEditClients, canEditDays, canEditOps, canManageFollowups, canManageTeam } from "../src/lib/roles";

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

check("operations cannot use the follow-up list", !canManageFollowups("operations"));
check("reservations and admin can use the follow-up list", canManageFollowups("reservations") && canManageFollowups("admin"));

// --- Follow-up reminders ---------------------------------------------------
const T = "2026-12-13";
check("yesterday is overdue", eq(dueBucket("2026-12-12", T), "overdue"));
check("today is today", eq(dueBucket("2026-12-13", T), "today"));
check("tomorrow is upcoming", eq(dueBucket("2026-12-14", T), "upcoming"));
check("no date is its own bucket", eq(dueBucket(null, T), "none"));
check("rubbish in the date field is treated as no date, not as due", eq(dueBucket("soon", T), "none"));
check("1 day overdue is singular", eq(dueLabel("2026-12-12", T), "1 day overdue"));
check("3 days overdue", eq(dueLabel("2026-12-10", T), "3 days overdue"));
check("due today says Today", eq(dueLabel(T, T), "Today"));
check("tomorrow says Tomorrow", eq(dueLabel("2026-12-14", T), "Tomorrow"));
check("five days ahead", eq(dueLabel("2026-12-18", T), "In 5 days"));
check("no date says so", eq(dueLabel(null, T), "No date set"));
const nextOf = (preset: string, date: string, today = T) => {
  const r = resolveNextDate(preset, date, today);
  return "date" in r ? r.date : `ERR:${r.error}`;
};
check("'In 3 days' is three days from today", eq(nextOf("3", ""), "2026-12-16"));
check("'In 1 week' crosses a year end", eq(nextOf("7", "", "2026-12-28"), "2027-01-04"));
check("a picked date is used", eq(nextOf("date", "2027-01-05"), "2027-01-05"));
check("a picked date today is allowed", eq(nextOf("date", T), T));
check("a picked date in the past is refused", nextOf("date", "2026-12-12").startsWith("ERR:"));
check("'Pick a date' with no date is refused", nextOf("date", "").startsWith("ERR:"));
check("a date that does not exist is refused", nextOf("date", "2027-02-30").startsWith("ERR:"));
check("no choice at all is refused", nextOf("", "").startsWith("ERR:"));
check("a made-up quick choice is refused", nextOf("5", "").startsWith("ERR:"));
check("the date box is ignored when a quick choice is made", eq(nextOf("2", "1999-01-01"), "2026-12-15"));

// --- Phone numbers ---------------------------------------------------------
check("digits ignore spaces and dashes", eq(digitsOf("+216 20-123 456"), "21620123456"));
check("a 00 prefix is read as +", eq(digitsOf("00216-20123456"), "21620123456"));
check("the same number written two ways matches", sameNumber("+216 20 123 456", "20123456"));
check("different numbers do not match", !sameNumber("+216 20 123 456", "+216 20 123 457"));
check("numbers that only end alike do not match", !sameNumber("+216 20 123 456", "+216 99 888 456"));
check("the same local number with different country codes still matches on its last digits", sameNumber("+216 20 123 456", "00216 20 123 456"));
check("a very short number never matches", !sameNumber("123", "123"));
check("a missing number never matches", !sameNumber(null, "+216 20 123 456"));
check("a WhatsApp link needs a country code", eq(whatsappLink("+216 20 123 456"), "https://wa.me/21620123456"));
check("a local number gets no WhatsApp link", eq(whatsappLink("0101 234 5678"), null));
check("a call link keeps only + and digits", eq(telLink("+1 555 0100; javascript:alert(1)"), "tel:+155501001"));
check("text with no number gets no call link", eq(telLink("ask Mona"), null));

// --- The follow-up list's groups and filters -------------------------------
const lead = (id: string, next: string | null): Lead =>
  ({ id, name: id, next_followup_on: next, status: "open" }) as Lead;
const sample = [
  lead("late", "2026-12-01"),
  lead("now", T),
  lead("soon", "2026-12-20"), // exactly 7 days ahead: still "next 7 days"
  lead("far", "2026-12-21"), // 8 days ahead
  lead("blank", null),
];
const groups = groupLeads(sample, T);
check("one record lands in each box", [groups.overdue, groups.today, groups.week, groups.later, groups.none].every((g) => g.length === 1));
check("7 days ahead is in 'next 7 days', 8 is 'later'", eq(groups.week[0].id, "soon") && eq(groups.later[0].id, "far"));
check("the overdue filter keeps only overdue", eq(filterByWhen(sample, "overdue", T).map((l) => l.id).join(), "late"));
check("the no-date filter keeps only records with no date", eq(filterByWhen(sample, "none", T).map((l) => l.id).join(), "blank"));
check("'any date' keeps everything", eq(filterByWhen(sample, "all", T).length, 5));
check("an unknown filter keeps everything rather than hiding people", eq(filterByWhen(sample, "bogus", T).length, 5));
check("order within a box is kept", eq(groupLeads([lead("b", "2026-12-01"), lead("a", "2026-12-02")], T).overdue.map((l) => l.id).join(), "b,a"));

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
const scope = [...srcFiles, "supabase/001_schema.sql", "supabase/002_followups.sql", "supabase/003_register.sql"].filter((f) => /flying\s*dress|\bhera\b/i.test(read(f)));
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
// --- Follow-up list: the migration's rules ---------------------------------
const fu = read("supabase/002_followups.sql");
const fuCode = fu.replace(/--[^\n]*/g, "");
const fuGrants = fuCode
  .split(";")
  .map((s) => s.trim())
  .filter((s) => /^grant\b/i.test(s));
for (const t of ["ee_leads", "ee_lead_followups"]) {
  check(`row-level security is on for ${t}`, fu.includes(`alter table public.${t} enable row level security`));
}
check("nothing in the follow-up migration is granted to anon", !fuGrants.some((g) => /\bto\b[^]*\banon\b/i.test(g)));
check("the follow-up history has no insert, update or delete policy", !/create policy \w+ on public\.ee_lead_followups\s+for (insert|update|delete|all)/i.test(fuCode));
const historyGrants = fuGrants.filter((g) => /on public\.ee_lead_followups/i.test(g));
check(
  "the follow-up history is read-only for everyone",
  historyGrants.length >= 1 && historyGrants.every((g) => g.split(/\bon\b/i)[0].replace(/^grant\s+/i, "").trim().toLowerCase() === "select"),
);
check("no delete is granted on follow-up records", !fuGrants.some((g) => /\b(delete|truncate|all)\b/i.test(g.split(/\bon\b/i)[0])));
const leadWrites = fuGrants.filter((g) => /on public\.ee_leads/i.test(g) && /^grant (insert|update)/i.test(g));
check("inserting and updating records is limited to named columns", leadWrites.length === 2 && leadWrites.every((g) => /^grant (insert|update)\s*\(/i.test(g)));
check(
  "status, links and last follow-up cannot be written directly",
  leadWrites.every((g) => !/\b(status|client_id|booking_id|last_followup_on|closed_reason)\b/i.test(g.split(/\bon\b/i)[0])),
);
check("the follow-up read policy excludes operations", !/ee_leads_select[^;]*operations/i.test(fuCode) && /ee_leads_select[^;]*\('admin', 'reservations'\)/i.test(fuCode));
const fnBlocks = fuCode.split(/create or replace function /i).slice(1);
const writers = fnBlocks.filter((b) => /security definer/i.test(b) && !/^public\.ee_lead_followup_after_insert\b/.test(b));
check("there are follow-up functions to inspect", writers.length >= 5, `${writers.length} found`);
check("every follow-up function checks the caller's role first", writers.every((b) => /if coalesce\(public\.ee_role\(\), ''\) not in \('admin', 'reservations'\) then\s+raise exception/.test(b)));
check("every follow-up function pins its search path", writers.every((b) => /set search_path = public, pg_temp/.test(b)));
const fnNames = [...fuCode.matchAll(/create or replace function (public\.\w+)\(/gi)].map((m) => m[1]);
check(
  "every follow-up function is closed to anonymous callers",
  fnNames.length >= 7 && fnNames.every((n) => new RegExp(`revoke all on function ${n.replace(".", "\\.")}\\(`, "i").test(fuCode)),
  fnNames.join(", "),
);
check("a closed record needs a reason", fu.includes("ee_leads_closed_needs_reason"));
check("a booked record needs its client and booking", fu.includes("ee_leads_booked_needs_links"));
check("only an open record carries a reminder date", fu.includes("ee_leads_only_open_has_next"));
check("one booking belongs to at most one follow-up record", fu.includes("ee_leads_one_per_booking"));


// --- Central Booking Register: pure rules ----------------------------------
check("this month: December runs to the 31st", eq(JSON.stringify(monthBounds("2026-12-14")), JSON.stringify({ from: "2026-12-01", to: "2026-12-31" })));
check("this month: January starts on the 1st", eq(monthBounds("2027-01-31").from, "2027-01-01"));
check("this month: February in a leap year has 29 days", eq(monthBounds("2028-02-10").to, "2028-02-29"));
check("this month: February in a normal year has 28 days", eq(monthBounds("2027-02-10").to, "2027-02-28"));
check("Today means one day", eq(JSON.stringify(rangeDates("today", "2026-12-14")), JSON.stringify({ from: "2026-12-14", to: "2026-12-14" })));
check("Next 7 days is today plus six", eq(rangeDates("next7", "2026-12-28").to, "2027-01-03"));
check("All dates has no limits", rangeDates("all", "2026-12-14").from === null && rangeDates("all", "2026-12-14").to === null);
check("the register opens on this month", eq(resolveWindow({}, "2026-12-14").from, "2026-12-01") && eq(resolveWindow({}, "2026-12-14").range, "month"));
check("an unknown quick choice falls back to this month", eq(resolveWindow({ range: "forever" }, "2026-12-14").range, "month"));
check("typed dates beat a quick choice", eq(resolveWindow({ from: "2026-12-03", to: "2026-12-05", range: "all" }, "2026-12-14").range, "custom"));
check("from and to the same date is a single day", eq(resolveWindow({ from: "2026-12-03", to: "2026-12-03" }, "2026-12-14").to, "2026-12-03"));
check("a from after the to is swapped, not empty", eq(resolveWindow({ from: "2026-12-09", to: "2026-12-03" }, "2026-12-14").from, "2026-12-03"));
check("a junk date is ignored", eq(resolveWindow({ from: "31/12/2026" }, "2026-12-14").range, "month"));
check("a lone from-date has no end", eq(resolveWindow({ from: "2026-12-03" }, "2026-12-14").to, null));
check("quick choices are recognised only when exact", isRegisterRange("month") && !isRegisterRange("Month") && !isRegisterRange(undefined));
check("a blank animal count is zero", eq(parseAnimalCount(""), 0) && eq(parseAnimalCount(undefined), 0) && eq(parseAnimalCount("  "), 0));
check("999 animals is allowed, 1000 is not", eq(parseAnimalCount("999"), 999) && eq(parseAnimalCount("1000"), null));
check("an animal count must be a whole, non-negative number", eq(parseAnimalCount("-1"), null) && eq(parseAnimalCount("2.5"), null) && eq(parseAnimalCount("two"), null) && eq(parseAnimalCount("1e2"), null));
check("an animal count keeps its value", eq(parseAnimalCount("12"), 12) && eq(parseAnimalCount("007"), 7));
const regSample = [
  { status: "confirmed", guests: 4, camels: 2, horses: 1, running_horses: 0, photo_status: "pending" },
  { status: "completed", guests: 2, camels: 0, horses: 3, running_horses: 2, photo_status: "delivered" },
  { status: "cancelled", guests: 9, camels: 9, horses: 9, running_horses: 9, photo_status: "pending" },
] as const;
const tot = registerTotals(regSample);
check("totals count only live bookings", eq(tot.bookings, 2) && eq(tot.guests, 6));
check("totals add up the animals", eq(tot.camels, 2) && eq(tot.horses, 4) && eq(tot.running_horses, 2));
check("a cancelled booking is counted apart and never in the totals", eq(tot.cancelled, 1) && eq(tot.photosPending, 1));
const fmt = (d: string) => `<${d}>`;
check("a one-day booking shows one date", eq(dateSpan("2026-12-03", "2026-12-03", fmt), "<2026-12-03>"));
check("a several-day booking shows its span", eq(dateSpan("2026-12-03", "2026-12-05", fmt), "<2026-12-03> → <2026-12-05>"));
check("a booking with no days says so", eq(dateSpan(null, null, fmt), "No date"));

// --- Central Booking Register: the migration's rules -----------------------
const rg = read("supabase/003_register.sql");
const rgCode = rg.replace(/--[^\n]*/g, "");
check("the register is a view, not a second table", /create (or replace )?view public\.ee_register/i.test(rgCode) && !/create table/i.test(rgCode));
check("the register view follows the reader's own permissions", /security_invoker\s*=\s*true/i.test(rgCode));
check("the register is closed to anonymous callers", /revoke all on public\.ee_register from public, anon, authenticated/i.test(rgCode));
check("the register is read-only for signed-in staff", /grant select on public\.ee_register to authenticated/i.test(rgCode) && !/grant (insert|update|delete|all)[^;]*ee_register/i.test(rgCode));
check("the register shows no money", !/total_cents|deposit_cents|balance_cents/.test(rgCode.slice(rgCode.search(/create (or replace )?view public\.ee_register/i))));
check("photo status can only be pending or delivered", rg.includes("ee_bookings_photo_status_check") && /photo_status in \('pending', ?'delivered'\)/.test(rgCode));
check("animal counts are limited to 0 to 999", rg.includes("ee_bookings_animals_check") && (rgCode.match(/between 0 and 999/g) ?? []).length >= 3);
check("operations cannot change the booking source", /new\.source[^;]*old\.source|old\.source[^;]*new\.source/.test(rgCode) || /is distinct from[^;]*source/i.test(rgCode));
check("the register view stays out of the new-column grants to anon", !/grant[^;]*\banon\b/i.test(rgCode));

const sqlRoles = /role in \(([^)]*)\)\)/.exec(sql)?.[1].replace(/['\s]/g, "").split(",").join(",");
check("roles in the database match roles in the app", eq(sqlRoles, ROLES.join(",")), `${sqlRoles} vs ${ROLES.join(",")}`);

console.log(`\n${total - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
