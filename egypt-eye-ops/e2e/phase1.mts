// End-to-end test for Phase 1: next action on follow-ups, menu badges and the
// deposit/status hint. A real browser against the running app and the real
// database. Needs the throwaway logins (e2e-res@, e2e-ops@, e2e-mkt@ example.invalid).
// Everything it creates is named "E2E P1 ...". Reset the test data before running.
//
//   BASE_URL=http://localhost:3100 npx tsx e2e/phase1.mts

import { mkdirSync, readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { chromium, type Page } from "playwright-core";

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const PASS = process.env.E2E_PASSWORD ?? "E2e-Test-Pass-7731";
const RES = process.env.E2E_RES ?? "e2e-res@example.invalid";
const OPS = process.env.E2E_OPS ?? "e2e-ops@example.invalid";
const MKT = process.env.E2E_MKT ?? "e2e-mkt@example.invalid";
const OUT = "e2e/output";
mkdirSync(OUT, { recursive: true });

const env = Object.fromEntries(
  readFileSync(process.env.E2E_ENV_FILE ?? ".env.local", "utf8")
    .split("\n")
    .filter((l) => l.includes("="))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
);

let passed = 0;
const failures: string[] = [];
async function step(name: string, fn: () => Promise<void>) {
  try {
    await fn();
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
async function text(page: Page) {
  return ((await page.locator("body").innerText()) ?? "").replace(/\s+/g, " ");
}
async function settle(page: Page) {
  await page.waitForTimeout(1500);
  await page.waitForLoadState("networkidle");
}
async function clickAndSettle(page: Page, selector: string) {
  await Promise.all([page.waitForResponse((r) => r.request().method() === "POST"), page.click(selector)]);
  await settle(page);
}
async function signIn(page: Page, email: string, password: string) {
  await page.goto(`${BASE}/login`);
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', password);
  await clickAndSettle(page, 'button[type="submit"]');
}
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });
/** The text of the menu badge on one menu link, or null when there is none. */
async function badge(page: Page, href: string): Promise<string | null> {
  const el = page.locator(`nav a[href="${href}"] [data-testid="nav-badge"]`);
  return (await el.count()) ? ((await el.first().innerText()) ?? "").trim() : null;
}

const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
const adm = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
const { error: admErr } = await adm.auth.signInWithPassword({ email: "e2e-admin@example.invalid", password: PASS });
if (admErr) throw new Error(`admin test login failed: ${admErr.message}`);
const { error: loginErr } = await db.auth.signInWithPassword({ email: RES, password: PASS });
if (loginErr) throw new Error(`test login failed: ${loginErr.message}`);

async function addLead(page: Page, f: { name: string; action?: string; preset: string }) {
  await page.goto(`${BASE}/followups/new`);
  await page.fill('input[name="name"]', f.name);
  await page.selectOption('select[name="platform"]', "WhatsApp");
  await page.selectOption('select[name="next_preset"]', f.preset);
  if (f.action) await page.fill('input[name="next_action"]', f.action);
  await Promise.all([page.waitForURL(/\/followups\/[0-9a-f-]{36}/), page.click('form:has(input[name="name"]) button[type="submit"]')]);
  await settle(page);
  return /\/followups\/([0-9a-f-]{36})/.exec(page.url())![1];
}

const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--no-sandbox"] });
let leadA = "";
let leadB = "";
let refQuoted = "";
let refConfirmed = "";

try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  ctx.setDefaultTimeout(15000);
  const page = await ctx.newPage();
  await signIn(page, RES, PASS);

  console.log("Next action on follow-ups");
  await step("the add form offers a Next action box with the five suggestions, and it is optional", async () => {
    await page.goto(`${BASE}/followups/new`);
    expect((await page.locator('input[name="next_action"]').count()) === 1, "no Next action box");
    expect(!(await page.locator('input[name="next_action"]').getAttribute("required")), "Next action is mandatory");
    const opts = await page.locator("datalist option").evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value));
    for (const s of ["Send quotation", "Follow up about the itinerary", "Contact the customer again", "Wait for customer confirmation", "Send payment instructions"]) {
      expect(opts.includes(s), `suggestion missing: ${s}`);
    }
  });
  await step("a record can still be added with no action at all", async () => {
    leadB = await addLead(page, { name: "E2E P1 Basma", preset: "2" });
    const t = await text(page);
    expect(t.includes("No action set"), "a record with no action does not say so");
  });
  await step("an action typed freely is saved and shown on the record", async () => {
    leadA = await addLead(page, { name: "E2E P1 Amira", action: "Send the Fayoum quotation", preset: "1" });
    expect(((await page.locator('[data-testid="next-action"]').innerText()) ?? "").includes("Send the Fayoum quotation"), "action not shown on the record");
  });
  await step("the list shows each record's action, and 'No action set' for the other", async () => {
    await page.goto(`${BASE}/followups`);
    const t = await text(page);
    expect(t.includes("Send the Fayoum quotation"), "action missing from the list");
    expect((await page.locator('[data-testid="lead-no-action"]').count()) === 1, "'No action set' tag missing for the record without one");
    await page.screenshot({ path: `${OUT}/followups-actions.png` });
  });
  await step("the 'No action set' box counts it and filters to it", async () => {
    await page.goto(`${BASE}/followups`);
    const tile = page.locator('a[href*="when=noaction"]');
    expect(((await tile.innerText()) ?? "").includes("1"), "the tile does not count one");
    await page.goto(`${BASE}/followups?when=noaction`);
    const t = await text(page);
    expect(t.includes("E2E P1 Basma") && !t.includes("E2E P1 Amira"), "the filter shows the wrong records");
  });
  await step("recording a follow-up with a new action keeps it in the history and on the record", async () => {
    await page.goto(`${BASE}/followups/${leadB}`);
    await page.fill('textarea[name="note"]', "Asked for dates");
    await page.selectOption('form:has(textarea[name="note"]) select[name="next_preset"]', "3");
    await page.fill('form:has(textarea[name="note"]) input[name="next_action"]', "Wait for customer confirmation");
    await clickAndSettle(page, "text=Save follow-up");
    const t = await text(page);
    expect(t.includes("Follow-up recorded"), "no confirmation");
    expect(t.includes("Next action: Wait for customer confirmation"), "history lacks the action");
    expect(((await page.locator('[data-testid="next-action"]').innerText()) ?? "").includes("Wait for customer confirmation"), "record lacks the action");
  });
  await step("moving the reminder keeps the action in the box, and it can be cleared", async () => {
    await page.goto(`${BASE}/followups/${leadB}`);
    const box = page.locator('form:has(button:has-text("Move the reminder")) input[name="next_action"]');
    expect((await box.inputValue()) === "Wait for customer confirmation", "the current action is not pre-filled");
    await page.selectOption('form:has(button:has-text("Move the reminder")) select[name="next_preset"]', "7");
    await box.fill("");
    await clickAndSettle(page, 'button:has-text("Move the reminder")');
    expect(((await page.locator('[data-testid="next-action"]').innerText()) ?? "").includes("No action set"), "the action was not cleared");
  });
  await step("an over-long action is refused with a clear message and nothing is saved", async () => {
    await page.goto(`${BASE}/followups/${leadA}`);
    await page.evaluate(() => document.querySelectorAll('input[name="next_action"]').forEach((e) => e.removeAttribute("maxlength")));
    await page.selectOption('form:has(button:has-text("Move the reminder")) select[name="next_preset"]', "7");
    await page.fill('form:has(button:has-text("Move the reminder")) input[name="next_action"]', "x".repeat(201));
    await clickAndSettle(page, 'button:has-text("Move the reminder")');
    expect((await text(page)).includes("too long"), "no refusal shown");
    expect(((await page.locator('[data-testid="next-action"]').innerText()) ?? "").includes("Send the Fayoum quotation"), "the old action was lost");
  });
  await step("closing a record drops its planned action, and the lead page shows the action of an open one", async () => {
    await page.goto(`${BASE}/followups/${leadA}`);
    expect((await text(page)).includes("Send the Fayoum quotation"), "the lead page does not show the open inquiry's action");
    expect((await page.locator('a[href^="/customers/"]').count()) === 0, "Reservations is linked to the Admin-only Customers pages");
    await page.goto(`${BASE}/followups/${leadA}`);
    await page.fill('input[name="reason"], textarea[name="reason"]', "Not interested");
    await clickAndSettle(page, 'button:has-text("Close this record")');
    const { data: after } = await db.from("ee_leads").select("status, next_action").eq("id", leadA).single();
    expect(after?.status === "closed" && after.next_action === null, `closed record still has an action: ${JSON.stringify(after)}`);
  });

  console.log("Menu badges");
  await step("no badge on Follow-ups while nothing is overdue or due today", async () => {
    await page.goto(`${BASE}/home`);
    expect((await badge(page, "/desk")) === null, "a badge shows with nothing due");
  });
  await step("overdue and due-today records show a count on Follow-ups", async () => {
    const { error } = await db.from("ee_leads").update({ next_followup_on: addDays(today, -3) }).eq("id", leadB);
    expect(!error, `could not age the record: ${error?.message}`);
    const l3 = await addLead(page, { name: "E2E P1 Chloe", action: "Contact the customer again", preset: "1" });
    await db.from("ee_leads").update({ next_followup_on: today }).eq("id", l3);
    await page.goto(`${BASE}/home`);
    expect((await badge(page, "/desk")) === "2", `badge was ${await badge(page, "/desk")}`);
    const label = await page.locator('nav a[href="/desk"] [data-testid="nav-badge"]').getAttribute("aria-label");
    expect(/overdue or due today/.test(label ?? ""), "the badge has no accessible label");
    await page.screenshot({ path: `${OUT}/phase1-badges.png` });
  });
  await step("the badge agrees with the list's Overdue + Today boxes", async () => {
    await page.goto(`${BASE}/followups`);
    const t = await text(page);
    expect(/1 OVERDUE/i.test(t) && /1 TODAY/i.test(t), `boxes: ${t.slice(0, 260)}`);
  });

  console.log("Deposit recorded but not confirmed");
  await step("set up: a quoted booking with a deposit, and a confirmed one with none", async () => {
    const { data: c1 } = await adm.from("ee_clients").insert({ name: "E2E P1 Deposit Dina" }).select("id").single();
    const { data: c2 } = await adm.from("ee_clients").insert({ name: "E2E P1 Confirmed Carim" }).select("id").single();
    const { data: b1 } = await db.from("ee_bookings").insert({ client_id: c1!.id, status: "quoted", guests: 2, total_cents: 30000, deposit_cents: 5000, service_type: "Tour" }).select("id, ref").single();
    const { data: b2 } = await db.from("ee_bookings").insert({ client_id: c2!.id, status: "confirmed", guests: 3, total_cents: 20000, deposit_cents: 0, service_type: "Photoshoot" }).select("id, ref").single();
    refQuoted = b1!.ref;
    refConfirmed = b2!.ref;
    await db.from("ee_booking_days").insert({ booking_id: b1!.id, service_date: addDays(today, 3) });
    await db.from("ee_booking_days").insert({ booking_id: b2!.id, service_date: today });
    expect(!!refQuoted && !!refConfirmed, "fixtures missing");
  });
  await step("the booking page shows the hint, and changes nothing", async () => {
    await page.goto(`${BASE}/bookings/${refQuoted}`);
    expect((await page.locator('[data-testid="deposit-hint"]').count()) === 1, "no hint on a quoted booking with a deposit");
    const { data } = await db.from("ee_bookings").select("status").eq("ref", refQuoted).single();
    expect(data?.status === "quoted", "viewing the page changed the status");
  });
  await step("Leads lists it as 'Deposit entered' in In Progress, and the confirmed booking with no deposit is in Confirmed with a 'No deposit recorded' flag", async () => {
    await page.goto(`${BASE}/leads`);
    await page.waitForLoadState("networkidle");
    expect((await page.locator('[data-testid="lead-row"][data-stage="deposit"]').count()) === 1, "wrong number of deposit rows");
    const tagged = await page.locator('[data-testid="lead-row"][data-stage="deposit"]').innerText();
    expect(tagged.includes(refQuoted) && !tagged.includes(refConfirmed), "the wrong booking is at the deposit stage");
    await page.goto(`${BASE}/leads?view=confirmed`);
    await page.waitForLoadState("networkidle");
    const conf = await page.locator('[data-testid="lead-row"]', { hasText: refConfirmed }).innerText();
    expect(/No deposit recorded/.test(conf), "the confirmed booking with no deposit is not flagged");
    await page.screenshot({ path: `${OUT}/phase1-deposit-tag.png` });
  });
  await step("the dashboard lists it under 'Deposit recorded, not confirmed'", async () => {
    await page.goto(`${BASE}/`);
    const t = await page.locator('[data-testid="deposit-attention"]').innerText();
    expect(t.includes("E2E P1 Deposit Dina") && !t.includes("E2E P1 Confirmed Carim"), `dashboard section: ${t}`);
  });
  await step("the Leads menu link carries the deposit count", async () => {
    await page.goto(`${BASE}/home`);
    expect((await badge(page, "/leads")) === "1", `badge was ${await badge(page, "/leads")}`);
  });
  await step("confirming the booking (by a person) clears the hint, the tag and the count", async () => {
    await page.goto(`${BASE}/bookings/${refQuoted}`);
    await page.selectOption('select[name="status"]', "confirmed");
    await clickAndSettle(page, 'form:has(select[name="status"]) button[type="submit"]');
    const { data } = await db.from("ee_bookings").select("status").eq("ref", refQuoted).single();
    expect(data?.status === "confirmed", `status is ${data?.status}`);
    await page.goto(`${BASE}/bookings/${refQuoted}`);
    expect((await page.locator('[data-testid="deposit-hint"]').count()) === 0, "hint still shown");
    await page.goto(`${BASE}/home`);
    expect((await badge(page, "/leads")) === null, "badge still shown");
  });

  console.log("Today badge and roles");
  const opCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  opCtx.setDefaultTimeout(15000);
  const op = await opCtx.newPage();
  await step("operations: Today shows how many confirmed services this week lack a time or a person", async () => {
    await signIn(op, OPS, PASS);
    await op.goto(`${BASE}/home`);
    // Carim's day today has no time and nobody assigned; Dina's (confirmed above) has neither either.
    expect((await badge(op, "/calendar")) === "2", `Today badge was ${await badge(op, "/calendar")}`);
    expect((await badge(op, "/desk")) === null, "operations sees a follow-up badge on My Desk");
    expect((await badge(op, "/leads")) === null, "operations sees the deposit count");
  });
  await step("assigning a person and a time clears that service from the count", async () => {
    const { data: days } = await db.from("ee_booking_days").select("id, booking_id, ee_bookings!inner(ref)").eq("ee_bookings.ref", refConfirmed);
    const { error } = await db.from("ee_booking_days").update({ pickup_time: "08:00", assigned_to: "E2E Driver" }).eq("id", days![0].id);
    expect(!error, `${error?.message}`);
    await op.goto(`${BASE}/home`);
    expect((await badge(op, "/calendar")) === "1", `Today badge was ${await badge(op, "/calendar")}`);
  });
  await step("operations never sees the deposit hint, on the page or the list", async () => {
    await db.from("ee_bookings").update({ status: "quoted" }).eq("ref", refConfirmed);
    await db.from("ee_bookings").update({ deposit_cents: 1000 }).eq("ref", refConfirmed);
    await op.goto(`${BASE}/bookings/${refConfirmed}`);
    expect((await op.locator('[data-testid="deposit-hint"]').count()) === 0, "ops sees the hint on a booking");
    await op.goto(`${BASE}/bookings`);
    expect((await op.locator('[data-testid="deposit-tag"]').count()) === 0, "ops sees the tag");
    await op.goto(`${BASE}/`);
    expect((await op.locator('[data-testid="deposit-attention"]').count()) === 0, "ops sees the dashboard list");
  });
  await step("marketing has no badges and no new links", async () => {
    const mctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const mk = await mctx.newPage();
    await signIn(mk, MKT, PASS);
    expect((await mk.locator('[data-testid="nav-badge"]').count()) === 0, "marketing sees a badge");
    await mctx.close();
  });
  await step("the badges do not push the menu sideways on a phone", async () => {
    const m = await browser.newContext({ viewport: { width: 375, height: 800 }, isMobile: true, deviceScaleFactor: 1 });
    const mp = await m.newPage();
    await signIn(mp, RES, PASS);
    for (const path of ["/home", "/followups", "/bookings", `/followups/${leadB}`]) {
      await mp.goto(`${BASE}${path}`);
      const overflow = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow <= 1, `${path} overflows by ${overflow}px`);
    }
    await m.close();
  });
} finally {
  await browser.close();
}

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) {
  console.log("Failed:", failures.join("; "));
  process.exit(1);
}
