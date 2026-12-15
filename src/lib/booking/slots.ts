/**
 * THE TIME A SHOOT IS ASKED FOR, AND WHAT THE DESK READS ON THE BOOKING.
 *
 * =========================================================================
 * WHY THIS IS A MODULE AND NOT TWO TERNARIES IN TWO FORMS
 * =========================================================================
 * Both brands ask for a time, and until this file each worked it out inline.
 * Egypt Eye's booking dialog computed:
 *
 *     slotLabel = choice === OTHER_TIME ? otherTime.trim() : choice
 *
 * which sends a time the business never offered as though it were one of its
 * own slots. A desk reading "7:30 AM" on a booking cannot tell whether that
 * is a slot the customer picked off the page — settled, bookable, nothing to
 * decide — or a time they typed in hope. The two need different handling and
 * the booking did not distinguish them.
 *
 * That is the same class of mistake as the deposit copy in wording.ts: one
 * sentence, written twice, drifting into a claim that is not true. So it is
 * one function here, used by both forms, and scripts/check-booking.mts reads
 * these strings rather than a paraphrase of them. CLAUDE.md section 6.
 *
 * =========================================================================
 * AFRICA/CAIRO, AND WHY IT IS ONLY ABOUT THE CALENDAR
 * =========================================================================
 * Slot labels are the business's own words ("6:00 AM") and are already Cairo
 * time. Nothing here converts them, because there is nothing to convert
 * between: the shoot happens in Egypt and the label describes Egypt.
 *
 * What the timezone genuinely decides is which dates and slots are still
 * possible. A customer in Los Angeles opening the page at 23:00 on a Monday
 * is looking at Tuesday morning in Cairo, and `new Date()` in their browser
 * would offer them a date that has already gone. So the calendar's floor and
 * the "that time has passed" state are computed in Cairo, from the visitor's
 * clock, with Intl doing the arithmetic.
 *
 * =========================================================================
 * WHAT THIS FILE DELIBERATELY DOES NOT DO
 * =========================================================================
 * It does not know whether a slot is taken. There is no capacity, booking
 * limit or availability system anywhere in this codebase — `timeSlots` is a
 * list of strings on the product and nothing counts against it. So a slot is
 * disabled here for exactly one reason, which is a fact and not a guess: the
 * date is today in Cairo and the time has already passed.
 *
 * Greying out a slot for any other reason would be the site inventing a
 * constraint, which is both a lie to the customer and a lost booking. When
 * capacity exists, it belongs here beside `slotHasPassed` and the pickers
 * pick it up for free.
 */

/** The sentinel for "none of these times suit me". */
export const CUSTOM_TIME = "__custom__";

/**
 * How a time the business did not offer is written onto the booking.
 *
 * The suffix is the whole point of this module. It travels with the time into
 * the bookings table, both confirmation emails and the admin list, so every
 * reader of that booking sees that the time is an ask rather than a slot.
 *
 * It does NOT change what the booking is: every booking this codebase takes
 * is inserted `status: "requested"` and only a human transition can reach
 * "confirmed" (see lib/booking/status.ts). A custom time cannot create a
 * confirmed reservation because nothing can. This string is so the desk does
 * not have to know that to read the row correctly.
 */
export function markCustomTime(time: string): string {
  return `${time.trim()} (requested, not one of our listed times)`;
}

/** What the customer is told before they type a time of their own. */
export const CUSTOM_TIME_NOTE =
  "Tell us the time you would like and we will come back to you on whether we can do it. " +
  "A time you ask for here is a request, not a held slot.";

/**
 * A product's slots, cleaned.
 *
 * Splits on commas because the Studio field is a list of strings and an
 * editor has already pasted three times into one row of it. The live rooftop
 * product holds exactly that: a single entry reading
 * "\t6:00 AM, 9:00 AM, 1:00 PM". Splitting here means the picker shows three
 * buttons rather than one button with three times printed on it.
 *
 * lib/sanityShape.ts does the same split on the way out of the CMS. This is
 * not a second opinion but the same rule applied to content-file data, which
 * never passes through that function.
 */
