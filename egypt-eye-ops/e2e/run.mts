// End-to-end test: drives a real browser against the running app and the real
// database. Needs two test logins (see README "Testing"). Everything it creates
// is named "E2E Test ..." so it can be found and removed afterwards.
//
//   BASE_URL=http://localhost:3100 npx tsx e2e/run.mts

import { mkdirSync } from "node:fs";
import { chromium, type Page } from "playwright-core";

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const PASS = process.env.E2E_PASSWORD ?? "E2e-Test-Pass-7731";
const ADMIN = process.env.E2E_ADMIN ?? "e2e-admin@example.invalid";
const OPS = process.env.E2E_OPS ?? "e2e-ops@example.invalid";
const OUT = "e2e/output";
mkdirSync(OUT, { recursive: true });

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

/** Click, wait for the server's reply to the form post, then for the page to settle. */
async function clickAndSettle(page: Page, selector: string) {
  await Promise.all([page.waitForResponse((r) => r.request().method() === "POST"), page.click(selector)]);
  await page.waitForTimeout(700); // the screen updates just after the reply arrives
  await page.waitForLoadState("networkidle");
}
async function signIn(page: Page, email: string, password: string) {
  await page.goto(`${BASE}/login`);
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', password);
  await clickAndSettle(page, 'button[type="submit"]');
}

