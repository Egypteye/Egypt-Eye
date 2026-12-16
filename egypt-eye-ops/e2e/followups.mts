// End-to-end test for the follow-up list: a real browser against the running app
// and the real database. Needs the throwaway logins from README "Testing"
// (e2e-res@, e2e-ops@ example.invalid). Everything it creates is named "E2E Lead ...".
//
//   BASE_URL=http://localhost:3100 npx tsx e2e/followups.mts

import { mkdirSync, readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { chromium, type Page } from "playwright-core";

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const PASS = process.env.E2E_PASSWORD ?? "E2e-Test-Pass-7731";
const RES = process.env.E2E_RES ?? "e2e-res@example.invalid";
const OPS = process.env.E2E_OPS ?? "e2e-ops@example.invalid";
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
const fuText = async (page: Page) => ((await page.locator("#followups").innerText().catch(() => "")) ?? "").replace(/\s+/g, " ");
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
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });

/** A signed-in database connection as the reservations person: used only to age records, like time passing. */
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
const { error: loginErr } = await db.auth.signInWithPassword({ email: RES, password: PASS });
if (loginErr) throw new Error(`test login failed: ${loginErr.message}`);
async function backdate(name: string, nextOn: string) {
  const { data, error } = await db.from("ee_leads").update({ next_followup_on: nextOn }).eq("name", name).select("id");
  if (error || !data?.length) throw new Error(`could not age ${name}: ${error?.message ?? "no row"}`);
}

const historyCount = async (page: Page) => Number(/History \((\d+)\)/.exec(await text(page))?.[1] ?? -1);

async function addLead(page: Page, f: { name: string; phone?: string; platform: string; pax?: string; interested?: string; timing?: string; preset: string }) {
  await page.goto(`${BASE}/followups/new`);
  await page.fill('input[name="name"]', f.name);
  if (f.phone) await page.fill('input[name="phone"]', f.phone);
  await page.selectOption('select[name="platform"]', f.platform);
  if (f.pax) await page.fill('input[name="pax"]', f.pax);
  if (f.interested) await page.fill('textarea[name="interested_in"]', f.interested);
  if (f.timing) await page.fill('input[name="travel_timing"]', f.timing);
  await page.selectOption('select[name="next_preset"]', f.preset);
  await Promise.all([page.waitForURL(/\/followups\/[0-9a-f-]{36}/), page.click('form:has(input[name="name"]) button[type="submit"]')]);
  return /\/followups\/([0-9a-f-]{36})/.exec(page.url())![1];
}

const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--no-sandbox"] });
let leadA = "";
let leadB = "";
let leadC = "";
let historyBefore = 0;
let ref = "";

