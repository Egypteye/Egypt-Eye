// End-to-end test for the team workload page (D6): a real browser against the running app and the real database.
// Needs the throwaway logins from README "Testing".
//
// It only reads, except for one waiting mark it puts on a booking of its own, so it can be re-run as often
// as you like WITHOUT resetting anything. The numbers on the page are checked against the database.
//
//   BASE_URL=http://localhost:3100 npx tsx e2e/workload.mts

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
  return (await page.evaluate("document.body.innerText") as string).replace(/\s+/g, " ");
}
async function settle(page: Page, click: () => Promise<void>) {
  await Promise.all([page.waitForResponse((r) => r.request().method() === "POST"), click()]);
  await page.waitForTimeout(2200);
  await page.waitForLoadState("networkidle");
}
async function signIn(page: Page, email: string) {
  await page.context().clearCookies();
  await page.goto(`${BASE}/login`);
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', PASS);
  await settle(page, () => page.click('button[type="submit"]'));
}
async function dbAs(email: string) {
  const c = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email, password: PASS });
  if (error) throw new Error(`login ${email}: ${error.message}`);
  return c;
}
async function userId(email: string) {
  const c = await dbAs(email);
  const { data, error } = await c.auth.getUser();
  if (error || !data.user) throw new Error(`user ${email}: ${error?.message}`);
  return data.user.id;
}
const go = async (page: Page, path: string) => {
  await page.goto(`${BASE}${path}`);
  await page.waitForLoadState("networkidle");
};
const RUN = Date.now().toString(36).toUpperCase();
const RUN_NUM = String(Date.now()).slice(-6);
const plus = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

/** What the page shows for one person: the text of their card, as numbers. */
async function card(page: Page, name: string) {
  const el = page.locator(`[data-testid="workload-person"][data-name="${name}"]`);
  expect((await el.count()) === 1, `no card for ${name}`);
  const text = (await el.innerText()).replace(/\s+/g, " ");
  const num = (re: RegExp) => Number((text.match(re) ?? [])[1] ?? NaN);
  return { text, leads: num(/(\d+) inquir/i), waiting: num(/WAITING (\d+)/i), open: num(/OPEN (\d+)/i) };
}

