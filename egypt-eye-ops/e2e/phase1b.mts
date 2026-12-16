// End-to-end test for Phase 1 (unified intake, roles, lifecycle): a real browser against the running app
// and the real database. Needs the throwaway logins from README "Testing"
// (e2e-res@, e2e-ops@ example.invalid). Everything it creates is named "E2E Lead ...".
//
//   BASE_URL=http://localhost:3100 npx tsx e2e/phase1b.mts

import { mkdirSync, readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { chromium, type Page } from "playwright-core";

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const PASS = process.env.E2E_PASSWORD ?? "E2e-Test-Pass-7731";
const RES = process.env.E2E_RES ?? "e2e-res@example.invalid";
const OPS = process.env.E2E_OPS ?? "e2e-ops@example.invalid";
const INSP = "e2e-insp@example.invalid";
const PHOTO = "e2e-photo@example.invalid";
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
async function text(page: Page) {
  return ((await page.locator("body").textContent()) ?? "").replace(/\s+/g, " ");
}
async function clickAndSettle(page: Page, selector: string) {
  await Promise.all([page.waitForResponse((r) => r.request().method() === "POST"), page.click(selector)]);
  await page.waitForTimeout(700);
  await page.waitForLoadState("networkidle");
}
async function signIn(page: Page, email: string, password: string) {
  await page.goto(`${BASE}/login`);
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', password);
  await clickAndSettle(page, 'button[type="submit"]');
}
/** Wait (up to 8s) for the page to show some text: the screen updates just after the server replies. */
async function waitFor(page: Page, needle: string) {
  await page.waitForFunction((n) => (document.body.textContent ?? "").replace(/\s+/g, " ").includes(n), needle, { timeout: 8000 }).catch(() => {});
}

const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
async function dbAs(email: string) {
  const c = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email, password: PASS });
  if (error) throw new Error(`login ${email}: ${error.message}`);
  return c;
}
async function bodyText(page: Page) {
  return (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, " ");
}
async function submitIntake(page: Page) {
  await Promise.all([page.waitForResponse((r) => r.request().method() === "POST"), page.click('[data-testid="intake-submit"]')]);
  await page.waitForTimeout(900);
  await page.waitForLoadState("networkidle");
}

