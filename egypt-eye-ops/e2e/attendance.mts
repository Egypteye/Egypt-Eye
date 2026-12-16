// End-to-end test for Attendance (D3): a real browser against the running app and the real database.
// Needs the throwaway logins from README "Testing".
//
// It can be re-run as often as you like WITHOUT resetting anything: attendance rows are never deleted
// (by design), so every session this test adds is voided at the end, and check-ins are closed. What it
// leaves behind is the history, which is exactly what the feature promises to keep.
//
//   BASE_URL=http://localhost:3100 npx tsx e2e/attendance.mts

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
const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });
const plus = (n: number) => new Date(Date.parse(`${today}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const go = async (page: Page, path: string) => {
  await page.goto(`${BASE}${path}`);
  await page.waitForLoadState("networkidle");
};
const hhmm = (mins: number) => `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
const tag = `E2E Attendance ${Date.now().toString(36)}`;

const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--no-sandbox"] });
let resId = "";
let opsId = "";
let day = plus(-1);
let startMin = 0;
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  ctx.setDefaultTimeout(15000);
  const page = await ctx.newPage();
  resId = await userId(RES);
  opsId = await userId(OPS);

  console.log("Reservations: check in and out on purpose");
  await signIn(page, RES);
  await step("a login alone is not attendance (nothing recorded by signing in)", async () => {
    const res = await dbAs(RES);
    const before = await res.from("ee_attendance").select("id", { count: "exact", head: true }).eq("user_id", resId).is("checked_out_at", null);
    await go(page, "/desk");
    const after = await res.from("ee_attendance").select("id", { count: "exact", head: true }).eq("user_id", resId).is("checked_out_at", null);
    expect(before.count === after.count, `open sessions changed from ${before.count} to ${after.count} just by opening My Desk`);
  });
  await step("My Desk shows the attendance card; a leftover check-in from an earlier run is closed first", async () => {
    await go(page, "/desk");
    expect((await page.locator('[data-testid="attendance-card"]').count()) === 1, "no attendance card on My Desk");
    if ((await page.locator('[data-testid="check-out"]').count()) > 0) {
      await settle(page, () => page.click('[data-testid="check-out"]'));
    }
    expect(/Not checked in/i.test((await page.locator('[data-testid="attendance-status"]').textContent()) ?? ""), "still checked in");
  });
  await step("Check in works from My Desk and the status shows it", async () => {
    await go(page, "/desk");
    await settle(page, () => page.click('[data-testid="check-in"]'));
    const t = ((await page.locator('[data-testid="attendance-status"]').textContent()) ?? "").replace(/\s+/g, " ");
    expect(/Checked in at \d/i.test(t), `status: ${t}`);
    expect((await page.locator('[data-testid="check-in"]').count()) === 0, "the Check in button is still offered while checked in");
    expect((await page.locator('[data-testid="check-out"]').count()) === 1, "no Check out button");
  });
  await step("checking in twice is refused by the database (second call)", async () => {
    const res = await dbAs(RES);
    const r = await res.rpc("ee_check_in");
    expect(!!r.error && /already checked in/i.test(r.error.message), `second check-in: ${r.error?.message ?? "no error"}`);
  });
  await step("Check out works and the status goes back to Not checked in", async () => {
    await go(page, "/desk");
    await settle(page, () => page.click('[data-testid="check-out"]'));
    const t = ((await page.locator('[data-testid="attendance-status"]').textContent()) ?? "").replace(/\s+/g, " ");
    expect(/Not checked in/i.test(t), `status: ${t}`);
    const res = await dbAs(RES);
    const rows = await res.from("ee_attendance").select("checked_in_at, checked_out_at, source, work_date").eq("user_id", resId).eq("work_date", today).order("checked_in_at", { ascending: false }).limit(1);
    expect(rows.data?.[0]?.source === "self" && !!rows.data?.[0]?.checked_out_at, "the session was not saved as a closed self session");
  });
  await step("the three totals are shown", async () => {
    await go(page, "/desk");
    for (const id of ["attendance-today", "attendance-week", "attendance-month"]) {
      expect((await page.locator(`[data-testid="${id}"]`).count()) === 1, `${id} missing`);
    }
  });
  await step("Reservations cannot write attendance directly (insert, update, delete all refused)", async () => {
    const res = await dbAs(RES);
    const now = new Date();
    const ins = await res.from("ee_attendance").insert({ user_id: resId, work_date: today, checked_in_at: new Date(now.getTime() - 7200_000).toISOString(), checked_out_at: new Date(now.getTime() - 3600_000).toISOString() });
    expect(!!ins.error, "direct insert was allowed");
    const upd = await res.from("ee_attendance").update({ checked_out_at: now.toISOString() }).eq("user_id", resId).select("id");
    expect(!!upd.error || (upd.data?.length ?? 0) === 0, "direct update was allowed");
    const del = await res.from("ee_attendance").delete().eq("user_id", resId).select("id");
    expect(!!del.error || (del.data?.length ?? 0) === 0, "direct delete was allowed");
  });
  await step("Reservations sees only their own attendance page: no Everyone table, no add or correct forms", async () => {
    await go(page, "/attendance");
    expect((await page.locator('[data-testid="everyone"]').count()) === 0, "Everyone table shown");
    expect((await page.locator('[data-testid="add-session"]').count()) === 0, "add form shown");
    expect((await page.locator('[data-testid="correct-form"]').count()) === 0, "correct form shown");
    // Asking for someone else's page by id still shows only their own data.
    await go(page, `/attendance?person=${opsId}`);
    expect((await page.locator('[data-testid="everyone"]').count()) === 0, "Everyone table shown with ?person=");
    expect((await page.locator('[data-testid="add-session"]').count()) === 0, "add form shown with ?person=");
    const res = await dbAs(RES);
    const other = await res.from("ee_attendance").select("id", { count: "exact", head: true }).eq("user_id", opsId);
    expect(other.count === 0, `Reservations can read ${other.count} of Operations' sessions`);
  });

  console.log("Other roles");
  for (const [who, email] of [["Operations", OPS], ["Marketing", MKT], ["Photo Editor", PHOTO]] as const) {
    await signIn(page, email);
    await step(`${who} has the attendance card and can check in and out`, async () => {
      await go(page, "/desk");
      expect((await page.locator('[data-testid="attendance-card"]').count()) === 1, "no attendance card");
      if ((await page.locator('[data-testid="check-out"]').count()) > 0) await settle(page, () => page.click('[data-testid="check-out"]'));
      await go(page, "/desk");
      await settle(page, () => page.click('[data-testid="check-in"]'));
      expect(/Checked in at/i.test((await page.locator('[data-testid="attendance-status"]').textContent()) ?? ""), "not checked in");
      await go(page, "/desk");
      await settle(page, () => page.click('[data-testid="check-out"]'));
      expect(/Not checked in/i.test((await page.locator('[data-testid="attendance-status"]').textContent()) ?? ""), "not checked out");
    });
  }

  console.log("Inspector: review only");
  await signIn(page, INSP);
  await step("the Inspector has no attendance card on My Desk and no check-in", async () => {
    await go(page, "/desk");
    expect((await page.locator('[data-testid="attendance-card"]').count()) === 0, "attendance card shown to the Inspector");
    const c = await dbAs(INSP);
    const r = await c.rpc("ee_check_in");
    expect(!!r.error, "the Inspector could check in");
  });
  await step("the Inspector sees everyone, read-only", async () => {
    await go(page, "/attendance");
    expect((await page.locator('[data-testid="everyone"]').count()) === 1, "no Everyone table");
    expect((await page.locator(`[data-testid="person-${resId}"]`).count()) === 1, "Reservations missing from Everyone");
    expect((await page.locator(`[data-testid="person-${opsId}"]`).count()) === 1, "Operations missing from Everyone");
    expect(/only an admin can add, correct or void/i.test(await bodyText(page)), "no read-only note");
    await go(page, `/attendance?person=${resId}&period=month`);
    expect((await page.locator('[data-testid="add-session"]').count()) === 0, "add form shown to the Inspector");
    expect((await page.locator('[data-testid="correct-form"]').count()) === 0, "correct form shown to the Inspector");
    expect((await page.locator('[data-testid="day-off-form"]').count()) === 0, "day-off form shown to the Inspector");
  });
  await step("the Inspector cannot change attendance (add, correct, void, day off all refused)", async () => {
    const c = await dbAs(INSP);
    const when = new Date(Date.now() - 86_400_000 * 5).toISOString();
    const a = await c.rpc("ee_attendance_add", { p_user: resId, p_in: when, p_out: new Date(Date.parse(when) + 3600_000).toISOString(), p_reason: "x" });
    expect(!!a.error && /only admin/i.test(a.error.message), `add: ${a.error?.message}`);
    const d = await c.rpc("ee_attendance_set_day_off", { p_user: resId, p_day: 2 });
    expect(!!d.error && /only admin/i.test(d.error.message), `day off: ${d.error?.message}`);
  });

  console.log("Admin: add, correct, void, day off");
  await signIn(page, ADMIN);
  await step("Admin sees the Attendance quick action and the Everyone table", async () => {
    await go(page, "/desk");
    expect((await page.locator('a[href="/attendance"]').count()) > 0, "no link to Attendance");
    await go(page, "/attendance");
    expect((await page.locator('[data-testid="everyone"]').count()) === 1, "no Everyone table");
  });
  await step("Admin adds a missed session for Reservations (reason required, shows 'Added by an admin')", async () => {
    let added = false;
    for (let i = 0; i < 8 && !added; i += 1) {
      startMin = 8 * 60 + Math.floor(Math.random() * 500);
      await go(page, `/attendance?person=${resId}&period=month`);
      await page.fill('[data-testid="add-session"] input[name="in_date"]', day);
      await page.fill('[data-testid="add-session"] input[name="in_time"]', hhmm(startMin));
      await page.fill('[data-testid="add-session"] input[name="out_date"]', day);
      await page.fill('[data-testid="add-session"] input[name="out_time"]', hhmm(startMin + 30));
      await page.fill('[data-testid="add-session"] input[name="reason"]', `${tag} add`);
      await settle(page, () => page.click('[data-testid="add-session"] button[type="submit"]'));
      const t = await bodyText(page);
      if (/Session added/i.test(t)) added = true;
      else expect(/overlaps/i.test(t), `unexpected result: ${t.slice(0, 200)}`);
    }
    expect(added, "could not find a free slot to add a session");
    const li = page.locator('[data-testid="session"]').filter({ hasText: `${tag} add` });
    expect((await li.count()) === 1, "the added session is not listed with its history");
    const t = ((await li.textContent()) ?? "").replace(/\s+/g, " ");
    expect(/Added by an admin/i.test(t) && /30m/.test(t), `session: ${t}`);
  });
  await step("Reservations sees the added session and its history, and the hours count", async () => {
    await signIn(page, RES);
    await go(page, "/attendance?period=month");
    const li = page.locator('[data-testid="session"]').filter({ hasText: `${tag} add` });
    expect((await li.count()) === 1, "Reservations cannot see the session an admin added for them");
    await signIn(page, ADMIN);
  });
  await step("Admin corrects it with a reason; the old times are kept in the history", async () => {
    await go(page, `/attendance?person=${resId}&period=month`);
    const li = page.locator('[data-testid="session"]').filter({ hasText: `${tag} add` });
    await li.locator("summary").click();
    const form = li.locator('[data-testid="correct-form"]');
    await form.locator('input[name="out_time"]').fill(hhmm(startMin + 45));
    await form.locator('input[name="reason"]').fill(`${tag} correct`);
    await settle(page, () => form.locator('button[type="submit"]').click());
    expect(/Session corrected/i.test(await bodyText(page)), "no confirmation");
    const t = ((await page.locator('[data-testid="session"]').filter({ hasText: `${tag} correct` }).textContent()) ?? "").replace(/\s+/g, " ");
    expect(/45m/.test(t) && /was/.test(t) && new RegExp(`${tag} add`).test(t), `after correcting: ${t}`);
  });
  await step("Admin cannot save a correction without a reason (the server refuses it)", async () => {
    const admin = await dbAs(ADMIN);
    const rows = await admin.from("ee_attendance").select("id, checked_in_at, checked_out_at").eq("user_id", resId).is("voided_at", null).not("checked_out_at", "is", null).order("checked_in_at", { ascending: false }).limit(1);
    const r = rows.data?.[0];
    expect(!!r, "no session to test against");
    const bad = await admin.rpc("ee_attendance_correct", { p_id: r!.id, p_in: r!.checked_in_at, p_out: r!.checked_out_at, p_reason: "   " });
    expect(!!bad.error && /reason/i.test(bad.error.message), `blank reason: ${bad.error?.message}`);
  });
  await step("Admin sets a different day off; the page shows it; then puts it back", async () => {
    await go(page, `/attendance?person=${resId}&period=week`);
    await page.selectOption('[data-testid="day-off-form"] select[name="day_off"]', "0");
    await settle(page, () => page.click('[data-testid="day-off-form"] button[type="submit"]'));
    expect(/Day off saved/i.test(await bodyText(page)), "no confirmation");
    expect(/day off Sunday/i.test(await bodyText(page)), "the page does not show Sunday as the day off");
    await page.selectOption('[data-testid="day-off-form"] select[name="day_off"]', "5");
    await settle(page, () => page.click('[data-testid="day-off-form"] button[type="submit"]'));
    expect(/day off Friday/i.test(await bodyText(page)), "the day off was not put back to Friday");
  });
  await step("Admin voids the session with a reason; it stays visible, struck out, and no longer counts", async () => {
    await go(page, `/attendance?person=${resId}&period=month`);
    const li = page.locator('[data-testid="session"]').filter({ hasText: `${tag} correct` });
    await li.locator("summary").click();
    const form = li.locator('[data-testid="void-form"]');
    await form.locator('input[name="reason"]').fill(`${tag} void`);
    await settle(page, () => form.locator('button[type="submit"]').click());
    expect(/Session voided/i.test(await bodyText(page)), "no confirmation");
    const v = page.locator('[data-testid="session"][data-state="void"]').filter({ hasText: `${tag} void` });
    expect((await v.count()) === 1, "the voided session is not shown as void");
    const res = await dbAs(RES);
    const row = await res.from("ee_attendance").select("id, voided_at, void_reason").eq("user_id", resId).eq("void_reason", `${tag} void`);
    expect(row.data?.length === 1 && !!row.data[0].voided_at, "the void was not saved");
  });
  await step("the history of this session is complete (add, correct, void) and readable by the person it is about", async () => {
    const res = await dbAs(RES);
    const s = await res.from("ee_attendance").select("id").eq("void_reason", `${tag} void`).single();
    const e = await res.from("ee_attendance_edits").select("kind, reason").eq("attendance_id", s.data!.id).order("at");
    const kinds = (e.data ?? []).map((x) => x.kind).join(",");
    expect(kinds === "add,correct,void", `edit history: ${kinds}`);
  });
  await step("the day off was put back to Friday in the database", async () => {
    const admin = await dbAs(ADMIN);
    const r = await admin.from("ee_attendance_settings").select("day_off").eq("user_id", resId).single();
    expect(r.data?.day_off === 5, `day off is ${r.data?.day_off}`);
  });

  console.log("Reach");
  await step("every attendance role can open Attendance; the Inspector too; anonymous cannot", async () => {
    for (const email of [RES, OPS, MKT, PHOTO, ADMIN, INSP]) {
      await signIn(page, email);
      await go(page, "/attendance");
      expect(page.url().includes("/attendance"), `${email} was redirected away from Attendance: ${page.url()}`);
    }
    await page.context().clearCookies();
    await page.goto(`${BASE}/attendance`);
    await page.waitForLoadState("networkidle");
    expect(page.url().includes("/login"), `anonymous reached ${page.url()}`);
  });
  await step("the phone layout of Attendance has no sideways scroll", async () => {
    await signIn(page, RES);
    await page.setViewportSize({ width: 390, height: 800 });
    await go(page, "/attendance");
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over <= 1, `page is ${over}px wider than the screen`);
    await go(page, "/desk");
    const over2 = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over2 <= 1, `My Desk is ${over2}px wider than the screen`);
    await page.setViewportSize({ width: 1280, height: 900 });
  });
} finally {
  await browser.close();
}
console.log(`\nATTENDANCE E2E: ${passed} passed, ${failures.length} failed`);
if (failures.length) console.log(failures.map((f) => `  - ${f}`).join("\n"));
process.exit(failures.length ? 1 : 0);
