// End-to-end test for Phase 5 (photo editing and delivery): a real browser against the running
// app and the real database. Needs the throwaway logins from README "Testing"
// (e2e-res@, e2e-ops@, e2e-insp@, e2e-mkt@, e2e-photo@ example.invalid). Everything it creates is named "E2E Photo ...".
//
//   BASE_URL=http://localhost:3100 npx tsx e2e/phase5.mts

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
let ref1 = "";
let ref2 = "";
const PHONE = "+201234567890";
const card = (ref: string) => `[data-testid="photo-card"][data-ref="${ref}"]`;
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  ctx.setDefaultTimeout(15000);
  const page = await ctx.newPage();

  console.log("Set-up: two bookings, one in the future and one whose service has passed");
  await step("confirming a booking creates its photo job, 'Photos pending'", async () => {
    const res = await dbAs(RES);
    const mk = async (name: string, start: string) => {
      const { data, error } = await res.rpc("ee_intake", {
        p: { name, phone: PHONE, email: "e2e-photo-maya@example.invalid", platform: "WhatsApp", pax: 2, booking: { service_type: "Photoshoot", total_cents: 61234, deposit_cents: 20000, start, end: start } },
      });
      expect(!error, `intake failed: ${error?.message}`);
      return (data as { booking_ref: string }).booking_ref;
    };
    ref1 = await mk("E2E Photo Maya", addDays(today, 1));
    const admin = await dbAs(ADMIN);
    const before = await admin.from("ee_photo_jobs").select("id").limit(5);
    expect(!before.error && before.data?.length === 0, `a job existed before confirming: ${JSON.stringify(before.data)}`);
    const c = await res.from("ee_bookings").update({ status: "confirmed" }).eq("ref", ref1).select("id");
    expect(!c.error && c.data?.length === 1, `confirm failed: ${c.error?.message}`);
    const job = await admin.from("ee_photo_jobs").select("status, booking_id, delivered_at").eq("booking_id", c.data![0].id);
    expect(job.data?.length === 1 && job.data[0].status === "photos_pending" && job.data[0].delivered_at === null, `job: ${JSON.stringify(job.data)} ${job.error?.message}`);
  });
  await step("a booking whose service date has passed also gets a job", async () => {
    const res = await dbAs(RES);
    const admin = await dbAs(ADMIN);
    const { data, error } = await res.rpc("ee_intake", {
      p: { name: "E2E Photo Omar", platform: "Instagram", pax: 1, booking: { service_type: "Photoshoot", total_cents: 30000, deposit_cents: 10000, start: addDays(today, -3), end: addDays(today, -3) } },
    });
    expect(!error, `intake failed: ${error?.message}`);
    ref2 = (data as { booking_ref: string }).booking_ref;
    const c = await res.from("ee_bookings").update({ status: "confirmed" }).eq("ref", ref2).select("id");
    expect(!c.error && c.data?.length === 1, `confirm failed: ${c.error?.message}`);
    const job = await admin.from("ee_photo_jobs").select("status").eq("booking_id", c.data![0].id);
    expect(job.data?.length === 1 && job.data[0].status === "photos_pending", `job: ${JSON.stringify(job.data)}`);
  });

  console.log("Operations: works the list");
  await signIn(page, OPS);
  await step("Photos is in the menu; the list opens on the editing queue and counts each tab", async () => {
    await page.goto(`${BASE}/photos`);
    const nav = await page.evaluate(() => Array.from(document.querySelectorAll("header a")).map((a) => a.textContent?.trim()));
    expect(nav.includes("Photos"), `menu: ${nav.join(",")}`);
    const t = await bodyText(page);
    expect(/Editing queue \(0\)/.test(t) && /Waiting for photos \(2\)/.test(t), `tabs: ${t.slice(0, 300)}`);
  });
  await step("a past service not yet delivered is flagged on the photo list and on Today", async () => {
    await page.goto(`${BASE}/photos?show=waiting`);
    expect((await page.locator('[data-testid="photos-overdue"]').count()) === 1, "no overdue notice on /photos");
    expect((await page.locator(`${card(ref2)}`).textContent())?.toLowerCase().includes("service passed"), "no overdue badge");
    expect(!(await page.locator(`${card(ref1)}`).textContent())?.toLowerCase().includes("service passed"), "future booking flagged");
    await page.goto(`${BASE}/ops`);
    const ops = await regionText(page, "ops-late-photos");
    expect(ops.includes(ref2) && !ops.includes(ref1), `ops card: ${ops}`);
  });
  await step("Operations marks the photos as received: Waiting for editing, with a link", async () => {
    await page.goto(`${BASE}/photos?show=waiting`);
    await page.selectOption(`${card(ref1)} select[name="status"]`, "waiting_for_editing");
    await page.fill(`${card(ref1)} input[name="drive_link"]`, "https://drive.google.com/drive/folders/e2e-photo");
    await clickAndSettle(page, `${card(ref1)} button[type="submit"]`);
    await page.goto(`${BASE}/photos`);
    const t = await regionText(page, "photo-list");
    expect(t.includes(ref1) && t.includes("Waiting for editing"), `list: ${t}`);
    const href = await page.locator(`${card(ref1)} a[href^="https://drive.google.com"]`).getAttribute("rel");
    expect(href === "noopener noreferrer", `link rel: ${href}`);
  });
  await step("a link that is not a web address is refused, and nothing is saved", async () => {
    await page.goto(`${BASE}/photos`);
    await page.evaluate(() => document.querySelectorAll('input[name="drive_link"]').forEach((i) => ((i as HTMLInputElement).type = "text")));
    await page.fill(`${card(ref1)} input[name="drive_link"]`, "javascript:alert(1)");
    await clickAndSettle(page, `${card(ref1)} button[type="submit"]`);
    expect((await bodyText(page)).toLowerCase().includes("full web address"), "no message about the address");
    const admin = await dbAs(ADMIN);
    const j = await admin.from("ee_photo_jobs").select("drive_link").eq("status", "waiting_for_editing");
    expect(j.data?.length === 1 && j.data[0].drive_link === "https://drive.google.com/drive/folders/e2e-photo", `saved: ${JSON.stringify(j.data)}`);
  });
  await signOut(page);

  console.log("Photo Editor: a narrow view");
  await signIn(page, PHOTO);
  await step("the Photo Editor sees the queue with first name and booking number, and nothing else about the customer", async () => {
    await page.goto(`${BASE}/photos`);
    const t = await bodyText(page);
    expect(t.includes(ref1) && t.includes("E2E"), `queue: ${t.slice(0, 300)}`);
    expect(!t.includes("Maya") && !t.includes("1234567890") && !t.includes("e2e-photo-maya") && !t.includes("612") && !t.includes("$"), "personal or money details visible");
    expect((await page.locator(`${card(ref1)} a[href^="/bookings"]`).count()) === 0, "a booking link is offered");
  });
  await step("the Photo Editor has no Not required tab and cannot open bookings, customers or the calendar", async () => {
    await page.goto(`${BASE}/photos`);
    expect(!(await bodyText(page)).includes("Not required ("), "Not required tab shown");
    for (const path of [`/bookings/${ref1}`, "/customers", "/calendar", "/tasks"]) {
      await page.goto(`${BASE}${path}`);
      expect(!(await bodyText(page)).includes("Maya"), `${path} leaked the surname`);
      expect(!page.url().endsWith(path), `${path} was opened (${page.url()})`);
    }
  });
  await step("the editor can set Editing and then Ready for review, and is never offered Delivered", async () => {
    await page.goto(`${BASE}/photos`);
    const opts = await page.locator(`${card(ref1)} select[name="status"] option`).allTextContents();
    expect(opts.join("|") === "Waiting for editing|Editing|Ready for review", `options: ${opts.join("|")}`);
    await page.selectOption(`${card(ref1)} select[name="status"]`, "editing");
    await clickAndSettle(page, `${card(ref1)} button[type="submit"]`);
    expect((await page.locator(card(ref1)).getAttribute("data-status")) === "editing", "not Editing");
    await page.selectOption(`${card(ref1)} select[name="status"]`, "ready_for_review");
    await page.fill(`${card(ref1)} textarea[name="notes"]`, "E2E edited, 40 photos");
    await clickAndSettle(page, `${card(ref1)} button[type="submit"]`);
    expect((await page.locator(card(ref1)).getAttribute("data-status")) === "ready_for_review", "not Ready for review");
  });
  await step("the editor cannot deliver, even by calling the database directly", async () => {
    const ed = await dbAs(PHOTO);
    const q = await ed.rpc("ee_photo_queue");
    const row = (q.data as { job_id: string; ref: string }[]).find((r) => r.ref === ref1);
    expect(!!row, "no job in the editor's own list");
    const d = await ed.rpc("ee_photo_update", { p_job: row!.job_id, p_status: "delivered", p_drive_link: null, p_notes: null });
    expect(!!d.error && /team confirms delivery/i.test(d.error.message), `delivered: ${d.error?.message}`);
    const raw = await ed.from("ee_photo_jobs").select("id").limit(5);
    expect((raw.data ?? []).length === 0, "the editor can read the table");
    const w = await ed.from("ee_photo_jobs").update({ status: "delivered" }).eq("id", row!.job_id).select("id");
    expect((w.data ?? []).length === 0, "the editor wrote to the table");
    const keys = Object.keys((q.data as object[])[0]);
    expect(!keys.some((k) => /phone|email|total|deposit|price|balance|name$/.test(k) && k !== "first_name" && k !== "editor_name"), `columns: ${keys.join(",")}`);
  });
  await signOut(page);

  console.log("Operations: delivers");
  await signIn(page, OPS);
  await step("Operations confirms delivery; the booking and the Register show the photos as Delivered", async () => {
    await page.goto(`${BASE}/photos?show=queue`);
    await page.selectOption(`${card(ref1)} select[name="status"]`, "delivered");
    await clickAndSettle(page, `${card(ref1)} button[type="submit"]`);
    await page.goto(`${BASE}/bookings/${ref1}`);
    const t = await regionText(page, "booking-photo-job");
    expect(t.includes("Delivered"), `booking card: ${t}`);
    const admin = await dbAs(ADMIN);
    const b = await admin.from("ee_bookings").select("photo_status").eq("ref", ref1);
    expect(b.data?.[0]?.photo_status === "delivered", `register status: ${JSON.stringify(b.data)}`);
    // Completed Services lists only finished work (this booking is still to come), so it must not list it yet.
    await page.goto(`${BASE}/completed?photos=delivered&all=1`);
    expect(!(await bodyText(page)).includes(ref1), "Completed Services lists a booking whose service has not happened");
  });
  await step("flipping the Register's photo status back reopens the job (Ready for review)", async () => {
    const ops = await dbAs(OPS);
    const u = await ops.from("ee_bookings").update({ photo_status: "pending" }).eq("ref", ref1).select("id");
    expect(!u.error && u.data?.length === 1, `update: ${u.error?.message}`);
    await page.goto(`${BASE}/photos?show=queue`);
    expect((await page.locator(card(ref1)).getAttribute("data-status")) === "ready_for_review", "job did not reopen");
  });
  await step("marking a booking 'Not required' removes it from the overdue alert and from the editor's list", async () => {
    await page.goto(`${BASE}/photos?show=waiting`);
    await page.selectOption(`${card(ref2)} select[name="status"]`, "not_required");
    await clickAndSettle(page, `${card(ref2)} button[type="submit"]`);
    await page.goto(`${BASE}/photos?show=all`);
    expect((await page.locator('[data-testid="photos-overdue"]').count()) === 0, "overdue notice still shown");
    await page.goto(`${BASE}/ops`);
    expect(!(await regionText(page, "ops-late-photos")).includes(ref2), "Today still lists it");
    const ed = await dbAs(PHOTO);
    const q = await ed.rpc("ee_photo_queue");
    expect(!(q.data as { ref: string }[]).some((r) => r.ref === ref2), "editor can see a Not required job");
  });
  await signOut(page);

  console.log("Marketing and the Inspector: read only");
  await signIn(page, MKT);
  await step("Marketing sees the list without forms, booking links or table access", async () => {
    await page.goto(`${BASE}/photos?show=all`);
    const t = await bodyText(page);
    expect(t.includes(ref1), "marketing cannot see the list");
    expect((await page.locator('[data-testid="photo-form"]').count()) === 0, "a form is offered");
    expect((await page.locator(`${card(ref1)} a[href^="/bookings"]`).count()) === 0, "a booking link is offered");
    expect(!t.includes("Maya") && !t.includes("1234567890"), "personal details visible");
    const m = await dbAs(MKT);
    const raw = await m.from("ee_photo_jobs").select("id").limit(3);
    expect((raw.data ?? []).length === 0, "marketing can read the table");
  });
  await signOut(page);
  await signIn(page, INSP);
  await step("the Inspector can read jobs on the booking page and the list, but change nothing", async () => {
    await page.goto(`${BASE}/photos?show=all`);
    expect((await page.locator('[data-testid="photo-form"]').count()) === 0, "a form is offered");
    await page.goto(`${BASE}/bookings/${ref1}`);
    expect((await page.locator('[data-testid="booking-photo-job"]').count()) === 1, "no photo card on the booking");
    expect((await page.locator('[data-testid="booking-photo-job"] form').count()) === 0, "form on the booking card");
    const i = await dbAs(INSP);
    const w = await i.from("ee_photo_jobs").update({ status: "delivered" }).eq("status", "ready_for_review").select("id");
    expect((w.data ?? []).length === 0, "inspector changed a job");
  });
  await signOut(page);

  console.log("Phone width");
  await signIn(page, OPS);
  await step("the list fits a phone screen without sideways scrolling", async () => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto(`${BASE}/photos?show=all`);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over <= 1, `page is ${over}px too wide`);
    await page.screenshot({ path: `${OUT}/phase5-photos-mobile.png` });
  });
} finally {
  await browser.close();
}
console.log(`\n${passed} passed, ${failures.length} failed`);
process.exit(failures.length ? 1 : 0);