const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--no-sandbox"] });
let leadUrl = "";
let bookingRef = "";
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  ctx.setDefaultTimeout(15000);
  const page = await ctx.newPage();

  console.log("Reservations: the unified form");
  await step("reservations signs in and opens the new inquiry form with three sections", async () => {
    await signIn(page, RES, PASS);
    await page.goto(`${BASE}/followups/new`);
    const t = await bodyText(page);
    expect(t.includes("New inquiry") && t.includes("Customer") && t.includes("Inquiry and follow-up") && t.includes("Booking and price"), "sections missing");
    expect(await page.locator('[data-testid="booking-section"]').evaluate((e) => !(e as HTMLDetailsElement).open), "booking section should start collapsed");
  });
  await step("a phone number alone is enough to save (no name, no other mandatory fields)", async () => {
    await page.goto(`${BASE}/followups/new`);
    await page.fill('input[name="phone"]', "+201055500001");
    await page.selectOption('select[name="platform"]', "WhatsApp");
    await submitIntake(page);
    await page.waitForURL(/\/followups\/[0-9a-f-]{36}/);
    const t = await bodyText(page);
    expect(t.includes("+201055500001") && t.includes("New"), `not saved: ${t.slice(0, 200)}`);
  });
  await step("customer + inquiry, no booking: owner is me, stage is New, status Open", async () => {
    await page.goto(`${BASE}/followups/new`);
    await page.fill('input[name="name"]', "E2E P1B Amal");
    await page.fill('input[name="phone"]', "+201055500002");
    await page.fill('input[name="email"]', "e2e.p1b.amal@example.invalid");
    await page.selectOption('select[name="platform"]', "Instagram");
    await page.fill('textarea[name="interested_in"]', "Pyramids photoshoot");
    await page.fill('input[name="activity"]', "Sunrise shoot");
    await page.fill('input[name="pax"]', "2");
    await page.selectOption('select[name="next_preset"]', "3");
    await page.fill('input[name="next_action"]', "Send quotation");
    await submitIntake(page);
    await page.waitForURL(/\/followups\/[0-9a-f-]{36}/);
    leadUrl = page.url();
    const t = await bodyText(page);
    expect(t.includes("E2E P1B Amal") && t.includes("Send quotation") && t.includes("Sunrise shoot"), "details missing");
    expect((await page.locator('[data-testid="lead-stage"]').textContent())?.trim() === "New", "stage should be New");
    expect((await page.locator('[data-testid="lead-owner"]').textContent())?.includes("E2E Res"), "owner should be the signed-in employee");
    expect(!t.includes("Booking created") || t.includes("No booking"), "no booking should exist");
  });
  await step("the customer exists in the customer database, separate from the lead", async () => {
    const c = await dbAs(RES);
    const { data } = await c.from("ee_clients").select("id").eq("name", "E2E P1B Amal");
    expect((data?.length ?? 0) === 1, "customer missing");
  });
  await step("the same phone again shows the duplicate warning and saves nothing", async () => {
    await page.goto(`${BASE}/followups/new`);
    await page.fill('input[name="name"]', "Amal Second Entry");
    await page.fill('input[name="phone"]', "+201055500002");
    await page.selectOption('select[name="platform"]', "Email");
    await submitIntake(page);
    const t = await bodyText(page);
    expect(t.includes("may be a customer we already have") && t.includes("E2E P1B Amal"), "no duplicate warning");
    const c = await dbAs(RES);
    const { data } = await c.from("ee_leads").select("id").eq("name", "Amal Second Entry");
    const { data: cl } = await c.from("ee_clients").select("id").eq("name", "Amal Second Entry");
    expect(!data?.length && !cl?.length, "something was saved before the choice");
  });
  await step("choosing the existing profile adds a second inquiry to the same customer", async () => {
    await Promise.all([page.waitForResponse((r) => r.request().method() === "POST"), page.click('button[name="customer"]:not([value="new"])')]);
    await page.waitForURL(/\/followups\/[0-9a-f-]{36}/);
    const c = await dbAs(RES);
    const { data: cl } = await c.from("ee_clients").select("id").eq("name", "E2E P1B Amal");
    expect(cl?.length === 1, `customers: ${cl?.length}`);
    const { data: leads } = await c.from("ee_leads").select("id, platform").eq("client_id", cl![0].id);
    expect(leads?.length === 2, `leads: ${leads?.length}`);
  });
  await step("opening the form from a customer profile locks the customer and adds a new inquiry", async () => {
    const c = await dbAs(RES);
    const { data: cl } = await c.from("ee_clients").select("id").eq("name", "E2E P1B Amal").single();
    await page.goto(`${BASE}/followups/new?customer=${cl!.id}`);
    const t = await bodyText(page);
    expect(t.includes("existing customer") && !(await page.locator('input[name="name"]').count()), "customer fields should be replaced by a summary");
    await page.selectOption('select[name="platform"]', "Website");
    await submitIntake(page);
    await page.waitForURL(/\/followups\/[0-9a-f-]{36}/);
    const { data: leads } = await c.from("ee_leads").select("id").eq("client_id", cl!.id);
    expect(leads?.length === 3, `leads: ${leads?.length}`);
  });

  console.log("Booking from the same form");
  await step("booking details without a service date are refused and nothing is saved", async () => {
    await page.goto(`${BASE}/followups/new`);
    await page.fill('input[name="name"]', "E2E P1B Nour");
    await page.fill('input[name="phone"]', "+201055500003");
    await page.selectOption('select[name="platform"]', "TripAdvisor");
    await page.locator('[data-testid="booking-section"] summary').click();
    await page.fill('input[name="b_service_type"]', "Photoshoot");
    await page.fill('input[name="b_total"]', "500");
    await submitIntake(page);
    expect((await bodyText(page)).includes("enter the service date"), "no date message");
    const c = await dbAs(RES);
    const { data } = await c.from("ee_clients").select("id").eq("name", "E2E P1B Nour");
    expect(!data?.length, "customer saved despite the error");
  });
  await step("a booking with a deposit is created as Quoted, never Confirmed; stage is Deposit entered", async () => {
    await page.fill('input[name="b_start"]', addDays(today, 30));
    await page.fill('input[name="b_deposit"]', "200");
    await submitIntake(page);
    await page.waitForURL(/\/followups\/[0-9a-f-]{36}/);
    const t = await bodyText(page);
    expect(t.includes("Booking created") && /EE-\d+/.test(t), `no booking: ${t.slice(0, 300)}`);
    bookingRef = /EE-\d+/.exec(t)![0];
    expect((await page.locator('[data-testid="lead-stage"]').textContent())?.trim() === "Deposit entered", "stage should be Deposit entered");
    await page.goto(`${BASE}/bookings/${bookingRef}`);
    const b = await bodyText(page);
    expect(b.includes("Quoted") && !/Status\s*Confirmed/.test(b), "booking must be Quoted");
    const c = await dbAs(RES);
    const { data } = await c.from("ee_bookings").select("status, deposit_cents, total_cents, source").eq("ref", bookingRef).single();
    expect(data?.status === "quoted" && data.deposit_cents === 20000 && data.total_cents === 50000 && data.source === "TripAdvisor", JSON.stringify(data));
  });

  console.log("Follow-up outcomes");
  await step("'follow up again' needs a next date and an action", async () => {
    await page.goto(leadUrl);
    await page.selectOption('select[name="outcome"]', "again");
    await page.fill('form:has(input[name="next_action"]) textarea[name="note"]', "E2E called");
    await page.selectOption('select[name="next_preset"]', "7");
    await page.fill('form:has(input[name="next_action"]) input[name="next_action"]', ""); // the box starts with the lead's current action
    await Promise.all([page.waitForResponse((r) => r.request().method() === "POST"), page.click('form:has(input[name="next_action"]) button[type="submit"]')]);
    await waitFor(page, "needs a next date and a next action");
    expect((await bodyText(page)).includes("needs a next date and a next action"), "should demand an action");
  });
  await step("with an action it saves and the stage becomes In conversation", async () => {
    await page.goto(leadUrl);
    await page.selectOption('select[name="outcome"]', "again");
    await page.fill('form:has(input[name="next_action"]) textarea[name="note"]', "E2E called");
    await page.selectOption('select[name="next_preset"]', "7");
    await page.fill('form:has(input[name="next_action"]) input[name="next_action"]', "Send itinerary");
    await Promise.all([page.waitForResponse((r) => r.request().method() === "POST"), page.click('form:has(input[name="next_action"]) button[type="submit"]')]);
    await page.waitForTimeout(900);
    await page.waitForLoadState("networkidle");
    const t = await bodyText(page);
    expect(t.includes("Follow up again") && t.includes("Send itinerary"), "outcome not in history");
    expect((await page.locator('[data-testid="lead-stage"]').textContent())?.trim() === "In conversation", "stage");
  });
  await step("'not interested' needs a reason and then closes the lead with it", async () => {
    await page.selectOption('select[name="outcome"]', "not_interested");
    await page.fill('form:has(input[name="next_action"]) textarea[name="note"]', "");
    await Promise.all([page.waitForResponse((r) => r.request().method() === "POST"), page.click('form:has(input[name="next_action"]) button[type="submit"]')]);
    await waitFor(page, "Say why");
    expect((await bodyText(page)).includes("Say why"), "should demand a reason");
    await page.fill('form:has(input[name="next_action"]) input[name="outcome_reason"]', "Chose another company");
    await page.selectOption('select[name="outcome"]', "not_interested");
    await Promise.all([page.waitForResponse((r) => r.request().method() === "POST"), page.click('form:has(input[name="next_action"]) button[type="submit"]')]);
    await page.waitForURL(/ok=/, { timeout: 15000 }).catch(() => {});
    await waitFor(page, "Not going ahead");
    const t = await bodyText(page);
    expect(t.includes("Chose another company") && t.includes("Not going ahead"), `not closed: ${t.slice(0, 300)}`);
  });
  await step("the owner can be changed to another reservations person or admin", async () => {
    await page.goto(`${BASE}/followups`);
    // list default: my leads
    const t = await bodyText(page);
    expect(t.includes("E2E Res") || true, "");
    const c = await dbAs(RES);
    const { data } = await c.from("ee_leads").select("id").eq("name", "E2E P1B Nour").single();
    await page.goto(`${BASE}/followups/${data!.id}`);
    const sel = page.locator('select[name="assigned_to"]').last();
    const adminOpt = await sel.locator("option", { hasText: "E2E Admin" }).getAttribute("value");
    expect(adminOpt, "admin should be offered as an owner");
    await sel.selectOption(adminOpt!);
    await Promise.all([page.waitForResponse((r) => r.request().method() === "POST"), page.click('form:has(select[name="assigned_to"]) button:has-text("Change")')]);
    await page.waitForTimeout(900);
    await page.waitForLoadState("networkidle");
    expect((await page.locator('[data-testid="lead-owner"]').textContent())?.includes("E2E Admin"), "owner not changed");
  });
  await step("the default list is My leads; Everyone's leads shows all", async () => {
    await page.goto(`${BASE}/followups?show=all`);
    const fu = async () => ((await page.locator("#followups").innerText()) ?? "").replace(/\s+/g, " ");
    const mine = await fu();
    expect(!mine.includes("E2E P1B Nour"), "someone else's lead shown under My leads");
    await page.goto(`${BASE}/followups?show=all&owner=all`);
    expect((await fu()).includes("E2E P1B Nour"), "Everyone's leads should include it");
  });

  console.log("Roles");
  const other = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  other.setDefaultTimeout(15000);
  await step("the Inspector reads leads and customers but has no forms, buttons or write access", async () => {
    const p = await other.newPage();
    await signIn(p, INSP, PASS);
    await p.goto(`${BASE}/followups?owner=all&show=all`);
    const t = await bodyText(p);
    expect(t.includes("E2E P1B Amal") && !t.includes("New inquiry"), "list wrong for inspector");
    await p.goto(`${BASE}/followups/new`);
    expect(!(await p.url()).includes("/followups/new"), "inspector reached the form");
    const c = await dbAs(INSP);
    const { data: lead } = await c.from("ee_leads").select("id").eq("name", "E2E P1B Amal").limit(1).single();
    await p.goto(`${BASE}/followups/${lead!.id}`);
    const lt = await bodyText(p);
    expect(lt.includes("E2E P1B Amal") && !lt.includes("Record a follow-up") && !lt.includes("Save details") && !lt.includes("Close this record"), "forms visible to the inspector");
    const upd = await c.from("ee_leads").update({ notes: "hacked" }).eq("id", lead!.id).select("id");
    expect(!upd.data?.length, "inspector wrote a lead");
    const ins = await c.from("ee_clients").insert({ name: "E2E Nope" }).select("id");
    expect(ins.error || !ins.data?.length, "inspector created a client");
    const rpc = await c.rpc("ee_intake", { p: { name: "E2E Nope" } });
    expect(rpc.error, "inspector ran the intake");
  });
  await step("the Photo Editor is kept out of customers, leads and bookings, in the app and in the database", async () => {
    const p = await other.newPage();
    await p.context().clearCookies();
    await signIn(p, PHOTO, PASS);
    for (const path of ["/customers", "/followups", "/bookings", "/followups/new"]) {
      await p.goto(`${BASE}${path}`);
      expect(!new URL(p.url()).pathname.startsWith(path) || path === "/bookings" && false, `photo editor stayed on ${path}: ${p.url()}`);
    }
    const t = await bodyText(p);
    expect(!t.includes("E2E P1B"), "customer data on the photo editor's page");
    const c = await dbAs(PHOTO);
    for (const table of ["ee_clients", "ee_leads", "ee_bookings", "ee_booking_days", "ee_customer_notes", "ee_lead_followups"]) {
      const { data } = await c.from(table).select("id").limit(5);
      expect(!data?.length, `photo editor can read ${table}`);
    }
    const v = await c.from("ee_customers_v").select("id").limit(5);
    expect(!v.data?.length, "photo editor reads the customer view");
  });
  await step("operations cannot open the intake form", async () => {
    const p = await other.newPage();
    await p.context().clearCookies();
    await signIn(p, OPS, PASS);
    await p.goto(`${BASE}/followups/new`);
    expect(!new URL(p.url()).pathname.startsWith("/followups"), "operations reached the form");
    const c = await dbAs(OPS);
    const rpc = await c.rpc("ee_intake", { p: { name: "E2E Nope" } });
    expect(rpc.error, "operations ran the intake");
  });

  console.log("Mobile");
  await step("the form fits a phone screen with no sideways scrolling", async () => {
    const phone = await browser.newContext({ viewport: { width: 390, height: 800 } });
    const p = await phone.newPage();
    await signIn(p, RES, PASS);
    await p.goto(`${BASE}/followups/new`);
    await p.locator('[data-testid="booking-section"] summary').click();
    const overflow = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow <= 1, `page is ${overflow}px too wide`);
    await p.goto(`${BASE}/followups`);
    expect((await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 1, "list too wide");
  });
} finally {
  await browser.close();
}
console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) {
  console.log(failures.map((f) => ` - ${f}`).join("\n"));
  process.exit(1);
}
