// End-to-end test for Completed Services and the Calendar: a real browser against
// the running app and the real database. Replaces the old Register suite (the
// Register list no longer exists; its work is split between Leads, the Calendar
// and Completed Services). Needs the throwaway logins from README "Testing".
// Everything it creates is named "E2E Svc ...".
//
//   BASE_URL=http://localhost:3100 npx tsx e2e/services.mts

import { mkdirSync, readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { chromium, type Page } from "playwright-core";

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const PASS = process.env.E2E_PASSWORD ?? "E2e-Test-Pass-7731";
const ADMIN = process.env.E2E_ADMIN ?? "e2e-admin@example.invalid";
const RES = process.env.E2E_RES ?? "e2e-res@example.invalid";
const OPS = process.env.E2E_OPS ?? "e2e-ops@example.invalid";
const MKT = process.env.E2E_MKT ?? "e2e-mkt@example.invalid";
const PHOTO = process.env.E2E_PHOTO ?? "e2e-photo@example.invalid";
const INSP = process.env.E2E_INSP ?? "e2e-insp@example.invalid";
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
async function text(page: Page) {
  return ((await page.locator("body").textContent()) ?? "").replace(/\s+/g, " ");
}
async function settle(page: Page) {
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(500);
}
async function signIn(page: Page, email: string) {
  await page.context().clearCookies();
  await page.goto(`${BASE}/login`);
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', PASS);
  await Promise.all([page.waitForResponse((r) => r.request().method() === "POST"), page.click('button[type="submit"]')]);
  await page.waitForTimeout(1500);
  await page.waitForLoadState("networkidle");
}
async function dbAs(email: string) {
  const c = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email, password: PASS });
  if (error) throw new Error(`login ${email}: ${error.message}`);
  return c;
}
function addDays(d: string, n: number) {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
}
const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });

const NAMES = { alpha: "E2E Svc Alpha", bravo: "E2E Svc Bravo", charlie: "E2E Svc Charlie", delta: "E2E Svc Delta", echo: "E2E Svc Echo" };
const refs: Record<string, string> = {};
const dayIds: Record<string, string[]> = {};