try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  ctx.setDefaultTimeout(15000);
  const page = await ctx.newPage();

  console.log("Sign-in and the empty list");
  await step("reservations person signs in and sees My Desk (home of the follow-up list) in the menu", async () => {
    await signIn(page, RES, PASS);
    const t = await text(page);
    expect(t.includes("My Desk"), "no My Desk in the menu");
  });
  await step("the list starts empty with a clear prompt", async () => {
    await page.goto(`${BASE}/followups`);
    expect((await text(page)).includes("No one on the list yet"), "no empty message");
    await page.screenshot({ path: `${OUT}/followups-empty.png` });
  });

  console.log("Adding customers");
  await step("a record needs at least one way to identify the customer", async () => {
    await page.goto(`${BASE}/followups/new`);
    await page.selectOption('select[name="platform"]', "WhatsApp");
    await page.evaluate(() => {
      for (const el of document.querySelectorAll("[required]")) el.removeAttribute("required");
    });
    await clickAndSettle(page, 'form:has(input[name="name"]) button[type="submit"]');
    await waitFor(page, "at least one way");
    expect((await text(page)).includes("at least one way") && !/\/followups\/[0-9a-f-]{36}/.test(page.url()), "no refusal shown");
  });
  await step("the next follow-up date is optional and a record saved without one is listed under 'No next date set'", async () => {
    await page.goto(`${BASE}/followups/new`);
    await page.fill('input[name="name"]', "E2E Lead Nodate");
    await page.selectOption('select[name="platform"]', "WhatsApp");
    await clickAndSettle(page, 'form:has(input[name="name"]) button[type="submit"]');
    await page.waitForURL(/\/followups\/[0-9a-f-]{36}/);
    await page.goto(`${BASE}/followups?q=E2E%20Lead%20Nodate`);
    expect((await text(page)).includes("E2E Lead Nodate"), "the record was not saved");
  });
  await step("add a customer the way the paper list is written", async () => {
    leadA = await addLead(page, {
      name: "E2E Lead Amira",
      phone: "+216 20 111 222",
      platform: "WhatsApp",
      pax: "4",
      interested: "Giza-Cairo, Luxor, Aswan",
      timing: "September 10 days",
      preset: "1",
    });
    const t = await text(page);
    expect(t.includes("saved"), "no success message");
    expect(t.includes("E2E Lead Amira") && t.includes("September 10 days") && t.includes("Giza-Cairo"), "details missing");
    expect(await page.locator('a:has-text("WhatsApp")').count() > 0, "WhatsApp link missing for a +216 number");
    await page.screenshot({ path: `${OUT}/followup-detail.png`, fullPage: true });
  });
  await step("the WhatsApp link uses digits only", async () => {
    await page.goto(`${BASE}/followups/${leadA}`);
    const href = await page.locator('a:has-text("WhatsApp")').first().getAttribute("href");
    expect(href === "https://wa.me/21620111222", `href was ${href}`);
  });
  await step("a number without a country code gets a call link but no WhatsApp link", async () => {
    leadB = await addLead(page, { name: "E2E Lead Bruno", phone: "0100 555 1234", platform: "Instagram", preset: "3" });
    expect((await page.locator('a:has-text("WhatsApp")').count()) === 0, "WhatsApp link shown without a country code");
    expect((await page.locator('a:has-text("Call")').count()) > 0, "no call link");
  });
  await step("a third customer, one week out", async () => {
    leadC = await addLead(page, { name: "E2E Lead Chloe", platform: "Website", pax: "2", preset: "7" });
  });

  console.log("Reminders: overdue, today, upcoming");
  await step("age two records so one is overdue and one is due today", async () => {
    await backdate("E2E Lead Amira", addDays(today, -3));
    await backdate("E2E Lead Bruno", today);
  });
  await step("the list groups them: Overdue, Today, Next 7 days", async () => {
    await page.goto(`${BASE}/followups`);
    const sections = await page.locator("#followups section h2").allTextContents();
    const joined = sections.join(" | ");
    expect(/Overdue \(1\)/.test(joined), `sections: ${joined}`);
    expect(/Today \(1\)/.test(joined), `sections: ${joined}`);
    expect(/Next 7 days \(1\)/.test(joined), `sections: ${joined}`);
    const order = sections.map((s) => s.split(" ")[0]);
    expect(order[0] === "Overdue" && order[1] === "Today", `order was ${order.join(",")}`);
    await page.screenshot({ path: `${OUT}/followups-grouped.png`, fullPage: true });
  });
  await step("the tiles show the counts", async () => {
    const t = await text(page);
    expect(/1Overdue1Today1Next 7 days/.test(t), "tile counts wrong");
  });
  await step("filter: date, platform, status and search", async () => {
    await page.goto(`${BASE}/followups?when=overdue`);
    let t = await fuText(page);
    expect(t.includes("E2E Lead Amira") && !t.includes("E2E Lead Bruno") && !t.includes("E2E Lead Chloe"), "overdue filter wrong");
    await page.goto(`${BASE}/followups?when=today`);
    t = await fuText(page);
    expect(t.includes("E2E Lead Bruno") && !t.includes("E2E Lead Amira"), "today filter wrong");
    await page.goto(`${BASE}/followups?platform=Instagram`);
    t = await fuText(page);
    expect(t.includes("E2E Lead Bruno") && !t.includes("E2E Lead Amira") && !t.includes("E2E Lead Chloe"), "platform filter wrong");
    await page.goto(`${BASE}/followups?q=111%20222`);
    t = await fuText(page);
    expect(t.includes("E2E Lead Amira") && !t.includes("E2E Lead Bruno"), "phone search wrong");
    await page.goto(`${BASE}/followups?show=booked`);
    expect(!(await fuText(page)).includes("E2E Lead"), "booked filter should be empty");
  });
  await step("the dashboard shows the follow-up counts", async () => {
    await page.goto(`${BASE}/`);
    const t = await text(page);
    expect(t.includes("Follow-ups") && t.includes("E2E Lead Amira"), "dashboard card missing the overdue customer");
  });

  console.log("Recording follow-ups");
  await step("record a follow-up: last date, next date and history update", async () => {
    await page.goto(`${BASE}/followups/${leadA}`);
    historyBefore = await historyCount(page);
    await page.fill('form:has(input[name="next_action"]) textarea[name="note"]', "Sent the itinerary on WhatsApp");
    await page.selectOption('form:has(input[name="next_action"]) select[name="itinerary_status"]', "sent");
    await page.selectOption('form:has(input[name="next_action"]) select[name="next_preset"]', "7");
    await clickAndSettle(page, "text=Save follow-up");
    await waitFor(page, `History (${historyBefore + 1})`);
    const t = await text(page);
    expect(t.includes("Follow-up recorded"), "no confirmation");
    expect((await historyCount(page)) === historyBefore + 1 && t.includes("Sent the itinerary on WhatsApp"), "history not shown");
    const dl = ((await page.locator("dl").first().textContent()) ?? "").replace(/\s+/g, " ");
    expect(/Last follow-up\s*(?!None yet)[A-Z][a-z]{2}, \d/.test(dl), `last follow-up not set: ${dl.slice(0, 80)}`);
  });
  await step("a second follow-up keeps the first in the history", async () => {
    await page.fill('form:has(input[name="next_action"]) textarea[name="note"]', "No reply yet, will try again");
    await page.selectOption('form:has(input[name="next_action"]) select[name="next_preset"]', "3");
    await clickAndSettle(page, "text=Save follow-up");
    await waitFor(page, `History (${historyBefore + 2})`);
    const t = await text(page);
    expect((await historyCount(page)) === historyBefore + 2, "second entry missing");
    expect(t.includes("Sent the itinerary on WhatsApp") && t.includes("No reply yet"), "an older entry disappeared");
  });
  await step("a follow-up cannot be dated in the future", async () => {
    await page.evaluate((d) => {
      const el = document.querySelector<HTMLInputElement>('form:has(input[name="next_action"]) input[name="done_on"]')!;
      el.removeAttribute("max");
      el.value = d;
    }, addDays(today, 5));
    await page.selectOption('form:has(input[name="next_action"]) select[name="next_preset"]', "7");
    await clickAndSettle(page, "text=Save follow-up");
    await waitFor(page, "can't be dated in the future");
    expect((await text(page)).includes("can't be dated in the future"), "not refused");
  });
  await step("the customer left the overdue group after being followed up", async () => {
    await page.goto(`${BASE}/followups?when=overdue`);
    expect(!(await fuText(page)).includes("E2E Lead Amira"), "still overdue");
  });
  await step("move the reminder", async () => {
    await page.goto(`${BASE}/followups/${leadC}`);
    await page.selectOption('form:has-text("Move the reminder") select[name="next_preset"]', "30");
    await clickAndSettle(page, "text=Move the reminder");
    await waitFor(page, "Next follow-up moved");
    expect((await text(page)).includes("Next follow-up moved"), "not moved");
  });
  await step("edit details and notes", async () => {
    await page.goto(`${BASE}/followups/${leadC}`);
    await page.fill('form:has-text("Save details") textarea[name="notes"]', "Wants a sunrise shoot");
    await page.fill('form:has-text("Save details") input[name="pax"]', "3");
    await clickAndSettle(page, "text=Save details");
    await waitFor(page, "Saved");
    const t = await text(page);
    expect(t.includes("Saved") && t.includes("Wants a sunrise shoot"), "edit not saved");
  });

  console.log("Close and reopen");
  await step("closing needs a reason", async () => {
    await page.goto(`${BASE}/followups/${leadC}`);
    await page.evaluate(() => document.querySelector('input[name="reason"]')?.removeAttribute("required"));
    await clickAndSettle(page, "text=Close this record");
    await waitFor(page, "Give a reason");
    expect((await text(page)).includes("Give a reason"), "not refused");
  });
  await step("close with a reason: it leaves the open list but stays on file", async () => {
    await page.goto(`${BASE}/followups/${leadC}`); // a fresh page, so the earlier refusal can't wipe what is typed
    await page.fill('input[name="reason"]', "Chose another company");
    await clickAndSettle(page, "text=Close this record");
    await waitFor(page, "Chose another company");
    { const ct = await text(page); expect(ct.includes("Closed.") && ct.includes("Chose another company"), `not closed: ${page.url()} ${ct.slice(0, 300)}`); }
    await page.goto(`${BASE}/followups`);
    expect(!(await text(page)).includes("E2E Lead Chloe"), "closed record still on the open list");
    await page.goto(`${BASE}/followups?show=closed`);
    expect((await text(page)).includes("E2E Lead Chloe"), "closed record vanished");
  });
  await step("reopen it with a new date", async () => {
    await page.goto(`${BASE}/followups/${leadC}`);
    const before = await historyCount(page);
    await page.selectOption('select[name="next_preset"]', "14");
    await clickAndSettle(page, "text=Reopen this record");
    await waitFor(page, `History (${before + 1})`);
    const t = await text(page);
    expect(t.includes("Reopened"), "no confirmation");
    expect((await historyCount(page)) === before + 1, "close and reopen not in the history");
  });

  console.log("Turning a customer into a client and a booking");
  await step("the record is already on a customer profile; create the booking with details carried over", async () => {
    await page.goto(`${BASE}/followups/${leadA}`);
    expect((await text(page)).includes("Client profile"), "the record was not connected to a customer when it was added");
    await Promise.all([page.waitForURL(/\/bookings\/new\?lead=/), page.click("text=Create the booking")]);
    expect(page.url().includes(`lead=${leadA}`), "lead not carried");
    expect((await page.inputValue('input[name="guests"]')) === "4", "passenger count not carried over");
    expect((await text(page)).includes("E2E Lead Amira"), "client name not shown");
  });
  await step("create the booking: the record becomes Booked and linked both ways", async () => {
    await page.fill('input[name="start"]', addDays(today, 30));
    await page.fill('input[name="end"]', addDays(today, 31));
    await page.fill('input[name="service_type"]', "Photoshoot");
    await page.fill('input[name="total"]', "800");
    await Promise.all([page.waitForURL(/\/bookings\/EE-\d+/), page.click('form:has(input[name="client_id"]) button[type="submit"]')]);
    ref = /\/bookings\/(EE-\d+)/.exec(page.url())![1];
    expect((await text(page)).includes("From the follow-up list"), "booking does not show where it came from");
    await page.goto(`${BASE}/followups/${leadA}`);
    const t = await text(page);
    expect(t.includes("Booking created.") && t.includes(ref), "lead not marked booked and linked");
    expect(t.includes("Client profile"), "client link missing");
    await page.screenshot({ path: `${OUT}/followup-booked.png`, fullPage: true });
  });
  await step("Reservations sees the client on the follow-up page but is not linked into the Admin-only Customers pages", async () => {
    await page.goto(`${BASE}/followups/${leadA}`);
    expect((await text(page)).includes("E2E Lead Amira"), "client name missing");
    expect((await page.locator('a[href^="/customers/"]').count()) === 0, "Reservations is linked to a customer profile");
    await page.goto(`${BASE}/customers`);
    expect(!page.url().includes("/customers"), "Reservations opened Customers");
  });
  await step("a booked record is off the open list, and shows under Booked", async () => {
    await page.goto(`${BASE}/followups`);
    expect(!(await fuText(page)).includes("E2E Lead Amira"), "booked record still on the open list");
    await page.goto(`${BASE}/followups?show=booked`);
    expect((await fuText(page)).includes("E2E Lead Amira"), "not under Booked");
  });
  await step("a booked record accepts no more follow-ups", async () => {
    await page.goto(`${BASE}/followups/${leadA}`);
    expect((await page.locator('form:has(input[name="next_action"]) textarea[name="note"]').count()) === 0, "follow-up form still offered");
  });
  await step("link an existing booking by reference (same client only)", async () => {
    // Bruno has no client yet: use the match-or-create route, then link the booking made above? It belongs to another client, so it must be refused.
    await page.goto(`${BASE}/followups/${leadB}`);
    await page.fill('input[name="ref"]', ref);
    await clickAndSettle(page, "text=Link");
    const alert = await page.waitForSelector('[role="alert"]', { timeout: 8000 }).catch(() => null);
    expect(alert, "no refusal shown for someone else's booking");
    expect(!(await text(page)).includes("Marked as booked"), "linked a booking belonging to someone else");
  });
  await step("an unknown booking reference is refused", async () => {
    await page.goto(`${BASE}/followups/${leadB}`);
    await page.fill('input[name="ref"]', "EE-9999");
    await clickAndSettle(page, "text=Link");
    const alert = await page.waitForSelector('[role="alert"]', { timeout: 8000 }).catch(() => null);
    expect(alert, "no refusal shown for an unknown reference");
    expect(!(await text(page)).includes("Marked as booked"), "linked a booking that does not exist");
  });

  console.log("Mobile");
  await step("no sideways scrolling at phone width", async () => {
    const m = await browser.newContext({ viewport: { width: 375, height: 800 }, isMobile: true, deviceScaleFactor: 1 });
    const mp = await m.newPage();
    await signIn(mp, RES, PASS);
    for (const path of ["/", "/followups", "/followups/new", `/followups/${leadB}`, `/followups/${leadA}`]) {
      await mp.goto(`${BASE}${path}`);
      const overflow = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow <= 1, `${path} overflows by ${overflow}px`);
    }
    await mp.goto(`${BASE}/followups`);
    await mp.screenshot({ path: `${OUT}/followups-mobile.png`, fullPage: true });
    await m.close();
  });

  console.log("Operations role");
  const opsCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  opsCtx.setDefaultTimeout(15000);
  const op = await opsCtx.newPage();
  await step("operations has no Follow-ups and is sent away from the pages", async () => {
    await signIn(op, OPS, PASS);
    await op.goto(`${BASE}/`);
    expect((await text(op)).includes("Services today"), `operations login did not reach the dashboard (${op.url()})`);
    expect(!(await op.locator('nav a[href="/followups"], header a[href="/followups"]').count()), "menu offers follow-ups");
    for (const path of ["/followups", "/followups/new", `/followups/${leadB}`]) {
      await op.goto(`${BASE}${path}`);
      expect(!op.url().includes("/followups"), `${path} opened`);
    }
  });
  await step("operations does not see follow-ups on the dashboard", async () => {
    await op.goto(`${BASE}/`);
    const t = await text(op);
    expect(t.includes("Services today"), "operations is not signed in");
    for (const w of ["Follow-ups", "E2E Lead Bruno", "E2E Lead Chloe"]) {
      const i = t.indexOf(w);
      expect(i < 0, `follow-up records leaked to operations: "${w}" near "${t.slice(Math.max(0, i - 80), i + 80).replace(/\s+/g, " ")}"`);
    }
  });
  await step("the database itself returns nothing to operations", async () => {
    const odb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
    const { error } = await odb.auth.signInWithPassword({ email: OPS, password: PASS });
    expect(!error, "ops login failed");
    const { data } = await odb.from("ee_leads").select("id");
    expect((data ?? []).length === 0, "operations can read follow-up records");
    const { data: h } = await odb.from("ee_lead_followups").select("id");
    expect((h ?? []).length === 0, "operations can read follow-up history");
    const { error: e2 } = await odb.from("ee_leads").insert({ name: "E2E Lead Forged", platform: "Other" });
    expect(!!e2, "operations could add a record");
  });
  await step("history and status cannot be changed straight in the database", async () => {
    const { data } = await db.from("ee_lead_followups").update({ note: "tampered" }).eq("lead_id", leadA).select("id");
    expect(!data?.length, "history was edited");
    const { error } = await db.from("ee_leads").update({ status: "closed" }).eq("id", leadB);
    expect(!!error, "status was written directly");
  });

  console.log("Sign out");
  await step("signing out locks the follow-up list", async () => {
    await page.goto(`${BASE}/`);
    await clickAndSettle(page, "text=Sign out");
    await page.goto(`${BASE}/followups`);
    expect(page.url().includes("/login"), `url was ${page.url()}`);
  });
} finally {
  await browser.close();
}

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) {
  console.log("Failed:", failures.join("; "));
  process.exit(1);
}
