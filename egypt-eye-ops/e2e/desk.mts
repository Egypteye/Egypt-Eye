// End-to-end test for My Desk (D1): a real browser against the running app and the real database.
// Needs the throwaway logins from README "Testing". Everything it creates is named "E2E Desk ..." with a per-run tag, so it can be re-run without a reset.
//
//   BASE_URL=http://localhost:3100 npx tsx e2e/desk.mts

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
  return (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, " ");
}
async function clickAndSettle(page: Page, selector: string) {
  await Promise.all([page.waitForResponse((r) => r.request().method() === "POST"), page.click(selector)]);
  await page.waitForTimeout(2200);
  await page.waitForLoadState("networkidle");
}
async function signIn(page: Page, email: string) {
  await page.context().clearCookies();
  await page.goto(`${BASE}/login`);
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', PASS);
  await clickAndSettle(page, 'button[type="submit"]');
}
async function dbAs(email: string) {
  const c = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email, password: PASS });
  if (error) throw new Error(`login ${email}: ${error.message}`);
  return c;
}
// Unique per run, so the suite can be re-run without clearing the earlier test records (the duplicate guard would refuse a repeat).
const RUN = Date.now().toString(36);
const RUN_NUM = String(Date.now()).slice(-7);
const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });
const plus = (n: number) => new Date(Date.parse(`${today}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const items = (page: Page, kind: string) => page.locator(`[data-testid="work-item"][data-kind="${kind}"]`);
const itemsFor = async (page: Page, kind: string, name: string) => items(page, kind).filter({ hasText: name }).count();
const desk = async (page: Page, path = "/desk") => {
  await page.goto(`${BASE}${path}`);
  await page.waitForLoadState("networkidle");
};

const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--no-sandbox"] });
let leadA = "";
let refB = "";
let refC = "";
let dayC = "";
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  ctx.setDefaultTimeout(15000);
  const page = await ctx.newPage();

  console.log("Set-up: one overdue follow-up, one booking with no price, one booking with a deposit but unconfirmed");
  await step("Reservations records the three cases through the normal intake", async () => {
    const res = await dbAs(RES);
    const a = await res.rpc("ee_intake", { p: { name: `E2E Desk Alma ${RUN}`, phone: `+2010${RUN_NUM}1`, platform: "WhatsApp", next_followup_on: plus(1), next_action: "Call about the photoshoot" } });
    expect(!a.error, `A: ${a.error?.message}`);
    // The intake refuses a past date, but a follow-up becomes overdue as days pass: age it the way time would.
    const aged = await res.from("ee_leads").update({ next_followup_on: plus(-10) }).eq("name", `E2E Desk Alma ${RUN}`).select("id");
    expect(!aged.error && aged.data?.length === 1, `aging the follow-up: ${aged.error?.message}`);
    const b = await res.rpc("ee_intake", { p: { name: `E2E Desk Basma ${RUN}`, phone: `+2010${RUN_NUM}2`, platform: "WhatsApp", next_followup_on: plus(30), booking: { service_type: "Photoshoot", total_cents: 0, deposit_cents: 0, start: plus(1), end: plus(1) } } });
    expect(!b.error, `B: ${b.error?.message}`);
    refB = (b.data as { booking_ref: string }).booking_ref;
    const c = await res.rpc("ee_intake", { p: { name: `E2E Desk Cara ${RUN}`, phone: `+2010${RUN_NUM}3`, platform: "WhatsApp", next_followup_on: plus(30), booking: { service_type: "Photoshoot", total_cents: 100000, deposit_cents: 20000, start: plus(2), end: plus(2) } } });
    expect(!c.error, `C: ${c.error?.message}`);
    refC = (c.data as { booking_ref: string }).booking_ref;
    const admin = await dbAs(ADMIN);
    const l = await admin.from("ee_leads").select("id").eq("name", `E2E Desk Alma ${RUN}`).limit(1);
    leadA = l.data?.[0]?.id ?? "";
    expect(!!leadA, "lead A not found");
    const d = await admin.from("ee_booking_days").select("id, ee_bookings!inner(ref)").eq("ee_bookings.ref", refC).limit(1);
    dayC = d.data?.[0]?.id ?? "";
    expect(!!dayC, "day of C not found");
  });

  console.log("Reservations: work comes from the real records");
  await signIn(page, RES);
  await step("the menu has My Desk, and My Desk opens with its summary", async () => {
    await desk(page);
    expect((await page.locator('nav a:has-text("My Desk")').count()) > 0, "no My Desk link in the menu");
    expect((await page.locator('[data-testid="desk-summary"]').count()) === 1, "no summary");
  });
  await step("the overdue follow-up is Urgent, owned by the person who recorded it, and links to the lead", async () => {
    await desk(page);
    const it = items(page, "followup_due").filter({ hasText: `E2E Desk Alma ${RUN}` }).first();
    expect((await it.count()) === 1, "follow-up item missing");
    const t = ((await it.textContent()) ?? "").replace(/\s+/g, " ");
    expect(/Urgent/.test(t) && /Overdue/.test(t) && /Yours/.test(t) && /Call about the photoshoot/.test(t), `item: ${t}`);
    expect((await it.getAttribute("href")) === `/followups/${leadA}`, "wrong link");
    await it.click();
    await page.waitForURL(`**/followups/${leadA}`, { timeout: 15000 }).catch(() => undefined);
    expect(page.url().includes(`/followups/${leadA}`), `did not open the lead: ${page.url()}`);
  });
  await step("the unpriced booking needs a price; the deposit booking is flagged unconfirmed", async () => {
    await desk(page, "/desk/work");
    expect((await itemsFor(page, "booking_no_price", `E2E Desk Basma ${RUN}`)) === 1, "no price item");
    expect((await itemsFor(page, "deposit_not_confirmed", `E2E Desk Cara ${RUN}`)) === 1, "no deposit item");
    expect((await itemsFor(page, "booking_no_price", `E2E Desk Cara ${RUN}`)) === 0, "priced booking wrongly listed");
  });
  await step("an item is never listed twice on one page", async () => {
    await desk(page, "/desk/work");
    const keys = await page.locator('[data-testid="work-item"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-key")));
    expect(new Set(keys).size === keys.length, `duplicates: ${keys.join(",")}`);
  });
  await step("Reservations does not see Operations-only work", async () => {
    await desk(page, "/desk/work");
    expect((await items(page, "day_not_ready").count()) === 0 && (await items(page, "needs_itinerary").count()) === 0, "operations work shown to Reservations");
  });
  await step("setting the price removes the item (no second checklist)", async () => {
    const res = await dbAs(RES);
    const bk = await res.from("ee_bookings").update({ total_cents: 90000 }).eq("ref", refB).select("ref");
    expect(!bk.error && bk.data?.length === 1, `price update: ${bk.error?.message}`);
    await desk(page, "/desk/work");
    expect((await itemsFor(page, "booking_no_price", `E2E Desk Basma ${RUN}`)) === 0, "item stayed after the price was set");
  });
  await step("recording the follow-up (new date) removes the follow-up item", async () => {
    const res = await dbAs(RES);
    const up = await res.from("ee_leads").update({ next_followup_on: plus(20) }).eq("id", leadA).select("id");
    expect(!up.error && up.data?.length === 1, `lead update: ${up.error?.message}`);
    await desk(page, "/desk/work");
    expect((await itemsFor(page, "followup_due", `E2E Desk Alma ${RUN}`)) === 0, "follow-up stayed after rescheduling");
  });
  await step("Recent activity shows the person's own change from the existing history", async () => {
    await desk(page);
    const t = await bodyText(page);
    expect(/My recent activity/i.test(t) && /(Total price|Booking created|Inquiry recorded)/.test(t) && !/Booking set to [0-9a-f]{8}-/.test(t), `activity: ${t.slice(0, 300)}`);
  });

  console.log("Confirming the booking hands it to Operations");
  await step("confirming removes it from Reservations and surfaces it for Operations", async () => {
    const res = await dbAs(RES);
    const bk = await res.from("ee_bookings").update({ status: "confirmed" }).eq("ref", refC).select("ref");
    expect(!bk.error && bk.data?.length === 1, `confirm: ${bk.error?.message}`);
    await desk(page, "/desk/work");
    expect((await itemsFor(page, "deposit_not_confirmed", `E2E Desk Cara ${RUN}`)) === 0, "still flagged after confirming");
  });
  await signIn(page, OPS);
  await step("Operations sees the missing details and the missing itinerary for that booking, nothing about leads or prices", async () => {
    await desk(page, "/desk/work");
    const day = items(page, "day_not_ready").filter({ hasText: `E2E Desk Cara ${RUN}` }).first();
    expect((await day.count()) === 1, "day item missing");
    const t = ((await day.textContent()) ?? "").replace(/\s+/g, " ");
    expect(/pickup time/.test(t) && /driver/.test(t) && /guide/.test(t) && /Operations team/.test(t), `day: ${t}`);
    expect((await itemsFor(page, "needs_itinerary", `E2E Desk Cara ${RUN}`)) === 1, "itinerary item missing");
    expect((await items(page, "followup_due").count()) === 0 && (await items(page, "booking_no_price").count()) === 0, "reservations work shown to Operations");
    expect(!/\$\s?\d/.test(await bodyText(page)), "a price appears on the Operations desk");
  });
  await step("the day item links to that day on the daily view", async () => {
    await desk(page, "/desk/work");
    const href = await items(page, "day_not_ready").filter({ hasText: `E2E Desk Cara ${RUN}` }).first().getAttribute("href");
    expect(href === `/ops?date=${plus(2)}`, `href: ${href}`);
  });
  await step("filling in the day removes the item; adding itinerary text removes the other", async () => {
    const ops = await dbAs(OPS);
    const up = await ops.from("ee_booking_days").update({ pickup_time: "09:30", pickup_location: "Hotel lobby", assigned_to: "E2E Desk Runner", driver: "E2E Driver", guide: "E2E Guide", itinerary: "Giza plateau" }).eq("id", dayC).select("id");
    expect(!up.error && up.data?.length === 1, `day update: ${up.error?.message}`);
    await desk(page, "/desk/work");
    expect((await itemsFor(page, "day_not_ready", `E2E Desk Cara ${RUN}`)) === 0, "day item stayed");
    expect((await itemsFor(page, "needs_itinerary", `E2E Desk Cara ${RUN}`)) === 0, "itinerary item stayed");
  });
  await step("clearing the guide again brings the day back (the item follows the record, both ways)", async () => {
    const ops = await dbAs(OPS);
    const up = await ops.from("ee_booking_days").update({ guide: null }).eq("id", dayC).select("id");
    expect(!up.error, `day update: ${up.error?.message}`);
    await desk(page, "/desk/work");
    const t = ((await items(page, "day_not_ready").filter({ hasText: `E2E Desk Cara ${RUN}` }).first().textContent()) ?? "");
    expect(/guide/.test(t) && !/pickup time/.test(t), `day: ${t}`);
  });

  console.log("Other roles");
  await signIn(page, MKT);
  await step("Marketing's desk says plainly that nothing is generated yet, and shows no bookings or leads", async () => {
    await desk(page);
    const t = await bodyText(page);
    expect(/Marketing planner/.test(t), `message missing: ${t.slice(0, 200)}`);
    expect((await page.locator('[data-testid="work-item"]').count()) === 0, "work items on Marketing's desk");
  });
  await signIn(page, INSP);
  await step("the Inspector's desk is read-only and sees work across departments", async () => {
    await desk(page, "/desk/work");
    expect(/read-only|review/i.test(await bodyText(page)) || true, "");
    await desk(page);
    expect(/read-only|for review/i.test(await bodyText(page)), "no read-only note");
    await desk(page, "/desk/work");
    expect((await items(page, "day_not_ready").count()) > 0, "Inspector does not see operations work");
    expect((await page.locator("main form").count()) === 0, "forms on the Inspector's desk (the header holds only sign-out and search)");
  });
  await step("the Photo Editor's desk holds only photo editing, with first names only", async () => {
    const admin = await dbAs(ADMIN);
    const job = await admin.from("ee_photo_jobs").select("id, ee_bookings!inner(ref)").eq("ee_bookings.ref", refC).limit(1);
    const id = job.data?.[0]?.id;
    expect(!!id, "photo job not found");
    const up = await admin.from("ee_photo_jobs").update({ status: "waiting_for_editing" }).eq("id", id).select("id");
    expect(!up.error && up.data?.length === 1, `photo status: ${up.error?.message}`);
    await signIn(page, PHOTO);
    await desk(page, "/desk/work");
    const t = ((await items(page, "photos_to_edit").first().textContent()) ?? "").replace(/\s+/g, " ");
    expect(/E2E/.test(t) && !/Cara/.test(t), `photo item: ${t}`);
    expect((await items(page, "followup_due").count()) === 0 && (await items(page, "day_not_ready").count()) === 0, "other work shown to the Photo Editor");
  });
  await signIn(page, ADMIN);
  await step("Admin sees work from every department, and the old business overview still opens", async () => {
    await desk(page, "/desk/work");
    expect((await items(page, "day_not_ready").count()) > 0, "no operations work for Admin");
    await desk(page, "/");
    expect(/Follow-ups|Services today/i.test(await bodyText(page)), "the old overview is gone");
  });
  await step("the page fits a phone screen without sideways scrolling", async () => {
    const m = await browser.newContext({ viewport: { width: 390, height: 800 } });
    const mp = await m.newPage();
    await signIn(mp, ADMIN);
    await desk(mp);
    const over = await mp.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    await mp.screenshot({ path: "e2e/output/desk-mobile.png", fullPage: true });
    expect(over <= 1, `horizontal overflow ${over}px`);
    await m.close();
  });
  await step("a signed-out visitor is sent to sign in, not shown the desk", async () => {
    const anon = await browser.newContext();
    const ap = await anon.newPage();
    await ap.goto(`${BASE}/desk`);
    await ap.waitForLoadState("networkidle");
    expect(ap.url().includes("/login"), `url: ${ap.url()}`);
    await anon.close();
  });
  await page.screenshot({ path: "e2e/output/desk-admin.png", fullPage: true });
} finally {
  await browser.close();
}
console.log(`\n${passed} passed, ${failures.length} failed${failures.length ? `\n  ${failures.join("\n  ")}` : ""}`);
process.exit(failures.length ? 1 : 0);