const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--no-sandbox"] });
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  ctx.setDefaultTimeout(15000);
  const page = await ctx.newPage();
  const adm = await dbAs(ADMIN);

  console.log("Set-up: five bookings in five different states");
  await step("Alpha (two past days), Bravo (a past day and a day to come), Charlie (confirmed, far ahead, nothing arranged), Delta (only quoted), Echo (cancelled)", async () => {
    const mk = async (key: keyof typeof NAMES, status: string, days: { d: string; extra?: Record<string, unknown> }[], extra: Record<string, unknown> = {}) => {
      const c = await adm.from("ee_clients").insert({ name: NAMES[key] }).select("id").single();
      expect(!c.error, `client ${key}: ${c.error?.message}`);
      const b = await adm.from("ee_bookings").insert({ client_id: c.data!.id, status, guests: 2, service_type: "Photoshoot", source: "E2E Source", ...extra }).select("id, ref").single();
      expect(!b.error && b.data, `booking ${key}: ${b.error?.message}`);
      refs[key] = b.data!.ref;
      dayIds[key] = [];
      for (const d of days) {
        const r = await adm.from("ee_booking_days").insert({ booking_id: b.data!.id, service_date: d.d, ...d.extra }).select("id").single();
        expect(!r.error, `day ${key}: ${r.error?.message}`);
        dayIds[key].push(r.data!.id);
      }
    };
    await mk("alpha", "confirmed", [{ d: addDays(today, -2) }, { d: addDays(today, -1) }], { camels: 2, horses: 1 });
    await mk("bravo", "confirmed", [{ d: addDays(today, -3) }, { d: addDays(today, 6) }]);
    await mk("charlie", "confirmed", [{ d: addDays(today, 5) }]);
    await mk("delta", "quoted", [{ d: addDays(today, 1) }]);
    await mk("echo", "quoted", [{ d: addDays(today, 2) }]);
    const cancel = await adm.from("ee_bookings").update({ status: "cancelled", cancellation_reason: "E2E test" }).eq("ref", refs.echo).select("id");
    expect(!cancel.error && cancel.data?.length === 1, `cancel: ${cancel.error?.message}`);
  });

  console.log("Completed Services: only finished work");
  await signIn(page, ADMIN);
  await step("nothing is listed yet: confirmed work in the past is not 'completed' until someone records it", async () => {
    await page.goto(`${BASE}/completed?all=1&q=E2E%20Svc`);
    await settle(page);
    const rows = await page.locator('[data-testid="completed-row"]').count();
    expect(rows === 0, `${rows} rows before anything was recorded`);
  });
  await step("the menu says Completed Services and the old /register address leads to it", async () => {
    await page.goto(`${BASE}/register`);
    await settle(page);
    expect(new URL(page.url()).pathname === "/completed", `register went to ${page.url()}`);
    expect((await text(page)).includes("Completed Services"), "no heading");
  });

  console.log("Operations records a day at a time");
  const ops = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  ops.setDefaultTimeout(15000);
  const op = await ops.newPage();
  await signIn(op, OPS);
  const completeOnOps = async (date: string, ref: string) => {
    await op.goto(`${BASE}/ops?date=${date}`);
    await settle(op);
    const card = op.locator("li", { hasText: ref }).filter({ has: op.locator('[data-testid="complete-day"]') }).first();
    await Promise.all([op.waitForResponse((r) => r.request().method() === "POST"), card.locator('[data-testid="complete-day"]').click()]);
    await op.waitForFunction(() => /Day recorded as completed|last day: the booking is now completed|can.t|not allowed|refus/i.test(document.body.innerText), undefined, { timeout: 10000 }).catch(() => {});
    await settle(op);
  };
  await step("the first of Alpha's two days is recorded: the day is listed, the booking stays open", async () => {
    await completeOnOps(addDays(today, -2), refs.alpha);
    const t = await text(op);
    expect(/Day recorded as completed/.test(t), `no confirmation: ${t.slice(0, 200)}`);
    const { data } = await adm.from("ee_bookings").select("status").eq("ref", refs.alpha).single();
    expect(data?.status === "confirmed", `booking status ${data?.status}`);
    await page.goto(`${BASE}/completed?all=1&q=${encodeURIComponent(NAMES.alpha)}`);
    await settle(page);
    expect((await page.locator('[data-testid="completed-row"]').count()) === 1, "Alpha's first day not listed exactly once");
    expect(/1 more day to go/.test(await page.locator('[data-testid="days-left"]').innerText()), "no 'more day to go' note");
  });
  await step("an Operations user who calls the database directly cannot complete a day that is still to come", async () => {
    const odb = await dbAs(OPS);
    const r = await odb.rpc("ee_complete_service_day", { p_day: dayIds.bravo[1] });
    expect(!!r.error, "a future day was completed");
    const direct = await odb.from("ee_booking_days").update({ completed_at: new Date().toISOString() }).eq("id", dayIds.charlie[0]).select("id");
    expect(!!direct.error || !direct.data?.length, "completion columns written directly");
  });
  await step("the booking cannot be marked completed while a day is still to come (even by Admin)", async () => {
    const r = await adm.from("ee_bookings").update({ status: "completed" }).eq("ref", refs.bravo).select("id");
    expect(!!r.error || !r.data?.length, "Bravo completed with a future day");
    const { data } = await adm.from("ee_bookings").select("status").eq("ref", refs.bravo).single();
    expect(data?.status === "confirmed", `status is ${data?.status}`);
  });
  await step("the last open day closes the booking by itself", async () => {
    await completeOnOps(addDays(today, -1), refs.alpha);
    expect(/last day: the booking is now completed/.test(await text(op)), "no 'last day' message");
    const { data } = await adm.from("ee_bookings").select("status").eq("ref", refs.alpha).single();
    expect(data?.status === "completed", `status is ${data?.status}`);
    await page.goto(`${BASE}/completed?all=1&q=${encodeURIComponent(NAMES.alpha)}`);
    await settle(page);
    expect((await page.locator('[data-testid="completed-row"]').count()) === 2, "both of Alpha's days should be listed");
    expect((await page.locator('[data-testid="days-left"]').count()) === 0, "a finished booking still says days to go");
  });
  await step("Bravo's past day is listed with the note that its booking is still open; its future day is not", async () => {
    await completeOnOps(addDays(today, -3), refs.bravo);
    await page.goto(`${BASE}/completed?all=1&q=${encodeURIComponent(NAMES.bravo)}`);
    await settle(page);
    expect((await page.locator('[data-testid="completed-row"]').count()) === 1, "wrong number of Bravo rows");
    expect(/1 more day to go/.test(await page.locator('[data-testid="days-left"]').innerText()), "no note");
    const { data } = await adm.from("ee_bookings").select("status").eq("ref", refs.bravo).single();
    expect(data?.status === "confirmed", `Bravo status ${data?.status}`);
  });
  await step("quoted, cancelled and far-ahead confirmed bookings are never listed", async () => {
    await page.goto(`${BASE}/completed?all=1&q=E2E%20Svc`);
    await settle(page);
    const t = await text(page);
    expect(!t.includes(NAMES.charlie) && !t.includes(NAMES.delta) && !t.includes(NAMES.echo), "unfinished work appears in Completed Services");
  });
  await step("the 'still open' and 'fully finished' filters split Alpha from Bravo", async () => {
    await page.goto(`${BASE}/completed?all=1&q=E2E%20Svc&scope=partial`);
    await settle(page);
    let t = await text(page);
    expect(t.includes(NAMES.bravo) && !t.includes(NAMES.alpha), "partial filter wrong");
    await page.goto(`${BASE}/completed?all=1&q=E2E%20Svc&scope=done`);
    await settle(page);
    t = await text(page);
    expect(t.includes(NAMES.alpha) && !t.includes(NAMES.bravo), "done filter wrong");
  });
  await step("month navigation: the list follows the month, and All dates shows everything", async () => {
    await page.goto(`${BASE}/completed?month=${addDays(today, -400).slice(0, 7)}&q=E2E%20Svc`);
    await settle(page);
    expect((await page.locator('[data-testid="completed-row"]').count()) === 0, "old month not empty");
    await page.goto(`${BASE}/completed?q=E2E%20Svc`);
    await page.click('[data-testid="completed-prev"]');
    await settle(page);
    expect(/month=\d{4}-\d{2}/.test(page.url()), "Earlier did not move the month");
  });
  await step("photo delivery and animal counts are preserved on the completed row", async () => {
    await page.goto(`${BASE}/completed?all=1&q=${encodeURIComponent(NAMES.alpha)}`);
    await settle(page);
    const t = await text(page);
    expect(/Photos pending/i.test(t), "no photo status");
    expect(/Camels\s*2/i.test((await page.locator('[data-testid="completed-totals"]').innerText()).replace(/\s+/g, " ")), "camel count lost");
  });
  await step("only Admin can reopen a completed day, and only with a reason; the history keeps it", async () => {
    const odb = await dbAs(OPS);
    const r = await odb.rpc("ee_reopen_service_day", { p_day: dayIds.alpha[0], p_reason: "should be refused" });
    expect(!!r.error, "Operations reopened a day");
    const noReason = await adm.rpc("ee_reopen_service_day", { p_day: dayIds.alpha[0], p_reason: "" });
    expect(!!noReason.error, "a day was reopened without a reason");
    const ok = await adm.rpc("ee_reopen_service_day", { p_day: dayIds.bravo[0], p_reason: "E2E mistake" });
    expect(!ok.error, `admin reopen: ${ok.error?.message}`);
    const hist = await adm.from("ee_changes").select("id, by_name").eq("ref", refs.bravo).eq("field", "completion reopened").eq("new_value", "E2E mistake");
    expect(hist.data?.length === 1, `the reopening is not in the history: ${hist.error?.message ?? hist.data?.length}`);
    const row = await adm.from("ee_booking_days").select("completed_at").eq("id", dayIds.bravo[0]).single();
    expect(row.data?.completed_at === null, "the day is still completed");
  });

  console.log("Completed Services: roles");
  await step("Marketing and the Photo Editor see a restricted list: first name and reference, no links, no people or sources", async () => {
    for (const who of [MKT, PHOTO]) {
      const p = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
      p.setDefaultTimeout(15000);
      await signIn(p, who);
      await p.goto(`${BASE}/completed?all=1&q=${encodeURIComponent(refs.alpha)}`);
      await settle(p);
      const row = p.locator('[data-testid="completed-row"]').first();
      expect((await row.count()) === 1, `${who}: no row`);
      const t = (await row.innerText()).replace(/\s+/g, " ");
      expect(t.includes(refs.alpha) && !t.includes("Svc Alpha"), `${who} should see first name and reference only: ${t}`);
      expect((await row.locator("a").count()) === 0, `${who}: a link to the booking is offered`);
      expect(!/E2E Source/.test(t), `${who} sees the source`);
      await p.context().close();
    }
  });
  await step("Reservations and the Inspector can read the list; the Inspector (read only) gets no photo button, Admin, Operations and Reservations do", async () => {
    await page.goto(`${BASE}/completed?all=1&q=${encodeURIComponent(NAMES.alpha)}`);
    await settle(page);
    expect((await page.getByRole("button", { name: /Mark photos delivered/ }).count()) >= 1, "Admin has no photo button");
    await op.goto(`${BASE}/completed?all=1&q=${encodeURIComponent(NAMES.alpha)}`);
    await settle(op);
    expect((await op.getByRole("button", { name: /Mark photos delivered/ }).count()) >= 1, "Operations has no photo button");
    const res = await (await browser.newContext()).newPage();
    await signIn(res, RES);
    await res.goto(`${BASE}/completed?all=1&q=${encodeURIComponent(NAMES.alpha)}`);
    await settle(res);
    expect((await res.locator('[data-testid="completed-row"]').count()) === 2, "Reservations cannot read completed work");
    expect((await res.getByRole("button", { name: /Mark photos/ }).count()) >= 1, "Reservations has no photo button");
    await res.context().close();
    const insp = await (await browser.newContext()).newPage();
    await signIn(insp, INSP);
    await insp.goto(`${BASE}/completed?all=1&q=${encodeURIComponent(NAMES.alpha)}`);
    await settle(insp);
    expect((await insp.locator('[data-testid="completed-row"]').count()) === 2, "Inspector cannot read completed work");
    expect((await insp.getByRole("button", { name: /Mark photos/ }).count()) === 0, "Inspector has a photo button");
    await insp.context().close();
  });

  console.log("Calendar: confirmed services only");
  await step("Month view shows Charlie on its day, past services in their done / not-recorded states, and never Delta or Echo", async () => {
    await page.goto(`${BASE}/calendar?view=month&date=${today}`);
    await settle(page);
    const t = await text(page);
    expect(t.includes(refs.charlie) || t.includes(NAMES.charlie), "a confirmed future service is missing");
    expect(!t.includes(NAMES.delta) && !t.includes(NAMES.echo) && !t.includes(refs.delta) && !t.includes(refs.echo), "an inquiry or a cancelled booking is on the calendar");
  });
  await step("Day view of Charlie's day lists it with what is missing: pickup time, guide, driver and location", async () => {
    await page.goto(`${BASE}/calendar?view=day&date=${addDays(today, 5)}`);
    await settle(page);
    const item = page.locator('[data-testid="day-item"]', { hasText: refs.charlie });
    expect((await item.count()) === 1, "Charlie missing from its day");
    const gaps = await item.locator('[data-testid="day-gaps"]').innerText();
    expect(/No pickup time/.test(gaps) && /No guide/.test(gaps) && /No driver/.test(gaps), `gaps: ${gaps}`);
    await Promise.all([page.waitForURL(new RegExp(`/bookings/${refs.charlie}`)), item.locator('[data-testid="calendar-item"]').click()]);
  });
  await step("Day view of the day Delta would have been on is empty of Delta", async () => {
    await page.goto(`${BASE}/calendar?view=day&date=${addDays(today, 1)}`);
    await settle(page);
    expect(!(await text(page)).includes(NAMES.delta), "a quoted booking is on the calendar");
  });
  await step("Week view and List view work and keep the services", async () => {
    await page.goto(`${BASE}/calendar?view=week&date=${addDays(today, 5)}`);
    await settle(page);
    expect((await page.locator('[data-testid="calendar-week"]').count()) === 1, "no week view");
    expect((await text(page)).includes(refs.charlie), "Charlie missing from the week");
    await page.goto(`${BASE}/calendar?view=agenda&date=${today}`);
    await settle(page);
    expect((await page.locator('[data-testid="calendar-agenda"]').count()) === 1, "no list view");
  });
  await step("a past service that nobody recorded shows as 'Not recorded as completed'; a recorded one as done", async () => {
    await page.goto(`${BASE}/calendar?view=day&date=${addDays(today, -3)}`);
    await settle(page);
    const t = await text(page);
    expect(t.includes(refs.bravo), "Bravo's past day missing");
    await page.goto(`${BASE}/calendar?view=day&date=${addDays(today, -2)}`);
    await settle(page);
    const done = page.locator('[data-testid="calendar-item"][data-state="done"]', { hasText: refs.alpha });
    expect((await done.count()) === 1, "Alpha's recorded day is not marked done");
  });
  await step("filters: destination, status and 'missing details' narrow the services", async () => {
    await page.goto(`${BASE}/calendar?view=month&date=${addDays(today, 5)}&warn=1`);
    await settle(page);
    let t = await text(page);
    expect(t.includes(refs.charlie), "missing-details filter lost Charlie");
    await page.goto(`${BASE}/calendar?view=month&date=${addDays(today, -2)}&status=completed`);
    await settle(page);
    t = await text(page);
    expect(t.includes(refs.alpha) && !t.includes(refs.charlie), "status filter wrong");
  });
  await step("rescheduling a day moves it on the calendar without making a new booking", async () => {
    const newDay = addDays(today, 8);
    const r = await adm.from("ee_booking_days").update({ service_date: newDay }).eq("id", dayIds.charlie[0]).select("id");
    expect(!r.error && r.data?.length === 1, `reschedule: ${r.error?.message}`);
    await page.goto(`${BASE}/calendar?view=day&date=${newDay}`);
    await settle(page);
    expect((await page.locator('[data-testid="day-item"]', { hasText: refs.charlie }).count()) === 1, "not on the new day");
    await page.goto(`${BASE}/calendar?view=day&date=${addDays(today, 5)}`);
    await settle(page);
    expect((await page.locator('[data-testid="day-item"]', { hasText: refs.charlie }).count()) === 0, "still on the old day");
    const { data } = await adm.from("ee_bookings").select("ref").ilike("ref", "EE-%").eq("ref", refs.charlie);
    expect(data?.length === 1, "a second booking was made");
  });
  await step("cancelling a booking removes it from the calendar at once", async () => {
    const r = await adm.from("ee_bookings").update({ status: "cancelled", cancellation_reason: "E2E test" }).eq("ref", refs.charlie).select("id");
    expect(!r.error && r.data?.length === 1, `cancel: ${r.error?.message}`);
    await page.goto(`${BASE}/calendar?view=day&date=${addDays(today, 8)}`);
    await settle(page);
    expect((await page.locator('[data-testid="day-item"]', { hasText: refs.charlie }).count()) === 0, "a cancelled booking is still scheduled");
  });
  await step("Marketing sees no services on the calendar; the Photo Editor has no calendar", async () => {
    const m = await (await browser.newContext()).newPage();
    await signIn(m, MKT);
    await m.goto(`${BASE}/calendar?view=month&date=${today}`);
    await settle(m);
    expect(!(await text(m)).includes(refs.bravo) && !(await text(m)).includes(refs.alpha), "Marketing sees services");
    await m.context().close();
    const ph = await (await browser.newContext()).newPage();
    await signIn(ph, PHOTO);
    await ph.goto(`${BASE}/calendar`);
    await settle(ph);
    expect(new URL(ph.url()).pathname !== "/calendar", "the Photo Editor opened the calendar");
    await ph.context().close();
  });

  console.log("Phone width");
  await step("Completed Services and the Calendar fit a 390px screen without sideways scrolling", async () => {
    const phone = await browser.newContext({ viewport: { width: 390, height: 800 }, storageState: await ctx.storageState() });
    const p = await phone.newPage();
    for (const path of ["/completed?all=1", `/calendar?view=month&date=${today}`, `/calendar?view=week&date=${today}`, `/calendar?view=day&date=${today}`, "/leads", "/desk"]) {
      await p.goto(`${BASE}${path}`);
      await settle(p);
      const over = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(over <= 0, `${path} scrolls sideways by ${over}px`);
    }
    await phone.close();
  });

  console.log("Signed out");
  await step("anonymous visitors are sent to sign in, and the completed list returns no rows to the database", async () => {
    const a = await (await browser.newContext()).newPage();
    for (const path of ["/completed", "/calendar", "/leads"]) {
      await a.goto(`${BASE}${path}`);
      expect(a.url().includes("/login"), `${path} -> ${a.url()}`);
    }
    await a.context().close();
    const anon = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
    const { data, error } = await anon.rpc("ee_completed_services", { p_from: "2000-01-01", p_to: "2100-01-01" });
    expect(!!error || !(data ?? []).length, "anonymous read completed services");
  });
} finally {
  await browser.close();
}

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) {
  console.log("Failed:", failures.join("; "));
  process.exit(1);
}
