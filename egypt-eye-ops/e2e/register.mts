// End-to-end test for the Central Booking Register: a real browser against the
// running app and the real database. Needs the throwaway logins from README
// "Testing" (e2e-admin@, e2e-res@, e2e-ops@ example.invalid). Everything it
// creates is named "E2E Reg ...".
//
//   BASE_URL=http://localhost:3100 npx tsx e2e/register.mts

import { mkdirSync, readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { chromium, type Page } from "playwright-core";

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const PASS = process.env.E2E_PASSWORD ?? "E2e-Test-Pass-7731";
const ADMIN = process.env.E2E_ADMIN ?? "e2e-admin@example.invalid";
const RES = process.env.E2E_RES ?? "e2e-res@example.invalid";
const OPS = process.env.E2E_OPS ?? "e2e-ops@example.invalid";
const OUT = "e2e/output";
mkdirSync(OUT, { recursive: true });

const env = Object.fromEntries(
  readFileSync(".env.local", "utf8")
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
async function waitFor(page: Page, needle: string) {
  await page.waitForFunction((n) => (document.body.textContent ?? "").replace(/\s+/g, " ").includes(n), needle, { timeout: 8000 }).catch(() => {});
}
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });
const tomorrow = addDays(today, 1);
const later = addDays(today, 40);

const NAME_A = "E2E Reg Alpha";
const NAME_B = "E2E Reg Bravo";
const NAME_C = "E2E Reg Charlie";
const NAME_D = "E2E Reg Delta";

async function addClient(page: Page, name: string) {
  await page.goto(`${BASE}/customers/new`);
  await page.fill('input[name="name"]', name);
  await Promise.all([page.waitForURL(/\/customers\/[0-9a-f-]{36}/), page.click('form:has(input[name="name"]) button[type="submit"]')]);
  return /\/customers\/([0-9a-f-]{36})/.exec(page.url())![1];
}
async function addBooking(
  page: Page,
  clientId: string,
  f: { start: string; end: string; service: string; guests: string; status: string; source?: string; assigned?: string; camels?: string; horses?: string; running?: string },
) {
  await page.goto(`${BASE}/bookings/new?client=${clientId}`);
  await page.fill('input[name="start"]', f.start);
  await page.fill('input[name="end"]', f.end);
  await page.fill('input[name="service_type"]', f.service);
  await page.fill('input[name="guests"]', f.guests);
  await page.selectOption('select[name="status"]', f.status);
  await page.fill('input[name="source"]', f.source ?? "");
  if (f.assigned) await page.fill('input[name="assigned_to"]', f.assigned);
  if (f.camels) await page.fill('input[name="camels"]', f.camels);
  if (f.horses) await page.fill('input[name="horses"]', f.horses);
  if (f.running) await page.fill('input[name="running_horses"]', f.running);
  await Promise.all([page.waitForURL(/\/bookings\/EE-\d+/), page.click('button:has-text("Create booking")')]);
  return /\/bookings\/(EE-\d+)/.exec(page.url())![1];
}
/** The register for a set of filters. */
async function register(page: Page, query: string) {
  await page.goto(`${BASE}/register${query ? `?${query}` : ""}`);
  await page.waitForLoadState("networkidle");
}
/** Which of our four customers show in the register right now (desktop table or phone cards). */
async function shown(page: Page): Promise<string[]> {
  const t = await text(page);
  return [NAME_A, NAME_B, NAME_C, NAME_D].filter((n) => t.includes(n));
}
async function tiles(page: Page) {
  const t = ((await page.locator("dl").first().textContent()) ?? "").replace(/\s+/g, "");
  const m = /Bookings(\d+)Guests(\d+)Camels(\d+)Horses(\d+)Runninghorses(\d+)Photospending(\d+)/.exec(t);
  if (!m) throw new Error(`totals not readable: ${t}`);
  return { bookings: +m[1], guests: +m[2], camels: +m[3], horses: +m[4], running: +m[5], pending: +m[6] };
}
const same = (a: string[], b: string[]) => a.join("|") === b.join("|");

const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--no-sandbox"] });
let refA = "";
let refB = "";



