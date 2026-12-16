// End-to-end test for "Waiting on others" (D5): a real browser against the running app and the real database.
// Needs the throwaway logins from README "Testing".
//
// It can be re-run as often as you like WITHOUT resetting anything. Each run makes its own booking and its own
// inquiry (unique names), and marks are never deleted by design, so it only looks at its own records.
//
//   BASE_URL=http://localhost:3100 npx tsx e2e/waiting.mts

import { mkdirSync, readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { chromium, type Page } from "playwright-core";

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const PASS = process.env.E2E_PASSWORD ?? "E2e-Test-Pass-7731";
const RES = "e2e-res@example.invalid";
const OPS = "e2e-ops@example.invalid";
const ADMIN = "e2e-admin@example.invalid";
const MKT = "e2e-mkt@example.invalid";
const INSP = "e2e-insp@example.invalid";
const PHOTO = "e2e-photo@example.invalid";
mkdirSync("e2e/output", { recursive: true });

const env = Object.fromEntries(
  readFileSync(process.env.E2E_ENV_FILE ?? ".env.local", "utf8").split("\n").filter((l) => l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
);

let passed = 0;
const failures: string[] = [];
async function step(name: string, fn: () => Promise<void>) {
  try {
    await Promise.race([fn(), new Promise((_, rej) => setTimeout(() => rej(new Error("step timed out after 90s")), 90_000))]);
    passed += 1;
    console.log(`  ok   ${name}`);
  } catch (e) {
    failures.push(name);
    console.log(`  FAIL ${name}\n       ${(e as Error).message.split("\n")[0]}`);
  }
}
function expect(cond: unknown, msg: string) {
  if (!cond) throw new Error(msg);
}
async function bodyText(page: Page) {
  return (await page.evaluate("document.body.innerText") as string).replace(/\s+/g, " ");
}
async function settle(page: Page, click: () => Promise<void>) {
  await Promise.all([page.waitForResponse((r) => r.request().method() === "POST"), click()]);
  await page.waitForTimeout(2200);
  await page.waitForLoadState("networkidle");
}
async function signIn(page: Page, email: string) {
  await page.context().clearCookies();
  await page.goto(`${BASE}/login`);
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', PASS);
  await settle(page, () => page.click('button[type="submit"]'));
}
async function dbAs(email: string) {
  const c = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email, password: PASS });
  if (error) throw new Error(`login ${email}: ${error.message}`);
  return c;
}
async function userId(email: string) {
  const c = await dbAs(email);
  const { data, error } = await c.auth.getUser();
  if (error || !data.user) throw new Error(`user ${email}: ${error?.message}`);
  return data.user.id;
}
const go = async (page: Page, path: string) => {
  await page.goto(`${BASE}${path}`);
  await page.waitForLoadState("networkidle");
};
/** The page's "Waiting on X" line, waited for (a redirect after a save can take a moment on a busy machine). */
async function waitingOnIs(page: Page, text: string) {
  try {
    await page.locator('[data-testid="waiting-on"]', { hasText: text }).first().waitFor({ timeout: 8000 });
  } catch {
    throw new Error(`not waiting on ${text}`);
  }
}
const RUN = Date.now().toString(36).toUpperCase();
const RUN_NUM = String(Date.now()).slice(-6);
const plus = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--no-sandbox"] });
let bookingId = "";
let bookingRef = "";
let leadId = "";
const leadName = `E2E Wait Lia ${RUN}`;
const marksOf = async (db: Awaited<ReturnType<typeof dbAs>>, kind: string, id: string) => {
  const r = await db.from("ee_waiting").select("id, on_label, on_kind, note, cleared_at, clear_note, set_by").eq("record_kind", kind).eq("record_id", id).order("set_at");
  if (r.error) throw new Error(`read marks: ${r.error.message}`);
  return r.data ?? [];
};
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  ctx.setDefaultTimeout(15000);
  const page = await ctx.newPage();
  const resId = await userId(RES);
  const opsId = await userId(OPS);

  console.log("Set-up: one booking and one open inquiry, recorded through the normal intake");
  await step("Reservations records a booking and an inquiry", async () => {
    const res = await dbAs(RES);
    const b = await res.rpc("ee_intake", { p: { name: `E2E Wait Bea ${RUN}`, phone: `+2010${RUN_NUM}1`, platform: "WhatsApp", next_followup_on: plus(30), booking: { service_type: "Photoshoot", total_cents: 100000, deposit_cents: 0, start: plus(5), end: plus(5) } } });
    expect(!b.error, `booking: ${b.error?.message}`);
    bookingRef = (b.data as { booking_ref: string }).booking_ref;
    const l = await res.rpc("ee_intake", { p: { name: leadName, phone: `+2010${RUN_NUM}2`, platform: "WhatsApp", next_followup_on: plus(30) } });
    expect(!l.error, `inquiry: ${l.error?.message}`);
    const admin = await dbAs(ADMIN);
    const bk = await admin.from("ee_bookings").select("id").eq("ref", bookingRef).limit(1);
    bookingId = bk.data?.[0]?.id ?? "";
    const ld = await admin.from("ee_leads").select("id").eq("name", leadName).limit(1);
    leadId = ld.data?.[0]?.id ?? "";
    expect(!!bookingId && !!leadId, "the new records were not found");
  });

  console.log("Reservations marks a booking");
  await signIn(page, RES);
  await step("a booking starts with no mark", async () => {
    await go(page, `/bookings/${bookingRef}`);
    expect((await page.locator('[data-testid="waiting-panel"]').count()) === 1, "no Waiting on panel");
    expect((await page.locator('[data-testid="waiting-none"]').count()) === 1, "it already has a mark");
  });
  await step("marking it as waiting on a team member saves the person's name and the note", async () => {
    await page.selectOption('[data-testid="waiting-panel"] select[name="on_kind"]', "person");
    await page.selectOption('[data-testid="waiting-panel"] select[name="on_user"]', opsId);
    await page.fill('[data-testid="waiting-panel"] textarea[name="note"]', "Need the driver list");
    await settle(page, () => page.click('[data-testid="waiting-set"]'));
    const t = await bodyText(page);
    expect(/marked as waiting/i.test(t), "no confirmation");
    expect((await page.locator('[data-testid="waiting-current"]').count()) === 1, "no current mark shown");
    expect(/Need the driver list/.test(t), "the note is not shown");
    expect(/marked by you/i.test(t), "not shown as marked by me");
    const rows = await marksOf(await dbAs(RES), "booking", bookingId);
    expect(rows.length === 1 && rows[0].on_kind === "person" && rows[0].on_label === "E2E Ops" && rows[0].cleared_at === null, `database: ${JSON.stringify(rows)}`);
  });
  await step("the mark shows on My Desk under Waiting on others, not as overdue work", async () => {
    await go(page, "/desk/work?kind=marked_waiting");
    const item = page.locator(`[data-testid="work-item"][data-kind="marked_waiting"]`, { hasText: bookingRef });
    expect((await item.count()) === 1, "the mark is not on My Desk");
    const t = (await item.first().innerText()).replace(/\s+/g, " ");
    expect(/waiting on: e2e ops/i.test(t), `no 'Waiting on': ${t}`);
    expect(/yours/i.test(t), "not shown as mine");
    expect(!/overdue/i.test(t), "shown as overdue");
    await go(page, "/desk");
    expect(/waiting on others/i.test(await bodyText(page)), "no Waiting on others card on My Desk");
  });
  await step("a new mark replaces the old one, which stays as history", async () => {
    await go(page, `/bookings/${bookingRef}`);
    await page.selectOption('[data-testid="waiting-panel"] select[name="on_kind"]', "management");
    await settle(page, () => page.click('[data-testid="waiting-set"]'));
    await waitingOnIs(page, "Management");
    const rows = await marksOf(await dbAs(RES), "booking", bookingId);
    expect(rows.length === 2, `expected 2 rows, got ${rows.length}`);
    expect(rows.filter((r) => r.cleared_at === null).length === 1, "more than one open mark");
    expect(rows[0].clear_note === "Replaced by a new mark" && rows[0].on_label === "E2E Ops", "the old mark was changed");
    await page.click('[data-testid="waiting-history"] summary');
    expect((await page.locator('[data-testid="waiting-past"]').count()) === 1, "the earlier mark is not in the history");
  });
  await step("someone outside the team is written by name; an empty name is refused with a clear note and nothing is saved", async () => {
    await go(page, `/bookings/${bookingRef}`);
    await page.selectOption('[data-testid="waiting-panel"] select[name="on_kind"]', "external");
    await page.fill('[data-testid="waiting-panel"] input[name="label"]', "   ");
    await settle(page, () => page.click('[data-testid="waiting-set"]'));
    expect(/write who it is waiting on/i.test(await bodyText(page)), "no 'Write who it is waiting on' note");
    expect((await marksOf(await dbAs(RES), "booking", bookingId)).length === 2, "a mark was saved");
    await page.selectOption('[data-testid="waiting-panel"] select[name="on_kind"]', "external");
    await page.fill('[data-testid="waiting-panel"] input[name="label"]', "Hotel Nile");
    await settle(page, () => page.click('[data-testid="waiting-set"]'));
    await waitingOnIs(page, "Hotel Nile");
  });
  await step("a person chosen from the team list must be chosen: leaving it empty is refused", async () => {
    await go(page, `/bookings/${bookingRef}`);
    await page.selectOption('[data-testid="waiting-panel"] select[name="on_kind"]', "person");
    await settle(page, () => page.click('[data-testid="waiting-set"]'));
    expect(/choose who it is waiting on/i.test(await bodyText(page)), "no 'Choose who it is waiting on' note");
    expect((await marksOf(await dbAs(RES), "booking", bookingId)).length === 3, "a mark was saved");
  });

  console.log("Operations works on the booking, not on the inquiry");
  await signIn(page, OPS);
  await step("Operations sees the booking's mark and can clear it; the row stays as history", async () => {
    await go(page, `/bookings/${bookingRef}`);
    expect(/hotel nile/i.test(await bodyText(page)), "Operations does not see the mark");
    await page.fill('[data-testid="waiting-current"] input[name="clear_note"]', "Room list arrived");
    await settle(page, () => page.click('[data-testid="waiting-clear"]'));
    expect((await page.locator('[data-testid="waiting-none"]').count()) === 1, "still marked as waiting");
    const rows = await marksOf(await dbAs(OPS), "booking", bookingId);
    expect(rows.length === 3 && rows.every((r) => r.cleared_at !== null), "a row was lost or is still open");
    expect(rows[2].clear_note === "Room list arrived", `clear note: ${rows[2].clear_note}`);
  });
  await step("Operations can mark the booking too", async () => {
    await page.selectOption('[data-testid="waiting-panel"] select[name="on_kind"]', "management");
    await page.fill('[data-testid="waiting-panel"] textarea[name="note"]', "Needs a decision on the car");
    await settle(page, () => page.click('[data-testid="waiting-set"]'));
    expect(/needs a decision on the car/i.test(await bodyText(page)), "not marked");
  });
  await step("Operations can neither read nor change an inquiry's marks (database)", async () => {
    const res = await dbAs(RES);
    const set = await res.rpc("ee_wait_set", { p_kind: "lead", p_record: leadId, p_on_kind: "external", p_label: "The customer", p_note: "Passport details" });
    expect(!set.error, `Reservations marking the inquiry: ${set.error?.message}`);
    const ops = await dbAs(OPS);
    expect((await marksOf(ops, "lead", leadId)).length === 0, "Operations can read an inquiry's marks");
    const w = await ops.rpc("ee_wait_set", { p_kind: "lead", p_record: leadId, p_on_kind: "management" });
    expect(!!w.error && /cannot mark/i.test(w.error.message), `Operations marked an inquiry: ${w.error?.message ?? "accepted"}`);
  });

  console.log("Reservations: the inquiry, and finishing a record");
  await signIn(page, RES);
  await step("the inquiry page shows the mark; My Desk lists the person's OWN marks (the booking's current mark was put on by Operations)", async () => {
    await go(page, `/followups/${leadId}`);
    expect(/the customer/i.test(await bodyText(page)) && /passport details/i.test(await bodyText(page)), "the inquiry's mark is not shown");
    await go(page, "/desk/work?kind=marked_waiting");
    expect((await page.locator('[data-testid="work-item"][data-kind="marked_waiting"]', { hasText: bookingRef }).count()) === 0, "Reservations' desk shows a mark that Operations put on");
    expect((await page.locator('[data-testid="work-item"][data-kind="marked_waiting"]', { hasText: "Inquiry from" }).count()) >= 1, "the inquiry's mark is missing from My Desk");
  });
  await step("when the inquiry is closed its mark leaves My Desk, and the page no longer offers the form", async () => {
    const res = await dbAs(RES);
    const before = await page.locator(`[data-testid="work-item"][data-key="marked_waiting:${(await marksOf(res, "lead", leadId)).find((r) => r.cleared_at === null)!.id}"]`).count();
    const closed = await res.rpc("ee_close_lead", { p_lead: leadId, p_reason: "E2E test finished" });
    expect(!closed.error, `closing: ${closed.error?.message}`);
    await go(page, "/desk/work?kind=marked_waiting");
    const markId = (await marksOf(res, "lead", leadId)).find((r) => r.cleared_at === null)!.id;
    expect((await page.locator(`[data-testid="work-item"][data-key="marked_waiting:${markId}"]`).count()) === 0, `a finished inquiry's mark is still on My Desk (it was ${before} before)`);
    await go(page, `/followups/${leadId}`);
    expect((await page.locator('[data-testid="waiting-set"]').count()) === 0, "the form is offered on a closed inquiry");
    expect(/finished/i.test(await page.locator('[data-testid="waiting-readonly"]').innerText()), "no 'finished' note");
    const w = await res.rpc("ee_wait_set", { p_kind: "lead", p_record: leadId, p_on_kind: "management" });
    expect(!!w.error && /already finished/i.test(w.error.message), `marking a closed inquiry: ${w.error?.message ?? "accepted"}`);
  });
  await step("the 'See all' list for waiting work shows only waiting items", async () => {
    await go(page, "/desk/work?waiting=1");
    const kinds = await page.locator('[data-testid="work-item"]').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.kind));
    expect(kinds.length >= 1 && kinds.every((k) => ["marked_waiting", "awaiting_deposit", "photos_with_editor"].includes(k ?? "")), `kinds: ${kinds.join()}`);
  });

  console.log("Admin, Inspector, Marketing, Photo Editor");
  await step("Admin sees everyone's marks on My Desk", async () => {
    await signIn(page, ADMIN);
    await go(page, "/desk/work?kind=marked_waiting");
    const item = page.locator('[data-testid="work-item"][data-kind="marked_waiting"]', { hasText: bookingRef });
    expect((await item.count()) === 1, "Admin does not see Reservations' mark");
    expect(!/yours/i.test((await item.first().innerText())), "shown as the Admin's own");
    expect(/waiting on: management/i.test((await item.first().innerText())), "no 'Waiting on: Management'");
  });
  await step("the Inspector sees the marks but the form is not offered, and the database refuses them", async () => {
    await signIn(page, INSP);
    await go(page, `/bookings/${bookingRef}`);
    expect(/needs a decision on the car/i.test(await bodyText(page)), "the Inspector does not see the mark");
    expect((await page.locator('[data-testid="waiting-set"]').count()) === 0 && (await page.locator('[data-testid="waiting-clear"]').count()) === 0, "the Inspector is offered a form");
    const insp = await dbAs(INSP);
    const w = await insp.rpc("ee_wait_set", { p_kind: "booking", p_record: bookingId, p_on_kind: "management" });
    expect(!!w.error, "the Inspector marked a booking");
    const open = (await marksOf(insp, "booking", bookingId)).find((r) => r.cleared_at === null);
    const c = await insp.rpc("ee_wait_clear", { p_id: open!.id });
    expect(!!c.error, "the Inspector cleared a mark");
  });
  await step("Marketing and the Photo Editor see no marks, and cannot write any", async () => {
    for (const who of [MKT, PHOTO]) {
      const db = await dbAs(who);
      expect((await marksOf(db, "booking", bookingId)).length === 0, `${who} reads marks`);
      const w = await db.rpc("ee_wait_set", { p_kind: "booking", p_record: bookingId, p_on_kind: "management" });
      expect(!!w.error, `${who} marked a booking`);
    }
    await signIn(page, PHOTO);
    await go(page, "/desk");
    expect((await page.locator('[data-testid="work-item"][data-kind="marked_waiting"]').count()) === 0, "the Photo Editor's desk shows marks");
  });
  await step("direct writes to the waiting table are refused (insert, update, delete)", async () => {
    const c = await dbAs(RES);
    const ins = await c.from("ee_waiting").insert({ record_kind: "booking", record_id: bookingId, record_label: "x", on_kind: "management", on_label: "Management", set_by: resId });
    expect(!!ins.error, "direct insert was allowed");
    const upd = await c.from("ee_waiting").update({ note: "changed" }).eq("record_id", bookingId).select("id");
    expect(!!upd.error || (upd.data?.length ?? 0) === 0, "direct update was allowed");
    const del = await c.from("ee_waiting").delete().eq("record_id", bookingId).select("id");
    expect(!!del.error || (del.data?.length ?? 0) === 0, "direct delete was allowed");
  });
  await step("'Photos with the editor' on My Desk matches the real photo jobs", async () => {
    const admin = await dbAs(ADMIN);
    const jobs = await admin.from("ee_photo_jobs").select("id", { count: "exact", head: true }).in("status", ["waiting_for_editing", "editing"]);
    await signIn(page, ADMIN);
    await go(page, "/desk/work?kind=photos_with_editor");
    const shown = await page.locator('[data-testid="work-item"][data-kind="photos_with_editor"]').count();
    expect(shown === (jobs.count ?? 0), `desk shows ${shown}, database has ${jobs.count}`);
    if (shown > 0) expect(/waiting on: the photo editor/i.test(await bodyText(page)), "no 'Waiting on: The photo editor'");
  });

  console.log("Phone layout");
  await step("the booking page with its panel and My Desk do not scroll sideways on a phone", async () => {
    const phone = await browser.newContext({ viewport: { width: 390, height: 800 } });
    phone.setDefaultTimeout(15000);
    const p = await phone.newPage();
    await signIn(p, RES);
    for (const path of [`/bookings/${bookingRef}`, "/desk"]) {
      await go(p, path);
      const wide = await p.evaluate("document.documentElement.scrollWidth > window.innerWidth + 1");
      expect(!wide, `${path} scrolls sideways at 390px`);
    }
    await p.screenshot({ path: "e2e/output/waiting-phone.png", fullPage: true });
    await phone.close();
  });
  await page.screenshot({ path: "e2e/output/waiting.png", fullPage: true });
} finally {
  await browser.close();
}
console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) console.log(`failed: ${failures.join(" | ")}`);
process.exit(failures.length ? 1 : 0);