export function normaliseSlots(value: unknown): string[] {
  const rows = Array.isArray(value) ? value : [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    if (typeof row !== "string") continue;
    for (const part of row.split(",")) {
      const slot = part.trim();
      if (slot === "") continue;
      const key = slot.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(slot);
    }
  }
  return out;
}

/**
 * The string that goes on the booking.
 *
 * `slots.length === 0` is the no-slots product, where the only possible
 * answer is a free-text preference and there is nothing for it to be
 * "other" than — so it is not marked as a request against a list that does
 * not exist.
 */
export function slotLabelFor({
  slots,
  choice,
  customTime,
}: {
  slots: readonly string[];
  choice: string;
  customTime: string;
}): string {
  const typed = customTime.trim();
  if (slots.length === 0) return typed;
  if (choice === CUSTOM_TIME) return typed === "" ? "" : markCustomTime(typed);
  return choice.trim();
}

/** Whether the time question has been answered well enough to continue. */
export function slotReady({
  slots,
  choice,
  customTime,
}: {
  slots: readonly string[];
  choice: string;
  customTime: string;
}): boolean {
  if (slots.length === 0) return true;
  if (choice === "") return false;
  if (choice === CUSTOM_TIME) return customTime.trim() !== "";
  return true;
}

/**
 * Today's date in Cairo, as the value a date input wants.
 *
 * `en-CA` because its short date format is already YYYY-MM-DD; the
 * alternative is three formatToParts lookups to rebuild the same string.
 */
export function cairoToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: CAIRO,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** Minutes since midnight in Cairo right now. */
export function cairoMinutesNow(now: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: CAIRO,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(now);
  const [hour, minute] = parts.split(":").map((n) => Number(n));
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return 0;
  return hour * 60 + minute;
}

/**
 * A slot label as minutes since midnight, or null if it is not a clock time.
 *
 * Null is the important return. Slot labels are free text in the Studio and
 * the business writes things like "Sunrise" and "Golden hour" in them. An
 * unparseable label is never treated as having passed — it stays selectable,
 * because the alternative is a site that hides "Sunrise" after noon for no
 * reason the customer can see.
 */
export function slotMinutes(slot: string): number | null {
  const match = /(\d{1,2})\s*:\s*(\d{2})\s*(am|pm)?/i.exec(slot.trim());
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2]);
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return null;
  if (hour > 23 || minute > 59) return null;
  const meridiem = match[3]?.toLowerCase();
  if (meridiem === "pm" && hour < 12) hour += 12;
  if (meridiem === "am" && hour === 12) hour = 0;
  if (hour > 23) return null;
  return hour * 60 + minute;
}

/**
 * Whether this slot is already behind us.
 *
 * ONLY true for a slot whose time has passed on a date that is today in
 * Cairo. A future date never disables anything, an unparseable label never
 * disables, and this is the single reason any slot is ever shown as
 * unavailable. See the note at the top of this file: there is no capacity
 * system, so there is nothing else to be honest about.
 *
 * The 30 minute grace is so a customer at 8:58 is not refused the 9:00
 * sunrise slot the business would happily still take by phone.
 */
export function slotHasPassed({
  slot,
  dateIso,
  now = new Date(),
}: {
  slot: string;
  dateIso: string;
  now?: Date;
}): boolean {
  if (dateIso.trim() === "") return false;
  if (dateIso.trim() !== cairoToday(now)) return false;
  const minutes = slotMinutes(slot);
  if (minutes === null) return false;
  return minutes + GRACE_MINUTES <= cairoMinutesNow(now);
}

const CAIRO = "Africa/Cairo";
const GRACE_MINUTES = 30;

/**
 * A yyyy-mm-dd value as a customer would write it.
 *
 * UTC, deliberately. `new Date("2027-01-20")` is midnight UTC, and formatting
 * that in any timezone west of Greenwich prints the 19th — a booking summary
 * showing the day before the one in the date field, for every customer in the
 * Americas. The input carries no time, so there is nothing to convert: the
 * calendar date is read back exactly as it was typed.
 *
 * Returns "" for an unset or unparseable value so the caller can fall back to
 * its own wording rather than printing "Invalid Date" at a customer.
 */
export function formatBookingDate(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso.trim())) return "";
  const date = new Date(`${iso.trim()}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}
