// End-to-end test for Phase 6 (itinerary and suppliers): a real browser against the running
// app and the real database. Needs the throwaway logins from README "Testing"
// (e2e-res@, e2e-ops@, e2e-insp@, e2e-mkt@, e2e-photo@ example.invalid). Everything it creates is named "E2E Itin ...".
//
//   BASE_URL=http://localhost:3100 npx tsx e2e/phase6.mts

import { mkdirSync, readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { chromium, type Page } from "playwright-core";

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const PASS = process.env.E2E_PASSWORD ?? "E2e-Test-Pass-7731";
const RES = process.env.E2E_RES ?? "e2e-res@example.invalid";
const OPS = process.env.E2E_OPS ?? "e2e-ops@example.invalid";
const ADMIN = process.env.E2E_ADMIN ?? "e2e-admin@example.invalid";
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
const supplierCard = (name: string) => `[data-testid="supplier-card"][data-name="${name}"]`;
async function openDay(page: Page, n: number) {
  const s = page.locator('li:has([data-testid="day-items"]) > details > summary').nth(n);
  await s.click();
}
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  ctx.setDefaultTimeout(15000);
  const page = await ctx.newPage();

  console.log("Set-up: a confirmed two-day booking that starts today");
  await step("Reservations creates and confirms a booking for today and tomorrow", async () => {
    const res = await dbAs(RES);
    const { data, error } = await res.rpc("ee_intake", {
      p: { name: "E2E Itin Maya", phone: "+201234567891", platform: "WhatsApp", pax: 2, booking: { service_type: "Giza tour", total_cents: 61234, deposit_cents: 20000, start: today, end: addDays(today, 1) } },
    });
    expect(!error, `intake failed: ${error?.message}`);
    ref = (data as { booking_ref: string }).booking_ref;
    const c = await res.from("ee_bookings").update({ status: "confirmed" }).eq("ref", ref).select("id");
    expect(!c.error && c.data?.length === 1, `confirm failed: ${c.error?.message}`);
  });

  console.log("Operations: the supplier directory");
  await signIn(page, OPS);
  await step("Suppliers is in the menu and starts empty", async () => {
    await page.goto(`${BASE}/suppliers`);
    const nav = await page.evaluate(() => Array.from(document.querySelectorAll("header a")).map((a) => a.textContent?.trim()));
    expect(nav.includes("Suppliers"), `menu: ${nav.join(",")}`);
    expect((await bodyText(page)).includes("No suppliers yet"), "not empty");
  });
  const addSupplier = async (name: string, kind: string, phone: string) => {
    await page.goto(`${BASE}/suppliers`);
    await page.fill('[data-testid="add-supplier-form"] input[name="name"]', name);
    await page.selectOption('[data-testid="add-supplier-form"] select[name="kind"]', kind);
    await page.fill('[data-testid="add-supplier-form"] input[name="phone"]', phone);
    await clickAndSettle(page, '[data-testid="add-supplier-form"] button[type="submit"]');
  };
  await step("Operations adds a guide, a driver and a vehicle", async () => {
    await addSupplier("E2E Itin Gamal", "guide", "+20 100 111 2222");
    await addSupplier("E2E Itin Dina", "driver", "+20 100 333 4444");
    await addSupplier("E2E Itin Van", "vehicle", "");
    const t = await regionText(page, "supplier-list");
    expect(t.includes("E2E Itin Gamal") && t.includes("E2E Itin Dina") && t.includes("E2E Itin Van"), `list: ${t}`);
    expect((await page.locator(`${supplierCard("E2E Itin Gamal")} a[href^="tel:"]`).count()) === 1, "no phone link");
  });
  await step("the same supplier twice is refused with a clear message, and nothing is added", async () => {
    await addSupplier("e2e itin gamal ", "guide", "");
    expect((await bodyText(page)).includes("already in the directory"), "no message");
    expect((await page.locator('[data-testid="supplier-card"]').count()) === 3, "a duplicate was added");
  });

  console.log("Operations: activities inside the booking");
  await step("a day's activity is added with just a name and a time", async () => {
    await page.goto(`${BASE}/bookings/${ref}`);
    await openDay(page, 0);
    const form = '[data-testid="day-items"] [data-testid="add-item-form"]';
    await page.fill(`${form} input[name="title"]`, "E2E Itin Pyramids");
    await page.fill(`${form} input[name="start_time"]`, "06:00");
    await clickAndSettle(page, `${form} button[type="submit"]`);
    await openDay(page, 0);
    const t = await bodyText(page);
    expect(/E2E Itin Pyramids/.test(t) && /06:00/.test(t), `page: ${t.slice(0, 400)}`);
    expect((await page.locator('[data-testid="day-item"]').count()) === 1, "not exactly one activity");
  });
  await step("guide, driver, vehicle, place, pickup, instructions and status are saved on it", async () => {
    await page.goto(`${BASE}/bookings/${ref}`);
    await openDay(page, 0);
    await page.locator('[data-testid="day-item"] summary').first().click();
    const f = '[data-testid="item-form"]';
    const guideOptions = await page.locator(`${f} select[name="guide_id"] option`).allTextContents();
    expect(guideOptions.join("|") === "Not set|E2E Itin Gamal", `guide options: ${guideOptions.join("|")}`);
    const driverOptions = await page.locator(`${f} select[name="driver_id"] option`).allTextContents();
    expect(driverOptions.join("|") === "Not set|E2E Itin Dina", `driver options: ${driverOptions.join("|")}`);
    await page.selectOption(`${f} select[name="guide_id"]`, { label: "E2E Itin Gamal" });
    await page.selectOption(`${f} select[name="driver_id"]`, { label: "E2E Itin Dina" });
    await page.selectOption(`${f} select[name="vehicle_id"]`, { label: "E2E Itin Van" });
    await page.selectOption(`${f} select[name="status"]`, "ready");
    await page.fill(`${f} input[name="location"]`, "Giza Plateau");
    await page.fill(`${f} input[name="pickup_time"]`, "05:15");
    await page.fill(`${f} input[name="pickup_location"]`, "Hotel lobby");
    await page.fill(`${f} textarea[name="instructions"]`, "E2E bring water and hats");
    await clickAndSettle(page, `${f} button[type="submit"]`);
    await openDay(page, 0);
    const summary = await page.locator('[data-testid="day-item"]').first().textContent();
    expect(/Guide: E2E Itin Gamal/.test(summary ?? "") && /Driver: E2E Itin Dina/.test(summary ?? "") && /Vehicle: E2E Itin Van/.test(summary ?? "") && /Ready/.test(summary ?? ""), `summary: ${summary}`);
    const admin = await dbAs(ADMIN);
    const row = await admin.from("ee_day_items").select("location, pickup_time, pickup_location, instructions, status").limit(3);
    expect(row.data?.length === 1 && row.data[0].location === "Giza Plateau" && row.data[0].pickup_time === "05:15:00" && row.data[0].instructions === "E2E bring water and hats" && row.data[0].status === "ready", `row: ${JSON.stringify(row.data)}`);
  });
  await step("the supplier's phone number is a tap-to-call link inside the activity", async () => {
    await page.goto(`${BASE}/bookings/${ref}`);
    await openDay(page, 0);
    await page.locator('[data-testid="day-item"] summary').first().click();
    expect((await page.locator('[data-testid="day-item"] a[href^="tel:+201001112222"]').count()) === 1, "no call link for the guide");
  });
  await step("a bad time is refused and the activity is unchanged", async () => {
    await page.goto(`${BASE}/bookings/${ref}`);
    await openDay(page, 0);
    await page.locator('[data-testid="day-item"] summary').first().click();
    const f = '[data-testid="item-form"]';
    // A time box will not hold "25:99", so swap it for a plain text box carrying the bad value.
    await page.evaluate(() => {
      const old = document.querySelector('[data-testid="item-form"] input[name="start_time"]') as HTMLInputElement;
      const bad = document.createElement("input");
      bad.type = "text";
      bad.name = "start_time";
      bad.value = "25:99";
      old.replaceWith(bad);
    });
    await clickAndSettle(page, `${f} button[type="submit"]`);
    expect((await bodyText(page)).includes("start time like 08:30"), "no message");
    const admin = await dbAs(ADMIN);
    const row = await admin.from("ee_day_items").select("start_time").limit(3);
    expect(row.data?.[0]?.start_time === "06:00:00", `start: ${JSON.stringify(row.data)}`);
  });
  await step("the booking history says who added the activity and what changed", async () => {
    await page.goto(`${BASE}/bookings/${ref}`);
    const h = await regionText(page, "booking-history");
    expect(/Activity added/.test(h) && /E2E Itin Pyramids/.test(h), `history: ${h.slice(0, 500)}`);
    expect(/Guide set to E2E Itin Gamal/.test(h) && /Status changed from Planned to Ready/.test(h), `history: ${h.slice(0, 800)}`);
    expect(/E2E Ops/.test(h), "does not say who");
  });
  await step("the older free-text driver and guide fields on the day still work", async () => {
    await page.goto(`${BASE}/bookings/${ref}`);
    await openDay(page, 0);
    await page.fill('input[name="driver"]', "E2E Itin Free Driver");
    await clickAndSettle(page, 'button:has-text("Save day")');
    await openDay(page, 0);
    const v = await page.inputValue('input[name="driver"]');
    expect(v === "E2E Itin Free Driver", `driver: ${v}`);
  });

  console.log("Operations: the Today view");
  await step("Today shows the day's activity and Operations can add another there", async () => {
    await page.goto(`${BASE}/ops`);
    const t = await bodyText(page);
    expect(/E2E Itin Pyramids/.test(t) && /06:00/.test(t), `ops: ${t.slice(0, 300)}`);
    const form = '[data-testid="day-items"] [data-testid="add-item-form"]';
    await page.fill(`${form} input[name="title"]`, "E2E Itin Lunch");
    await clickAndSettle(page, `${form} button[type="submit"]`);
    expect(/E2E Itin Lunch/.test(await bodyText(page)), "the lunch is not shown");
    expect((await page.locator('[data-testid="day-item"]').count()) === 2, "not two activities");
  });
  await step("an untimed activity reads after the timed one", async () => {
    await page.goto(`${BASE}/ops`);
    const order = await page.locator('[data-testid="day-item"]').allTextContents();
    expect(/Pyramids/.test(order[0]) && /Lunch/.test(order[1]), `order: ${order.map((o) => o.slice(0, 30)).join(" | ")}`);
  });

  console.log("Operations: what a supplier is booked for, and archiving");
  await step("the supplier card lists the booking they are booked for", async () => {
    await page.goto(`${BASE}/suppliers`);
    const id = await page.locator(supplierCard("E2E Itin Gamal")).locator("..").locator('a:has-text("Show what they are booked for")').getAttribute("href");
    await page.goto(`${BASE}${id}`);
    const t = await regionText(page, "supplier-assignments");
    expect(t.includes("E2E Itin Pyramids") && t.includes(ref), `assignments: ${t}`);
  });
  await step("archiving a guide hides them from the list and from new picks, but past itineraries still show them", async () => {
    await page.goto(`${BASE}/suppliers`);
    await page.locator(`${supplierCard("E2E Itin Gamal")} details:has(summary:text-is("Edit")) summary`).click();
    await clickAndSettle(page, `${supplierCard("E2E Itin Gamal")} button:text-is("Archive")`);
    expect((await page.locator(supplierCard("E2E Itin Gamal")).count()) === 0, "still in the active list");
    await page.goto(`${BASE}/suppliers?archived=1`);
    expect((await page.locator(supplierCard("E2E Itin Gamal")).getAttribute("data-active")) === "false", "not archived");
    await page.goto(`${BASE}/bookings/${ref}`);
    await openDay(page, 0);
    const summary = await page.locator('[data-testid="day-item"]').first().textContent();
    expect(/E2E Itin Gamal \(archived\)/.test(summary ?? ""), `summary: ${summary}`);
    await page.locator('[data-testid="day-item"] summary').first().click();
    const opts = await page.locator('[data-testid="day-item"]').first().locator('select[name="guide_id"] option').allTextContents();
    expect(opts.join("|") === "Not set|E2E Itin Gamal (archived)", `options: ${opts.join("|")}`);
    await page.goto(`${BASE}/suppliers?archived=1`);
    await page.locator(`${supplierCard("E2E Itin Gamal")} details:has(summary:text-is("Edit")) summary`).click();
    await clickAndSettle(page, `${supplierCard("E2E Itin Gamal")} button:text-is("Bring back")`);
    await page.goto(`${BASE}/suppliers`);
    expect((await page.locator(supplierCard("E2E Itin Gamal")).count()) === 1, "not back");
  });
  await step("a driver cannot be put in the guide slot, even by calling the database directly", async () => {
    const ops = await dbAs(OPS);
    const d = await ops.from("ee_suppliers").select("id").eq("name", "E2E Itin Dina").single();
    const w = await ops.from("ee_day_items").update({ guide_id: d.data!.id }).eq("title", "E2E Itin Lunch").select("id");
    expect(!!w.error && /listed as a guide/.test(w.error.message), `result: ${w.error?.message} ${JSON.stringify(w.data)}`);
  });
  await step("an activity can be removed, and the history keeps a note of it", async () => {
    await page.goto(`${BASE}/ops`);
    const lunch = '[data-testid="day-item"]:has-text("E2E Itin Lunch")';
    await page.locator(`${lunch} summary`).first().click();
    await clickAndSettle(page, `${lunch} button:has-text("Remove this activity")`);
    expect(!/E2E Itin Lunch/.test(await bodyText(page).then((t) => t.replace(/Activity removed[^.]*/g, ""))), "lunch still shown");
    await page.goto(`${BASE}/bookings/${ref}`);
    const h = await regionText(page, "booking-history");
    expect(/Activity removed.*E2E Itin Lunch/.test(h), `history: ${h.slice(0, 600)}`);
  });
  await signOut(page);

  console.log("Reservations: works activities, reads the directory");
  await signIn(page, RES);
  await step("Reservations can add and edit an activity but sees the directory read-only", async () => {
    await page.goto(`${BASE}/bookings/${ref}`);
    await openDay(page, 1);
    const form = '[data-testid="day-items"] [data-testid="add-item-form"]';
    expect((await page.locator(form).count()) === 2, "no add row on both days");
    await page.locator(`li:has([data-testid="day-items"]) > details`).nth(1).locator('[data-testid="add-item-form"] input[name="title"]').fill("E2E Itin Dinner");
    await page.locator(`li:has([data-testid="day-items"]) > details`).nth(1).locator('[data-testid="add-item-form"] button[type="submit"]').click();
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(800);
    expect(/E2E Itin Dinner/.test(await bodyText(page)), "dinner not added");
    await page.goto(`${BASE}/suppliers`);
    expect((await page.locator('[data-testid="add-supplier-form"]').count()) === 0, "add form offered");
    expect((await page.locator('[data-testid="edit-supplier-form"]').count()) === 0, "edit form offered");
    expect((await bodyText(page)).includes("Operations keeps it"), "no read-only note");
  });
  await step("Reservations cannot add a supplier, even by calling the database directly", async () => {
    const res = await dbAs(RES);
    const w = await res.from("ee_suppliers").insert({ name: "E2E Itin Sneaky", kind: "guide" }).select("id");
    expect(!!w.error, "reservations added a supplier");
    const u = await res.from("ee_suppliers").update({ phone: "0" }).eq("name", "E2E Itin Dina").select("id");
    expect((u.data ?? []).length === 0, "reservations changed a supplier");
  });
  await signOut(page);

  console.log("Operations: told about what Reservations changed");
  await signIn(page, OPS);
  await step("Today's recent changes mention the activity Reservations added", async () => {
    await page.goto(`${BASE}/ops`);
    const t = await bodyText(page);
    expect(/Activity added.*E2E Itin Dinner/.test(t), `ops: ${t.slice(t.indexOf("Recent"), t.indexOf("Recent") + 400)}`);
  });
  await signOut(page);

  console.log("Inspector: reads, changes nothing");
  await signIn(page, INSP);
  await step("the Inspector sees activities and suppliers but is offered no forms", async () => {
    await page.goto(`${BASE}/bookings/${ref}`);
    await openDay(page, 0);
    expect(/E2E Itin Pyramids/.test(await bodyText(page)), "no activity");
    expect((await page.locator('[data-testid="add-item-form"]').count()) === 0, "add row offered");
    expect((await page.locator('[data-testid="item-form"]').count()) === 0, "edit form offered");
    await page.locator('[data-testid="day-item"] summary').first().click();
    expect(/Giza Plateau/.test(await bodyText(page)) && /E2E bring water/.test(await bodyText(page)), "details not shown read-only");
    await page.goto(`${BASE}/suppliers`);
    expect((await page.locator('[data-testid="supplier-card"]').count()) === 3, "directory not shown");
    expect((await page.locator('[data-testid="add-supplier-form"]').count()) === 0, "add form offered");
  });
  await step("the Inspector cannot change an activity or a supplier directly", async () => {
    const i = await dbAs(INSP);
    const a = await i.from("ee_day_items").update({ title: "Hacked" }).eq("title", "E2E Itin Pyramids").select("id");
    expect((a.data ?? []).length === 0, "inspector changed an activity");
    const s = await i.from("ee_suppliers").update({ phone: "0" }).eq("name", "E2E Itin Dina").select("id");
    expect((s.data ?? []).length === 0, "inspector changed a supplier");
    const c = await i.from("ee_suppliers").insert({ name: "E2E Itin Nope", kind: "guide" }).select("id");
    expect(!!c.error, "inspector added a supplier");
  });
  await signOut(page);

  console.log("Marketing and Photo Editor: nothing");
  for (const [label, email] of [["Marketing", MKT], ["Photo Editor", PHOTO]] as const) {
    await signIn(page, email);
    await step(`${label} has no Suppliers menu item, cannot open the page, and the database returns nothing`, async () => {
      await page.goto(`${BASE}/home`);
      const nav = await page.evaluate(() => Array.from(document.querySelectorAll("header a")).map((a) => a.textContent?.trim()));
      expect(!nav.includes("Suppliers"), "menu item shown");
      await page.goto(`${BASE}/suppliers`);
      expect(!page.url().endsWith("/suppliers"), `opened: ${page.url()}`);
      const c = await dbAs(email);
      const s = await c.from("ee_suppliers").select("id").limit(5);
      const a = await c.from("ee_day_items").select("id").limit(5);
      const h = await c.from("ee_changes").select("id").eq("entity", "activity").limit(5);
      expect((s.data ?? []).length === 0 && (a.data ?? []).length === 0 && (h.data ?? []).length === 0, "rows were returned");
    });
    await signOut(page);
  }

  console.log("Phone width");
  await signIn(page, OPS);
  await step("the booking page, Today and the directory fit a phone screen", async () => {
    await page.setViewportSize({ width: 390, height: 800 });
    for (const path of [`/bookings/${ref}`, "/ops", "/suppliers"]) {
      await page.goto(`${BASE}${path}`);
      if (path.startsWith("/bookings")) {
        await openDay(page, 0);
        await page.locator('[data-testid="day-item"] summary').first().click();
      }
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(over <= 1, `${path} is ${over}px too wide`);
    }
    await page.goto(`${BASE}/bookings/${ref}`);
    await openDay(page, 0);
    await page.screenshot({ path: `${OUT}/phase6-booking-mobile.png` });
  });
} finally {
  await browser.close();
}
console.log(`\n${passed} passed, ${failures.length} failed`);
process.exit(failures.length ? 1 : 0);
