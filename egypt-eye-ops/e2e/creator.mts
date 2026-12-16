// End-to-end test for creator tracking (who created each Customer, Lead and Booking): a real browser against the running
// app and the real database. Needs the throwaway logins from README "Testing"
// (e2e-res@, e2e-ops@, e2e-insp@, e2e-mkt@, e2e-photo@ example.invalid). Everything it creates is named "E2E Creator ...".
//
//   BASE_URL=http://localhost:3100 npx tsx e2e/creator.mts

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
let clientId = "";
let leadId = "";
let adminId = "";
const createdBy = async (page: Page) => (await regionText(page, "created-by")).trim();
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  ctx.setDefaultTimeout(15000);
  const page = await ctx.newPage();

  console.log("Set-up: Reservations creates a customer, an inquiry and a booking in one go");
  await step("the unified form creates all three records", async () => {
    const res = await dbAs(RES);
    const { data, error } = await res.rpc("ee_intake", {
      p: { name: "E2E Creator Maya", email: "e2e-creator-maya@example.invalid", platform: "WhatsApp", pax: 2, booking: { service_type: "Photoshoot", total_cents: 61234, deposit_cents: 20000, start: addDays(today, 5), end: addDays(today, 5) } },
    });
    expect(!error, `intake failed: ${error?.message}`);
    ref = (data as { booking_ref: string }).booking_ref;
    const b = await res.from("ee_bookings").select("client_id").eq("ref", ref).single();
    clientId = b.data!.client_id as string;
    const l = await res.from("ee_leads").select("id").eq("client_id", clientId).limit(1).single();
    leadId = l.data!.id as string;
    expect(!!clientId && !!leadId, "missing ids");
  });

  console.log("Reservations: sees their own work");
  await signIn(page, RES);
  await step("the booking and the lead each say they were created by E2E Res, with a date and time (the Customers area is Admin only)", async () => {
    for (const path of [`/bookings/${ref}`, `/followups/${leadId}`]) {
      await page.goto(`${BASE}${path}`);
      const t = await createdBy(page);
      expect(/^Created by E2E Res · \d{1,2} \w{3} \d{4}/.test(t) && /\d{2}:\d{2}$/.test(t), `${path}: "${t}"`);
    }
  });
  await signOut(page);

  console.log("Admin: edits everything and takes the lead over");
  await step("another employee edits and takes the lead over, trying to overwrite the creator as well", async () => {
    const admin = await dbAs(ADMIN);
    adminId = (await admin.auth.getUser()).data.user!.id;
    const b = await admin.from("ee_bookings").update({ guests: 3, created_by: adminId, created_at: "2000-01-01T00:00:00Z", created_by_name: "E2E Admin" }).eq("ref", ref).select("guests, created_by_name");
    expect(!b.error && b.data?.length === 1 && b.data[0].guests === 3, `booking edit: ${b.error?.message}`);
    const c = await admin.from("ee_clients").update({ name: "E2E Creator Maya Edited" }).eq("id", clientId).select("id");
    expect(!c.error && c.data?.length === 1, `customer edit: ${c.error?.message}`);
    const l = await admin.from("ee_leads").update({ assigned_to: adminId }).eq("id", leadId).select("assigned_to");
    expect(!l.error && l.data?.length === 1, `lead takeover: ${l.error?.message}`);
    const spoof = await admin.from("ee_leads").update({ created_by: adminId }).eq("id", leadId).select("id");
    expect(!!spoof.error || (spoof.data ?? []).length === 0, "a lead's creator could be changed");
  });
  await signIn(page, ADMIN);
  await step("the creator is still E2E Res on all three records, and the history says what Admin changed", async () => {
    for (const path of [`/bookings/${ref}`, `/customers/${clientId}`, `/followups/${leadId}`]) {
      await page.goto(`${BASE}${path}`);
      const t = await createdBy(page);
      expect(t.startsWith("Created by E2E Res"), `${path}: "${t}"`);
      expect(!/2000/.test(t), `${path} shows the overwritten date: ${t}`);
    }
    await page.goto(`${BASE}/bookings/${ref}`);
    const hist = (await bodyText(page)).toLowerCase();
    expect(hist.includes("from 2 to 3") && hist.includes("e2e admin"), "booking history lacks the guests change");
    await page.goto(`${BASE}/customers/${clientId}`);
    const cust = await bodyText(page);
    expect(cust.includes("E2E Creator Maya") && cust.includes("E2E Admin"), "customer history lacks the rename and who did it");
    await page.goto(`${BASE}/followups/${leadId}`);
    expect((await bodyText(page)).toLowerCase().includes("e2e admin"), "lead history lacks the takeover");
  });
  await signOut(page);

  console.log("Inspector, Operations, Marketing: see the creator; the Photo Editor sees no records");
  await signIn(page, INSP);
  await step("the Inspector sees the creator and the history on the booking and the lead, and cannot open the Admin-only customer page", async () => {
    await page.goto(`${BASE}/customers/${clientId}`);
    expect((await page.locator('[data-testid="created-by"]').count()) === 0 && !page.url().includes(`/customers/${clientId}`), "the customer page opened for the Inspector");
    for (const path of [`/bookings/${ref}`, `/followups/${leadId}`]) {
      await page.goto(`${BASE}${path}`);
      expect((await createdBy(page)).startsWith("Created by E2E Res"), `${path} for the Inspector`);
    }
    await page.goto(`${BASE}/bookings/${ref}`);
    expect((await page.locator('[data-testid="change-row"]').count()) >= 1, "no history rows for the Inspector");
  });
  await signOut(page);
  await signIn(page, OPS);
  await step("Operations sees who created the booking", async () => {
    await page.goto(`${BASE}/bookings/${ref}`);
    expect((await createdBy(page)).startsWith("Created by E2E Res"), "Operations");
  });
  await signOut(page);
  await signIn(page, MKT);
  await step("Marketing cannot open the Admin-only customer page", async () => {
    await page.goto(`${BASE}/customers/${clientId}`);
    expect((await page.locator('[data-testid="created-by"]').count()) === 0 && !page.url().includes(`/customers/${clientId}`), "the customer page opened for Marketing");
  });
  await signOut(page);
  await signIn(page, PHOTO);
  await step("the Photo Editor cannot open any of the three records", async () => {
    for (const path of [`/bookings/${ref}`, `/customers/${clientId}`, `/followups/${leadId}`]) {
      await page.goto(`${BASE}${path}`);
      expect((await page.locator('[data-testid="created-by"]').count()) === 0, `${path} opened for the Photo Editor`);
    }
  });
  await signOut(page);

  console.log("Direct attempts through the database");
  await step("creating a booking while naming someone else as the creator records the real creator", async () => {
    const res = await dbAs(RES);
    const ins = await res.from("ee_bookings").insert({ client_id: clientId, status: "quoted", created_by: adminId, created_at: "2000-01-01T00:00:00Z", created_by_name: "E2E Admin" }).select("ref, created_by, created_by_name, created_at");
    expect(!ins.error && ins.data?.length === 1, `insert: ${ins.error?.message}`);
    const row = ins.data![0];
    expect(row.created_by !== adminId && row.created_by_name === "E2E Res" && new Date(row.created_at).getFullYear() >= 2026, `stored ${JSON.stringify(row)}`);
  });
  await step("nobody can erase or rewrite the history", async () => {
    const admin = await dbAs(ADMIN);
    const u = await admin.from("ee_changes").update({ by_name: "Someone Else" }).eq("booking_id", (await admin.from("ee_bookings").select("id").eq("ref", ref).single()).data!.id).select("id");
    expect(!!u.error || (u.data ?? []).length === 0, "history was rewritten");
    const d = await admin.from("ee_changes").delete().neq("kind", "x").select("id");
    expect(!!d.error || (d.data ?? []).length === 0, "history was deleted");
  });
} finally {
  await browser.close();
}
console.log(`\n${passed} passed, ${failures.length} failed`);
process.exit(failures.length ? 1 : 0);
