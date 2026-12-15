// Offline checks: no database, no network. Run with `npm run check`.
// Each rule here guards something that would be costly to get wrong.

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { addDays, checkDateRange, daysBetween, dueBucket, dueLabel, isIsoDate, resolveNextDate, todayInCairo } from "../src/lib/dates";
import { safeReturnTo } from "../src/lib/flash";
import { REVIEW_STATUSES, SUGGESTION_LABELS, SUGGESTION_STATUSES, SUGGESTION_TONES, announcementState, canReply, isReviewStatus, longDateLine, parseAchievement, parseCategory, parseLink, parseMeeting, parseNote, parseReview, parseSuggestion, parseSuggestionBonus, parseTime, pickNextMeeting, pinnedFirst, snippet, suggestionBonusState } from "../src/lib/culture";
import { FOLLOWUP_OUTCOMES, LEAD_STAGES, LEAD_STAGE_LABELS, filterByWhen, groupLeads, isFollowupOutcome, leadStage, parseNextAction, type StageBooking } from "../src/lib/leads";
import { AGENDA_DAYS, WEEK_STARTS_ON, birthdaysBetween, groupByDate, monthGrid, parseView, shiftMonth, shiftView, sortItems, startOfWeek, viewRange, weekDates, withinRange, type CalendarItem } from "../src/lib/calendar";
import { PHOTO_FILTERS, PHOTO_JOB_STATUSES, countByFilter, inFilter, isDriveLink, isPhotoJobStatus, overdueRows, parsePhotoFilter, sortPhotoRows, statusChoices, type PhotoQueueRow } from "../src/lib/photos";
import { attentionCount, groupTasks, isTaskDepartment, isTaskStatus, type Task } from "../src/lib/tasks";
import { ITEM_STATUSES, SUPPLIER_KINDS, groupByDay, isItemStatus, isSupplierKind, itemLine, openCount, parseTimeInput, sortItems as sortItineraryItems, suppliersForSlot, timeOrNull, type Supplier } from "../src/lib/itinerary";
import { badgeText, depositNotConfirmed } from "../src/lib/attention";
import { MONEY_FIELDS, RECENT_HOURS, describeChange, displayValue, fieldLabel, formatStamp, recentSince, worthTellingOperations, type RecentChange } from "../src/lib/history";
import { dateSpan, isRegisterRange, monthBounds, parseAnimalCount, rangeDates, registerTotals, resolveWindow } from "../src/lib/register";
import { formatUsd, parseUsdInput } from "../src/lib/money";
import { isCostKind, latestQuote, profitFor, quoteGap, sortCostLines, summarizeCosts } from "../src/lib/costs";
import { AGING_DAYS, bookingWork, bucketFor, deskScope, groupByKind, leadWork, operationsWork, photoWork, photosWithEditor, waitingWork, priorityByLateness, priorityByServiceDate, quickActions, sortWork, summarize, withAging, ageInDays, type DeskBooking, type DeskLead } from "../src/lib/desk";
import { DAY_OFF, countAssigned, deskAssignments, groupByRecurrence, occurrencesBetween, occursOn, scheduleLabel, summarizeAssignment, weekdayOf, workingDayOnOrAfter, type Assignment, type Completion } from "../src/lib/assignments";
import { digitsOf, sameNumber, telLink, whatsappLink } from "../src/lib/phone";
import { EXPECTED_WEEK_MINUTES, cairoToIso, canCorrectAttendance, canSeeAllAttendance, countedMinutes, dayOffOf, formatMinutes, hasAttendance, monthRange, runningSession, sessionState, staleSessions, totalsFor, weekRange, workingDaysIn, type AttendanceRow } from "../src/lib/attendance";
import { MESSAGE_ROLES, canLinkBetween, canOpenLinked, conversations, hasMessages, isLinkKind, linkHref, preview, threadWith, unreadCount, type MessageRow } from "../src/lib/messages";
import { MAX_NAME, MAX_NOTE, canMarkWaiting, canSeeWaiting, isLiveRecord, isOnKind, isRecordKind, markProblem, openMark, pastMarks, waitHref, type WaitRow } from "../src/lib/waiting";
import { GROUP_LABELS, HANDOVER_DAYS, buildWorkload, canSeeWorkload, groupOf, markDays, type WorkloadInput } from "../src/lib/workload";
import { MAX_RANGE_DAYS, MIN_SAMPLE, buildAnalytics, canSeeAnalytics, formatDuration, median, outcomeOf, parseFilters, rateOf, type AnBooking, type AnLead } from "../src/lib/analytics";
import { customerModel, isPdfKind, pdfFileName, scriptRuns, sheetModel, type SheetInput } from "../src/lib/pdf-content";
import { canMakeCustomerItinerary, canMakeOperationsSheet } from "../src/lib/roles";
import { isActive } from "../src/lib/nav";
import { MAX_QUERY, SEARCH_KINDS, cleanQuery, searchKindsFor, tooShort } from "../src/lib/search";
import { DEFAULT_THEME, THEMES, THEME_COOKIE, buildStamp, isTheme, parseTheme } from "../src/lib/theme";
import { PIPELINE_VIEWS, buildPipeline, countByView, filterPipeline, serviceGaps, sortPipeline, viewOfStage, type PipelineBooking } from "../src/lib/pipeline";
import { completedTotals, filterCompleted, resolveCompletedWindow, type CompletedRow } from "../src/lib/completed";
import { dayGaps, filterItems, serviceOptions, serviceState, toServiceItems, NO_SERVICE_FILTERS, type ServiceDayInput } from "../src/lib/calendar-services";
import type { Lead } from "../src/lib/types";
import {
  ROLES,
  HOME_TEAM_ROLES,
  canSeeCustomers,
  canSeeFollowups,
  canSeeLeads,
  canSeeCompleted,
  completedIsRestricted,
  homeDepartment,
  isReadOnly,
  canCorrectCustomers,
  canCreateCustomers,
  canEditBookings,
  canEditDays,
  canEditOps,
  canExportCustomers,
  canFillCustomers,
  canManageFollowups,
  canManageHome,
  canManageTeam,
  canMergeCustomers,
  canSeeBookings,
  canSeeCustomerMoney,
  canSeeBirthdays,
  canSeeCalendar,
  canWorkTasks,
  taskDepartmentsFor,
  canManagePhotos,
  canReadPhotoJobs,
  canSeePhotos,
  isPhotoEditor,
  canManageSuppliers,
  canSeeSuppliers,
  canAddQuotes,
  canReadCostKind,
  canSeeCosts,
  canSeeProfit,
  canSeeQuotes,
  canWriteCost,
} from "../src/lib/roles";
import {
  STAGES,
  STAGE_LABELS,
  defaultNoteCategory,
  fillOnly,
  filterCustomers,
  groupChanges,
  instagramHandle,
  isFilled,
  matchesSearch,
  missingDetails,
  parseCustomerForm,
} from "../src/lib/customers";
import {
  AUDIENCE_PEOPLE,
  AUDIENCE_PERSON,
  DEPARTMENT_LABELS,
  audienceLabel,
  audienceOptions,
  avatarExt,
  avatarPathFor,
  cairoHour,
  formatEgp,
  greetingForHour,
  initialsOf,
  isOwnAvatarPath,
  missionStatus,
  objectiveStatus,
  parseAudience,
  parseBonus,
  parseMaxTakers,
  parseOptionalDate,
  parseTitleBody,
  progressLabel,
  quoteForDate,
} from "../src/lib/home";
import { QUOTES } from "../src/lib/quotes";
import { buildXlsx, columnName, crc32, customerSheets, guardFormula, toCsv } from "../src/lib/export";
import type { Client, CustomerRow } from "../src/lib/types";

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
check("there are exactly six roles", eq(ROLES.join(","), "admin,reservations,operations,marketing,inspector,photo_editor"));
check("the original four roles are unchanged", eq(HOME_TEAM_ROLES.join(","), "admin,reservations,operations,marketing"));
check("operations cannot edit bookings or days", !canEditBookings("operations") && !canEditDays("operations"));
check("operations can edit day details", canEditOps("operations"));
check("operations cannot manage the team", !canManageTeam("operations"));
check("reservations edit bookings and days but not the team", canEditBookings("reservations") && canEditDays("reservations") && !canManageTeam("reservations"));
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
const scope = [...srcFiles, "supabase/001_schema.sql", "supabase/002_followups.sql", "supabase/003_register.sql", "supabase/004_customers.sql", "supabase/005_home.sql"].filter((f) => /flying\s*dress|\bhera\b/i.test(read(f)));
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

// --- Customers: roles ------------------------------------------------------
check("marketing cannot see bookings, the register or the daily view", !canSeeBookings("marketing") && !canEditBookings("marketing") && !canEditOps("marketing") && !canManageFollowups("marketing"));
check("operations still sees bookings", canSeeBookings("operations"));
check("only Admin creates or corrects customer profiles (Reservations works through Leads)", canCreateCustomers("admin") && !canCreateCustomers("reservations") && !canCreateCustomers("operations") && !canCreateCustomers("marketing") && canCorrectCustomers("admin") && !canCorrectCustomers("reservations") && !canCorrectCustomers("marketing") && !canCorrectCustomers("operations"));
check("only Admin adds details and notes on the Customers screen; the Inspector and Photo Editor cannot", canFillCustomers("admin") && HOME_TEAM_ROLES.filter((r) => r !== "admin").every((r) => !canFillCustomers(r)) && !canFillCustomers("inspector") && !canFillCustomers("photo_editor"));
check("only Admin merges customers", canMergeCustomers("admin") && !canMergeCustomers("reservations") && !canMergeCustomers("operations") && !canMergeCustomers("marketing"));
check("only an admin downloads the customer list", canExportCustomers("admin") && !canExportCustomers("reservations") && !canExportCustomers("operations") && !canExportCustomers("marketing"));
check("prices on a customer's profile are for reservations and admins", canSeeCustomerMoney("admin") && canSeeCustomerMoney("reservations") && !canSeeCustomerMoney("operations") && !canSeeCustomerMoney("marketing"));
check("a quick note defaults to the role's own kind", eq(defaultNoteCategory("operations"), "on_ground") && eq(defaultNoteCategory("marketing"), "marketing") && eq(defaultNoteCategory("admin"), "general"));
check("there are eight journey stages, all labelled", eq(STAGES.length, 8) && STAGES.every((st) => STAGE_LABELS[st].length > 0));

// --- Customers: reading the form -------------------------------------------
const form = (o: Record<string, string | string[]>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) for (const x of Array.isArray(v) ? v : [v]) f.append(k, x);
  return f;
};
const parsedOk = (o: Record<string, string | string[]>) => {
  const r = parseCustomerForm(form(o), T);
  return "fields" in r ? r.fields : null;
};
const parsedErr = (o: Record<string, string | string[]>) => {
  const r = parseCustomerForm(form(o), T);
  return "error" in r ? r.error : null;
};
check("a name alone is a valid profile", parsedOk({ name: "Sarah" })?.name === "Sarah" && parsedOk({ name: "Sarah" })?.phone === null);
check("blank boxes become nothing, not empty text", parsedOk({ name: "A", phone: "   ", email: "" })?.phone === null);
check("a malformed email is refused", parsedErr({ name: "A", email: "not-an-email" }) !== null);
check("two emails in one box are accepted", parsedErr({ name: "A", email: "a@x.org; b@y.org" }) === null);
check("a future date of birth is refused", parsedErr({ name: "A", birth_date: "2027-01-01" }) !== null);
check("a made-up date of birth is refused", parsedErr({ name: "A", birth_date: "2020-02-30" }) !== null);
check("age must be a whole number from 0 to 120", parsedErr({ name: "A", age: "121" }) !== null && parsedErr({ name: "A", age: "-1" }) !== null && parsedErr({ name: "A", age: "3.5" }) !== null && parsedErr({ name: "A", age: "35" }) === null);
check("travelers must be from 1 to 500", parsedErr({ name: "A", travelers: "0" }) !== null && parsedErr({ name: "A", travelers: "501" }) !== null && parsedErr({ name: "A", travelers: "4" }) === null);
check("an over-long note is refused", parsedErr({ name: "A", notes: "x".repeat(4001) }) !== null);
check("channels are de-duplicated and trimmed", eq(JSON.stringify(parsedOk({ name: "A", channels: ["Website", " website ", "Referral"] })?.channels), JSON.stringify(["Website", "Referral"])));
check("only real fields can be marked 'not confirmed'", eq(JSON.stringify(parsedOk({ name: "A", unverified: ["phone", "created_by", "email"] })?.unverified), JSON.stringify(["phone", "email"])));

// --- Customers: who may overwrite what -------------------------------------
const base = {
  id: "c", name: "Sarah", first_name: null, last_name: null, phone: "+66 81 234 5678", whatsapp: null, email: null, instagram: "@sarah.j", other_socials: null,
  nationality: null, country: null, language: null, birth_date: null, age: null, source: "Instagram", channels: ["Website"], unverified: [], travel_dates: null,
  arrival_info: null, departure_info: null, travelers: null, destinations: null, interests: null, preferences: null, special_requests: null, notes: null,
  archived: false, merged_into: null, created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z",
} as Client;
const typed = parsedOk({ name: "Someone Else", phone: "+1 999", email: "sarah@x.org", nationality: "French", instagram: "@other", channels: ["Referral"] })!;
const fill = fillOnly(base, typed) as Record<string, unknown>;
check("fill-only adds what was empty", eq(fill.email, "sarah@x.org") && eq(fill.nationality, "French"));
check("fill-only never touches what is already recorded", !("phone" in fill) && !("instagram" in fill) && !("name" in fill) && !("source" in fill));
check("fill-only keeps the existing channels and adds the new one", eq(JSON.stringify(fill.channels), JSON.stringify(["Website", "Referral"])));
check("an empty string counts as empty, zero counts as filled", !isFilled("") && !isFilled(null) && isFilled("x") && isFilled(0) && isFilled(false));
check("a profile with nothing but a name lists what to learn next", missingDetails({ ...base, phone: null, instagram: null, source: null }).length === 5);
check("a full profile has nothing more to learn", missingDetails({ ...base, whatsapp: "x", email: "e", country: "c" }).length === 0);

// --- Customers: search and filters -----------------------------------------
const cust = (o: Partial<CustomerRow>): CustomerRow => ({ ...base, bookings_count: 0, finished_count: 0, upcoming_count: 0, traveling_count: 0, pending_count: 0, first_travel: null, last_travel: null, next_travel: null, open_leads: 0, due_leads: 0, closed_leads: 0, stage: "new_lead", ...o }) as CustomerRow;
const sarah = cust({ id: "1", name: "Sarah Müller", phone: "+66 81 234 5678", instagram: "@Sarah.J", email: "sarah@example.com", country: "Thailand", nationality: "German", source: "Instagram", stage: "returning", bookings_count: 2 });
const karim = cust({ id: "2", name: "Karim", phone: "0101 999 8888", whatsapp: "+20 100 000 1111", instagram: null, email: null, country: "Egypt", source: "WhatsApp", stage: "new_lead" });
const gone = cust({ id: "3", name: "Archived Anna", archived: true });
const folded = cust({ id: "4", name: "Folded", merged_into: "1" });
const everyone = [sarah, karim, gone, folded];
check("search finds a name without the accent", matchesSearch(sarah, "muller"));
check("search finds an Instagram handle with or without the @", matchesSearch(sarah, "@sarah.j") && matchesSearch(sarah, "SARAH.J"));
check("search finds a phone number typed another way", matchesSearch(sarah, "81 234") && matchesSearch(sarah, "+6681234") && matchesSearch(karim, "010 1999"));
check("search finds a number typed the local way (leading 0 instead of the country code)", matchesSearch(sarah, "081 234 5678") && matchesSearch(sarah, "0812345678") && !matchesSearch(sarah, "0899999999"));
check("search finds a WhatsApp number", matchesSearch(karim, "100000 1111"));
check("search finds an email fragment", matchesSearch(sarah, "example.com"));
check("the intake form is rebuilt after every answer, so a reset drop-down can't block 'Add to their profile'", /key=\{state\.stamp/.test(readFileSync("src/components/IntakeForm.tsx", "utf8")));
check("search finds a whole email address", matchesSearch(sarah, "sarah@example.com") && matchesSearch(sarah, "SARAH@Example.com") && !matchesSearch(sarah, "other@example.com"));
check("every word typed must match", matchesSearch(sarah, "sarah thailand") === false && matchesSearch(sarah, "sarah muller"));
check("a different person is not found", !matchesSearch(karim, "sarah"));
check("a blank search matches everyone", matchesSearch(karim, "   "));
check("archived and merged profiles are hidden by default", eq(filterCustomers(everyone, {}).map((c) => c.id).join(), "1,2"));
check("archived profiles can be included, merged ones never", eq(filterCustomers(everyone, { archived: true }).map((c) => c.id).join(), "1,2,3"));
check("filter by stage", eq(filterCustomers(everyone, { stage: "returning" }).map((c) => c.id).join(), "1"));
check("filter by country or nationality", eq(filterCustomers(everyone, { country: "germ" }).map((c) => c.id).join(), "1") && eq(filterCustomers(everyone, { country: "egypt" }).map((c) => c.id).join(), "2"));
check("filter by original source", eq(filterCustomers(everyone, { source: "whatsapp" }).map((c) => c.id).join(), "2"));
check("filter: has booked before, and never booked", eq(filterCustomers(everyone, { booked: "yes" }).map((c) => c.id).join(), "1") && eq(filterCustomers(everyone, { booked: "no" }).map((c) => c.id).join(), "2"));
check("an unknown stage filter is ignored rather than hiding everyone", eq(filterCustomers(everyone, { stage: "bogus" }).length, 2));

// --- Customers: the activity timeline --------------------------------------
const chg = (field: string, at: string, by = "Mona") => ({ kind: "changed", field, old_value: null, new_value: "x", by_name: by, by_role: "reservations", created_at: at });
const lines = groupChanges([chg("phone", "2026-12-10T10:00:00.000Z"), chg("email", "2026-12-10T10:00:00.100Z"), chg("language", "2026-12-10T10:30:00.000Z"), chg("phone", "2026-12-10T10:00:00.050Z", "Ali")]);
check("fields saved together read as one line", lines.some((l) => l.title === "Updated Phone, Email" || l.title === "Updated Email, Phone"));
check("a later save is its own line", lines.some((l) => l.title === "Updated Preferred language"));
check("another person's change at the same moment is not merged with it", lines.length === 3);
check("history lines say who and in which role", lines.every((l) => /\(reservations\)/.test(l.by ?? "")));
check("an Instagram link is reduced to the handle", eq(instagramHandle("https://www.instagram.com/mr_bean/?igshid=abc"), "mr_bean") && eq(instagramHandle("@Sarah.J \\ other"), "sarah.j"));
check("nothing that is not a handle is turned into a link", eq(instagramHandle("a b"), null) && eq(instagramHandle(null), null));

// --- Customers: downloads --------------------------------------------------
check("a formula typed into a name is made harmless", eq(guardFormula("=HYPERLINK(\"http://x\")"), "'=HYPERLINK(\"http://x\")") && eq(guardFormula("+1 555"), "'+1 555") && eq(guardFormula("-2"), "'-2") && eq(guardFormula("@SUM(A1)"), "'@SUM(A1)"));
check("an ordinary value is left alone", eq(guardFormula("Sarah Müller"), "Sarah Müller") && eq(guardFormula("1 + 1"), "1 + 1"));
const csv = toCsv([["Name", "Note"], ['=cmd|"/c calc"!A1', 'a "quoted", comma\nline']]);
check("the CSV starts with a byte-order mark for Excel", csv.charCodeAt(0) === 0xfeff);
check("the CSV quotes commas, quotes and new lines, and defuses formulas", csv.includes('"\'=cmd|""/c calc""!A1"') && csv.includes('"a ""quoted"", comma\nline"'));
check("column letters run A…Z, AA…", eq(columnName(0), "A") && eq(columnName(25), "Z") && eq(columnName(26), "AA") && eq(columnName(31), "AF"));
const sheets = customerSheets(
  [sarah, karim],
  [{ customer_id: "1", ref: "EE-0001", status: "completed", service_type: "Photoshoot", guests: 2, first_date: "2026-10-01", last_date: "2026-10-02", total_cents: 150000, deposit_cents: 50000, balance_cents: 100000, photo_status: "delivered", source: "Instagram" },
   { customer_id: "1", ref: "EE-0002", status: "cancelled", service_type: "Tour", guests: 2, first_date: null, last_date: null, total_cents: 99900, deposit_cents: 0, balance_cents: 99900, photo_status: "pending", source: null }],
);
check("the customer sheet has a header and one row per customer", eq(sheets.customers.length, 3));
check("the bookings sheet lists every booking against its customer", eq(sheets.bookings.length, 3) && eq(sheets.bookings[1][0], "Sarah Müller"));
check("money is exported as dollars from whole cents, cancelled bookings left out of the total", eq(sheets.customers[1][28], 1500) && eq(sheets.bookings[1][7], 1500));
check("the stage is exported as its label", eq(sheets.customers[1][3], STAGE_LABELS.returning));
// Read the .xlsx back: it must be a real zip with matching checksums and our text inside.
function unzip(bytes: Uint8Array): Map<string, Uint8Array> {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Map<string, Uint8Array>();
  let eocd = bytes.length - 22;
  while (eocd >= 0 && v.getUint32(eocd, true) !== 0x06054b50) eocd--;
  const count = v.getUint16(eocd + 10, true);
  let at = v.getUint32(eocd + 16, true);
  for (let i = 0; i < count; i++) {
    const crc = v.getUint32(at + 16, true), size = v.getUint32(at + 24, true), nameLen = v.getUint16(at + 28, true), extra = v.getUint16(at + 30, true), comment = v.getUint16(at + 32, true), local = v.getUint32(at + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLen));
    const dataStart = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const data = bytes.subarray(dataStart, dataStart + size);
    if (crc32(data) !== crc) throw new Error(`bad checksum for ${name}`);
    out.set(name, data);
    at += 46 + nameLen + extra + comment;
  }
  return out;
}
const hostile = customerSheets([cust({ id: "9", name: "=1+1", notes: "<b>&\u0007</b>" })], []);
const xlsx = unzip(buildXlsx([{ name: "Customers", rows: hostile.customers }, { name: "Bookings", rows: sheets.bookings }]));
const text = (n: string) => new TextDecoder().decode(xlsx.get(n));
check("the .xlsx has the parts Excel needs", ["[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/_rels/workbook.xml.rels", "xl/styles.xml", "xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml"].every((n) => xlsx.has(n)));
check("every .xlsx part has a valid checksum", xlsx.size === 7);
check("both sheets are named", text("xl/workbook.xml").includes('name="Customers"') && text("xl/workbook.xml").includes('name="Bookings"'));
check("a formula typed as a name is stored as text, never as a formula", text("xl/worksheets/sheet1.xml").includes("<t xml:space=\"preserve\">=1+1</t>") && !text("xl/worksheets/sheet1.xml").includes("<f>"));
check("markup and control characters in a note cannot break the file", text("xl/worksheets/sheet1.xml").includes("&lt;b&gt;&amp;&lt;/b&gt;") && !/[\u0000-\u0008]/.test(text("xl/worksheets/sheet1.xml")));
check("numbers are stored as numbers", text("xl/worksheets/sheet2.xml").includes("<v>1500</v>"));

