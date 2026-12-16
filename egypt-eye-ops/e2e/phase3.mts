// End-to-end test for Phase 3 (history and status timestamps): a real browser against the running
// app and the real database. Needs the throwaway logins from README "Testing"
// (e2e-res@, e2e-ops@, e2e-insp@, e2e-mkt@, e2e-photo@ example.invalid). Everything it creates is named "E2E Hist ...".
//
//   BASE_URL=http://localhost:3100 npx tsx e2e/phase3.mts

import { mkdirSync, readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { chromium, type Page } from "playwright-core";

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const PASS = process.env.E2E_PASSWORD ?? "E2e-Test-Pass-7731";
const RES = process.env.E2E_RES ?? "e2e-res@example.invalid";
const OPS = process.env.E2E_OPS ?? "e2e-ops@example.invalid";
const MKT = process.env.E2E_MKT ?? "e2e-mkt@example.invalid";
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
async function bodyText(page: Page) {
  return (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, " ");
}
async function clickAndSettle(page: Page, selector: string) {
  await Promise.all([page.waitForResponse((r) => r.request().method() === "POST"), page.click(selector)]);
  await page.waitForTimeout(800);
  await page.waitForLoadState("networkidle");
}
async function signIn(page: Page, email: string) {
  await page.goto(`${BASE}/login`);
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', PASS);
  await clickAndSettle(page, 'button[type="submit"]');
}
async function signOut(page: Page) {
  await page.context().clearCookies();
}
/** Wait (up to 8s) for a region to contain some text: the screen updates just after the server replies. */
async function waitForIn(page: Page, testId: string, needle: string) {
  await page
    .waitForFunction(
      ([id, n]) => (document.querySelector(`[data-testid="${id}"]`)?.textContent ?? "").replace(/\s+/g, " ").includes(n),
      [testId, needle],
      { timeout: 8000 },
    )
    .catch(() => {});
}
async function regionText(page: Page, testId: string) {
  const el = page.locator(`[data-testid="${testId}"]`);
  if ((await el.count()) === 0) return "";
  return ((await el.first().textContent()) ?? "").replace(/\s+/g, " ");
}

const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
async function dbAs(email: string) {
  const c = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email, password: PASS });
  if (error) throw new Error(`login ${email}: ${error.message}`);
  return c;
}