const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--no-sandbox"] });
const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });
const tomorrow = new Date(Date.parse(`${today}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
let ref = "";

try {
  const adminCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  adminCtx.setDefaultTimeout(15000);
  const page = await adminCtx.newPage();

  console.log("Sign-in");
  await step("signed-out visitor is sent to login", async () => {
    await page.goto(`${BASE}/bookings`);
    expect(page.url().includes("/login"), `url was ${page.url()}`);
  });
  await step("wrong password is refused", async () => {
    await signIn(page, ADMIN, "not-the-password");
    expect(page.url().includes("/login"), `url was ${page.url()}`);
    expect((await text(page)).includes("don't match"), "no error shown");
  });
  await step("admin signs in and sees the dashboard", async () => {
    await signIn(page, ADMIN, PASS);
    expect(new URL(page.url()).pathname === "/home", `sign-in landed on ${page.url()}, not the Home page`);
    await page.goto(`${BASE}/`); // the booking dashboard now lives at / (Home is the landing page)
    expect((await text(page)).includes("Services today"), "dashboard not shown");
    await page.screenshot({ path: `${OUT}/dashboard-empty.png` });
  });

  console.log("Customers");
  await step("add a customer with the short form, then fill in preferences on the profile", async () => {
    await page.goto(`${BASE}/customers/new`);
    await page.fill('input[name="name"]', "E2E Test Client");
    await page.fill('input[name="phone"]', "+1 555 010 0199");
    await page.fill('input[name="email"]', "e2e.client@example.invalid");
    await page.fill('input[name="country"]', "Testland");
    await Promise.all([page.waitForURL(/\/customers\/[0-9a-f-]{36}/), page.click('form:has(input[name="name"]) button[type="submit"]')]);
    expect((await text(page)).includes("Customer added"), "no success message");
    await page.evaluate(() => document.querySelectorAll("details").forEach((d) => (d.open = true)));
    await page.fill('textarea[name="preferences"]', "Slow pace, golden hour photos");
    await page.fill('textarea[name="special_requests"]', "Travelling with a toddler");
    await clickAndSettle(page, 'button:has-text("Save profile")');
    await page.evaluate(() => document.querySelectorAll("details").forEach((d) => (d.open = true)));
    expect((await page.inputValue('textarea[name="special_requests"]')) === "Travelling with a toddler", "special requests not saved");
  });
  await step("client appears in search", async () => {
    await page.goto(`${BASE}/customers?q=E2E%20Test`);
    expect((await text(page)).includes("E2E Test Client"), "not found");
  });
  await step("a customer needs a name", async () => {
    await page.goto(`${BASE}/customers/new`);
    await page.evaluate(() => document.querySelector('input[name="name"]')?.removeAttribute("required"));
    await clickAndSettle(page, 'form:has(input[name="name"]) button[type="submit"]');
    expect((await text(page)).includes("name is required"), "no refusal shown");
  });

  console.log("Bookings");
  await step("create a 2-day confirmed booking for that client", async () => {
    await page.goto(`${BASE}/customers?q=E2E%20Test`);
    await page.locator("a:visible", { hasText: "E2E Test Client" }).first().click();
    await page.waitForURL(/\/customers\/[0-9a-f-]{36}/);
    await page.click("text=New booking");
    await page.fill('input[name="start"]', today);
    await page.fill('input[name="end"]', tomorrow);
    await page.fill('input[name="service_type"]', "Photoshoot");
    await page.fill('input[name="guests"]', "3");
    await page.fill('input[name="location"]', "Pyramids of Giza");
    await page.fill('input[name="total"]', "1000");
    await page.fill('input[name="deposit"]', "300");
    await page.selectOption('select[name="status"]', "confirmed");
    await Promise.all([page.waitForURL(/\/bookings\/EE-\d+/), page.click('form:has(input[name="client_id"]) button[type="submit"]')]);
    ref = /\/bookings\/(EE-\d+)/.exec(page.url())![1];
    const t = await text(page);
    expect(t.includes("Days (2)"), "should have 2 days");
    expect(t.includes("$700"), "balance $700 not shown");
    expect(t.includes("Travelling with a toddler"), "client's special request not shown on booking");
  });
  await step("deposit larger than total is refused", async () => {
    await page.goto(`${BASE}/bookings/${ref}`);
    await page.fill('input[name="total"]', "100");
    await page.fill('input[name="deposit"]', "500");
    await clickAndSettle(page, "text=Save details");
    expect((await text(page)).includes("deposit is larger"), "not refused");
  });
  await step("money edit saves", async () => {
    await page.goto(`${BASE}/bookings/${ref}`);
    await page.fill('input[name="total"]', "1200.50");
    await clickAndSettle(page, "text=Save details");
    const t = await text(page);
    expect(t.includes("Saved"), "no confirmation");
    expect(t.includes("$900.50"), "balance not recalculated to $900.50");
  });
  await step("cancel needs a reason", async () => {
    await page.goto(`${BASE}/bookings/${ref}`);
    await page.selectOption('select[name="status"]', "cancelled");
    await clickAndSettle(page, "text=Update status");
    expect((await text(page)).includes("Give a reason"), "not refused");
  });

  console.log("Operations");
  await step("today view shows the service with missing details flagged", async () => {
    await page.goto(`${BASE}/ops`);
    const t = await text(page);
    expect(t.includes("E2E Test Client"), "client missing");
    expect(t.includes("Time TBC"), "TBC not flagged");
    expect(t.includes("Nobody yet"), "unassigned not flagged");
    expect(t.includes("Travelling with a toddler"), "special requests missing");
  });
  await step("set pickup time and assignment from the day view", async () => {
    await page.goto(`${BASE}/ops`);
    await page.click("text=Edit this day");
    await page.fill('input[name="pickup_time"]', "08:30");
    await page.fill('input[name="pickup_location"]', "Hotel Test, Zamalek");
    await page.fill('input[name="assigned_to"]', "Test Guide");
    await page.fill('input[name="driver"]', "Test Driver");
    await clickAndSettle(page, "text=Save day");
    const t = await text(page);
    expect(t.includes("08:30"), "time not shown");
    expect(t.includes("Hotel Test, Zamalek"), "pickup location not shown");
    expect(t.includes("Test Guide"), "assignment not shown");
    await page.screenshot({ path: `${OUT}/ops-today.png`, fullPage: true });
  });
  await step("tomorrow's view shows the second day", async () => {
    await page.goto(`${BASE}/ops?date=${tomorrow}`);
    expect((await text(page)).includes("E2E Test Client"), "second day missing");
  });
  await step("an unconfirmed booking stays off the day view", async () => {
    await page.goto(`${BASE}/bookings/${ref}`);
    await page.selectOption('select[name="status"]', "quoted");
    await clickAndSettle(page, "text=Update status");
    await page.goto(`${BASE}/ops`);
    expect(!(await text(page)).includes("E2E Test Client"), "still listed");
    await page.goto(`${BASE}/bookings/${ref}`);
    await page.selectOption('select[name="status"]', "confirmed");
    await clickAndSettle(page, "text=Update status");
  });

  console.log("Dashboard");
  await step("dashboard reflects the booking", async () => {
    await page.goto(`${BASE}/`);
    const t = await text(page);
    expect(t.includes("E2E Test Client"), "client not on dashboard");
    expect(t.includes("No pickup time") || t.includes("Nobody assigned"), "tomorrow's gap not flagged under Needs attention");
    await page.screenshot({ path: `${OUT}/dashboard.png`, fullPage: true });
  });

  console.log("Team");
  await step("admin sees the team page with both roles", async () => {
    await page.goto(`${BASE}/team`);
    const t = await text(page);
    expect(t.includes("E2E Ops") && t.includes("E2E Admin"), "team not listed");
  });

  console.log("Mobile");
  await step("no sideways scrolling at phone width", async () => {
    const m = await browser.newContext({ viewport: { width: 375, height: 800 }, isMobile: true, deviceScaleFactor: 1 });
    const mp = await m.newPage();
    await signIn(mp, ADMIN, PASS);
    for (const path of ["/", "/ops", "/bookings", `/bookings/${ref}`, "/customers"]) {
      await mp.goto(`${BASE}${path}`);
      const overflow = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow <= 1, `${path} overflows by ${overflow}px`);
    }
    await mp.goto(`${BASE}/ops`);
    await mp.screenshot({ path: `${OUT}/ops-mobile.png`, fullPage: true });
    await m.close();
  });

  console.log("Operations role limits");
  const opsCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  opsCtx.setDefaultTimeout(15000);
  const op = await opsCtx.newPage();
  await step("operations user signs in", async () => {
    await signIn(op, OPS, PASS);
    await op.goto(`${BASE}/`);
    expect((await text(op)).includes("Services today"), "no dashboard");
  });
  await step("operations cannot open the team page or create bookings", async () => {
    await op.goto(`${BASE}/team`);
    expect(!op.url().includes("/team"), "team page opened");
    await op.goto(`${BASE}/bookings/new`);
    expect(!op.url().includes("/bookings/new"), "new-booking page opened");
    await op.goto(`${BASE}/customers/new`);
    expect(!op.url().includes("/customers/new"), "add-customer page opened");
  });
  await step("operations can add crew notes and edit a day", async () => {
    await op.goto(`${BASE}/bookings/${ref}`);
    await op.fill('textarea[name="ops_notes"]', "Bring child seat");
    await clickAndSettle(op, "text=Save notes");
    expect((await text(op)).includes("Operations notes saved"), "notes not saved");
    await op.goto(`${BASE}/ops`);
    expect((await text(op)).includes("Bring child seat"), "crew note not visible on day view");
  });
  await step("operations see money fields locked", async () => {
    await op.goto(`${BASE}/bookings/${ref}`);
    expect(await op.locator('input[name="total"]').isDisabled(), "total is editable");
  });
  await step("operations can mark completed", async () => {
    await op.goto(`${BASE}/bookings/${ref}`);
    await clickAndSettle(op, "text=Mark completed");
    expect((await text(op)).includes("Completed"), "not completed");
  });
  await step("a forged money edit from an operations login is refused and changes nothing", async () => {
    await op.goto(`${BASE}/bookings/${ref}`);
    await op.evaluate(() => {
      const form = document.querySelector('input[name="total"]')!.closest("form")!;
      for (const el of form.querySelectorAll<HTMLInputElement>("[disabled]")) el.removeAttribute("disabled");
      form.querySelector<HTMLInputElement>('[name="total"]')!.value = "1";
      form.querySelector<HTMLInputElement>('[name="deposit"]')!.value = "0";
      form.requestSubmit();
    });
    await op.waitForResponse((r) => r.request().method() === "POST");
    await op.waitForTimeout(700);
    await op.waitForLoadState("networkidle");
    expect((await text(op)).includes("can't change booking details"), "forged post was not refused");
    await page.goto(`${BASE}/bookings/${ref}`);
    expect((await page.inputValue('input[name="total"]')) === "1200.5" || (await page.inputValue('input[name="total"]')) === "1200.50", "total was changed by operations");
  });

  console.log("Cancel");
  await step("admin cancels with a reason; it leaves the day view but keeps its history", async () => {
    await page.goto(`${BASE}/bookings/${ref}`);
    await page.selectOption('select[name="status"]', "cancelled");
    await page.fill('input[name="reason"]', "E2E test cancellation");
    await clickAndSettle(page, "text=Update status");
    const t = await text(page);
    expect(t.includes("Cancelled") && t.includes("E2E test cancellation"), "cancel not recorded");
    await page.goto(`${BASE}/ops`);
    expect(!(await text(page)).includes("E2E Test Client"), "cancelled booking still on day view");
    await page.goto(`${BASE}/bookings?status=cancelled`);
    expect((await text(page)).includes(ref), "cancelled booking vanished from the list");
  });

  console.log("Sign out");
  await step("signing out locks the app again", async () => {
    await page.goto(`${BASE}/`);
    await clickAndSettle(page, "text=Sign out");
    await page.goto(`${BASE}/bookings`);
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