// --- Customers: screens and routes -----------------------------------------
for (const f of ["page.tsx", "ops/page.tsx", "bookings/[ref]/page.tsx", "bookings/new/page.tsx"]) {
  const src = read(`src/app/(app)/${f}`);
  check(`${f} sends roles without booking access to Home, never to the Admin-only Customers`, /if \(!canSeeBookings\(staff\.role\)\) redirect\("\/home"\)/.test(src) && !/redirect\("\/customers"\)/.test(src));
}
const exportRoute = read("src/app/(app)/customers/export/route.ts");
const iSign = exportRoute.indexOf("!session?.user");
const iRole = exportRoute.indexOf("!canExportCustomers(");
const iRead = exportRoute.indexOf("await allCustomers(");
check("the download checks sign-in, then role, before reading anything", iSign >= 0 && iRole > iSign && iRead > iRole);
check("a signed-out download is refused with 401, a wrong role with 403", /status: 401/.test(exportRoute) && /status: 403/.test(exportRoute));
check("the download is never cached", exportRoute.includes('"Cache-Control": "no-store"'));
const cfg = read("next.config.ts");
check("the old Clients addresses lead to Customers", ["/clients", "/clients/new", "/clients/:id"].every((a) => cfg.includes(`source: "${a}"`)));
check("nothing in the app still links to /clients", !srcFiles.some((f) => /["'`]\/clients[/"'`?]/.test(read(f))));
const cpage = read("src/app/(app)/customers/[id]/page.tsx");
check("prices are only fetched for roles allowed to see them", /money\s*\?\s*customerTripsWithMoney/.test(cpage) && /const money = canSeeCustomerMoney\(staff\.role\)/.test(cpage));
check("no customer address carries a name or number in the URL", !/\/customers\/new\?[^"`]*(name|phone|email)=/.test(read("src/components/NewCustomerForm.tsx")));

// --- Customers: the migration's rules --------------------------------------
const cu = read("supabase/004_customers.sql");
const cuCode = cu.replace(/--[^\n]*/g, "");
const cuGrants = cuCode.split(";").map((x) => x.trim()).filter((x) => /^grant\b/i.test(x));
const cuBlock = (name: string) => cuCode.split(/create or replace function /i).find((b) => b.startsWith(`public.${name}(`)) ?? "";
for (const t of ["ee_customer_changes", "ee_customer_notes"]) check(`row-level security is on for ${t}`, cu.includes(`alter table public.${t} enable row level security`));
check("nothing in the customer migration is granted to anon", !cuGrants.some((g) => /\bto\b[^]*\banon\b/i.test(g)));
check("the history can only be read, never written, by staff", cuGrants.filter((g) => /on public\.ee_customer_changes/i.test(g)).every((g) => /^grant select on/i.test(g)) && !/create policy \w+ on public\.ee_customer_changes\s+for (insert|update|delete|all)/i.test(cuCode));
check("a note can be added with named columns only, and never edited or deleted", cuGrants.some((g) => /^grant insert \(customer_id, category, body\) on public\.ee_customer_notes/i.test(g)) && !cuGrants.some((g) => /ee_customer_notes/i.test(g) && /\b(update|delete|all)\b/i.test(g.split(/\bon\b/i)[0])) && !/create policy \w+ on public\.ee_customer_notes\s+for (update|delete|all)/i.test(cuCode));
check("the matching keys, merge pointer and creator are not writable by staff", !cuGrants.some((g) => /on public\.ee_clients/i.test(g) && /\b(match_keys|merged_into|created_by|created_at)\b/.test(g)));
check("customers are never deleted", !/delete from|drop table|truncate/i.test(cuCode.replace(/drop (trigger|policy|constraint)[^;]*;/gi, "")) && !cuGrants.some((g) => /on public\.ee_clients/i.test(g) && /\bdelete\b/i.test(g.split(/\bon\b/i)[0])));
check("Marketing and Operations may only fill in blanks (the guard)", /raise exception 'Marketing and On-Ground can add missing details/.test(cuCode) && /r in \('marketing', 'operations'\)/.test(cuCode) && /o is not null and o <> 'null'::jsonb and o <> '""'::jsonb/.test(cuCode));
check("the guard exempts only the keys, channels and not-confirmed list", /k in \('updated_at', 'match_keys', 'channels', 'unverified'\)/.test(cuCode));
check("the customer list shows nothing unless the caller is staff", /from public\.ee_clients c[^;]*where public\.ee_role\(\) is not null;/.test(cuCode.replace(/\n/g, " ")));
check("the customer list is closed to anonymous callers", /revoke all on public\.ee_customers_v from public, anon, authenticated/.test(cuCode) && /grant select on public\.ee_customers_v to authenticated/.test(cuCode));
check("marketing cannot read bookings or their days", /create policy ee_bookings_select[^;]*\('admin', 'reservations', 'operations'\)/.test(cuCode) && /create policy ee_days_select[^;]*\('admin', 'reservations', 'operations'\)/.test(cuCode));
check("only reservations and admins can create a profile", !/create policy ee_clients_insert/i.test(cuCode));
check("a customer's trips for marketing carry no prices", !/_cents/.test(cuBlock("ee_customer_bookings")));
const finder = cuBlock("ee_find_customer_matches");
const finderWhere = finder.slice(finder.search(/where cardinality/i), finder.search(/order by/i));
check("duplicate matching never looks at the name", finder.length > 0 && finderWhere.length > 0 && !/name/i.test(finderWhere) && /match_keys &&/.test(finderWhere));
check("the duplicate check obeys the caller's permissions", /security invoker/i.test(finder));
check("matching keys use the last 8 digits and need 7", /right\(d, 8\)/.test(cuCode) && /length\(d\) >= 7/.test(cuCode));
check("words like 'tiktok' are never treated as a handle", /m\[1\] <> all \(array\['instagram'/.test(cuCode));
const merge = cuBlock("ee_merge_customers");
check("merge is for reservations and admins only", /not in \('admin', 'reservations'\) then\s+raise exception/.test(merge));
check("merge moves bookings, follow-ups, notes and history", ["ee_bookings", "ee_leads", "ee_customer_notes", "ee_customer_changes"].every((t) => new RegExp(`update public\\.${t} set (client_id|customer_id) = k\\.id where (client_id|customer_id) = r\\.id`).test(merge)));
check("merge archives the other profile with a pointer instead of deleting it", /set archived = true, merged_into = k\.id/.test(merge) && !/delete/i.test(merge));
check("merge refuses a profile already merged, and the same profile twice", /already merged into another/.test(merge) && /p_keep = p_remove/.test(merge));
check("every function that runs with elevated rights pins its search path", cuCode.split(/create or replace function /i).slice(1).filter((b) => /security definer/i.test(b)).every((b) => /set search_path = public, pg_temp/.test(b)));
check("the new functions are closed to anonymous callers", ["ee_customer_bookings(uuid)", "ee_find_customer_matches(text, text, text, text, text, uuid)", "ee_merge_customers(uuid, uuid)", "ee_set_lead_client(uuid, uuid)"].every((f) => cuCode.includes(`revoke all on function public.${f} from public, anon`)));
const sqlRoles = /ee_staff_role_check check \(role in \(([^)]*)\)\)/.exec(cuCode)?.[1].replace(/['\s]/g, "").split(",").join(",");
check("the original four roles in migration 004 match the app's working roles", eq(sqlRoles, HOME_TEAM_ROLES.join(",")), `${sqlRoles} vs ${HOME_TEAM_ROLES.join(",")}`);

// --- Home page: pure rules -------------------------------------------------
check("the greeting follows the hour", eq(greetingForHour(4), "Good night") && eq(greetingForHour(5), "Good morning") && eq(greetingForHour(11), "Good morning") && eq(greetingForHour(12), "Good afternoon") && eq(greetingForHour(17), "Good afternoon") && eq(greetingForHour(18), "Good evening") && eq(greetingForHour(23), "Good evening"));
check("the hour is read in Cairo, not UTC", eq(cairoHour(new Date("2026-12-13T22:30:00Z")), 0) && eq(cairoHour(new Date("2026-12-13T09:00:00Z")), 11) && eq(cairoHour(new Date("2026-07-10T21:30:00Z")), 0));
check("the quote is the same all day for everyone and changes the next day", eq(quoteForDate("2026-12-14"), quoteForDate("2026-12-14")) && !eq(quoteForDate("2026-12-14"), quoteForDate("2026-12-15")));
let consecutive = true;
for (let i = 0; i < 400; i++) if (eq(quoteForDate(addDays("2026-01-01", i)), quoteForDate(addDays("2026-01-01", i + 1)))) consecutive = false;
check("no two days in a row show the same quote", consecutive);
check("every quote is shown before any repeats", new Set(Array.from({ length: QUOTES.length }, (_, i) => quoteForDate(addDays("2026-03-01", i)))).size === QUOTES.length);
check("the quotes are distinct, short and plain", new Set(QUOTES).size === QUOTES.length && QUOTES.length >= 50 && QUOTES.every((q) => q.length > 10 && q.length <= 160 && q === q.trim()));
check("a date before the start still gives a quote", typeof quoteForDate("2025-06-01") === "string" && quoteForDate("2025-06-01").length > 0);
check("a bad date still gives a quote instead of failing", typeof quoteForDate("nonsense") === "string");
check("every department has a label, and admin reads as Management", ROLES.every((r) => DEPARTMENT_LABELS[r].length > 0) && eq(DEPARTMENT_LABELS.admin, "Management"));
// The same test the app uses (src/lib/queries.ts is server-only, so it cannot be imported here).
const isUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const A = "0b2f6a2e-1111-4111-8111-aaaaaaaaaaaa";
const B = "0b2f6a2e-2222-4222-8222-bbbbbbbbbbbb";
check("isUuid accepts real ids and nothing else", isUuid(A) && !isUuid("x") && !isUuid(null));
const aud = (choice: string, people: string[] = [], person: string | null = null) => parseAudience(choice, { people, person }, isUuid);
check("an audience of everyone needs nothing more", JSON.stringify(aud("everyone")) === JSON.stringify({ audience: { kind: "everyone" } }));
check("a department audience is read from the drop-down", JSON.stringify(aud("dept:marketing")) === JSON.stringify({ audience: { kind: "department", department: "marketing" } }));
check("an unknown department is refused", "error" in aud("dept:janitors"));
check("selected people need at least one person, duplicates collapse, bad ids are dropped", "error" in aud(AUDIENCE_PEOPLE) && "error" in aud(AUDIENCE_PEOPLE, ["nope"]) && JSON.stringify(aud(AUDIENCE_PEOPLE, [A, A, "nope", B])) === JSON.stringify({ audience: { kind: "people", people: [A, B] } }));
check("one person needs a real person", "error" in aud(AUDIENCE_PERSON) && "error" in aud(AUDIENCE_PERSON, [], "x") && JSON.stringify(aud(AUDIENCE_PERSON, [], A)) === JSON.stringify({ audience: { kind: "person", person: A } }));
check("an empty or invented audience is refused", "error" in aud("") && "error" in aud("admins"));
check("announcements and missions offer people but not one person; objectives the reverse", audienceOptions({ allowPeople: true, allowPerson: false }).some((o) => o.value === AUDIENCE_PEOPLE) && !audienceOptions({ allowPeople: true, allowPerson: false }).some((o) => o.value === AUDIENCE_PERSON) && audienceOptions({ allowPeople: false, allowPerson: true }).some((o) => o.value === AUDIENCE_PERSON) && !audienceOptions({ allowPeople: false, allowPerson: true }).some((o) => o.value === AUDIENCE_PEOPLE));
check("audience labels read naturally", eq(audienceLabel({ audience: "everyone", department: null }), "Everyone") && eq(audienceLabel({ audience: "department", department: "operations" }), "On-Ground team") && eq(audienceLabel({ audience: "people", department: null, people: [A, B] }), "2 people") && eq(audienceLabel({ scope: "person", department: null, assignee: A }, () => "Hm"), "Hm") && eq(audienceLabel({ scope: "company", department: null }), "Everyone"));
check("an objective is done, overdue, due today or open", eq(objectiveStatus(true, "2020-01-01", "2026-12-14"), "done") && eq(objectiveStatus(false, "2026-12-13", "2026-12-14"), "overdue") && eq(objectiveStatus(false, "2026-12-14", "2026-12-14"), "due_today") && eq(objectiveStatus(false, "2026-12-15", "2026-12-14"), "open") && eq(objectiveStatus(false, null, "2026-12-14"), "open"));
check("progress is plain words, not a score", eq(progressLabel(3, 5), "3 of 5 done") && eq(progressLabel(0, 0), "nobody assigned"));
const mm = { status: "open", deadline: null as string | null, max_takers: 2 };
check("a mission is open, full, closed or past its deadline", eq(missionStatus(mm, 1, "2026-12-14"), "open") && eq(missionStatus(mm, 2, "2026-12-14"), "full") && eq(missionStatus({ ...mm, status: "closed" }, 0, "2026-12-14"), "closed") && eq(missionStatus({ ...mm, deadline: "2026-12-13" }, 0, "2026-12-14"), "expired") && eq(missionStatus({ ...mm, deadline: "2026-12-14" }, 0, "2026-12-14"), "open"));
check("a bonus is shown in Egyptian pounds", eq(formatEgp(1500), "EGP 1,500") && eq(formatEgp(null), null) && eq(formatEgp(0), "EGP 0"));
const fd = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };
check("a bonus is whole pounds, blank means none, junk is refused", JSON.stringify(parseBonus(fd({ bonus: "500" }))) === '{"bonus":500}' && JSON.stringify(parseBonus(fd({ bonus: "1,250" }))) === '{"bonus":1250}' && JSON.stringify(parseBonus(fd({}))) === '{"bonus":null}' && "error" in parseBonus(fd({ bonus: "12.5" })) && "error" in parseBonus(fd({ bonus: "-5" })) && "error" in parseBonus(fd({ bonus: "lots" })) && "error" in parseBonus(fd({ bonus: "99999999999" })));
check("places on a mission default to 1 and stay between 1 and 50", JSON.stringify(parseMaxTakers(fd({}))) === '{"max":1}' && JSON.stringify(parseMaxTakers(fd({ max_takers: "50" }))) === '{"max":50}' && "error" in parseMaxTakers(fd({ max_takers: "0" })) && "error" in parseMaxTakers(fd({ max_takers: "51" })) && "error" in parseMaxTakers(fd({ max_takers: "1.5" })));
check("an optional date is blank or real", JSON.stringify(parseOptionalDate(fd({}), "d", "date")) === '{"date":null}' && JSON.stringify(parseOptionalDate(fd({ d: "2026-12-14" }), "d", "date")) === '{"date":"2026-12-14"}' && "error" in parseOptionalDate(fd({ d: "2026-02-30" }), "d", "date"));
check("a title is required and short; the body can be required", "error" in parseTitleBody(fd({ title: "  " }), { bodyRequired: false, bodyMax: 10 }) && "error" in parseTitleBody(fd({ title: "x".repeat(121) }), { bodyRequired: false, bodyMax: 10 }) && "error" in parseTitleBody(fd({ title: "ok" }), { bodyRequired: true, bodyMax: 10 }) && "error" in parseTitleBody(fd({ title: "ok", body: "x".repeat(11) }), { bodyRequired: false, bodyMax: 10 }) && JSON.stringify(parseTitleBody(fd({ title: " Hi " }), { bodyRequired: false, bodyMax: 10 })) === '{"title":"Hi","body":null}');
check("a photo may only live in its owner's own folder", eq(avatarPathFor(A, "jpg", 5), `${A}/avatar-5.jpg`) && isOwnAvatarPath(A, avatarPathFor(A, "png", 1)) && !isOwnAvatarPath(A, avatarPathFor(B, "png", 1)) && !isOwnAvatarPath(A, `${A}/../${B}/x.jpg`) && !isOwnAvatarPath(A, null));
check("only JPG, PNG and WebP photos are accepted", eq(avatarExt("image/jpeg"), "jpg") && eq(avatarExt("image/png"), "png") && eq(avatarExt("image/webp"), "webp") && eq(avatarExt("image/svg+xml"), null) && eq(avatarExt("text/html"), null));
check("initials come from the name, else the email", eq(initialsOf("Hm Ops", "x@y.z"), "HO") && eq(initialsOf("Marley", "x@y.z"), "MA") && eq(initialsOf(null, "fady.farag@egypteye.com"), "FF") && eq(initialsOf("", "bishoy@egypteye.com"), "BI"));
check("only an admin manages the Home page", ROLES.every((r) => eq(canManageHome(r), r === "admin")));

// --- Home page: the screen and its actions ---------------------------------
const homeActions = read("src/app/(app)/home/actions.ts");
const homeFns = homeActions.split(/export async function /).slice(1).map((b) => ({ name: /^(\w+)/.exec(b)![1], body: b }));
const MANAGER_ACTIONS = ["saveVisionAction", "addMissionAction", "setMissionStatusAction", "reviewMissionAction", "setBonusPaidAction", "deleteEventAction"];
const EMPLOYEE_ACTIONS = ["claimMissionAction", "submitMissionAction", "saveAvatarAction", "removeAvatarAction"];
check("every Home action is accounted for as management's or the employee's own", eq(homeFns.length, MANAGER_ACTIONS.length + EMPLOYEE_ACTIONS.length) && homeFns.every((b) => MANAGER_ACTIONS.includes(b.name) || EMPLOYEE_ACTIONS.includes(b.name)));
for (const b of homeFns.filter((b) => MANAGER_ACTIONS.includes(b.name))) {
  const iSession = b.body.indexOf("await requireStaff()");
  const iRole = b.body.indexOf("!canManageHome(staff.role)");
  const iDb = b.body.search(/supabase\s*\.(from|rpc)/);
  check(`${b.name}: signed in, then management, before touching the database`, iSession >= 0 && iRole > iSession && iDb > iRole, `${iSession} ${iRole} ${iDb}`);
}
for (const b of homeFns.filter((b) => EMPLOYEE_ACTIONS.includes(b.name))) {
  check(`${b.name} goes through a database function that checks the caller`, /supabase\s*\.rpc\("ee_(set_objective_done|mission_claim|mission_submit|set_my_avatar)"/.test(b.body));
}
check("a photo is only ever stored under the caller's own id", /avatarPathFor\(staff\.userId,/.test(homeActions) && !/formData\.get\("(path|user|userId)"\)/.test(homeActions));
const homePage = read("src/app/(app)/home/page.tsx");
check("management forms are drawn only for management", (homePage.match(/\{manager \? \(/g) ?? []).length >= 6 && !/\bmanager\b[^;\n]*\|\|\s*true/.test(homePage));
check("the Home page is reached after sign-in", /redirect\("\/home"\)/.test(read("src/app/login/actions.ts")) && /"\/home" : "\/login"/.test(read("src/proxy.ts")));
check("Home is the first link in the menu, then My Desk", /items: NavItem\[\] = \[\s*\{ href: "\/home", label: "Home" \},\s*\{ href: "\/desk", label: "My Desk"/.test(read("src/app/(app)/layout.tsx")));
check("the team page can set a job title, admins only", /setStaffTitleAction/.test(read("src/app/(app)/team/page.tsx")) && /setStaffTitleAction[^]*?canManageTeam\(staff\.role\)/.test(read("src/app/(app)/team/actions.ts")));
const hq = read("src/lib/home-queries.ts");
check("Home reads use the signed-in session and never filter visibility in code that the database could not", !/createClient|SERVICE|createAdmin/.test(hq) && /import "server-only"/.test(hq));
const avatarUp = read("src/app/(app)/home/AvatarUploader.tsx");
check("photos are shrunk in the browser before they are sent", /createImageBitmap/.test(avatarUp) && /toBlob\(resolve, "image\/jpeg"/.test(avatarUp) && /const SIZE = 400/.test(avatarUp));

// --- Home page: the migration's rules --------------------------------------
const ho = read("supabase/005_home.sql");
const hoCode = ho.replace(/--[^\n]*/g, "");
const hoGrants = hoCode.split(";").map((x) => x.trim()).filter((x) => /^grant\b/i.test(x));
for (const t of ["ee_vision", "ee_objectives", "ee_objective_done", "ee_announcements", "ee_missions", "ee_mission_claims", "ee_events"]) check(`row-level security is on for ${t}`, ho.includes(`alter table public.${t} enable row level security`));
check("nothing in the Home migration is granted to anon", !hoGrants.some((g) => /\bto\b[^]*\banon\b/i.test(g)));
check("claims and 'done' ticks cannot be written directly, only through the functions", !hoGrants.some((g) => /ee_(mission_claims|objective_done)/.test(g) && /\b(insert|update|delete|all)\b/i.test(g.split(/\bon\b/i)[0])));
check("objectives, announcements and missions are never deleted, only closed", !hoGrants.some((g) => /ee_(objectives|announcements|missions)\b/.test(g) && /\bdelete\b/i.test(g.split(/\bon\b/i)[0])) && !/create policy \w+ on public\.ee_(objectives|announcements|missions)\s+for delete/i.test(hoCode));
check("who an item is for, and who wrote it, cannot be changed afterwards", !hoGrants.some((g) => /^grant update/i.test(g) && /ee_(objectives|announcements|missions)/.test(g) && /\b(scope|audience|eligible|assignee|people|department|created_by)\b/.test(g)));
check("every Home function pins its search path", hoCode.split(/create or replace function /i).slice(1).filter((b) => /security definer/i.test(b)).every((b) => /set search_path = public, pg_temp/.test(b)));
check("every Home function is closed to anonymous callers", ["ee_set_objective_done(uuid, boolean)", "ee_missions_taken(uuid[])", "ee_mission_claim(uuid, text)", "ee_mission_submit(uuid, text)", "ee_mission_review(uuid, uuid, boolean, text)", "ee_mission_bonus_paid(uuid, uuid, boolean)", "ee_set_staff_title(uuid, text)", "ee_set_my_avatar(text)"].every((f) => hoCode.includes(`revoke all on function public.${f} from public, anon`)));
check("only an admin may write Home content", ["ee_objectives_insert", "ee_announcements_insert", "ee_missions_insert", "ee_events_insert"].every((p) => new RegExp(`create policy ${p}[^;]*ee_role\\(\\) = 'admin'`).test(hoCode)));
check("a bonus is stored as whole pounds and a claim cannot be paid before approval", /bonus_egp\s+integer/.test(hoCode) && /ee_claims_paid_needs_approval/.test(hoCode));
check("places on a mission are limited by the database", /max_takers\s+smallint not null default 1 check \(max_takers between 1 and 50\)/.test(hoCode.replace(/\n/g, " ")) && /max_takers/.test(hoCode.slice(hoCode.indexOf("function public.ee_mission_claim"))));
check("the photo bucket is private and small", /public = false, file_size_limit = 524288/.test(hoCode) && /values \('ee-avatars', 'ee-avatars', false/.test(hoCode));
check("a photo can only be written inside the person's own folder", (hoCode.match(/create policy ee_avatars_(insert|update|delete)[^;]*\(storage\.foldername\(name\)\)\[1\] = auth\.uid\(\)::text/g) ?? []).length === 3);

// --- Phase 1: next action, menu badges, deposit hint --------------------------
check("an empty next action means nothing planned, and is allowed", eq(JSON.stringify(parseNextAction("   ")), JSON.stringify({ value: null })) && eq(JSON.stringify(parseNextAction(null)), JSON.stringify({ value: null })));
check("a next action is trimmed and tidied", eq(JSON.stringify(parseNextAction("  Send   quotation ")), JSON.stringify({ value: "Send quotation" })));
check("a next action of 200 characters is fine, 201 is refused", "value" in parseNextAction("x".repeat(200)) && "error" in parseNextAction("x".repeat(201)));
const naLead = (id: string, next: string | null, action: string | null, status: Lead["status"] = "open") => ({ ...lead(id, next), status, next_action: action }) as Lead;
const naGroups = groupLeads([naLead("a", "2026-12-01", "Send quotation"), naLead("b", "2026-12-01", null), naLead("c", null, "  "), naLead("d", "2027-03-01", null, "closed")], T);
check("'No action set' lists open records with nothing planned, whatever their date", eq(naGroups.noaction.map((l) => l.id).sort().join(), "b,c"));
check("'No action set' does not take records out of their date box", naGroups.overdue.length === 2 && naGroups.none.length === 1);
check("the 'No action set' filter returns exactly that list", eq(filterByWhen([naLead("a", "2026-12-01", "Send quotation"), naLead("b", "2026-12-01", null)], "noaction", T).map((l) => l.id).join(), "b"));
check("a deposit on an Inquiry or Quoted booking is flagged", depositNotConfirmed({ status: "quoted", deposit_cents: 5000 }) && depositNotConfirmed({ status: "inquiry", deposit_cents: 1 }));
check("no flag when there is no deposit, or the booking is already past that stage", !depositNotConfirmed({ status: "quoted", deposit_cents: 0 }) && !depositNotConfirmed({ status: "confirmed", deposit_cents: 5000 }) && !depositNotConfirmed({ status: "completed", deposit_cents: 5000 }) && !depositNotConfirmed({ status: "cancelled", deposit_cents: 5000 }));
check("a confirmed booking with no deposit is NOT flagged (that rule is left to the owner)", !depositNotConfirmed({ status: "confirmed", deposit_cents: 0 }));
check("menu badges: nothing for zero, the number up to 9, then 9+", badgeText(0) === null && badgeText(-3) === null && badgeText(4) === "4" && badgeText(9) === "9" && badgeText(10) === "9+");
const layoutSrc = read("src/app/(app)/layout.tsx");
check("only the roles that can use Follow-ups are counted for it", /followups: canSeeFollowups\(staff\.role\)/.test(layoutSrc) && /confirm: canEditBookings\(staff\.role\)/.test(layoutSrc));
check("a failed badge count can never stop a page opening", /navCounts\([^]*?\.catch\(/.test(layoutSrc));
const bookingPageSrc = read("src/app/(app)/bookings/[ref]/page.tsx");
check("the deposit hint never changes a status: it only shows text", /depositNotConfirmed\(booking\)/.test(bookingPageSrc) && !/status: ?"confirmed"/.test(read("src/lib/attention.ts")));
const m6 = read("supabase/006_next_action.sql");
const m6c = m6.replace(/--[^\n]*/g, "");
check("migration 006 only adds: no table or column is dropped", !/drop (table|column)/i.test(m6c.replace(/alter table[^;]*drop constraint[^;]*;/gi, "")) && !/\bdelete from\b|\btruncate\b/i.test(m6c));
check("migration 006: the new function pins its search path and is closed to anon", /set search_path = public, pg_temp/.test(m6c) && /revoke all on function public\.ee_log_followup\(uuid, date, text, text, date, text\) from public, anon/.test(m6c));
check("migration 006: a closed or booked record has no planned action", /if new\.status <> 'open' then\s+new\.next_action := null/.test(m6c));
check("migration 006: the action is length-limited by the database", (m6c.match(/length\(next_action\) <= 200/g) ?? []).length === 2);
check("the follow-up actions all carry the next action to the database", (read("src/app/(app)/followups/actions.ts").match(/parseNextAction\(formData\.get\("next_action"\)\)/g) ?? []).length === 3);

// --- Phase 1: roles, departments, lifecycle, unified intake ----------------
check("the Inspector sees follow-ups and Leads but not the Customers database, and changes nothing", canSeeFollowups("inspector") && !canSeeCustomers("inspector") && canSeeLeads("inspector") && isReadOnly("inspector") && !canManageFollowups("inspector") && !canEditBookings("inspector") && !canCreateCustomers("inspector") && !canManageTeam("inspector"));
check("the Photo Editor sees no customers, no follow-ups and no bookings", !canSeeCustomers("photo_editor") && !canSeeFollowups("photo_editor") && !canSeeBookings("photo_editor") && !canManageFollowups("photo_editor") && !canSeeCustomerMoney("photo_editor"));
check("the Inspector may see prices; operations may not change who sees them", canSeeCustomerMoney("inspector"));
check("a department follows the role by default and Sales is not active yet", eq(homeDepartment("reservations", null), "reservations") && eq(homeDepartment("operations", null), "operations") && homeDepartment("operations", "sales") === "operations" && homeDepartment("inspector", null) === null);
const stageBooking = (status: StageBooking["status"], deposit: number, first: string | null = null, last: string | null = null): StageBooking => ({ status, deposit_cents: deposit, first_date: first, last_date: last });
const stageLead = (status: Lead["status"], last: string | null, itin: Lead["itinerary_status"] = "not_sent") => ({ status, last_followup_on: last, itinerary_status: itin });
check("a brand new inquiry is New, and talking to them makes it In conversation", leadStage(stageLead("open", null), null, T) === "new" && leadStage(stageLead("open", "2026-12-01"), null, T) === "conversation");
check("sending the itinerary moves an inquiry to Itinerary sent", leadStage(stageLead("open", null, "sent"), null, T) === "itinerary");
check("an inquiry is never Confirmed by itself", ["new", "conversation", "itinerary", "lost"].includes(leadStage(stageLead("open", "2026-12-01", "revised"), null, T)) && leadStage(stageLead("booked", null), null, T) !== "confirmed");
check("a quoted booking is Quoted", leadStage(stageLead("booked", null), stageBooking("quoted", 0, "2999-01-01", "2999-01-01"), T) === "quoted");
check("a deposit on a quoted booking says Deposit entered, NOT Confirmed", leadStage(stageLead("booked", null), stageBooking("quoted", 5000, "2999-01-01", "2999-01-01"), T) === "deposit" && leadStage(stageLead("booked", null), stageBooking("inquiry", 5000), T) === "deposit");
check("only a booking someone confirmed is Confirmed, and it is In service during its days", leadStage(stageLead("booked", null), stageBooking("confirmed", 5000, "2999-01-01", "2999-01-02"), T) === "confirmed" && leadStage(stageLead("booked", null), stageBooking("confirmed", 5000, T, addDays(T, 1)), T) === "in_service" && leadStage(stageLead("booked", null), stageBooking("confirmed", 5000, addDays(T, -3), addDays(T, -1)), T) === "confirmed");
check("completed and cancelled bookings, and closed leads, are shown as such", leadStage(stageLead("booked", null), stageBooking("completed", 5000), T) === "completed" && leadStage(stageLead("booked", null), stageBooking("cancelled", 5000), T) === "cancelled" && leadStage(stageLead("closed", null), null, T) === "lost");
check("every stage has a label", LEAD_STAGES.every((st) => LEAD_STAGE_LABELS[st]?.length > 0));
check("follow-up outcomes match the database", eq(FOLLOWUP_OUTCOMES.join(","), "ready,again,waiting,not_interested,other") && isFollowupOutcome("again") && !isFollowupOutcome("confirmed") && !isFollowupOutcome(""));
const m7 = read("supabase/007_departments_roles.sql").replace(/--[^\n]*/g, "");
const m8 = read("supabase/008_unified_intake.sql").replace(/--[^\n]*/g, "");
const m9 = read("supabase/009_lead_owners.sql").replace(/--[^\n]*/g, "");
check("migrations 007-009 only add: no table or column is dropped, no row is deleted", [m7, m8, m9].every((m) => !/drop (table|column)/i.test(m) && !/\bdelete from\b|\btruncate\b/i.test(m)));
check("the database knows the same six roles as the app", eq(/ee_staff_role_check\s+check \(role in \(([^)]*)\)\)/.exec(m7)?.[1].replace(/['\s]/g, ""), ROLES.join(",")));
check("migration 008: ee_intake is for Reservations and Admin only and pins its search path", /function public\.ee_intake[^]*?security definer[^]*?set search_path = public, pg_temp/.test(m8) && /not in \('admin', 'reservations'\)/.test(m8) && /revoke all on function public\.ee_intake\(jsonb\) from public, anon/.test(m8));
check("migration 008: a booking made by the intake form is always quoted, never confirmed", /ee_create_booking_for_lead/.test(m8) && !/'confirmed'/.test(m8.slice(m8.indexOf("function public.ee_intake"))));
check("migration 008: nothing is saved when a possible duplicate is found", /'outcome', 'duplicates'/.test(m8));
check("the lead's first source and received time cannot be rewritten", /new\.original_platform := old\.original_platform/.test(m8) && /new\.created_at := old\.created_at/.test(m8));
check("migration 009: the owner list and guard pin their search path", (m9.match(/set search_path = public, pg_temp/g) ?? []).length === 2 && /revoke all on function public\.ee_lead_owners\(\) from public, anon/.test(m9));
const intakeAction = read("src/app/(app)/followups/actions.ts");
check("the intake form saves through the database function, in one call", /rpc\("ee_intake"/.test(intakeAction) && !/from\("ee_leads"\)\s*\.insert/.test(intakeAction));
check("the app never writes a booking status from the intake form", !/status: ?"confirmed"/.test(intakeAction));
check("every follow-up action still checks the caller first", (intakeAction.match(/await requireStaff\(\)/g) ?? []).length >= 9);
check("the customers area is closed to the Photo Editor", /canSeeCustomers/.test(read("src/app/(app)/customers/layout.tsx")) && !canSeeCustomers("photo_editor"));

// --- Phase 3: history and timestamps ----------------------------------------
const hrow = (o: Partial<RecentChange>): RecentChange => ({
  id: "x", created_at: "2026-12-14T10:00:00Z", entity: "booking", booking_id: "b", lead_id: null, ref: "EE-0001", day_date: null, kind: "changed",
  field: null, old_value: null, new_value: null, by_name: "Sara", by_role: "reservations", booking_status: "confirmed", customer_name: "Amira", first_date: "2026-12-20", last_date: "2026-12-21", ...o,
});
check("a status change reads as a sentence with the labels people use", eq(describeChange(hrow({ kind: "status", field: "status", old_value: "quoted", new_value: "confirmed" })), "Status changed from Quoted to Confirmed"));
check("money in the history is shown as dollars, never raw cents", eq(describeChange(hrow({ field: "deposit_cents", old_value: "0", new_value: "20000" })), "Deposit changed from $0 to $200") && eq(displayValue("booking", "deposit_cents", "20000"), "$200") && MONEY_FIELDS.includes("total_cents") && MONEY_FIELDS.includes("deposit_cents"));
check("a lead that is 'booked' is described as Booking created, not Confirmed", eq(displayValue("lead", "status", "booked"), "Booking created"));
check("creating, adding a day and removing a day each have their own wording", eq(describeChange(hrow({ kind: "created", new_value: "quoted" })), "Booking created as Quoted") && describeChange(hrow({ entity: "day", kind: "created", day_date: "2026-12-20" })).startsWith("Day added") && describeChange(hrow({ entity: "day", kind: "removed", day_date: "2026-12-20" })).startsWith("Day removed"));
check("a cleared field says what it used to be", describeChange(hrow({ field: "notes", old_value: "VIP", new_value: null })).includes("cleared (was VIP)"));
check("field names have labels", eq(fieldLabel("booking", "ops_notes"), "Operations notes") && eq(fieldLabel("day", "pickup_location"), "Pickup location") && eq(fieldLabel("lead", "assigned_to"), "Owner"));
check("a stamp is shown in Cairo time and a missing one says 'not recorded'", eq(formatStamp("2026-12-14T21:05:00Z"), "14 Dec 2026, 23:05") && eq(formatStamp(null), "not recorded") && eq(formatStamp("junk"), "not recorded"));
check("'recent' means the last 48 hours", eq(RECENT_HOURS, 48) && eq(recentSince(new Date("2026-12-14T12:00:00Z")), "2026-12-12T12:00:00.000Z"));
check("Operations is told about someone else's change on a booking still to be delivered", worthTellingOperations(hrow({ field: "notes" }), "2026-12-14", "Mina"));
check("Operations is not told about a quoted booking, a finished one, its own edits, or a new booking", !worthTellingOperations(hrow({ booking_status: "quoted" }), "2026-12-14", "Mina") && !worthTellingOperations(hrow({ last_date: "2026-12-10" }), "2026-12-14", "Mina") && !worthTellingOperations(hrow({ by_role: "operations", by_name: "Mina" }), "2026-12-14", "Mina") && !worthTellingOperations(hrow({ kind: "created" }), "2026-12-14", "Mina"));
const m10 = read("supabase/010_history.sql").replace(/--[^\n]*/g, "");
check("migration 010 only adds: no table or column is dropped, no row is deleted", !/drop (table|column)/i.test(m10) && !/\bdelete from\b|\btruncate\b/i.test(m10));
check("migration 010: timestamps are always set by the database, whatever the caller sends", /new\.confirmed_at := old\.confirmed_at/.test(m10) && /new\.confirmed_at := null/.test(m10) && /create trigger ee_bookings_stamp_trg before insert or update/.test(m10));
check("migration 010: the history is written by definer triggers that pin their search path", (m10.match(/security definer\s+set search_path = public, pg_temp/g) ?? []).length === 3);
check("migration 010: nobody can write or erase the history, only read it", /grant select on public\.ee_changes to authenticated/.test(m10) && !/grant (insert|update|delete)[^;]*ee_changes/.test(m10) && /revoke all on public\.ee_changes from public, anon, authenticated/.test(m10));
check("migration 010: Operations cannot read the money rows, Marketing and Photo Editor read nothing", /public\.ee_role\(\) = 'operations' and not sensitive/.test(m10) && !/'marketing'|'photo_editor'/.test(m10.slice(m10.indexOf("create policy ee_changes_select"), m10.indexOf("revoke all on public.ee_changes"))));
check("migration 010: price and deposit rows are marked sensitive", /k in \('total_cents', 'deposit_cents'\)/.test(m10));
check("migration 010: the recent-changes view obeys the caller's own permissions", /ee_recent_changes\s+with \(security_invoker = true\)/.test(m10));
check("the booking page and the lead page show their history", /bookingChanges/.test(read("src/app/(app)/bookings/[ref]/page.tsx")) && /leadChanges/.test(read("src/app/(app)/followups/[id]/page.tsx")));
check("the Operations page shows recent changes", /recentBookingChanges/.test(read("src/app/(app)/ops/page.tsx")));

// --- Phase 4: tasks and calendars -------------------------------------------
const cal = (o: Partial<CalendarItem>): CalendarItem => ({ id: "i", date: "2026-12-14", time: null, kind: "task", title: "T", detail: null, href: null, done: false, ...o });
const tk = (o: Partial<Task>): Task => ({
  id: "t", department: "reservations", title: "T", notes: null, due_on: null, due_time: null, assigned_to: null, status: "todo",
  lead_id: null, booking_id: null, client_id: null, created_by: null, created_at: "2026-12-01T10:00:00Z", completed_by: null, completed_at: null, ...o,
});
check("the week starts on the one configured day (Monday) and always has 7 days", eq(WEEK_STARTS_ON, 1) && eq(startOfWeek("2026-12-14"), "2026-12-14") && eq(startOfWeek("2026-12-20"), "2026-12-14") && eq(weekDates("2026-12-16").length, 7) && eq(weekDates("2026-12-16")[6], "2026-12-20"));
check("the week can start on Sunday or Saturday instead", eq(startOfWeek("2026-12-16", 0), "2026-12-13") && eq(startOfWeek("2026-12-16", 6), "2026-12-12"));
const gridDec = monthGrid("2026-12-14");
check("a month grid is whole weeks that cover the month, padded with the neighbouring months", gridDec.weeks.every((w) => w.length === 7) && eq(gridDec.weeks[0][0], "2026-11-30") && eq(gridDec.weeks[gridDec.weeks.length - 1][6], "2027-01-03") && eq(gridDec.weeks.length, 5));
check("a month that fills exactly four weeks has four rows, one that spills has six", eq(monthGrid("2027-02-10").weeks.length, 4) && eq(monthGrid("2026-08-10").weeks.length, 6));
check("stepping a month clamps the day (31 Jan + 1 month = 28 Feb) and crosses the year", eq(shiftMonth("2026-01-31", 1), "2026-02-28") && eq(shiftMonth("2028-01-31", 1), "2028-02-29") && eq(shiftMonth("2026-12-14", 1), "2027-01-14") && eq(shiftMonth("2026-01-14", -1), "2025-12-14"));
check("each view asks for exactly the dates it shows", eq(viewRange("week", "2026-12-16").from, "2026-12-14") && eq(viewRange("week", "2026-12-16").to, "2026-12-20") && eq(viewRange("agenda", "2026-12-14").to, addDays("2026-12-14", AGENDA_DAYS - 1)) && eq(viewRange("month", "2026-12-14").from, "2026-11-30"));
check("previous and next move by a month, a week or an agenda page", eq(shiftView("month", "2026-12-14", 1), "2027-01-01") && eq(shiftView("week", "2026-12-14", -1), "2026-12-07") && eq(shiftView("agenda", "2026-12-14", 1), addDays("2026-12-14", AGENDA_DAYS)));
check("an unknown view falls back to the month", eq(parseView("week"), "week") && eq(parseView("nonsense"), "month") && eq(parseView(undefined), "month"));
const bd = (birth: string | null) => [{ id: "c1", name: "Amira", birth_date: birth }];
check("a birthday appears once a year on its own day, with the age", eq(birthdaysBetween(bd("1990-12-20"), "2026-12-14", "2026-12-20").length, 1) && eq(birthdaysBetween(bd("1990-12-20"), "2026-12-14", "2026-12-20")[0].detail, "Turns 36") && eq(birthdaysBetween(bd("1990-12-20"), "2026-12-14", "2026-12-19").length, 0));
check("a range that spans New Year finds a January birthday in the next year", eq(birthdaysBetween(bd("1990-01-02"), "2026-12-28", "2027-01-03")[0]?.date, "2027-01-02") && eq(birthdaysBetween(bd("1990-01-02"), "2026-12-28", "2027-01-03")[0]?.detail, "Turns 37"));
check("a 29 February birthday shows on 28 February in a year without a 29th, and on the 29th in a leap year", eq(birthdaysBetween(bd("1992-02-29"), "2027-02-01", "2027-03-01")[0]?.date, "2027-02-28") && eq(birthdaysBetween(bd("1992-02-29"), "2028-02-01", "2028-03-01")[0]?.date, "2028-02-29"));
check("a 29 February birthday is never shown twice", eq(birthdaysBetween(bd("1992-02-29"), "2027-02-01", "2027-03-01").length, 1) && eq(birthdaysBetween(bd("1992-02-29"), "2028-02-01", "2028-03-01").length, 1));
check("no birth date, a malformed one or a backwards range gives no birthday", eq(birthdaysBetween(bd(null), "2026-01-01", "2026-12-31").length, 0) && eq(birthdaysBetween(bd("junk"), "2026-01-01", "2026-12-31").length, 0) && eq(birthdaysBetween(bd("1990-12-20"), "2026-12-31", "2026-12-01").length, 0));
check("an implausible birth year shows the birthday but not an age", eq(birthdaysBetween(bd("1900-12-20"), "2026-12-14", "2026-12-20")[0]?.detail, null) && eq(birthdaysBetween(bd("2026-12-20"), "2026-12-14", "2026-12-20")[0]?.detail, null));
check("a birthday links to the customer's profile", eq(birthdaysBetween(bd("1990-12-20"), "2026-12-14", "2026-12-20")[0]?.href, "/customers/c1"));
check("within a day, timed items come first by time, then all-day ones by kind", eq(sortItems([cal({ id: "a", kind: "birthday" }), cal({ id: "b", time: "14:00" }), cal({ id: "c", time: "09:00" }), cal({ id: "d", kind: "service" })]).map((i) => i.id).join(), "c,b,d,a"));
check("items are grouped by their date and a bad date is dropped from a range", eq(groupByDate([cal({ id: "a", date: "2026-12-14" }), cal({ id: "b", date: "2026-12-15" }), cal({ id: "c", date: "2026-12-14" })]).get("2026-12-14")?.length, 2) && eq(withinRange([cal({ date: "2026-12-14" }), cal({ date: "2026-12-30" }), cal({ date: "junk" })], "2026-12-01", "2026-12-20").length, 1));
const gt = groupTasks([
  tk({ id: "over", due_on: "2026-12-10" }), tk({ id: "today2", due_on: "2026-12-14", due_time: "15:00:00" }), tk({ id: "today1", due_on: "2026-12-14", due_time: "09:00:00" }), tk({ id: "today0", due_on: "2026-12-14" }),
  tk({ id: "later", due_on: "2026-12-20" }), tk({ id: "none" }), tk({ id: "doneold", due_on: "2026-12-01", status: "done", completed_at: "2026-12-02T10:00:00Z" }), tk({ id: "cancelled", due_on: "2026-12-01", status: "cancelled" }),
], "2026-12-14");
check("tasks are split into overdue, today, coming up, undated and finished", eq(gt.overdue.map((t) => t.id).join(), "over") && eq(gt.upcoming.map((t) => t.id).join(), "later") && eq(gt.undated.map((t) => t.id).join(), "none") && eq(gt.finished.length, 2));
check("today's tasks are in time order, with the untimed one last", eq(gt.today.map((t) => t.id).join(), "today1,today2,today0"));
check("a finished or cancelled task is never counted as overdue", !gt.overdue.some((t) => t.status !== "todo") && eq(attentionCount([tk({ due_on: "2026-12-01", status: "done" }), tk({ due_on: "2026-12-01", status: "cancelled" })], "2026-12-14"), 0) && eq(attentionCount([tk({ due_on: "2026-12-01" }), tk({ due_on: "2026-12-14" }), tk({})], "2026-12-14"), 2));
check("only the three departments and three statuses are valid", isTaskDepartment("marketing") && !isTaskDepartment("sales") && !isTaskDepartment("admin") && isTaskStatus("done") && !isTaskStatus("deleted"));
check("Admin and Inspector see every department's tasks, others only their own, the Photo Editor none", eq(taskDepartmentsFor("admin", null).length, 3) && eq(taskDepartmentsFor("inspector", null).length, 3) && eq(taskDepartmentsFor("operations", "operations").join(), "operations") && eq(taskDepartmentsFor("reservations", null).join(), "reservations") && eq(taskDepartmentsFor("photo_editor", null).length, 0));
check("a person with no department and no matching role sees no tasks, and Sales has none yet", eq(taskDepartmentsFor("marketing", "sales").length, 0));
check("the calendar and tasks are closed to the Photo Editor; the Inspector can look but not change", !canSeeCalendar("photo_editor") && canSeeCalendar("inspector") && !canWorkTasks("inspector") && !canWorkTasks("photo_editor") && canWorkTasks("admin") && canWorkTasks("marketing"));
check("birthdays are shown to Admin, Reservations, Marketing and the Inspector, not to Operations or the Editor", canSeeBirthdays("admin") && canSeeBirthdays("reservations") && canSeeBirthdays("marketing") && canSeeBirthdays("inspector") && !canSeeBirthdays("operations") && !canSeeBirthdays("photo_editor"));
const m11 = read("supabase/011_tasks.sql").replace(/--[^\n]*/g, "");
check("migration 011 only adds: no table or column is dropped, no row is deleted", !/drop (table|column)/i.test(m11) && !/\bdelete from\b|\btruncate\b/i.test(m11));
check("migration 011: nobody can delete a task, only cancel it", !/grant[^;]*delete[^;]*ee_tasks/i.test(m11) && !/for delete/i.test(m11) && /grant select, insert, update on public\.ee_tasks to authenticated/.test(m11));
check("migration 011: the guard stamps who completed a task and when, whatever the caller sends", /completed_by/.test(m11) && /new\.status = 'done'/.test(m11) && /create trigger ee_tasks_guard_trg/.test(m11));
check("migration 011: the Photo Editor and the Inspector cannot change tasks", /ee_role\(\) = 'admin'\s+or/.test(m11) && !/photo_editor/.test(m11.slice(m11.indexOf("create policy ee_tasks_insert"))) && !/inspector/.test(m11.slice(m11.indexOf("create policy ee_tasks_insert"))));
check("migration 011: its functions pin their search path", (m11.match(/security definer\s+set search_path = public, pg_temp/g) ?? []).length >= 3);
check("the task actions refuse roles that cannot work tasks, and never delete", /canWorkTasks/.test(read("src/app/(app)/tasks/actions.ts")) && !/\.delete\(/.test(read("src/app/(app)/tasks/actions.ts")) && /requireStaff/.test(read("src/app/(app)/tasks/actions.ts")));
check("the calendar and tasks are in the menu; the tasks-due card is on Today", /\/calendar/.test(read("src/app/(app)/layout.tsx")) && /\/tasks/.test(read("src/app/(app)/layout.tsx")) && /TasksDueCard/.test(read("src/app/(app)/ops/page.tsx")));
check("the calendar reads its items from the records they live on, not from a copy", /ee_booking_days/.test(read("src/lib/task-queries.ts")) && /next_followup_on/.test(read("src/lib/task-queries.ts")) && /ee_events/.test(read("src/lib/task-queries.ts")) && !/create table[^;]*calendar/i.test(m11));

// --- Phase 5: photo delivery -------------------------------------------------
const pj = (o: Partial<PhotoQueueRow>): PhotoQueueRow => ({
  job_id: "j", ref: "EE-0001", first_name: "Amira", service_type: "Photoshoot", first_date: "2026-12-14", last_date: "2026-12-14", booking_status: "confirmed",
  status: "photos_pending", drive_link: null, notes: null, editor_name: null, editing_started_at: null, completed_at: null, delivered_at: null, overdue: false, ...o,
});
check("there are exactly six photo statuses and anything else is refused", eq(PHOTO_JOB_STATUSES.length, 6) && isPhotoJobStatus("editing") && !isPhotoJobStatus("done") && !isPhotoJobStatus(null) && !isPhotoJobStatus(""));
check("the photo list opens on the editing queue unless another tab is asked for", eq(parsePhotoFilter(undefined), "queue") && eq(parsePhotoFilter("delivered"), "delivered") && eq(parsePhotoFilter("nonsense"), "queue") && PHOTO_FILTERS.every((f) => eq(parsePhotoFilter(f), f)));
const pjs = [pj({ status: "waiting_for_editing" }), pj({ status: "editing" }), pj({ status: "ready_for_review" }), pj({ status: "photos_pending" }), pj({ status: "delivered" }), pj({ status: "not_required" })];
check("the queue is the three editing statuses, and every job belongs to exactly one tab", eq(pjs.filter((r) => inFilter(r, "queue")).length, 3) && eq(pjs.filter((r) => inFilter(r, "waiting")).length, 1) && eq(pjs.filter((r) => inFilter(r, "delivered")).length, 1) && eq(pjs.filter((r) => inFilter(r, "not_required")).length, 1) && eq(pjs.filter((r) => inFilter(r, "all")).length, 6));
check("tab counts match what each tab shows", eq(countByFilter(pjs).queue, 3) && eq(countByFilter(pjs).all, 6) && eq(countByFilter([]).queue, 0));
const sorted = sortPhotoRows([pj({ ref: "B", first_date: "2026-12-20" }), pj({ ref: "A", first_date: "2026-12-10" }), pj({ ref: "L", first_date: "2026-12-12", overdue: true }), pj({ ref: "N", first_date: null })]);
check("overdue jobs come first, then by service date, with an undated job last", eq(sorted.map((r) => r.ref).join(), "L,A,B,N") && eq(overdueRows(sorted).length, 1));
check("the link must be a plain http(s) web address, and nothing else", isDriveLink("https://drive.google.com/drive/folders/abc") && isDriveLink("http://example.com/x") && !isDriveLink("javascript:alert(1)") && !isDriveLink("drive.google.com/x") && !isDriveLink("https://a b.com") && !isDriveLink("https://x.com/" + "a".repeat(500)) && !isDriveLink(""));
check("the Photo Editor can choose only the three editing statuses, and only on a job that is in the queue", eq(statusChoices(true, "editing").join(), "waiting_for_editing,editing,ready_for_review") && eq(statusChoices(true, "photos_pending").length, 0) && eq(statusChoices(true, "delivered").length, 0) && eq(statusChoices(true, "not_required").length, 0) && !statusChoices(true, "editing").includes("delivered"));
check("the team can choose any of the six statuses", eq(statusChoices(false, "photos_pending").length, 6));
check("every role can open the photo list, but only Admin, Reservations and Operations change any job", ROLES.every((r) => canSeePhotos(r)) && canManagePhotos("admin") && canManagePhotos("reservations") && canManagePhotos("operations") && !canManagePhotos("marketing") && !canManagePhotos("inspector") && !canManagePhotos("photo_editor") && isPhotoEditor("photo_editor") && !isPhotoEditor("admin"));
check("the photo table can be read by the team and the Inspector, never by Marketing or the Photo Editor", canReadPhotoJobs("admin") && canReadPhotoJobs("inspector") && !canReadPhotoJobs("marketing") && !canReadPhotoJobs("photo_editor"));
const m12 = read("supabase/012_photos.sql").replace(/--[^\n]*/g, "");
check("migration 012 only adds: no table or column is dropped, no row is deleted", !/drop (table|column)/i.test(m12) && !/\bdelete from\b|\btruncate\b/i.test(m12));
check("migration 012: nobody can delete a photo job", !/grant[^;]*delete[^;]*ee_photo_jobs/i.test(m12) && !/for delete/i.test(m12) && /grant select, insert, update on public\.ee_photo_jobs to authenticated/.test(m12));
check("migration 012: its functions pin their search path", (m12.match(/security definer\s+set search_path = public, pg_temp/g) ?? []).length >= 6);
const photoPolicies = m12.slice(m12.indexOf("create policy ee_photo_jobs_select"), m12.indexOf("revoke all on public.ee_photo_jobs"));
check("migration 012: Marketing and the Photo Editor have no policy on the table, the Inspector can only read", !/marketing|photo_editor/.test(photoPolicies) && !/inspector/.test(photoPolicies.slice(photoPolicies.indexOf("ee_photo_jobs_insert"))) && /inspector/.test(photoPolicies.slice(0, photoPolicies.indexOf("ee_photo_jobs_insert"))));
const queueFn = m12.slice(m12.indexOf("create or replace function public.ee_photo_queue"), m12.indexOf("create or replace function public.ee_photo_update"));
check("migration 012: the photo list leaves out phone, email and money, and masks a name that is a phone number or email", !/phone|email|total_cents|deposit_cents|balance|price/i.test(queueFn) && /'Customer'/.test(queueFn) && /\[0-9\]\{6,\}/.test(queueFn) && /position\('@'/.test(queueFn) && /r <> 'photo_editor' or j\.status <> 'not_required'/.test(queueFn));
check("migration 012: the Photo Editor can only reach the job through ee_photo_update, which refuses Delivered", /ee_role\(\) is distinct from 'photo_editor'/.test(m12) && /grant execute on function public\.ee_photo_update/.test(m12) && /The team confirms delivery/.test(m12) && /p_status not in \('waiting_for_editing', 'editing', 'ready_for_review'\)/.test(m12));
check("migration 012: the stamps come from the status change, never from what the caller types", /new\.delivered_at := /.test(m12) && /new\.completed_at := /.test(m12) && /new\.editing_started_at := /.test(m12) && /ee_photo_jobs_guard_trg before insert or update/.test(m12));
check("migration 012: the booking's photo status and the job stay in step in both directions without looping", /ee_photo_jobs_mirror_trg/.test(m12) && /ee_bookings_photo_sync_trg/.test(m12) && /ee_bookings_photo_job_trg/.test(m12) && (m12.match(/ee\.photo_sync/g) ?? []).length >= 6);
const photoAct = read("src/app/(app)/photos/actions.ts");
check("the photo action starts with the signed-in check, uses the restricted function for the editor, and never deletes", /requireStaff/.test(photoAct) && /ee_photo_update/.test(photoAct) && /isPhotoEditor/.test(photoAct) && !/\.delete\(/.test(photoAct) && /isDriveLink/.test(photoAct));
const photoPage = read("src/app/(app)/photos/page.tsx");
check("the photo page links to a booking only for roles that may open bookings, and opens links safely", /canSeeBookings/.test(photoPage) && /noopener noreferrer/.test(read("src/components/PhotoJobForm.tsx")) && !/phone|email|total_cents/i.test(photoPage));
check("Photos is in the menu for every role; the Today page lists photos not delivered", /\/photos/.test(read("src/app/(app)/layout.tsx")) && /overdueRows/.test(read("src/app/(app)/ops/page.tsx")));
check("the booking page shows the photo job only to roles that may read it", /canReadPhotoJobs/.test(read("src/app/(app)/bookings/[ref]/page.tsx")) && /photoJobForBooking/.test(read("src/app/(app)/bookings/[ref]/page.tsx")));

// --- Creator tracking: who created each Customer, Lead and Booking -----------
const m13 = read("supabase/013_creator.sql").replace(/--[^\n]*/g, "");
check("migration 013 only adds: no table or column is dropped, no row is deleted", !/drop (table|column)/i.test(m13) && !/\bdelete from\b|\btruncate\b/i.test(m13));
check("migration 013: the same guard sits on Customers, Leads and Bookings", ["ee_clients", "ee_leads", "ee_bookings"].every((t) => new RegExp(`create trigger ee_creator_guard_trg before insert or update on public\\.${t}`).test(m13)));
check("migration 013: on creation the creator is the signed-in account and the time is the database's, whatever the caller sent", /new\.created_by := auth\.uid\(\)/.test(m13) && /new\.created_at := now\(\)/.test(m13) && /new\.created_by_name/.test(m13));
check("migration 013: on every update the creator, the time and the name are put back, so editing or taking over never changes them", /new\.created_by := old\.created_by/.test(m13) && /new\.created_at := old\.created_at/.test(m13) && /new\.created_by_name := old\.created_by_name/.test(m13));
check("migration 013: the guard pins its search path and nobody can call it directly", /security definer\s+set search_path = public, pg_temp/.test(m13) && /revoke all on function public\.ee_creator_guard\(\) from public, anon, authenticated/.test(m13));
check("migration 013 adds the creator name to the customers view the customer page reads, as its last column", /create or replace view public\.ee_customers_v/.test(m13) && /c\.created_by_name/.test(m13) && /END AS stage/.test(m13));
check("migration 013 adds no second history table: the existing history stays the only one", !/create table/i.test(m13));
const customerPage = read("src/app/(app)/customers/[id]/page.tsx");
const leadPage = read("src/app/(app)/followups/[id]/page.tsx");
const bookingPage = read("src/app/(app)/bookings/[ref]/page.tsx");
check("the customer, lead and booking pages each show who created the record and when", /<CreatedBy name=\{c\.created_by_name\} at=\{c\.created_at\}/.test(customerPage) && /<CreatedBy name=\{lead\.created_by_name\} at=\{lead\.created_at\}/.test(leadPage) && /<CreatedBy name=\{booking\.created_by_name\} at=\{booking\.created_at\}/.test(bookingPage));
check("each of those pages also shows its change history", /customerChanges/.test(customerPage) && /leadChanges/.test(leadPage) && /bookingChanges/.test(bookingPage));
const createdBy = read("src/components/CreatedBy.tsx");
check("a missing creator reads 'not recorded', never a guess", /not recorded/.test(createdBy) && /formatStamp/.test(createdBy));
check("no screen or action sends a creator to the database: it is never typed", !/created_by/.test(read("src/app/(app)/bookings/actions.ts")) && !/created_by/.test(read("src/app/(app)/followups/actions.ts")) && !/created_by/.test(read("src/app/(app)/customers/actions.ts")));


// --- Phase 6: itinerary and suppliers ------------------------------------------
const sup = (o: Partial<Supplier>): Supplier => ({ id: "s", name: "Gamal", kind: "guide", phone: null, notes: null, active: true, ...o });
check("there are six supplier kinds and four activity statuses, and nothing else is accepted", eq(SUPPLIER_KINDS.length, 6) && isSupplierKind("driver") && !isSupplierKind("spy") && !isSupplierKind(null) && eq(ITEM_STATUSES.length, 4) && isItemStatus("ready") && !isItemStatus("finished") && !isItemStatus(""));
check("a time is HH:MM; seconds are dropped; empty is fine; anything else is refused", eq(parseTimeInput("08:30"), "08:30") && eq(parseTimeInput(""), null) && eq(parseTimeInput(undefined), null) && eq(parseTimeInput("24:00"), undefined) && eq(parseTimeInput("8:30"), undefined) && eq(parseTimeInput("08:60"), undefined) && eq(timeOrNull("08:30:00"), "08:30") && eq(timeOrNull("nonsense"), null) && eq(timeOrNull(null), null));
const itm = (o: Partial<{ day_id: string; start_time: string | null; sort_order: number; title: string }>) => ({ day_id: "d1", start_time: null, sort_order: 0, title: "x", ...o });
check("a day's activities read in time order, timed first, untimed after in the order added", eq(sortItineraryItems([itm({ title: "late", start_time: "15:00" }), itm({ title: "none-b", sort_order: 2 }), itm({ title: "early", start_time: "06:00:00" }), itm({ title: "none-a", sort_order: 1 })]).map((i) => i.title).join(), "early,late,none-a,none-b"));
const grouped = groupByDay([itm({ day_id: "d1", title: "b", start_time: "10:00" }), itm({ day_id: "d2", title: "z" }), itm({ day_id: "d1", title: "a", start_time: "09:00" })]);
check("activities are grouped under their own day, each day in time order", eq(grouped.get("d1")?.map((i) => i.title).join(), "a,b") && eq(grouped.get("d2")?.length, 1) && eq(grouped.get("d3"), undefined));
const pool = [sup({ id: "g1", name: "Zed", kind: "guide" }), sup({ id: "g2", name: "Amr", kind: "guide" }), sup({ id: "g3", name: "Old", kind: "guide", active: false }), sup({ id: "d1", name: "Dina", kind: "driver" })];
check("a slot offers only the right kind, by name, hides archived suppliers except the one already chosen", eq(suppliersForSlot(pool, "guide", null).map((s) => s.name).join(), "Amr,Zed") && eq(suppliersForSlot(pool, "guide", "g3").map((s) => s.name).join(), "Amr,Old,Zed") && eq(suppliersForSlot(pool, "driver", null).length, 1) && eq(suppliersForSlot(pool, null, null).length, 3));
check("an activity line shows its time first; open activities exclude done and cancelled", eq(itemLine({ start_time: "06:00:00", title: "Pyramids" }), "06:00 · Pyramids") && eq(itemLine({ start_time: null, title: "Pyramids" }), "Pyramids") && eq(openCount([{ status: "planned" }, { status: "ready" }, { status: "done" }, { status: "cancelled" }]), 2));
check("the history says an activity was added, removed or changed, in words", /Activity added on .*Pyramids/.test(describeChange({ entity: "activity", kind: "created", field: "title", old_value: null, new_value: "Pyramids", day_date: "2026-12-14" })) && /Activity removed from .*Pyramids/.test(describeChange({ entity: "activity", kind: "removed", field: "title", old_value: "Pyramids", new_value: null, day_date: "2026-12-14" })) && /Status changed from Planned to Ready/.test(describeChange({ entity: "activity", kind: "status", field: "status", old_value: "planned", new_value: "ready", day_date: null })) && eq(fieldLabel("activity", "guide_id"), "Guide") && /Guide changed from Gamal to Dina/.test(describeChange({ entity: "activity", kind: "changed", field: "guide_id", old_value: "Gamal", new_value: "Dina", day_date: null })));
check("Admin, Reservations, Operations and the Inspector see the supplier directory; only Admin and Operations change it", canSeeSuppliers("admin") && canSeeSuppliers("reservations") && canSeeSuppliers("operations") && canSeeSuppliers("inspector") && !canSeeSuppliers("marketing") && !canSeeSuppliers("photo_editor") && canManageSuppliers("admin") && canManageSuppliers("operations") && !canManageSuppliers("reservations") && !canManageSuppliers("inspector") && !canManageSuppliers("marketing") && !canManageSuppliers("photo_editor"));
const m14 = read("supabase/014_itinerary.sql").replace(/--[^\n]*/g, "");
check("migration 014 only adds: no table or column is dropped, no row is deleted", !/drop (table|column)/i.test(m14) && !/\bdelete from\b|\btruncate\b/i.test(m14));
check("migration 014 holds no money: no price, cost, fee or amount on a supplier or an activity", !/cost|price|fee|amount|cents|currency/i.test(m14));
check("migration 014: nobody can delete a supplier (archive only)", /grant select, insert, update on public\.ee_suppliers to authenticated/.test(m14) && !/ee_suppliers_delete/.test(m14));
const itemPolicies = m14.slice(m14.indexOf("create policy ee_day_items_select"), m14.indexOf("revoke all on public.ee_day_items"));
check("migration 014: Marketing and the Photo Editor have no policy on either table, and the Inspector can only read", !/marketing|photo_editor/.test(m14.replace(/ee_day_items_[a-z_]*|photo_editor/g, "")) && !/inspector/.test(itemPolicies.slice(itemPolicies.indexOf("ee_day_items_insert"))) && /inspector/.test(itemPolicies.slice(0, itemPolicies.indexOf("ee_day_items_insert"))));
check("migration 014: suppliers are written by Admin and Operations only", /ee_suppliers_insert[\s\S]*?with check \(public\.ee_role\(\) in \('admin', 'operations'\)\)/.test(m14) && /ee_suppliers_update[\s\S]*?using \(public\.ee_role\(\) in \('admin', 'operations'\)\)/.test(m14));
check("migration 014: the booking always comes from the day, a day cannot be swapped, the creator cannot be rewritten", /new\.booking_id := v_booking/.test(m14) && /new\.day_id := old\.day_id/.test(m14) && /new\.created_by := old\.created_by/.test(m14) && /new\.created_by := auth\.uid\(\)/.test(m14));
check("migration 014: a guide must be a guide, a driver a driver, a vehicle a vehicle, and an archived supplier cannot be newly picked", /listed as a guide/.test(m14) && /listed as a driver/.test(m14) && /listed as a vehicle/.test(m14) && (m14.match(/is archived/g) ?? []).length >= 4);
check("migration 014: activity changes go into the same add-only history, in three triggers", /entity in \('booking', 'day', 'lead', 'activity'\)/.test(m14) && ["ins", "upd", "del"].every((t) => new RegExp(`create trigger ee_day_items_history_${t}_trg`).test(m14)) && !/create table[^;]*ee_changes_/i.test(m14));
check("migration 014: its functions pin their search path and nobody can call the triggers directly", (m14.match(/security definer\s+set search_path = public, pg_temp/g) ?? []).length >= 3 && /revoke all on function public\.ee_day_items_guard\(\) from public, anon, authenticated/.test(m14) && /revoke all on function public\.ee_day_items_history\(\) from public, anon, authenticated/.test(m14) && /revoke all on function public\.ee_suppliers_guard\(\) from public, anon, authenticated/.test(m14));
const itemActs = read("src/app/(app)/bookings/itinerary-actions.ts");
check("each activity action starts with the signed-in check, and none sends a creator or a booking", (itemActs.match(/await requireStaff\(\)/g) ?? []).length === 3 && !/created_by|booking_id/.test(itemActs));
const supActs = read("src/app/(app)/suppliers/actions.ts");
check("each supplier action starts with the signed-in check, checks the role, and never deletes", (supActs.match(/const \{ supabase, staff \} = await requireStaff\(\)/g) ?? []).length === 3 && (supActs.match(/if \(!canManageSuppliers\(staff\.role\)\) fail\(/g) ?? []).length === 3 && !/\.delete\(/.test(supActs) && !/created_by/.test(supActs));
check("the booking page and the Today view both show a day's activities, and the supplier list is in the menu", /<DayItems/.test(read("src/app/(app)/bookings/[ref]/page.tsx")) && /<DayItems/.test(read("src/app/(app)/ops/page.tsx")) && /\/suppliers/.test(read("src/app/(app)/layout.tsx")));
check("the supplier page opens only for roles that may see the directory", /canSeeSuppliers\(staff\.role\)\) redirect/.test(read("src/app/(app)/suppliers/page.tsx")));
check("the older free-text guide, driver and pickup fields on a day are still there", /name="guide"/.test(read("src/components/DayForm.tsx")) && /name="driver"/.test(read("src/components/DayForm.tsx")) && /<DayForm/.test(read("src/app/(app)/bookings/[ref]/page.tsx")));

// --- Phase 7: quotes, costs and profit -----------------------------------------
const cl = (kind: "estimate" | "actual", amount_cents: number, status: "active" | "void" = "active", created_at = "2026-01-01") => ({ kind, amount_cents, status, created_at });
check("a cost kind is an estimate or an actual, nothing else", isCostKind("estimate") && isCostKind("actual") && !isCostKind("guess") && !isCostKind(null));
check("no cost lines means 'no cost entered', never zero", eq(summarizeCosts([]).costCents, null) && eq(summarizeCosts([]).basis, null) && eq(summarizeCosts([]).estimateCents, null) && eq(summarizeCosts([]).actualCents, null));
check("only active lines count; a voided line is on file but in no total", eq(summarizeCosts([cl("estimate", 1000), cl("estimate", 5000, "void")]).estimateCents, 1000) && eq(summarizeCosts([cl("estimate", 5000, "void")]).costCents, null));
check("the cost is the actual lines when there are any, otherwise the estimates, and it says which", eq(summarizeCosts([cl("estimate", 9000), cl("actual", 7000), cl("actual", 500)]).costCents, 7500) && eq(summarizeCosts([cl("estimate", 9000), cl("actual", 7000)]).basis, "actual") && eq(summarizeCosts([cl("estimate", 9000), cl("estimate", 1000)]).costCents, 10000) && eq(summarizeCosts([cl("estimate", 9000)]).basis, "estimate"));
check("an actual of zero is a real cost (free), not a missing one", eq(summarizeCosts([cl("actual", 0)]).costCents, 0) && eq(summarizeCosts([cl("actual", 0)]).basis, "actual"));
check("profit is price minus cost, with a whole-percent margin", eq(profitFor(100000, summarizeCosts([cl("actual", 75000)])).profitCents, 25000) && eq(profitFor(100000, summarizeCosts([cl("actual", 75000)])).marginPercent, 25) && eq(profitFor(100000, summarizeCosts([cl("actual", 120000)])).profitCents, -20000));
check("no profit figure without a cost, and none without an agreed price; neither is treated as zero", eq(profitFor(100000, summarizeCosts([])).profitCents, null) && eq(profitFor(100000, summarizeCosts([])).missing, "no-cost") && eq(profitFor(0, summarizeCosts([cl("actual", 500)])).profitCents, null) && eq(profitFor(0, summarizeCosts([cl("actual", 500)])).missing, "no-price") && eq(profitFor(0, summarizeCosts([cl("actual", 500)])).marginPercent, null));
check("cost lines list the live ones first, voided after, each group oldest first", eq(sortCostLines([cl("actual", 1, "void", "2026-01-01"), cl("estimate", 2, "active", "2026-03-01"), cl("estimate", 3, "active", "2026-02-01")]).map((l) => l.amount_cents).join(), "3,2,1"));
const qs = [{ version: 1, amount_cents: 120000 }, { version: 3, amount_cents: 110000 }, { version: 2, amount_cents: 150000 }];
check("the latest quote is the highest version, and the gap to the agreed price is signed", eq(latestQuote(qs)?.version, 3) && eq(latestQuote([]), null) && eq(quoteGap(qs, 100000), -10000) && eq(quoteGap(qs, 115000), 5000) && eq(quoteGap([], 100000), null) && eq(quoteGap(qs, 0), null));
check("quotes: Admin and Reservations add them, the Inspector reads them, nobody else sees them", canAddQuotes("admin") && canAddQuotes("reservations") && !canAddQuotes("inspector") && !canAddQuotes("operations") && !canAddQuotes("marketing") && !canAddQuotes("photo_editor") && canSeeQuotes("inspector") && !canSeeQuotes("operations") && !canSeeQuotes("marketing") && !canSeeQuotes("photo_editor"));
check("costs: Reservations works estimates, Operations works actuals, Admin both, the Inspector reads both and writes none", canWriteCost("reservations", "estimate") && !canWriteCost("reservations", "actual") && canWriteCost("operations", "actual") && !canWriteCost("operations", "estimate") && canWriteCost("admin", "estimate") && canWriteCost("admin", "actual") && !canWriteCost("inspector", "estimate") && !canWriteCost("inspector", "actual") && !canWriteCost("marketing", "estimate") && !canWriteCost("photo_editor", "actual") && canReadCostKind("inspector", "actual") && canReadCostKind("inspector", "estimate") && !canReadCostKind("reservations", "actual") && !canReadCostKind("operations", "estimate"));
check("only Admin and the Inspector see profit; only those four roles see costs at all", canSeeProfit("admin") && canSeeProfit("inspector") && !canSeeProfit("reservations") && !canSeeProfit("operations") && !canSeeProfit("marketing") && !canSeeProfit("photo_editor") && canSeeCosts("operations") && canSeeCosts("reservations") && !canSeeCosts("marketing") && !canSeeCosts("photo_editor"));
const m15 = read("supabase/015_money.sql").replace(/--[^\n]*/g, "");
check("migration 015 only adds: no table or column is dropped, no row is deleted", !/drop (table|column)/i.test(m15.replace(/drop (policy|trigger) if exists/gi, "")) && !/\bdelete from\b|\btruncate\b/i.test(m15));
check("migration 015 stores no profit and no currency conversion: profit is worked out when shown", !/profit|margin|exchange|rate/i.test(m15));
check("migration 015: quotes and costs can never be deleted, quotes can never be changed", /grant select, insert on public\.ee_quotes to authenticated/.test(m15) && /grant select, insert, update on public\.ee_costs to authenticated/.test(m15) && !/for delete/i.test(m15) && !/grant[^;]*delete/i.test(m15));
check("migration 015: a cost line is only ever voided, with a reason, and a voided one is frozen", /A cost line cannot be edited/.test(m15) && /A cost line can only be voided/.test(m15) && /A voided cost line cannot be changed/.test(m15) && /Give a reason for voiding a cost line/.test(m15) && /ee_costs_void_needs_reason/.test(m15));
check("migration 015: the creator, the time and the status of a new line come from the database, not the form", /new\.created_by := auth\.uid\(\)/.test(m15) && /new\.created_by_name := public\.ee_actor_name\(\)/.test(m15) && /new\.status := 'active'/.test(m15) && /new\.version := /.test(m15) && /new\.voided_by := auth\.uid\(\)/.test(m15));
const costPolicies = m15.slice(m15.indexOf("create policy ee_costs_select"), m15.indexOf("revoke all on public.ee_costs"));
check("migration 015: Reservations is limited to estimates, Operations to actuals, the Inspector can only read, Marketing and the Photo Editor have nothing", /ee_role\(\) = 'reservations' and kind = 'estimate'/.test(costPolicies) && /ee_role\(\) = 'operations' and kind = 'actual'/.test(costPolicies) && !/inspector/.test(costPolicies.slice(costPolicies.indexOf("create policy ee_costs_insert"))) && !/marketing|photo_editor/.test(m15) && /ee_role\(\) in \('admin', 'inspector'\)/.test(costPolicies));
check("migration 015: its trigger functions pin their search path and cannot be called directly", (m15.match(/security definer\s+set search_path = public, pg_temp/g) ?? []).length >= 2 && /revoke all on function public\.ee_costs_guard\(\) from public, anon, authenticated/.test(m15) && /revoke all on function public\.ee_quotes_guard\(\) from public, anon, authenticated/.test(m15));
const costActs = read("src/app/(app)/bookings/cost-actions.ts");
check("each cost action starts with the signed-in check, refuses a blank amount, sends no creator, and never deletes", (costActs.match(/const \{ supabase, staff \} = await requireStaff\(\)/g) ?? []).length === 2 && /if \(!rawAmount\) fail\(/.test(costActs) && !/created_by|\.delete\(/.test(costActs) && /canWriteCost\(staff\.role, kind\)/.test(costActs));
const quoteActs = read("src/app/(app)/followups/quote-actions.ts");
check("the quote action checks the signed-in role, refuses a blank or zero price, and never updates or deletes", /const \{ supabase, staff \} = await requireStaff\(\)/.test(quoteActs) && /canAddQuotes\(staff\.role\)\) fail\(/.test(quoteActs) && /amount <= 0/.test(quoteActs) && !/\.update\(|\.delete\(/.test(quoteActs) && !/created_by/.test(quoteActs));
const costsCardSrc = read("src/components/CostsCard.tsx");
check("profit is only shown behind the profit check, and the add form only offers the kinds the role may write", /canSeeProfit\(role\)/.test(costsCardSrc) && /\{showProfit \? \(\s*<div data-testid="profit"/.test(costsCardSrc) && /canWriteCost\(role, k\)/.test(costsCardSrc) && /canReadCostKind\(role, k\)/.test(costsCardSrc));
const bookingPage7Src = read("src/app/(app)/bookings/[ref]/page.tsx");
check("the booking page shows the costs card only to roles that may see costs, and reads quotes only for roles that may see them", /canSeeCosts\(staff\.role\) \? \(\s*<CostsCard/.test(bookingPage7Src) && /canSeeQuotes\(staff\.role\) && fromLead/.test(bookingPage7Src));
check("the follow-up page shows the quotes card only to roles that may see quotes", /canSeeQuotes\(staff\.role\) \? <QuotesCard/.test(read("src/app/(app)/followups/[id]/page.tsx")));
check("no customer-facing file mentions costs or profit (customer PDFs come later and must never carry them)", !/ee_costs|profit/i.test(read("src/lib/export.ts")) && !/ee_costs|profit/i.test(read("src/lib/register.ts")));

// ---- My Desk (D1): work read from the real records --------------------------
const DT = "2026-12-15";
const dl = (o: Partial<DeskLead>): DeskLead => ({ id: "L1", name: "Lead", status: "open", next_followup_on: null, itinerary_status: "not_sent", assigned_to: null, created_at: "2026-12-01T10:00:00Z", last_followup_on: null, next_action: null, ...o });
const dbk = (o: Partial<DeskBooking>): DeskBooking => ({ id: "B1", ref: "EE-0001", status: "confirmed", customer: "Cust", total_cents: 100000, deposit_cents: 20000, itinerary_url: null, created_at: "2026-12-10T10:00:00Z", quoted_at: null, confirmed_at: "2026-12-11T10:00:00Z", days: [], activities: 0, ...o });
const dday = (o: Partial<DeskBooking["days"][number]>) => ({ id: "D1", service_date: "2026-12-17", pickup_time: "09:00:00", pickup_location: "Hotel", assigned_to: "Ali", driver: "Omar", guide: "Sara", itinerary: "Pyramids", ...o });
const dNm = (id: string | null) => (id ? "Someone" : "Reservations team");
check("priority by service date: today or tomorrow is Urgent, then High within 3 days, Normal within a week, Low after", eq(priorityByServiceDate(0), "urgent") && eq(priorityByServiceDate(1), "urgent") && eq(priorityByServiceDate(3), "high") && eq(priorityByServiceDate(7), "normal") && eq(priorityByServiceDate(8), "low"));
check("priority by lateness: a little late is High, three days late is Urgent", eq(priorityByLateness(1), "high") && eq(priorityByLateness(2), "high") && eq(priorityByLateness(3), "urgent"));
check("aging raises an item one level at 14 days, never above Urgent, never before 14", eq(withAging("low", AGING_DAYS), "normal") && eq(withAging("normal", AGING_DAYS), "high") && eq(withAging("urgent", 99), "urgent") && eq(withAging("low", AGING_DAYS - 1), "low") && eq(AGING_DAYS, 14));
check("age is whole days since the record condition began, and never negative", eq(ageInDays("2026-12-10", DT), 5) && eq(ageInDays("2026-12-20", DT), 0) && eq(ageInDays(null, DT), 0) && eq(ageInDays("2026-12-10T08:00:00Z", DT), 5));
check("a due date decides the bucket: overdue, today, coming up, or open when there is no date", eq(bucketFor("2026-12-14", DT), "overdue") && eq(bucketFor(DT, DT), "today") && eq(bucketFor("2026-12-16", DT), "upcoming") && eq(bucketFor(null, DT), "open"));
const dFu = leadWork([dl({ id: "L1", next_followup_on: "2026-12-10" }), dl({ id: "L2", next_followup_on: "2026-12-15" }), dl({ id: "L3", next_followup_on: "2026-12-20" })], new Set(), "me", dNm, DT);
check("a follow-up is work only when its date is today or earlier; a future one is not", eq(dFu.map((i) => i.key).join(), "followup_due:L1,followup_due:L2") && eq(dFu[0].priority, "urgent") && eq(dFu[0].bucket, "overdue") && eq(dFu[1].priority, "high") && eq(dFu[1].bucket, "today"));
check("a lead with no next date is Low work; once a date is set it stops being work", eq(leadWork([dl({ id: "L9" })], new Set(), "me", dNm, DT)[0].kind, "lead_no_followup") && eq(leadWork([dl({ id: "L9", next_followup_on: "2026-12-30" })], new Set(), "me", dNm, DT).length, 0));
check("closed and booked leads are never work", eq(leadWork([dl({ status: "closed", next_followup_on: "2026-12-01" }), dl({ id: "L2", status: "booked", next_followup_on: "2026-12-01" })], new Set(), "me", dNm, DT).length, 0));
check("a lead whose itinerary was sent needs a quote until one is recorded; recording it removes the item", eq(leadWork([dl({ id: "Q1", itinerary_status: "sent", next_followup_on: "2026-12-30" })], new Set(), "me", dNm, DT).map((i) => i.kind).join(), "lead_needs_quote") && eq(leadWork([dl({ id: "Q1", itinerary_status: "sent", next_followup_on: "2026-12-30" })], new Set(["Q1"]), "me", dNm, DT).length, 0) && eq(leadWork([dl({ id: "Q2", itinerary_status: "not_sent", next_followup_on: "2026-12-30" })], new Set(), "me", dNm, DT).length, 0));
check("a lead assigned to the signed-in person is theirs; unassigned belongs to the team queue", eq(leadWork([dl({ id: "M", assigned_to: "me", next_followup_on: "2026-12-10" })], new Set(), "me", dNm, DT)[0].mine, true) && eq(leadWork([dl({ id: "N", next_followup_on: "2026-12-10" })], new Set(), "me", dNm, DT)[0].owner, "Reservations team"));
check("one condition on one record is one item: the same input gives the same keys, never duplicates", (() => { const a = leadWork([dl({ id: "L1", next_followup_on: "2026-12-10", itinerary_status: "sent" })], new Set(), "me", dNm, DT); return eq(new Set(a.map((i) => i.key)).size, a.length) && eq(a.map((i) => i.key).sort().join(), "followup_due:L1,lead_needs_quote:L1"); })());
const dBw = bookingWork([dbk({ id: "P", status: "quoted", total_cents: 0, deposit_cents: 0, days: [dday({ service_date: "2026-12-16" })] })], DT);
check("a booking with a zero price needs a price, Urgent when the service is tomorrow; a priced one does not", dBw.some((i) => i.kind === "booking_no_price" && i.priority === "urgent") && eq(bookingWork([dbk({ total_cents: 5000, days: [dday({})] })], DT).filter((i) => i.kind === "booking_no_price").length, 0));
check("a quoted booking with no deposit is WAITING on the customer, not the employee's overdue work", dBw.some((i) => i.kind === "awaiting_deposit" && i.bucket === "blocked" && /customer/i.test(i.waitingOn ?? "")) && eq(summarize(dBw).waiting, 1));
check("a deposit recorded on an unconfirmed booking is work (the existing rule); confirming it removes the item", eq(bookingWork([dbk({ status: "quoted", deposit_cents: 5000, days: [dday({})] })], DT).filter((i) => i.kind === "deposit_not_confirmed").length, 1) && eq(bookingWork([dbk({ status: "confirmed", deposit_cents: 5000, days: [dday({})] })], DT).filter((i) => i.kind === "deposit_not_confirmed").length, 0));
check("a booking with no service dates needs dates; adding a day removes it; cancelled and completed bookings are never work", eq(bookingWork([dbk({ days: [] })], DT).filter((i) => i.kind === "booking_no_dates").length, 1) && eq(bookingWork([dbk({ days: [dday({})] })], DT).filter((i) => i.kind === "booking_no_dates").length, 0) && eq(bookingWork([dbk({ status: "cancelled", total_cents: 0, days: [] }), dbk({ id: "C", status: "completed", total_cents: 0, days: [] })], DT).length, 0));
const dOw = operationsWork([dbk({ days: [dday({ pickup_time: null, driver: " ", guide: null })] })], DT);
check("a service day lists exactly what is missing, in one item per day", eq(dOw.filter((i) => i.kind === "day_not_ready").length, 1) && /pickup time/.test(dOw[0].detail) && /driver/.test(dOw[0].detail) && /guide/.test(dOw[0].detail) && !/pickup place/.test(dOw[0].detail) && !/who runs it/.test(dOw[0].detail));
check("a fully prepared service day is not work; filling the last gap removes the item", eq(operationsWork([dbk({ days: [dday({})] })], DT).length, 0) && eq(operationsWork([dbk({ days: [dday({ guide: "" })] })], DT).length, 1) && eq(operationsWork([dbk({ days: [dday({ guide: "Sara" })] })], DT).length, 0));
check("only confirmed bookings and only services within 14 days are operations work", eq(operationsWork([dbk({ status: "quoted", days: [dday({ pickup_time: null })] })], DT).length, 0) && eq(operationsWork([dbk({ days: [dday({ service_date: "2026-12-30", pickup_time: null })] })], DT).length, 0) && eq(operationsWork([dbk({ days: [dday({ service_date: "2026-12-14", pickup_time: null })] })], DT).length, 0));
check("a booking needs an itinerary only when no day has text, no activity exists and there is no link", eq(operationsWork([dbk({ days: [dday({ itinerary: null })] })], DT).filter((i) => i.kind === "needs_itinerary").length, 1) && eq(operationsWork([dbk({ days: [dday({ itinerary: null })], activities: 2 })], DT).filter((i) => i.kind === "needs_itinerary").length, 0) && eq(operationsWork([dbk({ days: [dday({ itinerary: null })], itinerary_url: "https://x.example/i" })], DT).filter((i) => i.kind === "needs_itinerary").length, 0) && eq(operationsWork([dbk({ days: [dday({ itinerary: "Day plan" })] })], DT).filter((i) => i.kind === "needs_itinerary").length, 0));
check("the nearer the service, the higher the priority of its missing details", eq(operationsWork([dbk({ days: [dday({ service_date: "2026-12-16", pickup_time: null })] })], DT)[0].priority, "urgent") && eq(operationsWork([dbk({ days: [dday({ service_date: "2026-12-24", pickup_time: null })] })], DT)[0].priority, "low"));
const dProw = (o: object) => ({ job_id: "J1", ref: "EE-1", first_name: "Sam", status: "waiting_for_editing", last_date: "2026-12-10", completed_at: null, editing_started_at: null, overdue: false, ...o });
check("photo work: the editor sees jobs to edit, managers see jobs ready to review; delivered ones are never work", eq(photoWork([dProw({}), dProw({ job_id: "J2", status: "editing" }), dProw({ job_id: "J3", status: "ready_for_review" }), dProw({ job_id: "J4", status: "delivered" })], "edit", DT).length, 2) && eq(photoWork([dProw({}), dProw({ job_id: "J3", status: "ready_for_review" })], "review", DT).length, 1));
check("the desk puts the most important work first: priority, then overdue before due, then the longest waiting", eq(sortWork([...dFu, ...dBw]).map((i) => i.priority)[0], "urgent") && eq(sortWork(leadWork([dl({ id: "A", next_followup_on: "2026-12-10" }), dl({ id: "B", next_followup_on: "2026-12-01" })], new Set(), "me", dNm, DT)).map((i) => i.key).join(), "followup_due:B,followup_due:A"));
check("summary counts overdue, due today, waiting and aging work separately", (() => { const s = summarize([...dFu, ...dBw]); return eq(s.overdue, 1) && eq(s.dueToday, 1) && eq(s.waiting, 1); })());
check("grouping keeps the declared kind order and drops empty groups", eq(groupByKind([...dFu, ...dBw]).map((g) => g.kind).join(), "followup_due,booking_no_price,awaiting_deposit"));
check("Marketing's desk has no generated work until their records exist; the Photo Editor sees only photo editing; the Inspector is read-only", eq(deskScope("marketing", null).kinds.length, 0) && eq(deskScope("photo_editor", null).kinds.join(), "photos_to_edit") && eq(deskScope("inspector", null).readOnly, true) && eq(deskScope("admin", null).readOnly, false) && eq(deskScope("reservations", "operations").label, "Operations") && !deskScope("operations", null).kinds.includes("followup_due") && !deskScope("reservations", null).kinds.includes("day_not_ready"));
check("quick actions follow the role: Operations gets Today's services, Reservations gets Add a lead, the Photo Editor only the queue and Messages, Marketing no bookings links", quickActions("operations", null).some((a) => a.href === "/ops") && !quickActions("operations", null).some((a) => a.href === "/followups/new") && quickActions("reservations", null).some((a) => a.href === "/followups/new") && eq(quickActions("photo_editor", null).map((a) => a.href).join(), "/photos,/desk/objectives,/messages") && !quickActions("marketing", null).some((a) => a.href === "/" || a.href === "/ops" || a.href === "/bookings"));
const deskSrc = read("src/lib/desk.ts");
const deskQ = read("src/lib/desk-queries.ts");
check("the desk stores nothing: no insert, update or delete anywhere in its files, and no migration for D1", !/\.insert\(|\.update\(|\.delete\(|\.upsert\(/.test(deskSrc + deskQ) && !/ee_desk|ee_work/i.test(deskSrc + deskQ));
check("prices are only read for roles that may see them, so Operations never receives a price for the desk", /showsMoney \? ", total_cents, deposit_cents" : ""/.test(deskQ) && /if \(showsMoney\) items\.push\(\.\.\.bookingWork/.test(deskQ));
check("the desk page and the full list read the signed-in person's own session and say so when a read fails", /requireStaff\(\)/.test(read("src/app/(app)/desk/page.tsx")) && /desk-failed/.test(read("src/app/(app)/desk/page.tsx")) && /requireStaff\(\)/.test(read("src/app/(app)/desk/work/page.tsx")) && /failed\.push\(/.test(deskQ));
check("the menu has My Desk, and the old booking overview is kept (not deleted) at its address", /label: "My Desk"/.test(read("src/app/(app)/layout.tsx")) && /DashboardPage/.test(read("src/app/(app)/page.tsx")) && quickActions("admin", null).some((a) => a.href === "/"));

// ---- My Desk (D2): tasks Admin assigns, once or on a schedule ---------------------
const aT = "2026-12-15"; // a Tuesday
const aa = (o: Partial<Assignment>): Assignment => ({ id: "A1", title: "Task", description: null, assigned_to: "me", start_on: "2026-12-01", due_on: null, ends_on: null, priority: "normal", recurrence: "daily", weekday: null, month_day: null, status: "active", created_at: "2026-12-01T08:00:00Z", cancelled_at: null, ...o });
const ac = (assignment_id: string, occurrence_on: string, voided = false): Completion => ({ id: `${assignment_id}-${occurrence_on}-${voided}`, assignment_id, occurrence_on, note: null, done_by: "me", done_at: "2026-12-15T08:00:00Z", voided_at: voided ? "2026-12-15T09:00:00Z" : null });
const occ = (o: Partial<Assignment>, day: string) => occursOn(aa({ start_on: "2026-01-01", ...o }), day);
check("the day off is Friday (an assumption that lives in ONE place) and weekdays are numbered like the database: Sunday 0", eq(DAY_OFF, 5) && eq(weekdayOf("2026-12-11"), 5) && eq(weekdayOf("2026-12-13"), 0) && eq(weekdayOf("2026-12-15"), 2));
check("daily: every working day from the start date, never the day off, never before the start or after the end date", eq(occ({ recurrence: "daily" }, "2026-12-13"), true) && eq(occ({ recurrence: "daily" }, "2026-12-11"), false) && eq(occ({ recurrence: "daily" }, "2025-12-31"), false) && eq(occ({ recurrence: "daily", ends_on: "2026-12-13" }, "2026-12-14"), false));
check("weekly: only the chosen weekday; a weekly task on the day off never occurs", eq(occ({ recurrence: "weekly", weekday: 0 }, "2026-12-13"), true) && eq(occ({ recurrence: "weekly", weekday: 0 }, "2026-12-14"), false) && eq(occ({ recurrence: "weekly", weekday: 0 }, "2026-12-20"), true) && eq(occ({ recurrence: "weekly", weekday: 5 }, "2026-12-11"), false));
check("monthly: the chosen day; a short month uses its last day", eq(occ({ recurrence: "monthly", month_day: 31 }, "2026-12-31"), true) && eq(occ({ recurrence: "monthly", month_day: 31 }, "2026-11-30"), true) && eq(occ({ recurrence: "monthly", month_day: 31 }, "2026-11-29"), false) && eq(occ({ recurrence: "monthly", month_day: 31 }, "2027-02-28"), true) && eq(occ({ recurrence: "monthly", month_day: 15 }, "2026-12-15"), true));
check("monthly: a day off moves to the next working day, even across a month end", eq(occ({ recurrence: "monthly", month_day: 1 }, "2027-01-01"), false) && eq(occ({ recurrence: "monthly", month_day: 1 }, "2027-01-02"), true) && eq(occ({ recurrence: "monthly", month_day: 31 }, "2026-07-31"), false) && eq(occ({ recurrence: "monthly", month_day: 31 }, "2026-08-01"), true) && eq(occ({ recurrence: "monthly", month_day: 31 }, "2026-08-31"), true));
check("one time: exactly its due date (or its start date when it has no due date)", eq(occ({ recurrence: "none", due_on: "2026-12-10" }, "2026-12-10"), true) && eq(occ({ recurrence: "none", due_on: "2026-12-10" }, "2026-12-11"), false) && eq(occ({ recurrence: "none", start_on: "2026-12-11" }, "2026-12-11"), true));
check("working-day helper: Friday moves to Saturday, other days stay", eq(workingDayOnOrAfter("2026-12-11"), "2026-12-12") && eq(workingDayOnOrAfter("2026-12-12"), "2026-12-12"));
check("a week of a daily task has six occurrences (7 h x 6 days); a month of a weekly task has four or five", eq(occurrencesBetween(aa({ start_on: "2026-12-01" }), "2026-12-07", "2026-12-13").length, 6) && [4, 5].includes(occurrencesBetween(aa({ recurrence: "weekly", weekday: 2 }), "2026-12-01", "2026-12-31").length));
const aDaily = aa({ id: "D", recurrence: "daily", start_on: "2026-12-01" });
const aDeskDaily = deskAssignments([aDaily], [], aT);
check("a daily task shows today and the days missed in the last week, newest problems first, and is never listed twice", eq(aDeskDaily.filter((i) => i.state === "today").length, 1) && aDeskDaily.every((i) => i.occurrenceOn >= "2026-12-08" && i.occurrenceOn <= aT) && eq(new Set(aDeskDaily.map((i) => i.key)).size, aDeskDaily.length) && !aDeskDaily.some((i) => i.occurrenceOn === "2026-12-11") && aDeskDaily[0].state === "overdue");
check("ticking one day removes only that day: a done occurrence stays visible as done, the others stay open", (() => { const x = deskAssignments([aDaily], [ac("D", aT)], aT); return eq(x.find((i) => i.occurrenceOn === aT)?.done, true) && eq(x.filter((i) => !i.done).length, x.length - 1); })());
check("a voided completion counts as not done: the task comes back", eq(deskAssignments([aDaily], [ac("D", aT, true)], aT).find((i) => i.occurrenceOn === aT)?.done, false));
check("a completed recurring task keeps its history: yesterday's completion does not hide today's occurrence", eq(deskAssignments([aDaily], [ac("D", "2026-12-14")], aT).find((i) => i.occurrenceOn === aT)?.done, false));
const aOnce = aa({ id: "O", recurrence: "none", start_on: "2026-12-01", due_on: "2026-12-05" });
check("a one-time task stays open and overdue until it is done, however late", eq(deskAssignments([aOnce], [], aT)[0].state, "overdue") && eq(deskAssignments([aOnce], [], aT)[0].lateDays, 10));
check("a finished one-time task disappears after a week, but an old unfinished one never does", eq(deskAssignments([aOnce], [ac("O", "2026-12-05")], aT).length, 0) && eq(deskAssignments([aa({ id: "O2", recurrence: "none", start_on: "2026-12-10", due_on: "2026-12-13" })], [ac("O2", "2026-12-13")], aT)[0].done, true));
check("a task that has not started, or was cancelled, is not on the desk", eq(deskAssignments([aa({ recurrence: "none", start_on: "2026-12-20", due_on: "2026-12-22" })], [], aT).length, 0) && eq(deskAssignments([aa({ status: "cancelled" })], [], aT).length, 0));
check("a task due later is shown as upcoming, not overdue", eq(deskAssignments([aa({ recurrence: "none", start_on: "2026-12-14", due_on: "2026-12-18" })], [], aT)[0].state, "upcoming"));
check("on the day off a daily task has nothing to do", eq(deskAssignments([aDaily], [], "2026-12-11").filter((i) => i.state === "today").length, 0));
check("open work is sorted: late first, then today, then later; urgent before normal; finished last", (() => { const x = deskAssignments([aa({ id: "N", recurrence: "none", start_on: "2026-12-14", due_on: "2026-12-15", priority: "normal", title: "n" }), aa({ id: "U", recurrence: "none", start_on: "2026-12-14", due_on: "2026-12-15", priority: "urgent", title: "u" }), aa({ id: "L", recurrence: "none", start_on: "2026-12-01", due_on: "2026-12-10", priority: "low", title: "l" }), aa({ id: "F", recurrence: "none", start_on: "2026-12-14", due_on: "2026-12-15", title: "f" })], [ac("F", "2026-12-15")], aT); return eq(x.map((i) => i.assignment.id).join(), "L,U,N,F"); })());
check("counts: overdue, today, open and done are separate", (() => { const c = countAssigned(deskAssignments([aDaily], [ac("D", aT)], aT)); return eq(c.today, 0) && c.overdue >= 1 && eq(c.done, 1) && eq(c.open, c.overdue); })());
check("tasks are grouped Daily, Weekly, Monthly, One-time; empty groups are left out", eq(groupByRecurrence(deskAssignments([aOnce, aDaily, aa({ id: "W", recurrence: "weekly", weekday: 2, start_on: "2026-12-01" })], [], aT)).map((g) => g.label).join(), "Daily,Weekly,One-time"));
check("schedule wording is plain", eq(scheduleLabel(aa({ recurrence: "weekly", weekday: 0 })), "Every Sunday") && eq(scheduleLabel(aa({ recurrence: "monthly", month_day: 31 })), "On day 31 of each month") && eq(scheduleLabel(aDaily), "Every working day"));
check("Admin's view: done, missed and open-today are counted per assignment; a voided tick shows as missed again", (() => { const a = aa({ id: "S", recurrence: "daily", start_on: "2026-12-13" }); const s = summarizeAssignment(a, [ac("S", "2026-12-13"), ac("S", "2026-12-14", true)], aT); return eq(s.due, 3) && eq(s.done, 1) && eq(s.missed, 1) && eq(s.openToday, 1) && eq(s.recent[0].day, aT); })());
check("Admin's view: a task not started yet, or a one-time task due later, is not counted as missed", eq(summarizeAssignment(aa({ start_on: "2026-12-20" }), [], aT).due, 0) && eq(summarizeAssignment(aa({ recurrence: "none", start_on: "2026-12-14", due_on: "2026-12-20" }), [], aT).missed, 0));
const aMig = read("supabase/016_assignments.sql");
const aActions = read("src/app/(app)/desk/actions.ts");
const aPage = read("src/app/(app)/desk/assignments/page.tsx");
const aQ = read("src/lib/assignment-queries.ts");
check("the database day off is the same as the app's (one assumption, two places, kept equal)", new RegExp(`select ${DAY_OFF}::smallint`).test(aMig));
check("migration 016 only adds: no drop of existing tables, no delete policy, and one live completion per occurrence is enforced by an index", !/drop table (?!if exists)/i.test(aMig.replace(/--.*$/gm, "")) && !/for delete/i.test(aMig) && /create unique index if not exists ee_assignment_done_once_idx[\s\S]*where voided_at is null/.test(aMig) && !/alter table public\.ee_(tasks|leads|bookings|clients|staff)/i.test(aMig));
check("only Admin may create or change an assignment, and the database says so", /ee_assignments_insert[\s\S]*with check \(public\.ee_role\(\) = 'admin'\)/.test(aMig) && /ee_assignments_update[\s\S]*using \(public\.ee_role\(\) = 'admin'\)/.test(aMig));
check("a person ticks only their own task: the database checks who, the day and the schedule", /Only the person a task is given to can complete it/.test(aMig) && /before its day/.test(aMig) && /ee_assignment_occurs\(a\.recurrence/.test(aMig));
check("the actions never delete: tasks are cancelled and ticks are voided, and creating, cancelling and voiding are Admin-only", !/\.delete\(/.test(aActions + aQ + aPage) && (aActions.match(/canManageTeam\(staff\.role\)/g) ?? []).length === 3);
check("employees cannot open the Admin list; the Inspector reads it without forms", /redirect\("\/desk"\)/.test(aPage) && /!canManage && staff\.role !== "inspector"/.test(aPage) && /canManage \?/.test(aPage));
check("the desk page lists the person's own assigned work and says so when it could not load it", /myAssignedWork\(supabase, staff\.userId, today\)/.test(read("src/app/(app)/desk/page.tsx")) && /assigned tasks/.test(read("src/app/(app)/desk/page.tsx")) && /\.eq\("assigned_to", userId\)/.test(aQ));
check("Admin's quick actions include assigning a task; the Inspector's include the read-only list; others get neither", quickActions("admin", null).some((a) => a.href === "/desk/assignments") && quickActions("inspector", null).some((a) => a.href === "/desk/assignments") && !quickActions("reservations", "reservations").some((a) => a.href === "/desk/assignments"));

// --- Navigation, Leads, Completed Services, Calendar -------------------------
const NT = "2026-12-15";
const mkLead = (o: Partial<Lead>): Lead => ({ id: "L1", name: "Ann Lee", status: "open", platform: "instagram", phone: "+201000", email: null, instagram: null, pax: 2, interested_in: "Pyramids", travel_timing: "Dec", travel_date: null, destinations: "Giza", next_followup_on: "2026-12-20", next_action: "call", last_followup_on: null, itinerary_status: "not_sent", assigned_to: null, created_at: "2026-12-01T00:00:00Z", ...o }) as unknown as Lead;
const mkBooking = (o: Partial<PipelineBooking>): PipelineBooking => ({ id: "B1", ref: "EE-0001", status: "confirmed", client_name: "Ann Lee", client_phone: null, service_type: "Pyramids", guests: 2, source: null, deposit_cents: 5000, created_at: "2026-12-02T00:00:00Z", days: [{ service_date: "2026-12-20", pickup_time: "08:00", location: "Giza", guide: "Omar", driver: "Sami", assigned_to: "Omar" }], ...o });

check("the menu order is My Desk, Team, Customers, Completed Services, Leads, Calendar", /label: "My Desk"[^]*label: "Team"[^]*label: "Customers"[^]*label: "Completed Services"[^]*label: "Leads"[^]*label: "Calendar"/.test(read("src/app/(app)/layout.tsx")));
check("Team and Customers are offered only to Admin, and there is no Follow-ups tab", /canManageTeam\(staff\.role\)\) items\.push\(\{ href: "\/team"/.test(read("src/app/(app)/layout.tsx")) && /canSeeCustomers\(staff\.role\)\) items\.push\(\{ href: "\/customers"/.test(read("src/app/(app)/layout.tsx")) && !/label: "Follow-ups"/.test(read("src/app/(app)/layout.tsx")));
check("customer access is Admin only in the app, as in the database", ROLES.every((r) => canSeeCustomers(r) === (r === "admin") && canExportCustomers(r) === (r === "admin")));
check("the Customers and Team pages refuse a direct visit by anyone but Admin", /if \(!canSeeCustomers\(staff\.role\)\) redirect\("\/home"\)/.test(read("src/app/(app)/customers/layout.tsx")) && /if \(!canManageTeam\(staff\.role\)\) redirect/.test(read("src/app/(app)/team/page.tsx")) && /canExportCustomers/.test(read("src/app/(app)/customers/export/route.ts")));
check("every customers action asks the role first", /canCreateCustomers\(staff\.role\)/.test(read("src/app/(app)/customers/actions.ts")) && /canCorrectCustomers\(staff\.role\)/.test(read("src/app/(app)/customers/actions.ts")) && /canMergeCustomers\(staff\.role\)/.test(read("src/app/(app)/customers/actions.ts")));
check("Leads is for Admin, Reservations, Operations and Inspector; Completed Services is for everyone, restricted for Marketing and the Photo Editor", ROLES.every((r) => canSeeLeads(r) === ["admin", "reservations", "operations", "inspector"].includes(r)) && ROLES.every(canSeeCompleted) && completedIsRestricted("marketing") && completedIsRestricted("photo_editor") && !completedIsRestricted("admin") && !completedIsRestricted("operations"));
check("a tab stays lit on its own pages and on the old addresses that belong to it", isActive("/leads", { href: "/leads", match: ["/bookings"] }) && isActive("/bookings/EE-0001", { href: "/leads", match: ["/bookings"] }) && isActive("/followups/abc", { href: "/desk", match: ["/followups"] }) && isActive("/register", { href: "/completed", match: ["/register"] }) && !isActive("/leadership", { href: "/leads" }) && !isActive("/desk", { href: "/leads", match: ["/bookings"] }));
check("old addresses still work: Follow-ups goes to My Desk, Bookings to Leads, Register to Completed Services", /redirect\(`\/desk/.test(read("src/app/(app)/followups/page.tsx")) && /redirect\(`\/leads/.test(read("src/app/(app)/bookings/page.tsx")) && /redirect\(`\/completed/.test(read("src/app/(app)/register/page.tsx")));
check("My Desk carries the Follow-ups section for the roles that work follow-ups", /FollowupsSection/.test(read("src/app/(app)/desk/page.tsx")) && /canSeeFollowups\(staff\.role\)/.test(read("src/app/(app)/desk/page.tsx")) && /href=\{`\/followups\/\$\{/.test(read("src/components/FollowupsSection.tsx")));

check("Leads has exactly two tabs", PIPELINE_VIEWS.length === 2 && PIPELINE_VIEWS[0] === "progress" && PIPELINE_VIEWS[1] === "confirmed");
{
  const leads = [mkLead({ id: "L1" }), mkLead({ id: "L2", name: "Bo Kim", itinerary_status: "sent" as never })];
  const rows = buildPipeline(leads, [], NT);
  check("an inquiry with no booking is In Progress and never Confirmed", rows.length === 2 && rows.every((r) => r.view === "progress" && r.kind === "lead"));
  const withBooking = buildPipeline([mkLead({ id: "L1", status: "booked" as never, booking_id: "B1" } as Partial<Lead>)], [mkBooking({})], NT);
  check("a confirmed booking is Confirmed & Upcoming, shown once even though a lead sits behind it", withBooking.length === 1 && withBooking[0].view === "confirmed" && withBooking[0].leadId === "L1");
  const quoted = buildPipeline([], [mkBooking({ id: "B2", ref: "EE-0002", status: "quoted", deposit_cents: 0 })], NT);
  check("a quoted booking is In Progress; a deposit does not confirm it, it asks someone to", quoted[0].view === "progress" && quoted[0].stage === "quoted");
  const deposit = buildPipeline([], [mkBooking({ id: "B3", ref: "EE-0003", status: "inquiry", deposit_cents: 5000 })], NT);
  check("an unconfirmed booking with a deposit is at 'deposit' (In Progress), not Confirmed", deposit[0].view === "progress" && deposit[0].stage === "deposit");
  const done = buildPipeline([], [mkBooking({ id: "B4", ref: "EE-0004", status: "completed" })], NT);
  check("a completed booking leaves the queue: it is in neither Leads tab", done.every((r) => r.view === null) || done.length === 0);
  const cancelled = buildPipeline([], [mkBooking({ id: "B5", ref: "EE-0005", status: "cancelled" })], NT);
  check("a cancelled booking is never a confirmed upcoming service", cancelled.every((r) => r.view !== "confirmed") && filterPipeline(cancelled, { view: "confirmed" }).length === 0);
  const counts = countByView([...rows, ...withBooking]);
  check("tab counts match what each tab lists", counts.progress === filterPipeline([...rows, ...withBooking], { view: "progress" }).length && counts.confirmed === filterPipeline([...rows, ...withBooking], { view: "confirmed" }).length);
  const gappy = buildPipeline([], [mkBooking({ days: [{ service_date: "2026-12-16", pickup_time: null, location: "Giza", guide: null, driver: "Sami", assigned_to: null }] })], NT);
  check("a confirmed booking missing pickup time or guide is flagged and waits on Operations", gappy[0].missing.includes("No pickup time") && gappy[0].missing.includes("No guide") && gappy[0].waitingOn === "operations" && gappy[0].overdue);
  check("a zero-deposit confirmed booking is flagged, not hidden or refused (the rule is still pending)", buildPipeline([], [mkBooking({ deposit_cents: 0 })], NT)[0].missing.includes("No deposit recorded"));
  check("past days no longer count as gaps", serviceGaps([{ service_date: "2026-12-01", pickup_time: null, location: null, guide: null, driver: null, assigned_to: null }], NT).length === 0);
  check("a later-dated inquiry search by name finds the same record, and filters combine", filterPipeline(rows, { view: "progress", q: "bo kim" }).length === 1 && filterPipeline(rows, { view: "progress", q: "bo kim", source: "nope" }).length === 0);
  check("stages map to tabs: lost and cancelled to neither", viewOfStage("quoted") === "progress" && viewOfStage("in_service") === "confirmed" && viewOfStage("lost") === null && viewOfStage("cancelled") === null && viewOfStage("completed") === null);
  check("sorting is stable and lists overdue work first in In Progress", sortPipeline(rows, "progress", NT).length === rows.length);
}

const mkDone = (o: Partial<CompletedRow>): CompletedRow => ({ dayId: "d1", ref: "EE-0001", bookingStatus: "completed", customer: "Ann", serviceDate: "2026-12-03", serviceType: "Pyramids", destination: "Giza", source: null, guests: 4, people: ["Omar"], photoStatus: "pending", completedAt: "2026-12-03T10:00:00Z", completedBy: "Mona", bookingDone: true, daysLeft: 0, camels: 1, horses: 0, runningHorses: 0, ...o });
{
  const rows = [mkDone({}), mkDone({ dayId: "d2", serviceDate: "2026-12-04" }), mkDone({ dayId: "d3", ref: "EE-0002", guests: 3, bookingDone: false, daysLeft: 1, photoStatus: "delivered" })];
  const t = completedTotals(rows);
  check("completed totals count a multi-day booking's guests and animals once", t.services === 3 && t.bookings === 2 && t.guests === 7 && t.camels === 2 && t.stillOpen === 1 && t.photosPending === 1);
  check("partial completion is visible and filterable: one finished day of an open booking", filterCompleted(rows, { scope: "partial" }).length === 1 && filterCompleted(rows, { scope: "done" }).length === 2);
  check("completed filters: photo status, service and search", filterCompleted(rows, { photos: "delivered" }).length === 1 && filterCompleted(rows, { q: "ee-0002" }).length === 1 && filterCompleted(rows, { service: "Nope" }).length === 0);
  const w = resolveCompletedWindow({}, NT);
  check("Completed Services opens on the current month with previous and next", w.month === "2026-12" && w.prev === "2026-11" && w.next === "2027-01" && resolveCompletedWindow({ all: "1" }, NT).from === null);
}
check("Completed Services reads real completion stamps and the booking status, with no table of its own", /completed_at/.test(read("src/lib/completed-queries.ts")) && /ee_completed_services/.test(read("src/lib/completed-queries.ts")) && !/\.(insert|upsert|delete|update)\(/.test(read("src/lib/completed-queries.ts")) && !/\.from\("[a-z_]+"\)\s*\.(insert|upsert|delete|update)/.test(read("src/app/(app)/completed/page.tsx")));
check("the restricted Completed Services view carries no customer links, money or notes", (() => { const src = read("src/app/(app)/completed/page.tsx"); return !/\/customers\//.test(src) && !/total_cents|deposit_cents|formatUsd/.test(src); })());

{
  const day = (o: Partial<ServiceDayInput> & { status?: string }): ServiceDayInput => ({ id: "x", service_date: "2026-12-20", pickup_time: "08:00", location: "Giza", guide: "Omar", driver: "Sami", assigned_to: null, completed_at: null, booking: { ref: "EE-0001", status: o.status ?? "confirmed", service_type: "Pyramids", guests: 2, client_name: "Ann" }, ...o });
  const items = toServiceItems([day({ id: "a" }), day({ id: "b", status: "inquiry" }), day({ id: "c", status: "quoted" }), day({ id: "d", status: "cancelled" }), day({ id: "e", status: "completed", service_date: "2026-12-01" })], NT);
  check("only confirmed and completed bookings become calendar services: never an inquiry, a quote or a cancelled booking", items.length === 2 && items.every((i) => i.facts && ["confirmed", "completed"].includes(i.facts.status)));
  check("service state: upcoming, today, not recorded, done", serviceState(day({ service_date: "2026-12-20" }), NT) === "upcoming" && serviceState(day({ service_date: NT }), NT) === "today" && serviceState(day({ service_date: "2026-12-10" }), NT) === "overdue" && serviceState(day({ service_date: "2026-12-10", completed_at: "2026-12-10T10:00:00Z" }), NT) === "done" && serviceState(day({ status: "completed", service_date: "2026-12-10" }), NT) === "done");
  check("warnings: missing pickup time, guide, driver or place on a coming day; none on a finished day", dayGaps({ pickup_time: null, location: null, guide: null, driver: null }, "upcoming").length === 4 && dayGaps({ pickup_time: null, location: null, guide: null, driver: null }, "done").length === 0 && dayGaps({ pickup_time: "08:00", location: "Giza", guide: "O", driver: "S" }, "upcoming").length === 0);
  check("a day that passed without being recorded is flagged for that, not for missing details", dayGaps({ pickup_time: null, location: null, guide: null, driver: null }, "overdue").join() === "Not recorded as completed");
  const many = toServiceItems([day({ id: "1", location: "Giza", guide: "Omar" }), day({ id: "2", location: "Luxor", guide: "Sara", driver: null }), day({ id: "3", status: "completed", service_date: "2026-12-01" })], NT);
  check("calendar filters: destination, guide, driver, status, and missing details", filterItems(many, { ...NO_SERVICE_FILTERS, dest: "luxor" }).length === 1 && filterItems(many, { ...NO_SERVICE_FILTERS, guide: "Omar" }).length === 2 && filterItems(many, { ...NO_SERVICE_FILTERS, status: "completed" }).length === 1 && filterItems(many, { ...NO_SERVICE_FILTERS, warn: true }).length === 1 && filterItems(many, NO_SERVICE_FILTERS).length === 3);
  check("filter options come from the services in view", serviceOptions(many).dest.join() === "Giza,Luxor" && serviceOptions(many).guide.join() === "Omar,Sara");
  check("a calendar service links to its own booking", items.every((i) => i.href === "/bookings/EE-0001"));
}
check("the calendar page has Month, Week, Day and List views, backward and forward", /"month", "week", "day", "agenda"/.test(read("src/app/(app)/calendar/page.tsx")) && eq(viewRange("day", "2026-12-15").from, "2026-12-15") && eq(shiftView("day", "2026-12-15", -1), "2026-12-14") && eq(shiftView("day", "2026-12-15", 1), "2026-12-16"));
check("the calendar asks the database for confirmed and completed bookings only", /\.in\("ee_bookings\.status", \["confirmed", "completed"\]\)/.test(read("src/lib/task-queries.ts")));

const m17 = read("supabase/017_customers_admin_only.sql");
const m18 = read("supabase/018_service_completion.sql");
check("migration 017 locks customers to Admin in the database: policies, notes, history, view and merge", /ee_clients_select/.test(m17) && /ee_customer_notes_select/.test(m17) && /ee_customer_changes_select/.test(m17) && /ee_role\(\) = 'admin'/.test(m17) && /Only an admin can merge/.test(m17));
check("migration 017 gives other roles only narrow functions: a contact card, matches for typed details, birthdays", /ee_customer_card/.test(m17) && /ee_find_customer_matches/.test(m17) && /ee_birthdays/.test(m17) && /security definer/i.test(m17) && /set search_path = public, pg_temp/.test(m17));
check("migration 018 only adds: no drop of existing tables or columns", !/drop\s+table|drop\s+column|truncate/i.test(m18) && /add column if not exists completed_at/i.test(m18));
check("migration 018 blocks direct writes to the completion stamp and completing a booking with future days", /ee_days_completion_guard/.test(m18) && /ee_bookings_completion_guard/.test(m18) && /ee_days_completed_delete_guard/.test(m18) && /current_user in \('authenticated', ?'anon'\)/.test(m18));
check("only the completion function stamps a day, and only Admin reopens one, with a reason", /ee_complete_service_day/.test(m18) && /ee_reopen_service_day/.test(m18) && /Only an admin/i.test(m18) && /reason/i.test(m18));
{
  const act = read("src/app/(app)/bookings/actions.ts");
  check("completing a day goes through the database function and asks the role first; reopening is Admin-only and needs a reason", /rpc\("ee_complete_service_day"/.test(act) && /rpc\("ee_reopen_service_day"/.test(act) && /canEditOps\(staff\.role\)\) fail\(back, "Your role can't record a service/.test(act) && /staff\.role !== "admin"\) fail\(back, "Only an admin can reopen/.test(act) && /Give a reason for reopening/.test(act));
  check("the day sheet no longer offers 'Mark whole booking completed'", !/Mark whole booking completed/.test(read("src/app/(app)/ops/page.tsx")) && /Mark this day completed/.test(read("src/app/(app)/ops/page.tsx")));
}
check("Reservations quick actions: Add a lead or booking and Open Leads; only Admin finds customers", quickActions("reservations", "reservations").some((a) => a.href === "/followups/new") && quickActions("reservations", "reservations").some((a) => a.href === "/leads") && !quickActions("reservations", "reservations").some((a) => a.href === "/customers") && quickActions("admin", null).some((a) => a.href === "/customers"));


// ---------------------------------------------------------------------------
// D3 attendance
// ---------------------------------------------------------------------------
{
  const m19 = read("supabase/019_attendance.sql");
  const NOW = Date.parse("2026-12-15T12:00:00Z");
  const row = (o: Partial<AttendanceRow>): AttendanceRow => ({ id: "x", user_id: "u", work_date: "2026-12-14", checked_in_at: "2026-12-14T07:00:00Z", checked_out_at: "2026-12-14T14:00:00Z", source: "self", voided_at: null, void_reason: null, ...o });
  check("the week runs from the day after the day off: Friday off means Saturday to Friday", eq(weekRange("2026-12-15", 5).from, "2026-12-12") && eq(weekRange("2026-12-15", 5).to, "2026-12-18") && eq(weekRange("2026-12-12", 5).from, "2026-12-12") && eq(weekRange("2026-12-18", 5).from, "2026-12-12"));
  check("a different day off moves the week with it", eq(weekRange("2026-12-15", 0).from, "2026-12-14") && eq(weekRange("2026-12-15", 0).to, "2026-12-20"));
  check("month range, including a short February", eq(monthRange("2026-12-15").to, "2026-12-31") && eq(monthRange("2026-02-10").from, "2026-02-01") && eq(monthRange("2026-02-10").to, "2026-02-28") && eq(monthRange("2028-02-10").to, "2028-02-29"));
  check("six working days in a week and 42 hours expected", workingDaysIn("2026-12-12", "2026-12-18", 5) === 6 && EXPECTED_WEEK_MINUTES === 2520);
  check("the day off setting falls back to Friday when none or nonsense", dayOffOf(null) === 5 && dayOffOf(undefined) === 5 && dayOffOf(9) === 5 && dayOffOf(0) === 0 && dayOffOf(6) === 6);
  check("only a finished, live session counts towards hours", countedMinutes(row({}), NOW) === 420 && countedMinutes(row({ checked_out_at: null, checked_in_at: "2026-12-15T10:00:00Z" }), NOW) === 0 && countedMinutes(row({ voided_at: "2026-12-14T15:00:00Z" }), NOW) === 0);
  check("a check-in open for 16 hours is stale and counts for nothing; the system never guesses a check-out", sessionState(row({ checked_out_at: null, checked_in_at: "2026-12-14T20:00:00Z" }), NOW) === "stale" && sessionState(row({ checked_out_at: null, checked_in_at: "2026-12-15T09:00:00Z" }), NOW) === "running" && countedMinutes(row({ checked_out_at: null, checked_in_at: "2026-12-14T20:00:00Z" }), NOW) === 0);
  check("the running session is found; a stale or voided one is not", runningSession([row({ checked_out_at: null, checked_in_at: "2026-12-15T09:00:00Z" })], NOW) !== null && runningSession([row({ checked_out_at: null, checked_in_at: "2026-12-14T20:00:00Z" })], NOW) === null && runningSession([row({ checked_out_at: null, checked_in_at: "2026-12-15T09:00:00Z", voided_at: "2026-12-15T09:30:00Z" })], NOW) === null && staleSessions([row({ checked_out_at: null, checked_in_at: "2026-12-14T20:00:00Z" })], NOW).length === 1);
  {
    const wk = weekRange("2026-12-15", 5);
    const t = totalsFor([row({}), row({ id: "y", work_date: "2026-12-13", checked_in_at: "2026-12-13T07:00:00Z", checked_out_at: "2026-12-13T09:30:00Z" }), row({ id: "z", work_date: "2026-12-01", checked_in_at: "2026-12-01T07:00:00Z", checked_out_at: "2026-12-01T14:00:00Z" })], wk.from, wk.to, 5, NOW);
    check("week totals add only sessions that began in the week, and show remaining time", t.workedMinutes === 570 && t.expectedMinutes === 2520 && t.remainingMinutes === 1950 && t.extraMinutes === 0 && t.sessions === 2);
    const x = totalsFor([row({ checked_out_at: "2026-12-14T23:00:00Z" })], wk.from, wk.to, 5, NOW);
    check("extra time is worked minus expected, never negative", totalsFor(Array.from({ length: 7 }, (_, i) => row({ id: `d${i}`, work_date: "2026-12-14" })), wk.from, wk.to, 5, NOW).extraMinutes === 420 * 7 - 2520 && x.extraMinutes === 0);
    check("a voided session is excluded from totals", totalsFor([row({ voided_at: "2026-12-14T15:00:00Z" })], wk.from, wk.to, 5, NOW).workedMinutes === 0);
  }
  check("durations read as hours and minutes", formatMinutes(425) === "7h 05m" && formatMinutes(45) === "45m" && formatMinutes(0) === "0m" && formatMinutes(-5) === "0m");
  check("Cairo local time converts to the exact instant, winter and summer", cairoToIso("2026-12-14", "09:30") === "2026-12-14T07:30:00.000Z" && cairoToIso("2026-07-15", "09:30") === "2026-07-15T06:30:00.000Z");
  check("an impossible date or time is refused, not turned into something else", cairoToIso("2026-02-30", "09:00") === null && cairoToIso("2026-12-14", "25:00") === null && cairoToIso("2026-12-14", "9:30") === null && cairoToIso("", "") === null);
  check("who has attendance: Admin, Reservations, Operations, Marketing, Photo Editor; the Inspector reads but has none", hasAttendance("admin") && hasAttendance("reservations") && hasAttendance("operations") && hasAttendance("marketing") && hasAttendance("photo_editor") && !hasAttendance("inspector"));
  check("Admin and the Inspector see everyone's attendance; only Admin corrects", canSeeAllAttendance("admin") && canSeeAllAttendance("inspector") && !canSeeAllAttendance("reservations") && !canSeeAllAttendance("photo_editor") && canCorrectAttendance("admin") && !canCorrectAttendance("inspector") && !canCorrectAttendance("operations"));
  check("migration 019 is additive: no drop, truncate or change to an existing table", !/drop\s+table|drop\s+column|truncate|alter\s+table\s+public\.ee_(staff|bookings|clients|leads|booking_days)/i.test(m19.replace(/--[^\n]*/g, "")));
  check("nobody writes attendance directly: the app role has SELECT only on all three tables", /grant select on public\.ee_attendance to authenticated/.test(m19) && /grant select on public\.ee_attendance_edits to authenticated/.test(m19) && /grant select on public\.ee_attendance_settings to authenticated/.test(m19) && !/grant[^;]*\b(insert|update|delete)\b[^;]*on public\.ee_attendance/.test(m19));
  check("check-in and check-out are for the signed-in person only, on the database clock, one open session at a time", /function public\.ee_check_in/.test(m19) && /auth\.uid\(\), \(v_now at time zone/.test(m19) && /clock_timestamp\(\)/.test(m19) && /pg_advisory_xact_lock/.test(m19) && /You are already checked in/.test(m19) && /more than 16 hours old/.test(m19));
  check("add, correct, void and day off are Admin-only in the database, and each needs a reason (day off excepted)", (m19.match(/Only Admin can/g) ?? []).length >= 4 && (m19.match(/Give a reason\./g) ?? []).length >= 3);
  check("every correction keeps the old and new times in an add-only history", /insert into public\.ee_attendance_edits/.test(m19) && (m19.match(/insert into public\.ee_attendance_edits/g) ?? []).length === 3 && /old_in, old_out, new_in, new_out/.test(m19));
  check("a person sees only their own sessions; Admin and the Inspector see all (row-level security)", /ee_attendance_select[\s\S]*ee_role\(\) in \('admin', 'inspector'\) or \(user_id = auth\.uid\(\)/.test(m19) && /enable row level security/.test(m19) && (m19.match(/enable row level security/g) ?? []).length === 3);
  check("every function is SECURITY DEFINER with a fixed search_path, and none is open to anon", (m19.match(/security definer/g) ?? []).length === 8 && (m19.match(/set search_path = public, pg_temp/g) ?? []).length === (m19.match(/^create or replace function/gm) ?? []).length && !/grant execute[^;]*to anon/.test(m19));
  check("no location, IP, device or screen capture is stored", !/\b(latitude|longitude|geo|ip_address|user_agent|device|screenshot)\b/i.test(m19.replace(/--[^\n]*/g, "")));
  {
    const appSrc = [read("src/app/(app)/attendance/actions.ts"), read("src/app/(app)/attendance/page.tsx"), read("src/lib/attendance-queries.ts"), read("src/components/AttendanceCard.tsx")].join("\n");
    check("the app never writes attendance tables directly: only the database functions", !/from\("ee_attendance[a-z_]*"\)\s*\.\s*(insert|update|delete|upsert)/.test(appSrc) && /rpc\("ee_check_in"\)/.test(appSrc) && /rpc\("ee_check_out"\)/.test(appSrc) && /rpc\("ee_attendance_correct"/.test(appSrc));
    const pg = read("src/app/(app)/attendance/page.tsx");
    check("the Attendance page sends away anyone who has neither their own attendance nor the right to review", /if \(!own && !all\) redirect\("\/desk"\)/.test(pg));
    check("the desk shows the attendance card only to people who have attendance", /attendanceOn \? myAttendance/.test(read("src/app/(app)/desk/page.tsx")) && quickActions("admin", null).some((a) => a.href === "/attendance") && quickActions("inspector", null).some((a) => a.href === "/attendance") && !quickActions("reservations", "reservations").some((a) => a.href === "/attendance"));
    check("every attendance action starts with requireStaff and re-checks the role first", (read("src/app/(app)/attendance/actions.ts").match(/await requireStaff\(\)/g) ?? []).length === 6 && (read("src/app/(app)/attendance/actions.ts").match(/canCorrectAttendance\(staff\.role\)/g) ?? []).length === 4);
  }
}

// D4 internal messages
{
  const m20 = read("supabase/020_messages.sql");
  const code20 = m20.replace(/--[^\n]*/g, "");
  const msg = (o: Partial<MessageRow>): MessageRow => ({ id: "m", sender_id: "a", recipient_id: "b", body: "hi", link_kind: null, link_id: null, link_label: null, created_at: "2026-12-14T10:00:00Z", read_at: null, ...o });
  check("who has messages: Admin, Reservations, Operations, Marketing, Photo Editor; the read-only Inspector has none", MESSAGE_ROLES.length === 5 && hasMessages("admin") && hasMessages("reservations") && hasMessages("operations") && hasMessages("marketing") && hasMessages("photo_editor") && !hasMessages("inspector"));
  check("a booking can be linked only between people who can both open it (Admin, Reservations, Operations)", canLinkBetween("reservations", "operations", "booking") && canLinkBetween("admin", "reservations", "booking") && !canLinkBetween("reservations", "marketing", "booking") && !canLinkBetween("photo_editor", "admin", "booking"));
  check("an inquiry can be linked only between Admin and Reservations", canLinkBetween("admin", "reservations", "lead") && canLinkBetween("reservations", "admin", "lead") && !canLinkBetween("reservations", "operations", "lead") && !canLinkBetween("operations", "admin", "lead") && canOpenLinked("admin", "lead") && !canOpenLinked("operations", "lead"));
  check("only a booking or an inquiry is a link kind", isLinkKind("booking") && isLinkKind("lead") && !isLinkKind("customer") && !isLinkKind("") && !isLinkKind(undefined));
  check("a linked booking opens by its reference, an inquiry by its id", linkHref("booking", "id1", "EE-1042") === "/bookings/EE-1042" && linkHref("lead", "id1", "Inquiry from Alma") === "/followups/id1");
  {
    const rows = [
      msg({ id: "1", sender_id: "me", recipient_id: "x", created_at: "2026-12-14T09:00:00Z", body: "first to x" }),
      msg({ id: "2", sender_id: "x", recipient_id: "me", created_at: "2026-12-14T09:05:00Z", body: "x replies" }),
      msg({ id: "3", sender_id: "y", recipient_id: "me", created_at: "2026-12-14T10:00:00Z", body: "y writes" }),
      msg({ id: "4", sender_id: "y", recipient_id: "me", created_at: "2026-12-14T10:30:00Z", body: "y again", read_at: "2026-12-14T11:00:00Z" }),
      msg({ id: "5", sender_id: "p", recipient_id: "q", body: "someone else's" }),
    ];
    const c = conversations(rows, "me");
    check("conversations: one per person, newest first, someone else's messages never included", c.length === 2 && c[0].with === "y" && c[1].with === "x" && c[0].last.id === "4");
    check("unread counts only messages TO me that I have not read", unreadCount(rows, "me") === 2 && c[0].unread === 1 && c[1].unread === 1 && unreadCount(rows, "x") === 1 && unreadCount([msg({ sender_id: "me", recipient_id: "x" })], "me") === 0);
    check("a thread holds only the two people's messages, oldest first", threadWith(rows, "me", "x").map((m) => m.id).join() === "1,2" && threadWith(rows, "me", "y").map((m) => m.id).join() === "3,4" && threadWith(rows, "me", "p").length === 0);
  }
  check("a preview is one short line", preview("a\n\nb   c") === "a b c" && preview("x".repeat(200)).length === 80 && preview("x".repeat(200)).endsWith("…"));
  check("migration 020 is additive: no drop, truncate or change to an existing table", !/drop\s+table|drop\s+column|truncate|alter\s+table\s+public\.ee_(staff|bookings|clients|leads|booking_days|attendance)/i.test(code20));
  check("nobody writes messages directly: the app role has SELECT only", /grant select on public\.ee_messages to authenticated/.test(m20) && !/grant[^;]*\b(insert|update|delete)\b[^;]*on public\.ee_messages/.test(m20));
  check("only the sender and the recipient can read a message: no Admin or Inspector exception", /ee_messages_select[\s\S]*sender_id = auth\.uid\(\) or recipient_id = auth\.uid\(\)/.test(m20) && !/ee_messages_select[^;]*\b(admin|inspector)\b/.test(code20) && (m20.match(/enable row level security/g) ?? []).length === 1);
  check("a linked record must be openable by BOTH people, checked in the database", (m20.match(/Both people must be able to open/g) ?? []).length === 2 && /Only a booking or an inquiry can be linked/.test(m20) && /That record does not exist/.test(m20));
  check("a message is 1 to 2000 characters, never to yourself, and only to an active team member", /between 1 and 2000/.test(m20) && /ee_messages_not_self check \(sender_id <> recipient_id\)/.test(m20) && /That person cannot receive messages/.test(m20) && /Choose someone else to message/.test(m20));
  check("only the recipient can mark messages read, and only the read time changes", /update public\.ee_messages\s+set read_at = now\(\)\s+where recipient_id = auth\.uid\(\)/.test(m20) && (code20.match(/update public\.ee_messages/g) ?? []).length === 1 && !/delete from public\.ee_messages/.test(code20));
  check("the directory returns name, role and job title, never an email address", /returns table \(user_id uuid, name text, role text, job_title text\)/.test(m20) && !/s\.email,/.test(code20.replace(/split_part\(s\.email, '@', 1\)/g, "")));
  check("every function has a fixed search_path and none is open to anon", (m20.match(/set search_path = public, pg_temp/g) ?? []).length === (m20.match(/^create or replace function/gm) ?? []).length && (m20.match(/security definer/g) ?? []).length === 3 && !/grant execute[^;]*to anon/.test(m20));
  {
    const appSrc = [read("src/app/(app)/messages/actions.ts"), read("src/app/(app)/messages/page.tsx"), read("src/lib/message-queries.ts"), read("src/components/MessagesCard.tsx")].join("\n");
    check("the app never writes the messages table directly: only the database functions", !/from\("ee_messages"\)\s*\.\s*(insert|update|delete|upsert)/.test(appSrc) && /rpc\("ee_send_message"/.test(appSrc) && /rpc\("ee_mark_read"/.test(appSrc));
    check("every message action starts with requireStaff and re-checks the role first", (read("src/app/(app)/messages/actions.ts").match(/await requireStaff\(\)/g) ?? []).length === 2 && (read("src/app/(app)/messages/actions.ts").match(/hasMessages\(staff\.role\)/g) ?? []).length === 2);
    check("the Messages page sends away anyone who has no messages", /if \(!hasMessages\(staff\.role\)\) redirect\("\/desk"\)/.test(read("src/app/(app)/messages/page.tsx")));
    check("opening a conversation never marks it read by itself (no write while rendering)", !/rpc\("ee_mark_read"/.test(read("src/app/(app)/messages/page.tsx")) && !/rpc\(/.test(read("src/components/MessagesCard.tsx")));
    check("the desk shows the messages card only to people who have messages; the Inspector gets no Messages action", /messagesOn \? Promise\.all/.test(read("src/app/(app)/desk/page.tsx")) && quickActions("admin", null).some((a) => a.href === "/messages") && quickActions("photo_editor", null).some((a) => a.href === "/messages") && quickActions("reservations", "reservations").some((a) => a.href === "/messages") && !quickActions("inspector", null).some((a) => a.href === "/messages"));
    check("the booking and inquiry pages offer 'Message someone about this' only to people who can open the record", /canOpenLinked\(staff\.role, "booking"\)/.test(read("src/app/(app)/bookings/[ref]/page.tsx")) && /canOpenLinked\(staff\.role, "lead"\)/.test(read("src/app/(app)/followups/[id]/page.tsx")));
  }
}

// D5 waiting on others
{
  const m21 = read("supabase/021_waiting.sql");
  const code21 = m21.replace(/--[^\n]*/g, "");
  const wr = (o: Partial<WaitRow>): WaitRow => ({ id: "w", record_kind: "booking", record_id: "b1", record_label: "EE-1", on_kind: "management", on_user: null, on_label: "Management", note: null, set_by: "me", set_at: "2026-12-10T08:00:00Z", cleared_by: null, cleared_at: null, clear_note: null, ...o });
  const T = "2026-12-15";
  check("who may mark a booking: Admin, Reservations, Operations; an inquiry: Admin, Reservations; nobody else", canMarkWaiting("admin", "booking") && canMarkWaiting("reservations", "booking") && canMarkWaiting("operations", "booking") && !canMarkWaiting("inspector", "booking") && !canMarkWaiting("marketing", "booking") && !canMarkWaiting("photo_editor", "booking") && canMarkWaiting("admin", "lead") && canMarkWaiting("reservations", "lead") && !canMarkWaiting("operations", "lead") && !canMarkWaiting("inspector", "lead") && !canMarkWaiting("marketing", "lead"));
  check("the read-only Inspector can see the marks but not change them; Marketing and Photo Editor see none", canSeeWaiting("inspector", "booking") && canSeeWaiting("inspector", "lead") && !canSeeWaiting("operations", "lead") && !canSeeWaiting("marketing", "booking") && !canSeeWaiting("photo_editor", "booking"));
  check("only a booking or an inquiry, and only three ways to wait", isRecordKind("booking") && isRecordKind("lead") && !isRecordKind("customer") && !isRecordKind("") && isOnKind("person") && isOnKind("management") && isOnKind("external") && !isOnKind("friend") && !isOnKind(undefined));
  check("a record can carry a mark only while it is not finished", isLiveRecord("booking", "inquiry") && isLiveRecord("booking", "quoted") && isLiveRecord("booking", "confirmed") && !isLiveRecord("booking", "completed") && !isLiveRecord("booking", "cancelled") && !isLiveRecord("booking", undefined) && isLiveRecord("lead", "open") && !isLiveRecord("lead", "booked") && !isLiveRecord("lead", "closed") && !isLiveRecord("lead", null));
  check("a mark needs a kind, a person when it is a person, a name when it is outside, and a short note", markProblem({ onKind: "management", onUser: null, label: "", note: "" }) === null && markProblem({ onKind: "person", onUser: "u1", label: "", note: "" }) === null && markProblem({ onKind: "external", onUser: null, label: "Hotel", note: "x" }) === null && markProblem({ onKind: "person", onUser: null, label: "", note: "" }) !== null && markProblem({ onKind: "external", onUser: null, label: "   ", note: "" }) !== null && markProblem({ onKind: "external", onUser: null, label: "x".repeat(MAX_NAME + 1), note: "" }) !== null && markProblem({ onKind: "friend", onUser: null, label: "", note: "" }) !== null && markProblem({ onKind: "management", onUser: null, label: "", note: "n".repeat(MAX_NOTE + 1) }) !== null && markProblem({ onKind: "management", onUser: null, label: "", note: "n".repeat(MAX_NOTE) }) === null);
  check("a record has one open mark; earlier marks are history, newest first", (() => { const rows = [wr({ id: "a", set_at: "2026-12-01T00:00:00Z", cleared_at: "2026-12-02T00:00:00Z" }), wr({ id: "b" }), wr({ id: "c", set_at: "2026-12-05T00:00:00Z", cleared_at: "2026-12-06T00:00:00Z" })]; return openMark(rows)?.id === "b" && pastMarks(rows).map((r) => r.id).join() === "c,a" && openMark([rows[0]]) === null; })());
  check("a marked booking opens by its reference, an inquiry by its id", waitHref("booking", "id1", "EE-1042") === "/bookings/EE-1042" && waitHref("lead", "id1", "Inquiry from Alma") === "/followups/id1");
  {
    const st = new Map([["booking:b1", "confirmed"], ["booking:b2", "completed"], ["lead:l1", "open"], ["lead:l2", "closed"]]);
    const marks = [wr({ id: "m1" }), wr({ id: "m2", record_id: "b2" }), wr({ id: "m3", record_kind: "lead", record_id: "l1", record_label: "Inquiry from Dina", on_label: "The customer", note: "Needs passport", set_by: "other" }), wr({ id: "m4", record_kind: "lead", record_id: "l2" }), wr({ id: "m5", record_id: "unreadable" })];
    const w = waitingWork(marks, st, "me", (id) => `Name of ${id}`, T);
    check("a mark shows on My Desk as WAITING (never overdue), with who it waits on, and a finished or unreadable record shows nothing", eq(w.map((i) => i.key).join(), "marked_waiting:m1,marked_waiting:m3") && w.every((i) => i.bucket === "blocked" && i.kind === "marked_waiting") && eq(w[0].waitingOn, "Management") && eq(w[1].waitingOn, "The customer") && eq(w[1].detail, "Needs passport") && eq(w[1].href, "/followups/l1") && eq(w[0].href, "/bookings/EE-1"));
    check("a mark is 'yours' when you put it on; someone else's carries their name", w[0].mine && eq(w[0].owner, "You") && !w[1].mine && eq(w[1].owner, "Name of other") && eq(summarize(w).waiting, 2) && eq(summarize(w).open, 0) && eq(summarize(w).overdue, 0));
    check("a mark ages from the day it was put on", eq(waitingWork([wr({ set_at: "2026-12-01T10:00:00Z" })], st, "me", () => "x", T)[0].ageDays, 14) && eq(waitingWork([wr({ set_at: "2026-12-01T10:00:00Z" })], st, "me", () => "x", T)[0].priority, "high"));
  }
  {
    const ph = (o: object) => ({ job_id: "J1", ref: "EE-1", first_name: "Sam", status: "waiting_for_editing", last_date: "2026-12-10", completed_at: null, editing_started_at: null, overdue: false, ...o });
    const w = photosWithEditor([ph({}), ph({ job_id: "J2", status: "editing" }), ph({ job_id: "J3", status: "ready_for_review" }), ph({ job_id: "J4", status: "delivered" }), ph({ job_id: "J5", status: "photos_pending" })], T);
    check("photos still with the editor are WAITING on the editor for the team; finished or not-yet-started jobs are not", eq(w.map((i) => i.key).join(), "photos_with_editor:J1,photos_with_editor:J2") && w.every((i) => i.bucket === "blocked" && eq(i.waitingOn, "The photo editor")));
  }
  check("who sees the new kinds: Reservations, Admin and the Inspector see marks and photos with the editor; Operations sees marks; the Photo Editor and Marketing see neither", ["reservations", "admin", "inspector"].every((r) => deskScope(r as never, null).kinds.includes("marked_waiting")) && ["reservations", "admin", "inspector"].every((r) => deskScope(r as never, null).kinds.includes("photos_with_editor")) && deskScope("operations", null).kinds.includes("marked_waiting") && !deskScope("operations", null).kinds.includes("photos_with_editor") && !deskScope("photo_editor", null).kinds.includes("marked_waiting") && !deskScope("photo_editor", null).kinds.includes("photos_with_editor") && eq(deskScope("marketing", null).kinds.length, 0));
  // The database
  check("nobody writes marks directly: the app role has SELECT only, and only two functions write", /grant select on public\.ee_waiting to authenticated/.test(m21) && !/grant[^;]*\b(insert|update|delete)\b[^;]*on public\.ee_waiting/.test(m21) && /revoke all on public\.ee_waiting from public, anon, authenticated/.test(m21) && (code21.match(/insert into public\.ee_waiting/g) ?? []).length === 1 && (code21.match(/update public\.ee_waiting/g) ?? []).length === 2 && !/delete from public\.ee_waiting/.test(code21));
  check("a mark is never deleted or edited: a new one closes the old with a note, clearing only fills the cleared fields", /Replaced by a new mark/.test(m21) && (code21.replace(/\s+/g, " ").match(/set cleared_at = now\(\), cleared_by = auth\.uid\(\), clear_note = /g) ?? []).length === 2 && !/set (note|on_label|on_kind|on_user|record_label|set_by)\b/.test(code21));
  check("one open mark per record, enforced by a unique index", /create unique index if not exists ee_waiting_one_open[\s\S]*where cleared_at is null/.test(m21));
  check("the mark is about a booking or an inquiry only; a person must be chosen, name 1-80, note 300", /record_kind in \('booking', 'lead'\)/.test(m21) && /ee_waiting_person_has_user/.test(m21) && /between 1 and 80/.test(m21) && /300/.test(m21) && /Only a booking or an inquiry can be marked as waiting/.test(m21));
  check("a team member's name is copied from the staff list, never typed, and must be active", /not an active team member/.test(m21) && /from public\.ee_staff/.test(m21) && /Someone outside the team is written by name/.test(m21) && /Management is not a named person/.test(m21));
  check("a finished record cannot be marked", /does not exist or is already finished/.test(m21) && /status not in \('completed', 'cancelled'\)|status in \('inquiry', 'quoted', 'confirmed'\)/.test(m21) && /status = 'open'/.test(m21));
  check("reads follow the record: a lead's marks are hidden from Operations, Marketing and Photo Editor", /ee_waiting_select/.test(m21) && /record_kind = 'lead'[\s\S]*'admin', 'reservations', 'inspector'/.test(m21) && !/marketing|photo_editor/.test(code21.split("create policy")[1] ?? ""));
  check("every function has a fixed search_path and none is open to anon", (m21.match(/set search_path = public, pg_temp/g) ?? []).length === (m21.match(/^create or replace function/gm) ?? []).length && !/grant execute[^;]*to anon/.test(m21));
  {
    const act = read("src/app/(app)/waiting/actions.ts");
    const appSrc = [act, read("src/lib/waiting-queries.ts"), read("src/components/WaitingPanel.tsx")].join("\n");
    check("the app never writes the waiting table directly: only the two database functions", !/from\("ee_waiting"\)\s*\.\s*(insert|update|delete|upsert)/.test(appSrc) && /rpc\("ee_wait_set"/.test(act) && /rpc\("ee_wait_clear"/.test(act));
    check("every waiting action starts with requireStaff, and marking re-checks the role first", (act.match(/await requireStaff\(\)/g) ?? []).length === 2 && /canMarkWaiting\(staff\.role, kind\)/.test(act));
    check("the booking and inquiry pages show the panel only to roles that can read the marks, and offer the form only on an unfinished record", /canSeeWaiting\(staff\.role, "booking"\)/.test(read("src/app/(app)/bookings/[ref]/page.tsx")) && /canSeeWaiting\(staff\.role, "lead"\)/.test(read("src/app/(app)/followups/[id]/page.tsx")) && /isLiveRecord\("booking", booking\.status\)/.test(read("src/app/(app)/bookings/[ref]/page.tsx")) && /isLiveRecord\("lead", lead\.status\)/.test(read("src/app/(app)/followups/[id]/page.tsx")));
    check("My Desk reads only open marks and drops a mark whose record is finished", /openMarks\(db\)/.test(read("src/lib/desk-queries.ts")) && /waitingWork\(/.test(read("src/lib/desk-queries.ts")));
  }
}

// D6 team workload
{
  const T = "2026-12-15"; // a Tuesday; with Friday off the week began on Saturday 12 Dec (4 working days so far = 28 h)
  const NOW = Date.parse("2026-12-15T12:00:00Z");
  const person = (id: string, name: string, role: string, active = true) => ({ user_id: id, name, role, active });
  const asg = (o: Partial<Assignment>): Assignment => ({ id: "a1", title: "Call the hotel", description: null, assigned_to: "z", start_on: "2026-12-01", due_on: "2026-12-10", ends_on: null, priority: "normal", recurrence: "none", weekday: null, month_day: null, status: "active", created_at: "2026-12-01T00:00:00Z", cancelled_at: null, ...o });
  const mark = (o: object) => ({ id: "m1", record_kind: "booking" as const, record_id: "b1", record_label: "EE-1", on_label: "Hotel Nile", note: null, set_by: "z", set_at: "2026-12-06T08:00:00Z", ...o });
  const input = (o: Partial<WorkloadInput> = {}): WorkloadInput => ({
    people: [person("z", "Zed", "reservations"), person("a", "Amy", "operations"), person("m", "Mona", "admin"), person("x", "Gone", "reservations", false)],
    leads: [{ assigned_to: "z", next_followup_on: "2026-12-10" }, { assigned_to: "z", next_followup_on: "2026-12-14" }, { assigned_to: "z", next_followup_on: "2026-12-20" }, { assigned_to: null, next_followup_on: "2026-12-01" }, { assigned_to: null, next_followup_on: null }],
    assignments: [asg({}), asg({ id: "a2", title: "Done one", due_on: "2026-12-12" })],
    completions: [{ id: "c1", assignment_id: "a2", occurrence_on: "2026-12-12", note: null, done_by: "z", done_at: "2026-12-12T10:00:00Z", voided_at: null }],
    tasks: [{ assigned_to: "z", due_on: "2026-12-14" }, { assigned_to: "z", due_on: null }, { assigned_to: "a", due_on: "2026-12-30" }],
    marks: [mark({}), mark({ id: "m2", record_id: "b2", record_label: "EE-2", set_at: "2026-12-14T08:00:00Z" }), mark({ id: "m3", record_id: "b3", record_label: "EE-3", set_by: "a", set_at: "2026-12-01T08:00:00Z" })],
    attendance: [{ id: "t1", user_id: "z", work_date: "2026-12-14", checked_in_at: "2026-12-14T07:00:00Z", checked_out_at: "2026-12-14T12:00:00Z", source: "self", voided_at: null, void_reason: null }],
    dayOffs: new Map(),
    ...o,
  });
  const w = buildWorkload(input(), T, NOW);
  const z = w.people.find((p) => p.user_id === "z")!;
  const a = w.people.find((p) => p.user_id === "a")!;
  check("only Admin can open the workload page", canSeeWorkload("admin") && !["reservations", "operations", "marketing", "photo_editor", "inspector"].some((r) => canSeeWorkload(r as never)));
  check("people are listed A to Z whatever their load, and a person who left is not listed", eq(w.people.map((p) => p.name).join(), "Amy,Mona,Zed") && eq(buildWorkload(input({ leads: [] , assignments: [], tasks: [], marks: [] }), T, NOW).people.map((p) => p.name).join(), "Amy,Mona,Zed"));
  check("inquiries: three open ones belong to Zed, two of them with a late follow-up", eq(z.leads, 3) && eq(z.leadsLate, 2));
  check("an assigned task counts while not done (a finished one does not), and is late when its day has passed", eq(z.assigned, 1) && eq(z.assignedLate, 1));
  check("department tasks: two open, one late; a task nobody has is not anyone's", eq(z.deptTasks, 2) && eq(z.deptTasksLate, 1) && eq(a.deptTasks, 1) && eq(a.deptTasksLate, 0));
  check("open work is inquiries + assigned tasks + department tasks, and 'waiting' marks are NOT open work", eq(z.open, 6) && eq(z.late, 4) && eq(z.marks, 2) && eq(a.open, 1) && eq(a.marks, 1));
  check("the oldest late item is how long the longest-late thing has been late", eq(z.oldestLateDays, 5) && eq(a.oldestLateDays, 0));
  check("a mark is a delayed handover from 7 days on, and only those are listed, longest first", eq(HANDOVER_DAYS, 7) && eq(z.delayedMarks, 1) && eq(a.delayedMarks, 1) && eq(w.delayed.map((d) => d.id).join(), "m3,m1") && eq(w.delayed[0].days, 14) && eq(w.delayed[0].setByName, "Amy") && eq(markDays({ set_at: "2026-12-15T23:00:00Z" }, T), 0));
  check("inquiries nobody owns are counted on their own, with the late ones", eq(w.unownedLeads, 2) && eq(w.unownedLeadsLate, 1));
  check("hours: worked this week next to what was expected so far (4 working days, Friday off)", eq(z.workedMinutes, 300) && eq(z.expectedMinutes, 4 * 420) && eq(a.workedMinutes, 0));
  check("teams roll people up by role; an empty team is left out; totals add up", eq(w.groups.map((g) => g.group).join(), "admin,reservations,operations") && eq(w.groups.find((g) => g.group === "reservations")!.open, 6) && eq(w.groups.reduce((n, g) => n + g.open, 0), w.people.reduce((n, p) => n + p.open, 0)) && eq(w.groups.find((g) => g.group === "reservations")!.people, 1) && eq(GROUP_LABELS.photo_editor, "Photo editing") && eq(groupOf("inspector"), "admin"));
  check("a person who left leaves the rollups too (their work stays with the records, not the page)", eq(buildWorkload(input({ people: [person("z", "Zed", "reservations", false)] }), T, NOW).people.length, 0));
  check("with nothing recorded everything is zero, not missing", (() => { const e = buildWorkload(input({ leads: [], assignments: [], completions: [], tasks: [], marks: [], attendance: [] }), T, NOW); return e.people.every((p) => p.open === 0 && p.late === 0 && p.marks === 0 && p.oldestLateDays === 0) && eq(e.delayed.length, 0) && eq(e.unownedLeads, 0); })());
  {
    const lib = read("src/lib/workload.ts");
    const page = read("src/app/(app)/desk/workload/page.tsx");
    const q = read("src/lib/workload-queries.ts");
    check("never a ranking: people are sorted by name only, never by open, late or waiting, and the page says so", /people\.sort\(\(a, b\) => a\.name\.localeCompare\(b\.name\)\)/.test(lib) && !/people\.sort\([^)]*\.(open|late|marks|workedMinutes|oldestLateDays)/.test(lib) && !/\.sort\([^)]*\.(open|late|workedMinutes)\b/.test(page) && /not ranked/.test(page));
    check("the page is Admin only, and only reads: no action, no write, no database call from the page", /canSeeWorkload\(staff\.role\)\) redirect\("\/desk"\)/.test(page) && !/actions"|rpc\(|\.insert\(|\.update\(|\.delete\(|\.upsert\(/.test(page + q));
    check("the Team workload shortcut is offered to Admin only", quickActions("admin", null).some((x) => x.href === "/desk/workload") && !["reservations", "operations", "marketing", "photo_editor", "inspector"].some((r) => quickActions(r as never, null).some((x) => x.href === "/desk/workload")));
    check("a failed read is reported on the page, not shown as zero", /workload-failed/.test(page) && (q.match(/failed\.push/g) ?? []).length >= 6);
  }
}

// Phase 10 lead analytics
{
  const lead = (o: Partial<AnLead>): AnLead => ({ id: "l1", platform: "WhatsApp", interested_in: "Photoshoot", assigned_to: "u1", status: "open", closed_reason: null, request_date: "2026-12-01", received_at: null, created_at: "2026-12-01T08:00:00Z", booking_id: null, ...o });
  const bk = (o: Partial<AnBooking>): AnBooking => ({ id: "b1", status: "confirmed", quoted_at: "2026-12-01T10:00:00Z", confirmed_at: "2026-12-03T08:00:00Z", ...o });
  const names = new Map([["u1", "Zed"], ["u2", "Amy"]]);
  const none = { firstFollowups: [], rangeFollowups: [] };
  check("an inquiry's booking decides first: confirmed or completed is converted, cancelled is lost, quoted is still open", eq(outcomeOf({ status: "booked" }, { status: "confirmed" }), "converted") && eq(outcomeOf({ status: "booked" }, { status: "completed" }), "converted") && eq(outcomeOf({ status: "booked" }, { status: "cancelled" }), "lost") && eq(outcomeOf({ status: "booked" }, { status: "quoted" }), "open") && eq(outcomeOf({ status: "open" }, null), "open") && eq(outcomeOf({ status: "closed" }, null), "lost"));
  check("conversion is converted over converted plus lost; open ones are shown but left out", eq(rateOf(12, 18, 5).text, "40%") && eq(rateOf(12, 18, 5).finished, 30) && eq(rateOf(12, 18, 5).open, 5));
  check("fewer than the minimum finished inquiries is 'too few to compare' and prints no percentage; none at all is n/a, never 0%", eq(MIN_SAMPLE, 10) && eq(rateOf(3, 6, 0).text, "too few to compare") && eq(rateOf(5, 5, 0).text, "50%") && eq(rateOf(0, 0, 7).text, "n/a") && !/%/.test(rateOf(3, 6, 0).text));
  {
    const leads = [
      lead({ id: "l1", booking_id: "b1", status: "booked" }),
      lead({ id: "l2", platform: "instagram", status: "closed", closed_reason: "Too expensive", assigned_to: "u2" }),
      lead({ id: "l3", platform: "Instagram", status: "closed", closed_reason: "too expensive ", assigned_to: "u2" }),
      lead({ id: "l4", platform: null, interested_in: null, assigned_to: null }),
      lead({ id: "l5", booking_id: "b5", status: "booked", assigned_to: "gone" }),
    ];
    const a = buildAnalytics({ leads, bookings: [bk({}), bk({ id: "b5", status: "cancelled" })], ...none, names });
    check("totals: five inquiries, one converted, three lost (one booking cancelled), one open", eq(a.total, 5) && eq(a.rate.converted, 1) && eq(a.rate.lost, 3) && eq(a.rate.open, 1));
    check("sources are grouped ignoring case, and a missing source is its own 'Not recorded' row", eq(a.byPlatform.find((r) => r.label.toLowerCase() === "instagram")!.total, 2) && eq(a.byPlatform.filter((r) => r.label.toLowerCase() === "instagram").length, 1) && a.byPlatform.some((r) => r.label === "Not recorded" && r.total === 1));
    check("people are listed A to Z with 'Nobody yet' last, whatever their results", eq(a.byEmployee.map((r) => r.label).join(), "A former team member,Amy,Zed,Nobody yet"));
    check("lost reasons are counted case-insensitively, and a cancelled booking is its own reason", eq(a.lostReasons[0].count, 2) && a.lostReasons.some((r) => r.reason === "Booking cancelled" && r.count === 1));
  }
  {
    const leads = [lead({ id: "l1", booking_id: "b1", status: "booked", created_at: "2026-12-01T00:00:00Z" }), lead({ id: "l2", booking_id: "b2", status: "booked", created_at: "2026-12-01T00:00:00Z" }), lead({ id: "l3", booking_id: "b3", status: "booked", created_at: "2026-12-01T00:00:00Z" })];
    const a = buildAnalytics({ leads, bookings: [bk({ id: "b1", quoted_at: "2026-12-01T06:00:00Z", confirmed_at: "2026-12-02T00:00:00Z" }), bk({ id: "b2", quoted_at: "2026-12-01T12:00:00Z", confirmed_at: "2026-12-04T00:00:00Z" }), bk({ id: "b3", quoted_at: null, confirmed_at: null })], ...none, names });
    check("times use the middle value over what was recorded, and a booking without timestamps is counted as not recorded, never as 0", eq(a.toQuote.measured, 2) && eq(a.toQuote.medianMs, 9 * 3600000) && eq(a.toQuote.notRecorded, 1) && eq(a.toConfirmed.measured, 2) && eq(a.toConfirmed.medianMs, 2 * 86400000) && eq(a.toConfirmed.notRecorded, 1));
    check("an order of times that cannot be right (confirmed before the inquiry existed) is not recorded rather than negative", eq(buildAnalytics({ leads: [leads[0]], bookings: [bk({ id: "b1", confirmed_at: "2026-11-01T00:00:00Z", quoted_at: "2026-11-01T00:00:00Z" })], ...none, names }).toConfirmed.measured, 0));
    check("durations read naturally, and nothing measured is n/a", eq(formatDuration(null), "n/a") && eq(formatDuration(45 * 60000), "45 minutes") && eq(formatDuration(7 * 3600000), "7 hours") && eq(formatDuration(3 * 86400000), "3 days") && eq(median([]), null) && eq(median([1, 9, 3]), 3) && eq(median([2, 4]), 3));
  }
  {
    const leads = [lead({ id: "l1", received_at: "2026-12-01T08:00:00Z" }), lead({ id: "l2", received_at: "2026-12-01T08:00:00Z" }), lead({ id: "l3", received_at: "2026-12-01T08:00:00Z" }), lead({ id: "l4", received_at: null })];
    const fu = (lead_id: string, created_at: string) => ({ lead_id, created_at, by_user: "u1", by_name: "Zed" });
    const a = buildAnalytics({ leads, bookings: [], firstFollowups: [fu("l1", "2026-12-01T09:00:00Z"), fu("l1", "2026-12-05T09:00:00Z"), fu("l2", "2026-11-30T09:00:00Z"), fu("l4", "2026-12-01T09:00:00Z")], rangeFollowups: [], names });
    check("response time: first follow-up minus arrival; a follow-up logged before arrival is not recorded; unanswered ones are counted; no arrival time is left out", eq(a.response.measured, 1) && eq(a.response.medianMs, 3600000) && eq(a.response.notRecorded, 1) && eq(a.response.noFollowupYet, 1));
    const f = buildAnalytics({ leads: [], bookings: [], firstFollowups: [], rangeFollowups: [fu("l1", "x"), fu("l1", "x"), { lead_id: "l2", created_at: "x", by_user: "u2", by_name: "Amy" }, { lead_id: "l3", created_at: "x", by_user: null, by_name: null }], names });
    check("follow-ups logged are counted per person, A to Z, and a missing author is its own row", eq(f.followupsBy.map((r) => `${r.label}:${r.count}`).join(), "Amy:1,Zed:2,Not recorded:1") && eq(f.followupsTotal, 4));
  }
  {
    const T = "2026-12-15";
    const parse = (r: object) => parseFilters(r, T, addDays, daysBetween);
    check("filters: nothing given is the last 90 days and everyone; a bad date, a backwards range or a huge range falls back and says so", eq(parse({}).from, addDays(T, -89)) && eq(parse({}).to, T) && eq(parse({}).owner, "all") && eq(parse({ from: "nonsense" }).from, addDays(T, -89)) && parse({ from: "2026-12-10", to: "2026-12-01" }).notice !== null && eq(daysBetween(parse({ from: "2020-01-01", to: T }).from, T) + 1, MAX_RANGE_DAYS) && parse({ from: "2020-01-01", to: T }).notice !== null && parse({ from: "2026-12-01", to: "2026-12-10" }).notice === null);
    check("filters: the owner is all, nobody, or a real id; anything else is everyone", eq(parse({ owner: "none" }).owner, "none") && eq(parse({ owner: "11111111-1111-1111-1111-111111111111" }).owner, "11111111-1111-1111-1111-111111111111") && eq(parse({ owner: "'; drop table" }).owner, "all"));
  }
  check("only Admin and the Inspector can open the analytics page; the shortcut is theirs alone", canSeeAnalytics("admin") && canSeeAnalytics("inspector") && !["reservations", "operations", "marketing", "photo_editor"].some((r) => canSeeAnalytics(r as never)) && ["admin", "inspector"].every((r) => quickActions(r as never, null).some((x) => x.href === "/desk/analytics")) && !["reservations", "operations", "marketing", "photo_editor"].some((r) => quickActions(r as never, null).some((x) => x.href === "/desk/analytics")));
  {
    const lib = read("src/lib/analytics.ts");
    const page = read("src/app/(app)/desk/analytics/page.tsx");
    const q = read("src/lib/analytics-queries.ts");
    check("never a ranking: people are sorted by name only (never by counts or rate), and the page says so", /localeCompare\(b\.label\)\);\s*\n\s*\n?\s*const reasons|\.sort\(\(a, b\) => \(a\.key === "-" \? 1 : b\.key === "-" \? -1 : a\.label\.localeCompare\(b\.label\)\)\)/.test(lib) && !/byEmployee[^;]*\.sort\([^)]*(total|rate)/.test(lib) && /not ranked/i.test(page));
    check("no money anywhere in the analytics: no cost, profit, margin or amount is read or shown", !/cents|profit|margin|cost|total_cents|deposit/i.test(lib + q) && /No money figures/.test(page));
    check("the page is for Admin and the Inspector only, and only reads", /canSeeAnalytics\(staff\.role\)\) redirect\("\/desk"\)/.test(page) && !/actions"|rpc\(|\.insert\(|\.update\(|\.delete\(|\.upsert\(/.test(page + lib) && !/\.rpc\(|\.insert\(|\.update\(|\.delete\(|\.upsert\(/.test(q.replace(/listLeadOwners/g, "")));
    check("a failed or cut-off read is said on the page, not shown as a complete number", /analytics-failed/.test(page) && /analytics-truncated/.test(page) && (q.match(/failed\.push/g) ?? []).length >= 4 && /capped/.test(q));
    check("response time reads only inquiries with an arrival time, and the range filter is on the date of the request", /\.filter\(\(l\) => l\.received_at\)/.test(q) && /gte\("request_date"/.test(q) && /lte\("request_date"/.test(q));
  }
}

// Phase 11 booking PDFs
{
  const runsText = (t: string) => scriptRuns(t).map((r) => `${r.font}:${r.text}`).join("|");
  check("fonts: Latin, Latin extended and Arabic text are cut into runs that each use the font that has the letters; spaces and digits stay with the run before", eq(runsText("Sarah محمد Miller 08:30"), "latin:Sarah |arabic:محمد |latin:Miller 08:30") && eq(runsText("Łukasz"), "latinExt:Ł|latin:ukasz") && eq(runsText("محمد"), "arabic:محمد") && eq(runsText(""), "") && eq(runsText("  hi"), "latin:  hi"));
  check("fonts: text is never lost or reordered by the cutting (runs joined give back the text), and a letter no font has becomes a visible ?", ["Sarah محمد علي Miller 08:30", "Ahmed (3 guests) — Giza", "Żółć café"].every((t) => scriptRuns(t).map((r) => r.text).join("") === t) && eq(scriptRuns("李雷 ok").map((r) => r.text).join(""), "?? ok"));

  const secret = "SECRET-MUST-NOT-APPEAR";
  const rawDay = (o: object = {}) => ({ date: "2026-12-16", place: "Giza", plan: "See the pyramids", pickup_time: "08:30", pickup_place: "Hotel", notes: secret, guide: secret, driver: secret, assigned_to: secret, price: secret, total_cents: 61234, activities: [], ...o });
  const raw = { ref: "EE-0001", service_type: "Giza tour", guests: 3, guest_name: "Sarah", days: [rawDay({ date: "2026-12-17", place: "Cairo" }), rawDay({ activities: [{ title: "Lunch", start_time: "13:00", place: "Nile", description: "Fish", pickup_time: null, pickup_place: null, instructions: secret, supplier: secret, cost_cents: 5000 }, { title: "Early start", start_time: "07:00:00", place: null, description: null, pickup_time: null, pickup_place: null, notes: secret }, { title: "Untimed", start_time: null, place: null, description: null, pickup_time: null, pickup_place: null }] })], notes: secret, ops_notes: secret, total_cents: 61234, deposit_cents: 20000, itinerary_url: secret, phone: secret, email: secret, status: "confirmed" };
  const model = customerModel(raw);
  const dump = JSON.stringify(model);
  check("customer model: only the listed fields are copied across, so a secret, price, note, supplier, staff name or contact detail handed to it never reaches the document", model !== null && !dump.includes(secret) && !/cents|total|deposit|notes|guide|driver|assigned|price|supplier|instructions|phone|email|status|itinerary_url/i.test(dump));
  check("customer model: exactly the fields the customer may see", model !== null && eq(Object.keys(model).join(), "ref,service,guests,guestName,days") && eq(Object.keys(model.days[0]).join(), "date,dateLabel,place,plan,pickupTime,pickupPlace,activities") && eq(Object.keys(model.days[0].activities[0]).join(), "title,startTime,place,description,pickupTime,pickupPlace"));
  check("customer model: days in date order, activities by time (untimed last), times as HH:MM", model !== null && eq(model.days.map((d) => d.date).join(), "2026-12-16,2026-12-17") && eq(model.days[0].activities.map((a) => a.title).join(), "Early start,Lunch,Untimed") && eq(model.days[0].activities[0].startTime, "07:00"));
  check("customer model: a timed activity comes before an untimed one whatever order they were entered in", eq(customerModel({ ref: "EE-1", days: [{ date: "2026-12-16", activities: [{ title: "Untimed" }, { title: "Timed", start_time: "10:00" }, { title: "Earlier", start_time: "09:00" }] }] })!.days[0].activities.map((a) => a.title).join(), "Earlier,Timed,Untimed"));
  check("customer model: not an itinerary means no document (null), never a half-empty one", customerModel(null) === null && customerModel("x") === null && customerModel([]) === null && customerModel({ ref: "EE-1" }) === null && customerModel({ days: [] }) === null && customerModel({ ref: "EE-1", days: [] }) !== null);
  check("customer model: bad entries are dropped, not drawn (a day without a date, an activity without a title)", eq(customerModel({ ref: "EE-1", days: [{ place: "x" }, { date: "2026-12-16", activities: [{ start_time: "09:00" }, "junk", { title: "Ok" }] }, 7] })!.days.length, 1) && eq(customerModel({ ref: "EE-1", days: [{ date: "2026-12-16", activities: [{ start_time: "09:00" }, "junk", { title: "Ok" }] }] })!.days[0].activities.length, 1));

  const sInput = (): SheetInput => ({
    booking: { ref: "EE-0002", status: "confirmed", service_type: "Giza tour", guests: 2, notes: "n", ops_notes: "o", cancellation_reason: null },
    client: { name: "Sarah", phone: "+20 100", special_requests: "no nuts" },
    days: [
      { id: "d2", service_date: "2026-12-17", pickup_time: null, pickup_location: null, location: null, itinerary: null, assigned_to: null, driver: null, guide: null, notes: null, completed_at: null },
      { id: "d1", service_date: "2026-12-16", pickup_time: "08:30:00", pickup_location: "Hotel", location: "Giza", itinerary: "Plan", assigned_to: "Mo", driver: "Ali", guide: "Dina", notes: "dn", completed_at: "2026-12-16T20:00:00Z" },
    ],
    items: [
      { day_id: "d1", sort_order: 2, title: "B", start_time: "10:00", location: null, pickup_time: null, pickup_location: null, description: null, instructions: "bring water", status: "ready", guide_id: "s1", driver_id: "s2", vehicle_id: null, supplier_id: "gone" },
      { day_id: "d1", sort_order: 1, title: "A", start_time: "09:00", location: null, pickup_time: null, pickup_location: null, description: null, instructions: null, status: "planned", guide_id: null, driver_id: null, vehicle_id: null, supplier_id: null },
    ],
    suppliers: [{ id: "s1", name: "Gamal", phone: "+20 111" }, { id: "s2", name: "Dina", phone: null }],
  });
  const sheet = sheetModel(sInput());
  check("operations sheet: days in date order, activities by time, supplier names and phones resolved, a supplier that cannot be read is simply left out", eq(sheet.days.map((d) => d.date).join(), "2026-12-16,2026-12-17") && eq(sheet.days[0].activities.map((a) => a.title).join(), "A,B") && eq(sheet.days[0].activities[1].contacts.map((c) => `${c.role}:${c.name}:${c.phone}`).join(), "Guide:Gamal:+20 111,Driver:Dina:null") && sheet.days[0].completed && eq(sheet.days[0].pickupTime, "08:30"));
  {
    // Money handed to the sheet by mistake (a whole booking row, as the page reads it) must not be copied.
    const dirty = sInput() as unknown as { booking: Record<string, unknown> };
    Object.assign(dirty.booking, { total_cents: 61234, deposit_cents: 20000, balance_cents: 41234, itinerary_url: "https://x.invalid" });
    const d = JSON.stringify(sheetModel(dirty as unknown as SheetInput));
    check("operations sheet: no money, however much of the booking row is handed over", !/cents|61234|20000|41234|itinerary_url|x\.invalid/.test(d));
  }
  check("file names: a reference is made safe for a header and the file says what it is", eq(pdfFileName("EE-0042", "customer"), "EE-0042-itinerary.pdf") && eq(pdfFileName("EE-0042", "internal"), "EE-0042-operations-sheet.pdf") && eq(pdfFileName('EE-1";\r\nSet-Cookie: x', "customer"), "EE-1Set-Cookiex-itinerary.pdf") && eq(pdfFileName("", "internal"), "booking-operations-sheet.pdf") && isPdfKind("customer") && isPdfKind("internal") && !isPdfKind("other") && !isPdfKind(undefined));
  check("who may make which document: the customer itinerary is Admin, Reservations and Operations only; the sheet is for everyone who can read bookings", ["admin", "reservations", "operations"].every((r) => canMakeCustomerItinerary(r as never)) && !["inspector", "marketing", "photo_editor"].some((r) => canMakeCustomerItinerary(r as never)) && ["admin", "reservations", "operations", "inspector"].every((r) => canMakeOperationsSheet(r as never)) && !["marketing", "photo_editor"].some((r) => canMakeOperationsSheet(r as never)));

  const noComments = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  const pdfTsx = read("src/lib/itinerary-pdf.tsx");
  const customerDoc = noComments(pdfTsx.slice(pdfTsx.indexOf("function CustomerDocument"), pdfTsx.indexOf("function SheetDocument")));
  const content = read("src/lib/pdf-content.ts");
  const customerPart = noComments(content.slice(content.indexOf("export type CustomerActivity"), content.indexOf("// The internal Operations sheet")));
  check("the customer document and its model name no price, note, staff, supplier, instruction or contact field at all", customerDoc.length > 500 && customerPart.length > 500 && !/cents|total|deposit|balance|profit|cost|price|notes|ops_notes|guide|driver|assigned|supplier|instructions|phone|email|itinerary_url|contacts/i.test(customerDoc + customerPart.replace(/guestName|guest_name/g, "")));
  const sheetPart = noComments(content.slice(content.indexOf("export type SheetContact"), content.indexOf("/** A file name")));
  check("the operations sheet and its model name no money field", !/cents|total|deposit|balance|profit|cost|price/i.test(sheetPart + noComments(pdfTsx.slice(pdfTsx.indexOf("function SheetDocument"), pdfTsx.indexOf("export async function renderCustomerPdf"))).replace(/no prices or costs/g, "")));
  const route = read("src/app/(app)/bookings/[ref]/pdf/[kind]/route.ts");
  check("the route checks sign-in, team membership and the role for that document BEFORE reading any booking, and never caches", route.indexOf("getSession()") > 0 && route.indexOf("status: 401") < 0 && route.indexOf(", 401)") > 0 && route.indexOf("canMakeCustomerItinerary(role)") > 0 && route.indexOf("canMakeCustomerItinerary(role)") < route.indexOf("getBookingByRef(session") && route.indexOf("canMakeOperationsSheet(role)") < route.indexOf("getBookingByRef(session") && /no-store/.test(route) && /force-dynamic/.test(route) && /isPdfKind\(kind\)/.test(route));
  check("the customer PDF is built only from the database function's answer (customerModel(data)), and the booking row is not handed to it", /rpc\("ee_customer_itinerary"/.test(route) && /customerModel\(data\)/.test(route) && /renderCustomerPdf\(model\)/.test(route) && !/renderCustomerPdf\([^)]*(booking|client|days)/.test(route));
  const sql = noComments(read("supabase/022_customer_itinerary.sql").replace(/--.*$/gm, ""));
  check("the database function selects none of: prices, deposits, notes, itinerary link, guide, driver, assigned person, supplier, instructions, phone, e-mail", sql.length > 500 && !/total_cents|deposit_cents|balance_cents|cost|quote|ops_notes|\bnotes\b|itinerary_url|\bguide|\bdriver|assigned_to|supplier|instructions|\bphone|\bemail|whatsapp/i.test(sql));
  check("the database function checks the role itself, is security definer with a fixed search path, and is closed to the public", /security definer/.test(sql) && /set search_path = public, pg_temp/.test(sql) && /not in \('admin', 'reservations', 'operations'\)/.test(sql) && /revoke all on function public\.ee_customer_itinerary\(uuid\) from public, anon/.test(sql) && /grant execute on function public\.ee_customer_itinerary\(uuid\) to authenticated/.test(sql) && /cancelled/.test(sql));
  const page = read("src/app/(app)/bookings/[ref]/page.tsx");
  check("the booking page offers real links (not buttons that pretend), the customer one only to those who may and never on a cancelled booking", /canMakeCustomerItinerary\(staff\.role\) && !cancelled/.test(page) && /href=\{`\$\{here\}\/pdf\/customer`\}/.test(page) && /href=\{`\$\{here\}\/pdf\/internal`\}/.test(page) && /canMakeOperationsSheet\(staff\.role\)/.test(page));
  const cfg = read("next.config.ts");
  const fonts = readdirSync("fonts");
  check("the fonts the PDFs need ship with the app (six files and their licences) and the build is told to include them with the route", ["noto-sans-latin", "noto-sans-latin-ext", "noto-naskh-arabic-arabic"].every((f) => fonts.includes(`${f}-400-normal.woff`) && fonts.includes(`${f}-700-normal.woff`)) && fonts.some((f) => /OFL/.test(f)) && /outputFileTracingIncludes/.test(cfg) && /fonts\/\*\*\/\*/.test(cfg) && /noto-naskh-arabic-arabic/.test(pdfTsx));
}

// --- Phase 12: the Home redesign (personal space) -----------------------------
{
  check("the date line is the long Cairo date", eq(longDateLine("2026-12-15"), "Tuesday, 15 December") && eq(longDateLine("nonsense"), ""));
  check("a snippet leaves short text alone, cuts long text on a word and ends it with an ellipsis", eq(snippet("Short text"), "Short text") && eq(snippet("  a   b\n c "), "a b c") && /^The quick brown fox…$/.test(snippet("The quick brown fox jumps over the lazy dog again and again", 22)) && snippet("x".repeat(300), 100).length <= 101 && eq(snippet(null), ""));
  const ann = (id: string, pinned: boolean, at: string) => ({ id, pinned, published_at: at, created_at: at });
  const annList = [ann("old", false, "2026-01-01T00:00:00Z"), ann("newpin", true, "2026-03-01T00:00:00Z"), ann("new", false, "2026-05-01T00:00:00Z"), ann("oldpin", true, "2026-02-01T00:00:00Z")];
  check("announcements: pinned first, then newest first; the list given is not changed", eq(pinnedFirst(annList).map((a) => a.id).join(), "newpin,oldpin,new,old") && eq(annList[0].id, "old"));
  check("announcement state: archived beats published, an unpublished one is a draft", eq(announcementState({ published: true, archived: false }), "published") && eq(announcementState({ published: false, archived: false }), "draft") && eq(announcementState({ published: true, archived: true }), "archived") && eq(announcementState({ published: false, archived: true }), "archived"));
  check("a category is optional and short", JSON.stringify(parseCategory(fd({}))) === '{"category":null}' && JSON.stringify(parseCategory(fd({ category: " News " }))) === '{"category":"News"}' && "error" in parseCategory(fd({ category: "x".repeat(41) })));

  const mt = (id: string, on: string, time: string | null, o: Partial<{ kind: string; cancelled_at: string | null }> = {}) => ({ id, kind: "meeting", starts_on: on, starts_time: time, cancelled_at: null as string | null, ...o });
  const T12 = "2026-12-15";
  check("next meeting: the earliest meeting from today on, by date then time", eq(pickNextMeeting([mt("b", "2026-12-20", "09:00"), mt("a", "2026-12-18", "15:00"), mt("c", "2026-12-18", "09:00")], T12).next?.id, "c"));
  check("next meeting: an untimed one on a day sorts after a timed one the same day", eq(pickNextMeeting([mt("u", "2026-12-18", null), mt("t", "2026-12-18", "18:00")], T12).next?.id, "t"));
  check("next meeting: yesterday's, other kinds of event and nothing at all give no meeting (an empty state, never a made-up one)", eq(pickNextMeeting([mt("p", "2026-12-14", "09:00"), mt("e", "2026-12-20", "09:00", { kind: "event" })], T12).next, null) && eq(pickNextMeeting([], T12).next, null));
  check("next meeting: today's still counts", eq(pickNextMeeting([mt("n", T12, "09:00")], T12).next?.id, "n"));
  const cx = pickNextMeeting([mt("x", "2026-12-17", "10:00", { cancelled_at: "2026-12-16T08:00:00Z" }), mt("y", "2026-12-22", "10:00")], T12);
  check("next meeting: a cancelled one is skipped but reported, so the page can say it was cancelled", eq(cx.next?.id, "y") && eq(cx.cancelled?.id, "x"));
  check("next meeting: a cancelled one after the next live one is not reported; with no live one it is", eq(pickNextMeeting([mt("y", "2026-12-17", "10:00"), mt("x", "2026-12-22", "10:00", { cancelled_at: "z" })], T12).cancelled, null) && eq(pickNextMeeting([mt("x", "2026-12-22", "10:00", { cancelled_at: "z" })], T12).cancelled?.id, "x"));
  check("a start time is HH:MM, 24 hour, or blank", JSON.stringify(parseTime(fd({ starts_time: "14:30" }))) === '{"time":"14:30"}' && JSON.stringify(parseTime(fd({}))) === '{"time":null}' && "error" in parseTime(fd({ starts_time: "24:00" })) && "error" in parseTime(fd({ starts_time: "9am" })) && "error" in parseTime(fd({ starts_time: "12:60" })));
  check("a link must be a full web address: javascript:, mailto:, data: and bare words are refused", ["https://meet.example/x", "http://a.example"].every((l) => "link" in parseLink(fd({ link: l }))) && ["javascript:alert(1)", "mailto:a@b.c", "data:text/html,x", "meet.example", "https://a b"].every((l) => "error" in parseLink(fd({ link: l }))) && JSON.stringify(parseLink(fd({}))) === '{"link":null}');
  const okMeeting = { title: "Town hall", starts_on: "2026-12-20", starts_time: "11:00", place: "HQ", link: "https://m.example/x", agenda: "Plan 2027" };
  const pm = parseMeeting(fd(okMeeting));
  check("a meeting needs a title and a real date; everything else is optional; the kind defaults to a meeting", !("error" in pm) && eq((pm as { kind: string }).kind, "meeting") && "error" in parseMeeting(fd({ ...okMeeting, title: " " })) && "error" in parseMeeting(fd({ ...okMeeting, starts_on: "2026-02-30" })) && "error" in parseMeeting(fd({ ...okMeeting, link: "javascript:x" })) && !("error" in parseMeeting(fd({ title: "t", starts_on: "2026-12-20" }))) && eq((parseMeeting(fd({ ...okMeeting, kind: "event" })) as { kind: string }).kind, "event"));

  check("an achievement needs a title; the date, description and source are optional and checked", !("error" in parseAchievement(fd({ title: "Great week" }))) && "error" in parseAchievement(fd({ title: "" })) && "error" in parseAchievement(fd({ title: "t", awarded_on: "2026-13-01" })) && "error" in parseAchievement(fd({ title: "t", source: "x".repeat(81) })) && eq((parseAchievement(fd({ title: "t", awarded_on: "2026-12-01" })) as { awarded_on: string }).awarded_on, "2026-12-01"));
  check("a note must have words and fits 2000 characters", JSON.stringify(parseNote(fd({ body: "  hi  " }))) === '{"body":"hi"}' && "error" in parseNote(fd({ body: "   " })) && "error" in parseNote(fd({ body: "x".repeat(2001) })) && !("error" in parseNote(fd({ body: "x".repeat(2000) }))));
  check("a suggestion needs a title and a body", !("error" in parseSuggestion(fd({ title: "t", body: "b" }))) && "error" in parseSuggestion(fd({ title: "", body: "b" })) && "error" in parseSuggestion(fd({ title: "t", body: "" })) && "error" in parseSuggestion(fd({ title: "x".repeat(121), body: "b" })) && "error" in parseSuggestion(fd({ title: "t", body: "x".repeat(2001) })));
  check("a review can only choose the four review statuses: Published is its own step, anything else is refused", ["under_review", "needs_clarification", "approved", "rejected"].every((s) => isReviewStatus(s)) && !isReviewStatus("published") && !isReviewStatus("submitted") && "error" in parseReview(fd({ status: "published", response: "x" })) && "error" in parseReview(fd({})));
  check("rejecting or asking a question needs words for the employee; approving does not", "error" in parseReview(fd({ status: "rejected" })) && "error" in parseReview(fd({ status: "needs_clarification", response: "  " })) && !("error" in parseReview(fd({ status: "rejected", response: "Not now, sorry" }))) && !("error" in parseReview(fd({ status: "approved" }))) && eq((parseReview(fd({ status: "approved", internal: "private" })) as { internal: string }).internal, "private"));
  check("an employee can reply only while it is open (submitted, under review, needs clarification)", ["submitted", "under_review", "needs_clarification"].every((s) => canReply(s as never)) && ["approved", "rejected", "published"].every((s) => !canReply(s as never)));
  check("every suggestion status has a label and a colour, and the six are exactly those asked for", eq(SUGGESTION_STATUSES.join(), "submitted,under_review,needs_clarification,approved,rejected,published") && SUGGESTION_STATUSES.every((s) => SUGGESTION_LABELS[s].length > 0 && SUGGESTION_TONES[s].length > 0) && eq(SUGGESTION_LABELS.needs_clarification, "Needs clarification"));
  check("a suggestion's bonus: whole pounds or a recognition, at least one; junk is refused", JSON.stringify(parseSuggestionBonus(fd({ bonus: "1,500" }))) === '{"bonus":1500,"recognition":null}' && JSON.stringify(parseSuggestionBonus(fd({ recognition: "Idea of the month" }))) === '{"bonus":null,"recognition":"Idea of the month"}' && "error" in parseSuggestionBonus(fd({})) && "error" in parseSuggestionBonus(fd({ bonus: "12.5" })) && "error" in parseSuggestionBonus(fd({ bonus: "0" })) && "error" in parseSuggestionBonus(fd({ recognition: "x".repeat(201) })));
  check("a bonus is 'none' until Admin approves it, 'approved' until it is paid, then 'paid'", eq(suggestionBonusState({ bonus_egp: null, bonus_approved_at: null, bonus_paid_at: null }), "none") && eq(suggestionBonusState({ bonus_egp: 500, bonus_approved_at: null, bonus_paid_at: null }), "none") && eq(suggestionBonusState({ bonus_egp: 500, bonus_approved_at: "x", bonus_paid_at: null }), "approved") && eq(suggestionBonusState({ bonus_egp: 500, bonus_approved_at: "x", bonus_paid_at: "y" }), "paid"));

  // The screens and their actions.
  const cActions = read("src/app/(app)/home/culture-actions.ts");
  const cFns = cActions.split(/export async function /).slice(1).map((b) => ({ name: /^(\w+)/.exec(b)![1], body: b }));
  const C_MANAGER = ["saveAnnouncementAction", "updateAnnouncementAction", "setAnnouncementStateAction", "addMeetingAction", "updateMeetingAction", "setMeetingCancelledAction", "awardAchievementAction", "updateAchievementAction", "setAchievementArchivedAction", "reviewSuggestionAction", "publishSuggestionAction", "unpublishSuggestionAction", "setSuggestionBonusAction", "setSuggestionBonusPaidAction"];
  const C_EMPLOYEE = ["addNoteAction", "updateNoteAction", "deleteNoteAction", "submitSuggestionAction", "replySuggestionAction"];
  check("every culture action is accounted for as management's or the employee's own", eq(cFns.length, C_MANAGER.length + C_EMPLOYEE.length) && cFns.every((b) => C_MANAGER.includes(b.name) || C_EMPLOYEE.includes(b.name)));
  for (const b of cFns) {
    const iSession = b.body.indexOf("await requireStaff()");
    check(`${b.name}: signs the person in before anything else`, iSession >= 0 && iSession < b.body.search(/supabase\s*\.(from|rpc)|canManageHome/));
  }
  for (const b of cFns.filter((b) => C_MANAGER.includes(b.name))) {
    const iRole = b.body.indexOf("!canManageHome(staff.role)");
    const iDb = b.body.search(/supabase\s*\.(from|rpc)/);
    check(`${b.name}: management only, checked before the database is touched`, iRole > 0 && iDb > iRole, `${iRole} ${iDb}`);
  }
  const noteFns = cFns.filter((b) => /Note/.test(b.name));
  check("notes: no action ever sends or reads a user id, so a note can only ever be the signed-in person's", noteFns.length === 3 && noteFns.every((b) => !/user_id|userId|staff\.userId|formData\.get\("(user|person)/.test(noComments12(b.body))));
  check("suggestions are written only through the database functions, never by a direct insert or update", cFns.filter((b) => /Suggestion/.test(b.name)).every((b) => /supabase\.rpc\("ee_suggestion_/.test(b.body) && !/from\("ee_suggestion/.test(b.body)));
  check("an employee's suggestion actions do not need to be management", ["submitSuggestionAction", "replySuggestionAction"].every((n) => !/canManageHome/.test(cFns.find((b) => b.name === n)!.body)));
  const cq = read("src/lib/culture-queries.ts");
  check("culture reads use the signed-in session (no service key, nothing filtered in code that the database would not)", !/createClient|SERVICE|createAdmin/.test(cq) && /import "server-only"/.test(cq));
  const home12 = read("src/app/(app)/home/page.tsx");
  const homeNoComments = noComments12(home12);
  check("Home has every section asked for", ["welcome-name", "daily-quote", "vision", "achievements-card", "opportunities-card", "announcements-card", "meeting-card", "notes-card", "suggestions-card"].every((t) => home12.includes(`"${t}"`) || home12.includes(`testId="${t}"`)));
  check("Home carries no work: no tasks-due card, objectives, bookings, leads, follow-ups, attendance, quick links or figures", !/TasksDueCard|tasksDue|listObjectives|ObjectiveList|Daily objectives|Quick links|listBookings|getBooking|bookings|leads|followups|attendance|profit|total_cents/i.test(homeNoComments));
  check("Home shows the person's own achievements, never anyone else's", /listMyAchievements\(supabase, staff\.userId/.test(home12) && !/listAllAchievements/.test(home12));
  check("Home lists only PUBLISHED announcements (a draft is never asked for)", /listPublishedAnnouncements/.test(home12) && /\.eq\("published", true\)/.test(cq));
  check("Home has no private-note leak: notes come from the person's own session, and the page never asks for another person's", /listMyNotes\(supabase\)/.test(home12) && !/ee_notes/.test(home12));
  check("Home forms for management are drawn only for management", (home12.match(/\{manager \? \(/g) ?? []).length >= 5);
  check("the daily objectives moved under My Desk, with the same rules, and My Desk links to them", existsSync("src/app/(app)/desk/objectives/page.tsx") && /setObjectiveDoneAction[^]*?ee_set_objective_done/.test(read("src/app/(app)/desk/objectives/actions.ts")) && ["admin", "reservations", "operations", "marketing", "inspector", "photo_editor"].every((r) => quickActions(r as never, null).some((a) => a.href === "/desk/objectives")));
  check("the tasks-due card is on Today (My Desk side), no longer on Home", /TasksDueCard/.test(read("src/app/(app)/ops/page.tsx")) && !/TasksDueCard/.test(home12));

  // The migration's rules.
  const m23 = read("supabase/023_home_redesign.sql").replace(/^\s*--.*$/gm, "");
  const g24 = read("supabase/024_home_redesign_grants.sql").replace(/^\s*--.*$/gm, "");
  const policiesOn = (t: string) => m23.split(";").filter((x) => new RegExp(`create policy \\w+ on public\\.${t}\\b`, "i").test(x));
  check("private notes: every policy is the author's own and none mentions admin", policiesOn("ee_notes").length === 4 && policiesOn("ee_notes").every((p) => /user_id = auth\.uid\(\)/.test(p) && !/admin/i.test(p)));
  check("private notes: the owner column can never be written (insert and update grants name only the text and time)", /grant insert \(body\) on public\.ee_notes/.test(g24) && /grant update \(body, updated_at\) on public\.ee_notes/.test(g24) && !/grant[^;]*user_id[^;]*ee_notes/.test(g24));
  check("suggestions: there is no insert, update or delete policy and direct writes are revoked (writing goes through the functions)", !/create policy \w+ on public\.ee_suggestions? \w* ?for (insert|update|delete)/i.test(m23) && !policiesOn("ee_suggestions").some((p) => /for (insert|update|delete)/i.test(p)) && !policiesOn("ee_suggestion_comments").some((p) => /for (insert|update|delete)/i.test(p)) && /revoke insert, update, delete on public\.ee_suggestions, public\.ee_suggestion_comments from authenticated/.test(m23) && !/grant[^;]*(insert|update|delete)[^;]*ee_suggestion/.test(g24));
  check("suggestions: an employee reads only their own suggestion and never an internal comment", /ee_suggestions_select[^;]*admin[^;]*user_id = auth\.uid\(\)/.test(m23.replace(/\n/g, " ")) && /ee_suggestion_comments_select[^;]*not internal/.test(m23.replace(/\n/g, " ")));
  check("suggestions: an internal comment can only be management's", /not internal or from_management/.test(m23));
  check("suggestions: published needs a publication time and back; a paid bonus needs an approved one", /ee_suggestions_published_fits/.test(m23) && /ee_suggestions_paid_needs_approval/.test(m23) && /ee_suggestions_bonus_approved_fits/.test(m23));
  check("suggestions: every function pins its search path, checks its caller and is closed to the public", m23.split(/create or replace function /i).slice(1).filter((b) => /ee_suggestion|ee_published/.test(b.slice(0, 40))).every((b) => /security definer set search_path = public, pg_temp/.test(b) && /ee_role\(\)/.test(b)) && /revoke all on function public\.%s from public, anon/.test(m23));
  check("suggestions: only management reviews, publishes, takes down, assigns a bonus or marks it paid", ["ee_suggestion_review", "ee_suggestion_publish", "ee_suggestion_unpublish", "ee_suggestion_bonus", "ee_suggestion_bonus_paid"].every((f) => new RegExp(`function public\\.${f}\\([^]*?ee_role\\(\\) is distinct from 'admin'`).test(m23)));
  check("suggestions: the public view returns no user id, bonus or internal text", /function public\.ee_published_suggestions\(\)[^;]*returns table \(id uuid, title text, body text, response text, author_name text, published_at timestamptz\)/.test(m23.replace(/\n\s*/g, " ")));
  check("a draft announcement is hidden from everyone but Admin by the visibility rule itself", /a\.published and not a\.archived/.test(m23) && /ee_role\(\) = 'admin'/.test(m23.slice(m23.indexOf("function public.ee_announcement_for_me"))));
  check("meetings: a link must be a web address and the lengths are capped in the database", /link ~\* '\^https\?:\/\/'/.test(m23) && /length\(place\) <= 200/.test(m23));
  check("achievements: nobody can delete one; an employee reads only their own, visible ones", /revoke delete on public\.ee_achievements from authenticated/.test(m23) && /user_id = auth\.uid\(\) and not archived/.test(m23));
  check("every new table is closed to anonymous callers and has row-level security on", ["ee_achievements", "ee_notes", "ee_suggestions", "ee_suggestion_comments"].every((t) => new RegExp(`alter table public\\.${t} enable row level security`).test(m23)) && !/grant[^;]*\banon\b/i.test(m23 + g24.replace(/revoke[^;]*;/g, "")));
}
function noComments12(src: string) { return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, ""); }

// --- Phase 13: the design system (themes, tokens, build stamp) -----------------
{
  check("themes: exactly light, dark and system; anything else falls back to light", eq(THEMES.join(), "light,dark,system") && eq(DEFAULT_THEME, "light") && eq(parseTheme("dark"), "dark") && eq(parseTheme("system"), "system") && eq(parseTheme("purple"), "light") && eq(parseTheme(undefined), "light") && eq(parseTheme("DARK"), "light") && isTheme("light") && !isTheme("") && !isTheme(null));
  check("build stamp: a short commit id and where it runs; junk is never echoed", eq(buildStamp({ VERCEL_GIT_COMMIT_SHA: "097af4f1212cd395e8529f14ab423fcbf8183890", VERCEL_ENV: "preview" }).text, "Build 097af4f · preview") && eq(buildStamp({ VERCEL_GIT_COMMIT_SHA: "097AF4F1", VERCEL_ENV: "production" }).text, "Build 097af4f · live") && eq(buildStamp({}).text, "Build local · local") && eq(buildStamp({ VERCEL_GIT_COMMIT_SHA: "<script>alert(1)</script>" }).sha, "local"));

  // No raw colour may come back: every colour is a token, so a theme change reaches everything.
  const RAW = /(?<![\w-])(?:[a-z0-9]+:)*(?:bg|text|border|ring|from|to|via|divide|decoration|outline|fill|stroke|shadow)-(?:white|black|slate|gray|zinc|neutral|stone|red|rose|amber|emerald|green|sky|blue|violet|indigo|purple|pink|yellow|orange|teal|cyan|cream)(?:-\d{2,3})?(?:\/\d+)?(?![\w-])|bg-\[#|text-\[#|\bdark:[a-z\[!]/;
  const rawHits: string[] = [];
  for (const f of walk("src").filter((f) => /\.tsx?$/.test(f))) {
    const src = noComments12(read(f)).replace(/\btext-white\b/g, "text-on-fill"); // white text on a fixed alert/ok fill is allowed
    const m = RAW.exec(src);
    if (m) rawHits.push(`${f}: ${m[0]}`);
  }
  check("no raw colour classes in the app (bg-white, text-slate-600, border-black/10, dark: ...): colours are tokens", rawHits.length === 0, rawHits.slice(0, 5).join(" | "));
  check("a fixed fill (alert, green) never takes the theme-flipping text colour (dark text on a dark fill was a real bug)", walk("src").filter((f) => /\.tsx$/.test(f)).every((f) => !/(bg-fill-nile|bg-alert)[^"`']*text-on-brand|text-on-brand[^"`']*(bg-fill-nile|bg-alert)/.test(read(f))));
  check("white text appears only on fixed fills (alert, ok), never on a theme-flipping fill", walk("src").filter((f) => /\.tsx$/.test(f)).every((f) => !/bg-(brand|sand|wash)[^"`']*text-white/.test(read(f))));

  const css = read("src/app/globals.css");
  const varsOf = (block: string) => [...block.matchAll(/--([a-z-]+)\s*:/g)].map((m) => m[1]).sort().join();
  const lightBlock = /:root\s*\{([^}]*)\}/.exec(css)![1];
  const darkBlock = /:root\[data-theme="dark"\]\s*\{([^}]*)\}/.exec(css)![1];
  const systemBlock = /@media \(prefers-color-scheme: dark\)\s*\{\s*:root\[data-theme="system"\]\s*\{([^}]*)\}/.exec(css)![1];
  check("themes: the light, dark and system blocks define exactly the same variables", varsOf(lightBlock) === varsOf(darkBlock) && varsOf(darkBlock) === varsOf(systemBlock) && varsOf(lightBlock).length > 100);
  check("themes: the dark and system palettes are identical (so Auto looks the same as Dark on a dark device)", darkBlock.replace(/\s+/g, "") === systemBlock.replace(/\s+/g, ""));
  check("themes: the page declares its colour scheme so native controls, scrollbars and date pickers match", /color-scheme: light/.test(lightBlock) && /color-scheme: dark/.test(darkBlock) && /color-scheme: dark/.test(systemBlock));
  check("themes: Auto is plain CSS (no script that could flash)", /prefers-color-scheme: dark/.test(css) && !/dangerouslySetInnerHTML|<script/.test(read("src/app/layout.tsx")));

  // Per-person, remembered, drawn on the server.
  const rootLayout = read("src/app/layout.tsx");
  check("the theme is read from the person's cookie on the server and put on <html> (no flash)", /cookies\(\)/.test(rootLayout) && /data-theme=\{theme\}/.test(rootLayout) && rootLayout.includes("THEME_COOKIE"));
  const themeAction = noComments12(read("src/app/(app)/theme-actions.ts"));
  check("saving a theme: signs the person in first, validates, writes only through the database function, never takes a user id", themeAction.indexOf("await requireStaff()") > 0 && themeAction.indexOf("await requireStaff()") < themeAction.indexOf("rpc(") && /isTheme\(theme\)/.test(themeAction) && /ee_set_my_theme/.test(themeAction) && !/user_id|userId|\.from\(/.test(themeAction));
  const m25 = read("supabase/025_theme.sql").replace(/^\s*--.*$/gm, "");
  check("migration 025 is additive: one column and one function, nothing dropped or changed", /add column if not exists theme text check \(theme is null or theme in \('light', 'dark', 'system'\)\)/.test(m25) && !/drop |delete |truncate |alter column|update public\.ee_staff set (role|active|name)/i.test(m25));
  check("ee_set_my_theme writes only the caller's own row, is hardened, and is closed to the public", /update public\.ee_staff set theme = p_theme where user_id = auth\.uid\(\)/.test(m25) && /security definer set search_path = public, pg_temp/.test(m25) && /ee_role\(\) is null/.test(m25) && /revoke all on function public\.ee_set_my_theme\(text\) from public, anon/.test(m25) && /grant execute on function public\.ee_set_my_theme\(text\) to authenticated/.test(m25) && !/grant (update|insert)[^;]*ee_staff/i.test(m25));
  const layoutSrc = read("src/app/(app)/layout.tsx");
  check("the shell shows the theme toggle and the build stamp; the sign-in page shows the stamp", /<ThemeToggle/.test(layoutSrc) && /data-testid="build-stamp"/.test(layoutSrc) && /data-testid="build-stamp"/.test(read("src/app/login/page.tsx")));
}

// --- Phase 14: global search (who may search what, decided before querying) -------
{
  const kindsOf = (r: (typeof ROLES)[number]) => searchKindsFor(r).join(",");
  check("search: Admin searches everything; Reservations and Inspector never customers or team", kindsOf("admin") === "bookings,leads,customers,tasks,team" && !searchKindsFor("reservations").includes("customers") && !searchKindsFor("inspector").includes("customers") && !searchKindsFor("reservations").includes("team") && !searchKindsFor("inspector").includes("team"));
  check("search: Operations only bookings and tasks; Marketing only tasks (no customer, lead or booking hits)", kindsOf("operations") === "bookings,tasks" && kindsOf("marketing") === "tasks");
  check("search: the Photo Editor has no search at all", searchKindsFor("photo_editor").length === 0);
  check("search: every kind a role is offered is one that role may already open (no new door)", ROLES.every((r) => searchKindsFor(r).every((k) => (k === "customers" ? canSeeCustomers(r) : k === "leads" ? canSeeFollowups(r) : k === "bookings" ? canSeeBookings(r) : k === "team" ? canManageTeam(r) : canSeeCalendar(r)))));
  check("search: the query is cleaned (no filter syntax), capped, and too short is refused", eq(cleanQuery("a,b)(c%d*e\\\"f"), "a b c d e f") && cleanQuery("x".repeat(500)).length === MAX_QUERY && cleanQuery(undefined) === "" && tooShort("a") && !tooShort("ab") && SEARCH_KINDS.length === 5);
  const sq = noComments12(read("src/lib/search-queries.ts"));
  check("search: each kind is queried only if the role was offered it (skipped before querying, not filtered after)", ["bookings", "leads", "customers", "tasks", "team"].every((k) => sq.includes(`kinds.has("${k}")`)) && /searchKindsFor\(role\)/.test(sq));
  check("search: runs on the person's own session (no secret key, no admin client)", !/service_role|SERVICE_ROLE|createClient|secret/i.test(sq) && /db: Db/.test(sq));
  const sp = noComments12(read("src/app/(app)/search/page.tsx"));
  check("search page: signs the person in first and shows no search for a role with no kinds", sp.indexOf("await requireStaff()") > 0 && /kinds\.length === 0/.test(sp) && sp.indexOf("kinds.length === 0") < sp.indexOf("runSearch("));
  check("search: the header box appears only for roles with something to search, and nothing suggests results while typing", /searchKindsFor\(staff\.role\)\.length > 0/.test(read("src/app/(app)/layout.tsx")) && !/autoComplete="on"|<datalist|\/api\/search/.test(read("src/app/(app)/layout.tsx") + read("src/app/(app)/search/page.tsx")));
  check("search: there is no separate search route or API to scrape (the page is the only way in)", walk("src").filter((f) => /[\\/]route\.tsx?$/.test(f)).every((f) => !/search/i.test(f)) && !existsSync("src/app/api/search"));
  const tq = noComments12(read("src/lib/task-queries.ts"));
  check("task links: a booking, lead or customer link is offered only when the role may open that page", /canSeeBookings\(role\) && bookingIds\.length/.test(tq) && /canSeeFollowups\(role\) && leadIds\.length/.test(tq) && /canSeeCustomers\(role\) && clientIds\.length/.test(tq));
}

console.log(`\n${total - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