const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--no-sandbox"] });
let ref = "";
let leadId = "";
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  ctx.setDefaultTimeout(15000);
  const page = await ctx.newPage();

  console.log("Set-up: an inquiry that becomes a booking");
  await step("reservations creates an inquiry with a booking through the unified form's database function", async () => {
    const db = await dbAs(RES);
    const { data, error } = await db.rpc("ee_intake", {
      p: {
        name: "E2E Hist Maya",
        email: "e2e-hist-maya@example.invalid",
        platform: "WhatsApp",
        pax: 2,
        booking: { service_type: "Photoshoot", total_cents: 60000, deposit_cents: 0, start: addDays(today, 10), end: addDays(today, 11) },
      },
    });
    expect(!error, `intake failed: ${error?.message}`);
    ref = (data as { booking_ref: string }).booking_ref;
    leadId = (data as { lead_id: string }).lead_id;
    expect(ref && leadId, "no booking ref or lead id returned");
  });

  console.log("Reservations: history on the booking");
  await step("the booking page shows Created, with the status dates", async () => {
    await signIn(page, RES);
    await page.goto(`${BASE}/bookings/${ref}`);
    const h = await regionText(page, "booking-history");
    expect(h.includes("Booking created as Quoted"), `history: ${h.slice(0, 200)}`);
    const d = await regionText(page, "status-dates");
    expect(d.includes("Created:") && d.includes("Quoted:") && !d.includes("Confirmed:"), `status dates: ${d}`);
  });
  await step("changing the status to Confirmed is recorded with old and new value, and stamps Confirmed", async () => {
    await page.selectOption('select[name="status"]', "confirmed");
    await clickAndSettle(page, 'form:has(select[name="status"]) button[type="submit"]');
    await page.goto(`${BASE}/bookings/${ref}`);
    const h = await regionText(page, "booking-history");
    expect(h.includes("Status changed from Quoted to Confirmed"), `history: ${h.slice(0, 300)}`);
    expect((await regionText(page, "status-dates")).includes("Confirmed:"), "Confirmed date not shown");
  });
  await step("a deposit change is recorded in dollars, with who made it", async () => {
    await page.fill('input[name="deposit"]', "200");
    await clickAndSettle(page, 'form:has(input[name="deposit"]) button[type="submit"]');
    await page.goto(`${BASE}/bookings/${ref}`);
    await waitForIn(page, "booking-history", "Deposit changed");
    const h = await regionText(page, "booking-history");
    expect(h.includes("Deposit changed from $0 to $200"), `history: ${h.slice(0, 400)}`);
    expect(h.includes("by ") && h.includes("(Reservations)"), "who and role missing");
  });
  await step("the lead page lists changes to the record", async () => {
    await page.goto(`${BASE}/followups/${leadId}`);
    const t = await bodyText(page);
    // innerText applies the headings' uppercase styling, so compare without case.
    expect(t.toLowerCase().includes("changes to this record"), "changes card missing");
    expect((await regionText(page, "lead-changes")).includes("Inquiry recorded"), "creation row missing");
  });

  console.log("Operations: sees what others changed, never the money");
  await step("operations sees the change on Today's Recent changes panel, linking to the booking", async () => {
    await signOut(page);
    await signIn(page, OPS);
    await page.goto(`${BASE}/ops`);
    const r = await regionText(page, "recent-changes");
    expect(r.includes(ref), `panel: ${r.slice(0, 300)}`);
    expect(r.includes("Status changed from Quoted to Confirmed"), "status change not in the panel");
    expect(r.includes("E2E Hist Maya"), "customer name not in the panel");
  });
  await step("operations' panel and booking history contain no price or deposit rows", async () => {
    await page.goto(`${BASE}/ops`);
    const r = await regionText(page, "recent-changes");
    expect(!r.includes("Deposit changed") && !r.includes("Total price") && !r.includes("$200"), `money leaked into the panel: ${r.slice(0, 400)}`);
    await page.goto(`${BASE}/bookings/${ref}`);
    const h = await regionText(page, "booking-history");
    expect(h.includes("Status changed") && !h.includes("Deposit changed") && !h.includes("$200"), `history: ${h.slice(0, 400)}`);
  });
  await step("operations' own day edit is recorded under Operations", async () => {
    await page.goto(`${BASE}/bookings/${ref}`);
    await page.locator("details summary").first().click().catch(() => {});
    await page.fill('input[name="pickup_location"]', "E2E Hist Hotel");
    await clickAndSettle(page, 'form:has(input[name="pickup_location"]) button[type="submit"]');
    await page.goto(`${BASE}/bookings/${ref}`);
    await waitForIn(page, "booking-history", "Pickup location");
    const h = await regionText(page, "booking-history");
    expect(h.includes("Pickup location set to E2E Hist Hotel") && h.includes("(Operations)"), `history: ${h.slice(0, 400)}`);
  });

  console.log("Reservations: sees operations' change");
  await step("reservations sees the pickup change made by Operations, plus the money rows", async () => {
    await signOut(page);
    await signIn(page, RES);
    await page.goto(`${BASE}/bookings/${ref}`);
    const h = await regionText(page, "booking-history");
    expect(h.includes("Pickup location set to E2E Hist Hotel") && h.includes("(Operations)"), "operations' change missing");
    expect(h.includes("Deposit changed from $0 to $200"), "money row missing for reservations");
  });

  console.log("Inspector, Marketing, Photo Editor");
  await step("the inspector reads the history on both pages and sees the money rows", async () => {
    await signOut(page);
    await signIn(page, INSP);
    await page.goto(`${BASE}/bookings/${ref}`);
    expect((await regionText(page, "booking-history")).includes("Deposit changed from $0 to $200"), "inspector cannot read the booking history");
    await page.goto(`${BASE}/followups/${leadId}`);
    expect((await regionText(page, "lead-changes")).includes("Inquiry recorded"), "inspector cannot read the lead changes");
  });
  await step("marketing and the photo editor get nothing from the history, even straight from the database", async () => {
    for (const who of [MKT, PHOTO]) {
      const db = await dbAs(who);
      const a = await db.from("ee_changes").select("id");
      const b = await db.from("ee_recent_changes").select("id");
      expect(!a.error && (a.data ?? []).length === 0, `${who} read ${a.data?.length} history rows (${a.error?.message ?? ""})`);
      expect(!b.error && (b.data ?? []).length === 0, `${who} read ${b.data?.length} recent rows`);
    }
  });

  console.log("The history cannot be written or timestamps forged");
  await step("nobody can add, change or erase history rows through the app's own access", async () => {
    for (const who of [RES, OPS, INSP]) {
      const db = await dbAs(who);
      const ins = await db.from("ee_changes").insert({ entity: "booking", kind: "created" });
      expect(ins.error, `${who} inserted a history row`);
      const upd = await db.from("ee_changes").update({ new_value: "tampered" }).not("id", "is", null);
      expect(upd.error, `${who} updated history`);
      const del = await db.from("ee_changes").delete().not("id", "is", null);
      expect(del.error, `${who} deleted history`);
    }
  });
  await step("a typed status date is ignored by the database", async () => {
    const db = await dbAs(RES);
    await db.from("ee_bookings").update({ confirmed_at: "2000-01-01T00:00:00Z", quoted_at: "2000-01-01T00:00:00Z" }).eq("ref", ref);
    const { data } = await db.from("ee_bookings").select("confirmed_at, quoted_at").eq("ref", ref).single();
    expect(data && !String(data.confirmed_at).startsWith("2000") && !String(data.quoted_at).startsWith("2000"), `timestamps overwritten: ${JSON.stringify(data)}`);
  });

  console.log("Mobile");
  await step("the history reads on a phone with no sideways scrolling", async () => {
    const m = await browser.newContext({ viewport: { width: 390, height: 800 } });
    m.setDefaultTimeout(15000);
    const mp = await m.newPage();
    await signIn(mp, RES);
    await mp.goto(`${BASE}/bookings/${ref}`);
    expect((await regionText(mp, "booking-history")).includes("Status changed"), "history missing on mobile");
    const overflow = await mp.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    expect(!overflow, "page scrolls sideways on mobile");
    await mp.screenshot({ path: `${OUT}/phase3-mobile.png`, fullPage: true });
    await m.close();
  });
} finally {
  await browser.close();
}
console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) console.log(`Failed: ${failures.join("; ")}`);
process.exit(failures.length ? 1 : 0);
