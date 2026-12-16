// End-to-end test for Phase 4 (department tasks, calendar and birthdays): a real browser against the running
// app and the real database. Needs the throwaway logins from README "Testing"
// (e2e-res@, e2e-ops@, e2e-insp@, e2e-mkt@, e2e-photo@ example.invalid). Everything it creates is named "E2E Cal ...".
//
//   BASE_URL=http://localhost:3100 npx tsx e2e/phase4.mts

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
/** Wait (up to 8s) for a region to contain some text: the screen updates just after the server replies. */
async function waitForIn(page: Page, testId: string, needle: string) {
  await page
    .waitForFunction(
      ([id, n]) => (document.querySelector(`[data-testid="${id}"]`)?.textContent ?? "").replace(/\s+/g, " ").includes(n),
      [testId, needle],
      { timeout: 8000 },
    )
    .catch(() => {});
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
const bday = addDays(today, 2);
const followDate = addDays(today, 3);
const eventDate = addDays(today, 4);
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  ctx.setDefaultTimeout(15000);
  const page = await ctx.newPage();

  console.log("Set-up: a confirmed booking, a follow-up date, a birthday and a company event");
  await step("a confirmed booking with service days, an open lead with a date, a birthday and an event exist", async () => {
    const res = await dbAs(RES);
    const { data, error } = await res.rpc("ee_intake", {
      p: { name: "E2E Cal Maya", email: "e2e-cal-maya@example.invalid", platform: "WhatsApp", pax: 2, booking: { service_type: "Photoshoot", total_cents: 60000, deposit_cents: 20000, start: addDays(today, 1), end: addDays(today, 1) } },
    });
    expect(!error, `intake failed: ${error?.message}`);
    ref = (data as { booking_ref: string }).booking_ref;
    const c = await res.from("ee_bookings").update({ status: "confirmed" }).eq("ref", ref).select("client_id");
    expect(!c.error && c.data?.length === 1, `confirm failed: ${c.error?.message}`);
    clientId = c.data![0].client_id as string;
    const open = await res.rpc("ee_intake", { p: { name: "E2E Cal Open", email: "e2e-cal-open@example.invalid", platform: "Instagram", pax: 1, followup: { next_followup_on: followDate, next_action: "Send quote" } } });
    expect(!open.error, `open lead failed: ${open.error?.message}`);
    const openLead = (open.data as { lead_id: string }).lead_id;
    const f = await res.from("ee_leads").update({ next_followup_on: followDate }).eq("id", openLead).select("id");
    expect(!f.error && f.data?.length === 1, `follow-up date failed: ${f.error?.message}`);
    const admin = await dbAs(ADMIN);
    const b = await admin.from("ee_clients").update({ birth_date: `1990-${bday.slice(5)}` }).eq("id", clientId).select("id");
    expect(!b.error && b.data?.length === 1, `birth date failed: ${b.error?.message}`);
    const ev = await admin.from("ee_events").insert({ title: "E2E Cal Team Day", starts_on: eventDate });
    expect(!ev.error, `event failed: ${ev.error?.message}`);
  });

  console.log("Reservations: tasks");
  await step("a time without a date is refused with a clear message", async () => {
    await signIn(page, RES);
    await page.goto(`${BASE}/tasks`);
    await page.fill('[data-testid="task-form"] input[name="title"]', "E2E Cal bad time");
    await page.fill('[data-testid="task-form"] input[name="due_time"]', "10:30");
    await clickAndSettle(page, '[data-testid="task-form"] button[type="submit"]');
    expect((await bodyText(page)).includes("A time needs a date"), "message missing");
  });
  await step("adds a task for today with a time; it shows under Today", async () => {
    await page.goto(`${BASE}/tasks`);
    await page.fill('[data-testid="task-form"] input[name="title"]', "E2E Cal call Maya");
    await page.fill('[data-testid="task-form"] input[name="due_on"]', today);
    await page.fill('[data-testid="task-form"] input[name="due_time"]', "10:30");
    await clickAndSettle(page, '[data-testid="task-form"] button[type="submit"]');
    await waitForIn(page, "tasks-today", "E2E Cal call Maya");
    const t = await regionText(page, "tasks-today");
    expect(t.includes("E2E Cal call Maya") && t.includes("10:30"), `today list: ${t.slice(0, 200)}`);
  });
  await step("the task shows on Today as due today, and no longer on Home (Home is the personal page)", async () => {
    await page.goto(`${BASE}/ops`);
    const t = await regionText(page, "tasks-due");
    expect(t.includes("E2E Cal call Maya"), `Today card: ${t.slice(0, 200)}`);
    await page.goto(`${BASE}/home`);
    expect((await page.locator('[data-testid="tasks-due"]').count()) === 0, "Home still shows the tasks-due card");
  });
  await step("an overdue task is listed as overdue", async () => {
    await page.goto(`${BASE}/tasks`);
    await page.fill('[data-testid="task-form"] input[name="title"]', "E2E Cal overdue thing");
    await page.fill('[data-testid="task-form"] input[name="due_on"]', addDays(today, -3));
    await clickAndSettle(page, '[data-testid="task-form"] button[type="submit"]');
    await waitForIn(page, "tasks-overdue", "E2E Cal overdue thing");
    const t = await regionText(page, "tasks-overdue");
    expect(t.includes("E2E Cal overdue thing") && t.includes("3 days overdue"), `overdue list: ${t.slice(0, 200)}`);
  });
  await step("the person list only offers Reservations staff", async () => {
    const db = await dbAs(RES);
    const { data } = await db.rpc("ee_task_assignees", { p_department: "reservations" });
    const ids = ((data ?? []) as { user_id: string }[]).length;
    await page.goto(`${BASE}/tasks`);
    const options = await page.locator('[data-testid="task-form"] select[name="assigned_to"] option').count();
    expect(ids >= 1 && options === ids + 1, `database gave ${ids}, form offers ${options - 1}`);
    const other = await db.rpc("ee_task_assignees", { p_department: "operations" });
    expect((other.data ?? []).length === 0, "Reservations could list Operations staff");
  });
  await step("completing a task moves it to finished, and the database stamps who and when", async () => {
    await page.goto(`${BASE}/tasks`);
    const row = page.locator('[data-testid="task-row"]', { hasText: "E2E Cal call Maya" });
    await Promise.all([page.waitForResponse((r) => r.request().method() === "POST"), row.locator("button", { hasText: "Done" }).click()]);
    await page.waitForLoadState("networkidle");
    await waitForIn(page, "tasks-recently-finished", "E2E Cal call Maya");
    expect((await regionText(page, "tasks-recently-finished")).includes("E2E Cal call Maya"), "not in finished");
    const db = await dbAs(RES);
    const { data } = await db.from("ee_tasks").select("status, completed_by, completed_at").eq("title", "E2E Cal call Maya").single();
    expect(data?.status === "done" && data.completed_by && data.completed_at, `stamp: ${JSON.stringify(data)}`);
  });
  await step("a finished task can be reopened, and a task can be cancelled but never erased", async () => {
    await page.goto(`${BASE}/tasks`);
    const row = page.locator('[data-testid="task-row"]', { hasText: "E2E Cal call Maya" });
    await Promise.all([page.waitForResponse((r) => r.request().method() === "POST"), row.locator("button", { hasText: "Reopen" }).click()]);
    await page.waitForLoadState("networkidle");
    await waitForIn(page, "tasks-today", "E2E Cal call Maya");
    expect((await regionText(page, "tasks-today")).includes("E2E Cal call Maya"), "not reopened");
    const od = page.locator('[data-testid="task-row"]', { hasText: "E2E Cal overdue thing" });
    await Promise.all([page.waitForResponse((r) => r.request().method() === "POST"), od.locator("button", { hasText: "Cancel" }).click()]);
    await page.waitForLoadState("networkidle");
    const db = await dbAs(RES);
    const row2 = await db.from("ee_tasks").select("status").eq("title", "E2E Cal overdue thing").single();
    expect(row2.data?.status === "cancelled", "cancelled task not kept on file");
    const del = await db.from("ee_tasks").delete().eq("title", "E2E Cal overdue thing").select("id");
    const still = await db.from("ee_tasks").select("id").eq("title", "E2E Cal overdue thing");
    expect(Boolean(del.error) || (del.data ?? []).length === 0, "delete was allowed");
    expect((still.data ?? []).length === 1, "the task was erased");
  });

  console.log("Calendar: Reservations sees follow-ups, services, tasks, events and birthdays");
  await step("the list view shows each kind of item on its own date", async () => {
    await page.goto(`${BASE}/calendar?view=agenda`);
    for (const kind of ["service", "followup", "task", "event", "birthday"]) {
      const n = await page.locator(`[data-testid="calendar-item"][data-kind="${kind}"]`).count();
      expect(n >= 1, `no ${kind} item in the list`);
    }
    const bd = await page.locator(`[data-date="${bday}"] [data-kind="birthday"]`).first().textContent();
    expect(bd?.includes("E2E Cal Maya") && bd.includes("Turns"), `birthday item: ${bd}`);
    const fu = await page.locator(`[data-date="${followDate}"] [data-kind="followup"]`).first().textContent();
    expect(fu?.includes("E2E Cal Open"), `follow-up item: ${fu}`);
    const sv = await page.locator(`[data-date="${addDays(today, 1)}"] [data-kind="service"]`).first().textContent();
    expect(sv?.includes(ref), `service item: ${sv}`);
    const ev = await page.locator(`[data-date="${eventDate}"] [data-kind="event"]`).first().textContent();
    expect(ev?.includes("E2E Cal Team Day"), `event item: ${ev}`);
  });
  await step("an item links to the record it comes from", async () => {
    const href = await page.locator(`[data-date="${addDays(today, 1)}"] [data-kind="service"]`).first().getAttribute("href");
    expect(href === `/bookings/${ref}`, `service link: ${href}`);
    const f = await page.locator(`[data-date="${followDate}"] [data-kind="followup"]`).first().getAttribute("href");
    expect(f?.startsWith("/followups/"), `follow-up link: ${f}`);
    const b = await page.locator(`[data-date="${bday}"] [data-kind="birthday"]`).first().getAttribute("href");
    expect(b === null, `a non-admin must not be linked into Customers from a birthday: ${b}`);
  });
  await step("the month and week views open, name the period, and previous/next move it", async () => {
    await page.goto(`${BASE}/calendar?view=month&date=2026-12-14`);
    expect((await regionText(page, "calendar-title")).trim() === "December 2026", "month title");
    expect((await page.locator('[data-testid="calendar-month"] [data-date]').count()) >= 28, "month cells");
    await page.click('a[aria-label="Next"]');
    await page.waitForLoadState("networkidle");
    expect((await regionText(page, "calendar-title")).trim() === "January 2027", "next month title");
    await page.goto(`${BASE}/calendar?view=week&date=2026-12-16`);
    expect((await page.locator('[data-testid="calendar-week"] [data-date]').count()) === 7, "week has 7 days");
    expect((await regionText(page, "calendar-title")).includes("14 Dec"), "week title");
  });
  await step("a bad date or view in the address falls back to today and the month, without an error page", async () => {
    await page.goto(`${BASE}/calendar?view=bogus&date=not-a-date`);
    expect((await page.locator('[data-testid="calendar-month"]').count()) === 1, "did not fall back to the month");
  });

  console.log("Operations: its own tasks, services, no follow-ups, no birthdays");
  await step("operations does not see the Reservations tasks, on the page or in the database", async () => {
    await signOut(page);
    await signIn(page, OPS);
    await page.goto(`${BASE}/tasks`);
    expect(!(await bodyText(page)).includes("E2E Cal call Maya"), "Reservations task visible on the page");
    const db = await dbAs(OPS);
    const { data } = await db.from("ee_tasks").select("id").eq("title", "E2E Cal call Maya");
    expect((data ?? []).length === 0, "Operations read a Reservations task");
    const ins = await db.from("ee_tasks").insert({ department: "reservations", title: "E2E Cal sneaky" });
    expect(Boolean(ins.error), "Operations created a Reservations task");
  });
  await step("operations adds its own task and sees it", async () => {
    await page.goto(`${BASE}/tasks`);
    await page.fill('[data-testid="task-form"] input[name="title"]', "E2E Cal book the van");
    await page.fill('[data-testid="task-form"] input[name="due_on"]', today);
    await clickAndSettle(page, '[data-testid="task-form"] button[type="submit"]');
    await waitForIn(page, "tasks-today", "E2E Cal book the van");
    expect((await regionText(page, "tasks-today")).includes("E2E Cal book the van"), "own task missing");
    await page.goto(`${BASE}/ops`);
    expect((await regionText(page, "tasks-due")).includes("E2E Cal book the van"), "no card on Today");
  });
  await step("operations' calendar has services, its task and events, but no follow-ups or birthdays", async () => {
    await page.goto(`${BASE}/calendar?view=agenda`);
    const kinds = new Set(await page.locator('[data-testid="calendar-item"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-kind"))));
    expect(kinds.has("service") && kinds.has("task") && kinds.has("event"), `kinds: ${[...kinds].join()}`);
    expect(!kinds.has("followup") && !kinds.has("birthday"), `Operations sees ${[...kinds].join()}`);
    expect(!(await bodyText(page)).includes("E2E Cal call Maya"), "Reservations task on the calendar");
  });

  console.log("Marketing: its own tasks and birthdays, no bookings or follow-ups");
  await step("marketing sees only marketing tasks and cannot touch another department's", async () => {
    await signOut(page);
    await signIn(page, MKT);
    await page.goto(`${BASE}/tasks`);
    await page.fill('[data-testid="task-form"] input[name="title"]', "E2E Cal draft the reel");
    await page.fill('[data-testid="task-form"] input[name="due_on"]', addDays(today, 5));
    await clickAndSettle(page, '[data-testid="task-form"] button[type="submit"]');
    await waitForIn(page, "task-lists", "E2E Cal draft the reel");
    const t = await bodyText(page);
    expect(t.includes("E2E Cal draft the reel") && !t.includes("E2E Cal book the van") && !t.includes("E2E Cal call Maya"), "wrong tasks visible");
    const db = await dbAs(MKT);
    const up = await db.from("ee_tasks").update({ status: "done" }).eq("title", "E2E Cal book the van").select("id");
    expect((up.data ?? []).length === 0, "Marketing changed an Operations task");
  });
  await step("marketing's calendar shows birthdays and its own tasks, but no services or follow-ups", async () => {
    await page.goto(`${BASE}/calendar?view=agenda`);
    const kinds = new Set(await page.locator('[data-testid="calendar-item"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-kind"))));
    expect(kinds.has("birthday") && kinds.has("task"), `kinds: ${[...kinds].join()}`);
    expect(!kinds.has("service") && !kinds.has("followup"), `Marketing sees ${[...kinds].join()}`);
  });

  console.log("Admin: every department");
  await step("admin sees all three departments' tasks and can filter, and adds one for a marketing person", async () => {
    await signOut(page);
    await signIn(page, ADMIN);
    await page.goto(`${BASE}/tasks`);
    let t = await bodyText(page);
    expect(t.includes("E2E Cal call Maya") && t.includes("E2E Cal book the van") && t.includes("E2E Cal draft the reel"), "admin does not see every task");
    await page.goto(`${BASE}/tasks?dept=marketing`);
    t = await bodyText(page);
    expect(t.includes("E2E Cal draft the reel") && !t.includes("E2E Cal book the van"), "department filter");
    const db = await dbAs(ADMIN);
    // The Marketing test account itself (an admin may hold a task in any department, a marketing person only in theirs).
    const mkDb = await dbAs(MKT);
    const mkId = (await mkDb.auth.getUser()).data.user?.id;
    expect(mkId, "no marketing test user");
    const listed = await db.rpc("ee_task_assignees", { p_department: "marketing" });
    expect(((listed.data ?? []) as { user_id: string }[]).some((a) => a.user_id === mkId), "the marketing person is not offered for a marketing task");
    const first = { user_id: mkId as string };
    const ok = await db.from("ee_tasks").insert({ department: "marketing", title: "E2E Cal assigned", assigned_to: first.user_id });
    expect(!ok.error, `assign failed: ${ok.error?.message}`);
    const bad = await db.from("ee_tasks").insert({ department: "operations", title: "E2E Cal wrong person", assigned_to: first.user_id });
    expect(Boolean(bad.error), "a marketing person was given an Operations task");
  });

  console.log("Inspector and Photo Editor");
  await step("the inspector reads tasks and the calendar but is offered nothing to change", async () => {
    await signOut(page);
    await signIn(page, INSP);
    await page.goto(`${BASE}/tasks`);
    const t = await bodyText(page);
    expect(t.includes("E2E Cal call Maya") && t.includes("E2E Cal book the van"), "inspector cannot read tasks");
    expect((await page.locator('[data-testid="task-form"]').count()) === 0, "inspector is offered the form");
    expect((await page.locator('[data-testid="task-row"] button').count()) === 0, "inspector is offered buttons");
    const db = await dbAs(INSP);
    const ins = await db.from("ee_tasks").insert({ department: "reservations", title: "E2E Cal insp" });
    const up = await db.from("ee_tasks").update({ status: "done" }).eq("title", "E2E Cal book the van").select("id");
    expect(Boolean(ins.error) && (up.data ?? []).length === 0, "inspector changed tasks");
    await page.goto(`${BASE}/calendar?view=agenda`);
    expect((await page.locator('[data-testid="calendar-item"]').count()) >= 5, "inspector's calendar is empty");
  });
  await step("the photo editor is sent away from tasks and the calendar, and the database gives nothing", async () => {
    await signOut(page);
    await signIn(page, PHOTO);
    for (const path of ["/tasks", "/calendar"]) {
      await page.goto(`${BASE}${path}`);
      expect(!page.url().includes(path), `photo editor stayed on ${path}`);
    }
    const db = await dbAs(PHOTO);
    const { data } = await db.from("ee_tasks").select("id");
    expect((data ?? []).length === 0, "photo editor read tasks");
  });

  console.log("Phone");
  await step("the calendar and tasks pages fit a phone screen without sideways scrolling", async () => {
    const m = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
    m.setDefaultTimeout(15000);
    const mp = await m.newPage();
    await signIn(mp, ADMIN);
    for (const path of ["/calendar?view=month", "/calendar?view=week", "/calendar?view=agenda", "/tasks"]) {
      await mp.goto(`${BASE}${path}`);
      const overflow = await mp.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      expect(!overflow, `${path} scrolls sideways on a phone`);
    }
    await mp.goto(`${BASE}/calendar?view=month`);
    await mp.screenshot({ path: `${OUT}/phase4-calendar-mobile.png`, fullPage: true });
    await m.close();
  });
} catch (e) {
  failures.push(`crashed: ${(e as Error).message}`);
  console.log(`  CRASH ${(e as Error).message}`);
} finally {
  await browser.close();
}
console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) console.log(`Failed: ${failures.join("; ")}`);
process.exit(failures.length ? 1 : 0);