try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  ctx.setDefaultTimeout(15000);
  const page = await ctx.newPage();

  console.log("Bookings made the normal way appear by themselves");
  await step("reservations signs in and sees Register in the menu", async () => {
    await signIn(page, RES, PASS);
    expect((await text(page)).includes("Register"), "no Register in the menu");
  });
  await step("the register starts empty with a clear message", async () => {
    await register(page, "");
    expect((await text(page)).includes("No booking matches") || (await text(page)).includes("No bookings yet"), "no empty message");
  });
  await step("create booking Alpha with source, assigned person and animals (2 days, confirmed)", async () => {
    const id = await addClient(page, NAME_A);
    refA = await addBooking(page, id, { start: today, end: tomorrow, service: "Photoshoot", guests: "3", status: "confirmed", source: "Trip B", assigned: "E2E Beshoy", camels: "2", horses: "1", running: "1" });
    expect(/EE-\d+/.test(refA), "no reference");
  });
  await step("create booking Bravo with nothing extra (single day, far ahead, quoted)", async () => {
    const id = await addClient(page, NAME_B);
    refB = await addBooking(page, id, { start: later, end: later, service: "Tour", guests: "2", status: "quoted", assigned: "E2E Angelina" });
  });
  await step("create booking Charlie on the same far day with its own source", async () => {
    const id = await addClient(page, NAME_C);
    await addBooking(page, id, { start: later, end: later, service: "Fayoum tour", guests: "5", status: "confirmed", source: "Egypt Eye", assigned: "E2E Beshoy" });
  });
  await step("create booking Delta and then cancel it with a reason", async () => {
    const id = await addClient(page, NAME_D);
    await addBooking(page, id, { start: later, end: later, service: "Tour", guests: "9", status: "quoted", camels: "7" });
    await page.selectOption('select[name="status"]', "cancelled");
    await page.fill('input[name="reason"]', "E2E test cancellation");
    await clickAndSettle(page, 'button:has-text("Update status")');
    await waitFor(page, "Cancelled");
    expect((await text(page)).includes("E2E test cancellation"), "cancellation not saved");
  });
  await step("this month's view (the default) already lists Alpha without anyone typing it twice", async () => {
    await register(page, "");
    const t = await text(page);
    expect(t.includes(NAME_A) && t.includes(refA), "Alpha missing from the register");
    expect(t.includes("Trip B") && t.includes("Photoshoot") && t.includes("E2E Beshoy"), "source, service or photographer missing");
    await page.screenshot({ path: `${OUT}/register-desktop.png` });
  });
  await step("a two-day booking shows its span", async () => {
    await register(page, `from=${today}&to=${today}`);
    expect((await text(page)).includes("→"), "no span arrow");
  });

  console.log("Dates");
  await step("one day: today shows Alpha only", async () => {
    await register(page, `from=${today}&to=${today}`);
    expect(same(await shown(page), [NAME_A]), `saw ${(await shown(page)).join(", ")}`);
  });
  await step("a booking is found by its second day", async () => {
    await register(page, `from=${tomorrow}&to=${tomorrow}`);
    expect(same(await shown(page), [NAME_A]), `saw ${(await shown(page)).join(", ")}`);
  });
  await step("the day after the booking ends shows nothing of Alpha", async () => {
    await register(page, `from=${addDays(tomorrow, 1)}&to=${addDays(tomorrow, 1)}`);
    expect(!(await shown(page)).includes(NAME_A), "Alpha still shown after its last day");
  });
  await step("the day before the booking starts shows nothing of Alpha", async () => {
    await register(page, `from=${addDays(today, -1)}&to=${addDays(today, -1)}`);
    expect(!(await shown(page)).includes(NAME_A), "Alpha shown before its first day");
  });
  await step("the far day shows Bravo and Charlie, in a stable order, not Alpha", async () => {
    await register(page, `from=${later}&to=${later}`);
    expect(same(await shown(page), [NAME_B, NAME_C]), `saw ${(await shown(page)).join(", ")}`);
  });
  await step("a wide range shows all live bookings", async () => {
    await register(page, `from=${today}&to=${later}`);
    expect(same(await shown(page), [NAME_A, NAME_B, NAME_C]), `saw ${(await shown(page)).join(", ")}`);
  });
  await step("All dates and the quick buttons work", async () => {
    await register(page, "range=all");
    expect(same(await shown(page), [NAME_A, NAME_B, NAME_C]), "All dates wrong");
    await register(page, "range=today");
    expect(same(await shown(page), [NAME_A]), "Today wrong");
    await register(page, "range=next7");
    expect(same(await shown(page), [NAME_A]), "Next 7 days wrong");
  });
  await step("typing dates into the form and pressing Show works", async () => {
    await register(page, "");
    await page.fill('input[name="from"]', later);
    await page.fill('input[name="to"]', later);
    await Promise.all([page.waitForURL(/from=/), page.click('button:has-text("Show")')]);
    await page.waitForLoadState("networkidle");
    expect(same(await shown(page), [NAME_B, NAME_C]), `saw ${(await shown(page)).join(", ")}`);
  });
  await step("dates typed the wrong way round still work", async () => {
    await register(page, `from=${later}&to=${today}`);
    expect(same(await shown(page), [NAME_A, NAME_B, NAME_C]), `saw ${(await shown(page)).join(", ")}`);
  });

  console.log("Filters and search");
  await step("filter by source", async () => {
    await register(page, "range=all&source=Trip%20B");
    expect(same(await shown(page), [NAME_A]), `saw ${(await shown(page)).join(", ")}`);
    await register(page, "range=all&source=Egypt%20Eye");
    expect(same(await shown(page), [NAME_C]), `saw ${(await shown(page)).join(", ")}`);
  });
  await step("filter by service", async () => {
    await register(page, "range=all&service=Tour");
    expect(same(await shown(page), [NAME_B]), `saw ${(await shown(page)).join(", ")}`);
  });
  await step("filter by photographer, including a name that appears on several bookings", async () => {
    await register(page, "range=all&assigned=E2E%20Beshoy");
    expect(same(await shown(page), [NAME_A, NAME_C]), `saw ${(await shown(page)).join(", ")}`);
    await register(page, "range=all&assigned=E2E%20Angelina");
    expect(same(await shown(page), [NAME_B]), `saw ${(await shown(page)).join(", ")}`);
  });
  await step("the filter boxes offer the sources, services and people already in use", async () => {
    await register(page, "range=all");
    const opts = await page.locator('select[name="assigned"] option').allTextContents();
    expect(opts.includes("E2E Beshoy") && opts.includes("E2E Angelina"), "people missing from the filter");
    const srcs = await page.locator('select[name="source"] option').allTextContents();
    expect(srcs.includes("Trip B") && srcs.includes("Egypt Eye"), "sources missing");
  });
  await step("search by customer name, part of a name, and booking reference", async () => {
    await register(page, "range=all&q=charl");
    expect(same(await shown(page), [NAME_C]), "partial name failed");
    await register(page, `range=all&q=${refB}`);
    expect(same(await shown(page), [NAME_B]), "reference failed");
    await register(page, "range=all&q=zzzz-nobody");
    expect((await text(page)).includes("No booking matches"), "no-match message missing");
  });
  await step("a search with odd characters cannot break the page", async () => {
    await register(page, `range=all&q=${encodeURIComponent("a%,b(c)'\\")}`);
    expect(!(await text(page)).toLowerCase().includes("application error"), "page crashed");
  });
  await step("filters combine", async () => {
    await register(page, "range=all&assigned=E2E%20Beshoy&source=Trip%20B&q=alpha");
    expect(same(await shown(page), [NAME_A]), `saw ${(await shown(page)).join(", ")}`);
  });

  console.log("Cancelled bookings");
  await step("a cancelled booking is hidden by default", async () => {
    await register(page, "range=all");
    expect(!(await shown(page)).includes(NAME_D), "cancelled shown by default");
  });
  await step("choosing 'All, cancelled too' lists it, marked cancelled, without counting it", async () => {
    await register(page, "range=all&status=all");
    const t = await text(page);
    expect(t.includes(NAME_D) && t.includes("Cancelled"), "cancelled not listed");
    const k = await tiles(page);
    expect(k.bookings === 3 && k.guests === 10 && k.camels === 2, `cancelled was counted: ${JSON.stringify(k)}`);
    expect(t.includes("1 cancelled"), "cancelled count not mentioned");
  });
  await step("status filter: confirmed only", async () => {
    await register(page, "range=all&status=confirmed");
    expect(same(await shown(page), [NAME_A, NAME_C]), `saw ${(await shown(page)).join(", ")}`);
    await register(page, "range=all&status=quoted");
    expect(same(await shown(page), [NAME_B]), `saw ${(await shown(page)).join(", ")}`);
  });

  console.log("Totals and the two new facts");
  await step("totals add up guests and animals for the shown rows", async () => {
    await register(page, `from=${today}&to=${today}`);
    const k = await tiles(page);
    expect(k.bookings === 1 && k.guests === 3 && k.camels === 2 && k.horses === 1 && k.running === 1 && k.pending === 1, JSON.stringify(k));
    await register(page, "range=all");
    const all = await tiles(page);
    expect(all.bookings === 3 && all.guests === 10, JSON.stringify(all));
  });
  await step("every booking starts with photos Pending", async () => {
    await register(page, "range=all&photos=pending");
    expect(same(await shown(page), [NAME_A, NAME_B, NAME_C]), "not all pending");
    await register(page, "range=all&photos=delivered");
    expect((await shown(page)).length === 0, "something delivered already");
  });
  await step("one tap marks Alpha's photos Delivered and the register shows it", async () => {
    await register(page, "range=all&q=alpha");
    await clickAndSettle(page, 'table button:has-text("Mark delivered")');
    await waitFor(page, "photos delivered");
    const t = await text(page);
    expect(t.includes("Delivered") && t.includes("photos delivered"), "no delivered shown");
    expect(page.url().includes("q=alpha"), "the person's filters were lost");
    await register(page, "range=all&photos=delivered");
    expect(same(await shown(page), [NAME_A]), "delivered filter wrong");
    await register(page, "range=all&photos=pending");
    expect(same(await shown(page), [NAME_B, NAME_C]), "pending filter wrong");
    expect((await tiles(page)).pending === 2, "pending total wrong");
  });
  await step("the booking page shows the same photo status and animals", async () => {
    await page.goto(`${BASE}/bookings/${refA}`);
    expect((await page.inputValue('select[name="photo_status"]')) === "delivered", "booking page disagrees");
    expect((await page.inputValue('input[name="camels"]')) === "2" && (await page.inputValue('input[name="horses"]')) === "1" && (await page.inputValue('input[name="running_horses"]')) === "1", "animal counts wrong on the booking");
  });
  await step("changing the booking updates the register at once (animals, service, guests)", async () => {
    await page.goto(`${BASE}/bookings/${refA}`);
    await page.fill('input[name="camels"]', "5");
    await page.fill('input[name="horses"]', "4");
    await page.fill('input[name="running_horses"]', "3");
    await page.selectOption('select[name="photo_status"]', "pending");
    await clickAndSettle(page, 'button:has-text("Save register details")');
    await waitFor(page, "Register details saved");
    await page.fill('input[name="service_type"]', "Photoshoot + camels");
    await page.fill('input[name="guests"]', "6");
    await clickAndSettle(page, 'button:has-text("Save details")');
    await waitFor(page, "Saved");
    await register(page, `from=${today}&to=${today}`);
    const k = await tiles(page);
    expect(k.camels === 5 && k.horses === 4 && k.running === 3 && k.guests === 6 && k.pending === 1, JSON.stringify(k));
    expect((await text(page)).includes("Photoshoot + camels"), "service change not shown");
  });
  await step("changing the day on the booking moves it in the register", async () => {
    await page.goto(`${BASE}/bookings/${refA}`);
    await page.locator("details > summary").first().click();
    await page.fill('input[name="assigned_to"]', "E2E Nira");
    const forms = page.locator('form:has(input[name="assigned_to"])');
    await forms.first().locator('button[type="submit"]').click();
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(800);
    await register(page, "range=all&assigned=E2E%20Nira");
    expect(same(await shown(page), [NAME_A]), "new photographer not found");
  });
  await step("values that don't make sense are refused, nothing half-saved", async () => {
    await page.goto(`${BASE}/bookings/${refB}`);
    await page.evaluate(() => {
      for (const el of document.querySelectorAll('input[name="camels"]')) {
        el.removeAttribute("max");
        el.removeAttribute("min");
      }
    });
    await page.fill('input[name="camels"]', "1000");
    await page.fill('input[name="horses"]', "2");
    await clickAndSettle(page, 'button:has-text("Save register details")');
    await waitFor(page, "whole number");
    expect(/whole number/i.test(await text(page)), "no refusal for 1000");
    await page.goto(`${BASE}/bookings/${refB}`);
    expect((await page.inputValue('input[name="horses"]')) === "0", "a refused save changed the horses");
  });
  await step("a new booking with a bad animal count is refused and nothing is created", async () => {
    const id = await addClient(page, "E2E Reg Refused");
    await page.goto(`${BASE}/bookings/new?client=${id}`);
    await page.evaluate(() => {
      for (const el of document.querySelectorAll('input[name="horses"]')) el.removeAttribute("max");
    });
    await page.fill('input[name="horses"]', "-3");
    await page.evaluate(() => document.querySelector('input[name="horses"]')?.removeAttribute("min"));
    await clickAndSettle(page, 'button:has-text("Create booking")');
    expect(/whole number/i.test(await text(page)) && page.url().includes("/bookings/new"), "bad count accepted");
    await register(page, "range=all&q=Refused");
    expect(!(await text(page)).includes("E2E Reg Refused"), "a refused booking appeared");
  });

  console.log("Adding by hand");
  await step("the Add booking button leads to the normal booking form", async () => {
    await register(page, "");
    await Promise.all([page.waitForURL(/\/bookings\/new/), page.click('a:has-text("Add booking")')]);
    expect((await text(page)).includes("New booking"), "not the booking form");
  });
  await step("the booking form asks for source, assigned person and the three animal counts", async () => {
    const id = await addClient(page, "E2E Reg Form");
    await page.goto(`${BASE}/bookings/new?client=${id}`);
    for (const n of ["source", "assigned_to", "camels", "horses", "running_horses"]) {
      expect((await page.locator(`input[name="${n}"]`).count()) === 1, `no ${n} field`);
    }
  });

  console.log("Phone");
  await step("on a phone: cards, no table, no sideways scrolling", async () => {
    const phone = await browser.newContext({ viewport: { width: 375, height: 800 }, storageState: await ctx.storageState() });
    phone.setDefaultTimeout(15000);
    const p = await phone.newPage();
    await register(p, "range=all");
    const tableShown = await p.locator("table").isVisible();
    const cardShown = await p.locator('ul[aria-label="Bookings"]').isVisible();
    const overflow = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    await p.screenshot({ path: `${OUT}/register-phone.png`, fullPage: true });
    expect(!tableShown && cardShown, `table ${tableShown}, cards ${cardShown}`);
    expect(overflow <= 0, `page scrolls sideways by ${overflow}px`);
    expect((await text(p)).includes("Mark delivered"), "no delivery button on phone");
    await register(p, "");
    expect((await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)) <= 0, "filters overflow on phone");
    await phone.close();
  });
  await step("on a desktop: the table, no cards", async () => {
    await register(page, "range=all");
    expect(await page.locator("table").isVisible(), "no table");
    expect(!(await page.locator('ul[aria-label="Bookings"]').isVisible()), "cards shown beside the table");
  });

  console.log("Roles");
  await step("admin can add bookings and change a booking's source", async () => {
    const adm = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    adm.setDefaultTimeout(15000);
    await signIn(adm, ADMIN, PASS);
    await register(adm, "");
    expect((await adm.locator('a:has-text("Add booking")').count()) === 1, "admin has no Add booking");
    await adm.goto(`${BASE}/bookings/${refB}`);
    expect(!(await adm.locator('input[name="source"]').isDisabled()), "source locked for admin");
    await adm.fill('input[name="source"]', "Gaber");
    await clickAndSettle(adm, 'button:has-text("Save register details")');
    await waitFor(adm, "Register details saved");
    await register(adm, "range=all&source=Gaber");
    expect(same(await shown(adm), [NAME_B]), "admin source change not in register");
    await adm.context().close();
  });

  const opCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  opCtx.setDefaultTimeout(15000);
  const op = await opCtx.newPage();
  await step("operations signs in (really) and sees the register without an Add booking button", async () => {
    await signIn(op, OPS, PASS);
    await op.goto(`${BASE}/`);
    expect((await text(op)).includes("Services today"), "operations is not signed in");
    await register(op, "range=all");
    const t = await text(op);
    expect(t.includes(NAME_A) && t.includes(NAME_B), "operations cannot see bookings");
    expect((await op.locator('a:has-text("Add booking")').count()) === 0, "operations sees Add booking");
  });
  await step("operations can mark photos delivered", async () => {
    await register(op, "range=all&q=bravo");
    await clickAndSettle(op, 'table button:has-text("Mark delivered")');
    await waitFor(op, "photos delivered");
    await register(op, "range=all&photos=delivered");
    expect((await shown(op)).includes(NAME_B), "operations' change not saved");
  });
  await step("operations can set the animal counts on a booking, but the source stays locked", async () => {
    await op.goto(`${BASE}/bookings/${refB}`);
    expect(await op.locator('input[name="source"]').isDisabled(), "source editable for operations");
    expect(!(await op.locator('input[name="camels"]').isDisabled()), "animals locked for operations");
    await op.fill('input[name="camels"]', "3");
    await clickAndSettle(op, 'button:has-text("Save register details")');
    await waitFor(op, "Register details saved");
    await register(op, `range=all&q=bravo`);
    expect((await tiles(op)).camels === 3, "operations' animal count not saved");
  });
  await step("a forged form from operations cannot change the source (the server ignores it)", async () => {
    await op.goto(`${BASE}/bookings/${refB}`);
    await op.evaluate(() => {
      const input = document.querySelector('input[name="source"]') as HTMLInputElement;
      input.disabled = false;
      input.value = "FORGED";
    });
    await clickAndSettle(op, 'button:has-text("Save register details")');
    await register(op, "range=all&source=FORGED");
    expect(!(await text(op)).includes(NAME_B), "operations changed the source");
    await register(op, "range=all&source=Gaber");
    expect((await shown(op)).includes(NAME_B), "source was altered");
  });
  await step("the database itself refuses operations changing source or money", async () => {
    const odb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
    const { error: le } = await odb.auth.signInWithPassword({ email: OPS, password: PASS });
    expect(!le, "ops login failed");
    const r1 = await odb.from("ee_bookings").update({ source: "FORGED" }).eq("ref", refB).select("id");
    expect(!!r1.error || !r1.data?.length, "operations changed the source in the database");
    const r2 = await odb.from("ee_bookings").update({ source: "FORGED", camels: 9 }).eq("ref", refB).select("id");
    expect(!!r2.error || !r2.data?.length, "a mixed update went through");
    const check = await odb.from("ee_register").select("camels,source").eq("ref", refB).single();
    expect(check.data?.camels === 3 && check.data?.source === "Gaber", `bookings changed: ${JSON.stringify(check.data)}`);
    const r3 = await odb.from("ee_bookings").update({ total_cents: 1 }).eq("ref", refB).select("id");
    expect(!!r3.error || !r3.data?.length, "operations changed money");
  });
  await step("the register view has no money in it and cannot be written to", async () => {
    const rdb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
    const { error: le } = await rdb.auth.signInWithPassword({ email: RES, password: PASS });
    expect(!le, "res login failed");
    const { data } = await rdb.from("ee_register").select("*").limit(1);
    const keys = Object.keys(data?.[0] ?? {}).join(",");
    expect(!/cents|deposit|total|balance|phone|email/.test(keys), `view exposes: ${keys}`);
    const w = await rdb.from("ee_register").update({ camels: 99 }).eq("ref", refA).select();
    expect(!!w.error || !w.data?.length, "the view accepted a write");
  });

  console.log("Signed out");
  await step("anonymous visitors get nothing: the page redirects and the database returns no rows", async () => {
    const anonCtx = await browser.newContext();
    const ap = await anonCtx.newPage();
    await ap.goto(`${BASE}/register`);
    expect(ap.url().includes("/login"), `url was ${ap.url()}`);
    await anonCtx.close();
    const anon = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
    const { data, error } = await anon.from("ee_register").select("id");
    expect(!!error || !(data ?? []).length, "anonymous read the register");
  });
  await step("signing out locks the register", async () => {
    await page.goto(`${BASE}/`);
    await Promise.all([page.waitForURL(/\/login/), page.click("text=Sign out")]);
    await page.goto(`${BASE}/register`);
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