const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--no-sandbox"] });
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  ctx.setDefaultTimeout(15000);
  const page = await ctx.newPage();
  const resId = await userId(RES);
  const admin = await dbAs(ADMIN);

  console.log("Admin sees the workload");
  await signIn(page, ADMIN);
  await step("My Desk offers 'Team workload' to Admin, and it opens", async () => {
    await go(page, "/desk");
    expect((await page.locator('a[href="/desk/workload"]').count()) >= 1, "no Team workload shortcut");
    await go(page, "/desk/workload");
    expect(/team workload/i.test(await bodyText(page)), "the page did not open");
    expect((await page.locator('[data-testid="workload-people"]').count()) === 1, "no list of people");
    expect((await page.locator('[data-testid="workload-groups"]').count()) === 1, "no list of teams");
    expect((await page.locator('[data-testid="workload-failed"]').count()) === 0, "a part could not be loaded");
  });
  await step("people are listed A to Z (never by load) and the page says it is not a ranking", async () => {
    const names = await page.locator('[data-testid="workload-person"]').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.name ?? ""));
    expect(names.length >= 3, `only ${names.length} people`);
    const sorted = [...names].sort((a, b) => a.localeCompare(b));
    expect(names.join("|") === sorted.join("|"), `not A to Z: ${names.join(", ")}`);
    expect(/not ranked/i.test(await bodyText(page)), "no 'not ranked' note");
    expect(!/\b(leaderboard|top performer|best|worst|score|rank \d)\b/i.test(await bodyText(page).then((t) => t.replace(/not for judging/i, ""))), "ranking words on the page");
  });
  await step("every active team member with hours appears, and the Inspector (no hours, no work) does not", async () => {
    const t = await bodyText(page);
    for (const n of ["E2E Res", "E2E Ops", "E2E Admin", "E2E Mkt", "E2E Photo"]) expect(t.includes(n), `${n} is missing`);
    expect(!t.includes("E2E Insp"), "the Inspector is listed");
  });
  await step("an inquiry count on the page matches the database, per person", async () => {
    const mine = await admin.from("ee_leads").select("id", { count: "exact", head: true }).eq("status", "open").eq("assigned_to", resId);
    const c = await card(page, "E2E Res");
    expect(c.leads === (mine.count ?? 0), `page ${c.leads}, database ${mine.count}`);
  });
  await step("inquiries nobody owns match the database", async () => {
    const unowned = await admin.from("ee_leads").select("id", { count: "exact", head: true }).eq("status", "open").is("assigned_to", null);
    const t = (await page.locator('[data-testid="workload-unowned"]').innerText()).replace(/\s+/g, " ");
    const n = Number((t.match(/owns yet:\s*(\d+)/i) ?? [])[1]);
    expect(n === (unowned.count ?? 0), `page ${n}, database ${unowned.count}`);
  });
  await step("team totals add up to the people's totals", async () => {
    const sumOf = async (sel: string) => (await page.locator(sel).evaluateAll((els) => els.map((e) => (e as HTMLElement).innerText.replace(/\s+/g, " ")))) as string[];
    const take = (t: string, re: RegExp) => Number((t.match(re) ?? [])[1] ?? 0);
    const people = await sumOf('[data-testid="workload-person"]');
    const groups = await sumOf('[data-testid="workload-group"]');
    const p = people.reduce((n, t) => n + take(t, /OPEN (\d+)/i), 0);
    const g = groups.reduce((n, t) => n + take(t, /OPEN (\d+)/i), 0);
    expect(p === g, `people ${p}, teams ${g}`);
  });

  console.log("A waiting mark is counted as waiting, never as open work");
  let bookingRef = "";
  let bookingId = "";
  await step("Reservations marks a new booking as waiting on Management", async () => {
    const res = await dbAs(RES);
    const b = await res.rpc("ee_intake", { p: { name: `E2E Load Bea ${RUN}`, phone: `+2010${RUN_NUM}7`, platform: "WhatsApp", next_followup_on: plus(30), booking: { service_type: "Photoshoot", total_cents: 100000, deposit_cents: 0, start: plus(5), end: plus(5) } } });
    expect(!b.error, `booking: ${b.error?.message}`);
    bookingRef = (b.data as { booking_ref: string }).booking_ref;
    const bk = await admin.from("ee_bookings").select("id").eq("ref", bookingRef).limit(1);
    bookingId = bk.data?.[0]?.id ?? "";
    expect(!!bookingId, "booking not found");
  });
  await step("the person's 'Waiting' goes up by one and their 'Open' does not change; a fresh mark is not a delayed handover", async () => {
    await go(page, "/desk/workload");
    const before = await card(page, "E2E Res");
    const res = await dbAs(RES);
    const m = await res.rpc("ee_wait_set", { p_kind: "booking", p_record: bookingId, p_on_kind: "management", p_note: "E2E workload test" });
    expect(!m.error, `mark: ${m.error?.message}`);
    await go(page, "/desk/workload");
    const after = await card(page, "E2E Res");
    expect(after.waiting === before.waiting + 1, `waiting ${before.waiting} -> ${after.waiting}`);
    expect(after.open === before.open, `open ${before.open} -> ${after.open}`);
    const delayed = await page.locator('[data-testid="delayed-item"]', { hasText: bookingRef }).count();
    expect(delayed === 0, "a fresh mark is listed as a delayed handover");
  });
  await step("when the booking is cancelled its mark leaves the page's waiting count", async () => {
    await go(page, "/desk/workload");
    const before = await card(page, "E2E Res");
    const c = await admin.from("ee_bookings").update({ status: "cancelled", cancellation_reason: "E2E workload test finished" }).eq("id", bookingId).select("id");
    expect(!c.error && c.data?.length === 1, `cancel: ${c.error?.message}`);
    await go(page, "/desk/workload");
    const after = await card(page, "E2E Res");
    expect(after.waiting === before.waiting - 1, `waiting ${before.waiting} -> ${after.waiting}`);
  });

  console.log("Nobody else can open it");
  await step("Reservations, Operations, Marketing, Photo Editor and the Inspector are sent back to My Desk", async () => {
    for (const who of [RES, OPS, MKT, PHOTO, INSP]) {
      await signIn(page, who);
      await go(page, "/desk/workload");
      expect(new URL(page.url()).pathname === "/desk", `${who} stayed on ${new URL(page.url()).pathname}`);
      expect(!(await page.locator('[data-testid="workload-people"]').count()), `${who} sees the people list`);
      expect((await page.locator('a[href="/desk/workload"]').count()) === 0, `${who} is offered the shortcut`);
    }
  });

  console.log("Phone layout");
  await step("the workload page does not scroll sideways on a phone", async () => {
    const phone = await browser.newContext({ viewport: { width: 390, height: 800 } });
    phone.setDefaultTimeout(15000);
    const p = await phone.newPage();
    await signIn(p, ADMIN);
    await go(p, "/desk/workload");
    const wide = await p.evaluate("document.documentElement.scrollWidth > window.innerWidth + 1");
    expect(!wide, "scrolls sideways at 390px");
    await p.screenshot({ path: "e2e/output/workload-phone.png", fullPage: true });
    await phone.close();
  });
  await page.screenshot({ path: "e2e/output/workload.png", fullPage: true });
} finally {
  await browser.close();
}
console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) console.log(`failed: ${failures.join(" | ")}`);
process.exit(failures.length ? 1 : 0);
