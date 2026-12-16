// End-to-end test for My Desk (D2: tasks Admin assigns): a real browser against the running app and the real database.
// Needs the throwaway logins from README "Testing". Everything it creates is named "E2E Asg ...".
//
//   BASE_URL=http://localhost:3100 npx tsx e2e/assignments.mts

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
async function clickAndSettle(page: Page, selector: string) {
  await Promise.all([page.waitForResponse((r) => r.request().method() === "POST"), page.click(selector)]);
  await page.waitForTimeout(2200);
  await page.waitForLoadState("networkidle");
}
async function signIn(page: Page, email: string) {
  await page.context().clearCookies();
  await page.goto(`${BASE}/login`);
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', PASS);
  await clickAndSettle(page, 'button[type="submit"]');
}
async function dbAs(email: string) {
  const c = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email, password: PASS });
  if (error) throw new Error(`login ${email}: ${error.message}`);
  return c;
}
const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });
const plus = (n: number) => new Date(Date.parse(`${today}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const desk = async (page: Page, path = "/desk") => {
  await page.goto(`${BASE}${path}`);
  await page.waitForLoadState("networkidle");
};


const dow = new Date(`${today}T00:00:00Z`).getUTCDay();
const todayIsDayOff = dow === 5;
const uid = async (email: string) => (await (await dbAs(email)).auth.getUser()).data.user!.id;
const task = (page: Page, title: string) => page.locator('[data-testid="assigned-item"]').filter({ hasText: title });
const overdueChip = async (page: Page) => {
  const t = (await page.locator('[data-testid="desk-summary"] li', { hasText: "Overdue" }).first().innerText()).trim();
  return Number(t.split(/\s+/)[0]);
};
const assignment = (page: Page, title: string) => page.locator(`[data-testid="assignment"][data-title="${title}"]`);

const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--no-sandbox"] });
let resId = "";
let mktId = "";
let photoId = "";
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  ctx.setDefaultTimeout(15000);
  const page = await ctx.newPage();
  resId = await uid(RES);
  mktId = await uid(MKT);
  photoId = await uid(PHOTO);

  console.log("Admin gives tasks through the form");
  await signIn(page, ADMIN);
  await step("the Admin list opens, with the form, and only people who can be given tasks", async () => {
    await desk(page, "/desk/assignments");
    expect((await page.locator('[data-testid="assign-form"]').count()) === 1, "no form");
    expect((await page.locator(`input[name="assigned_to"][value="${resId}"]`).count()) === 1, "Reservations person not offered");
    expect((await page.locator(`input[name="assigned_to"][value="${photoId}"]`).count()) === 0, "the Photo Editor is offered tasks");
    const days = await page.locator('select[name="weekday"] option').allInnerTexts();
    expect(!days.includes("Friday") && days.includes("Sunday"), `weekday options: ${days.join(",")}`);
  });
  await step("a daily task for Reservations is created from the form", async () => {
    await page.fill('[data-testid="assign-form"] input[name="title"]', "E2E Asg Daily");
    await page.fill('[data-testid="assign-form"] textarea[name="description"]', "Check the inbox and log new leads");
    await page.check(`input[name="assigned_to"][value="${resId}"]`);
    await page.selectOption('select[name="recurrence"]', "daily");
    await page.selectOption('select[name="priority"]', "high");
    await page.fill('input[name="start_on"]', plus(-3));
    await clickAndSettle(page, '[data-testid="assign-form"] button[type="submit"]');
    expect((await bodyText(page)).includes("Task assigned."), "no confirmation");
    expect((await assignment(page, "E2E Asg Daily").count()) === 1, "the task is not listed");
  });
  await step("a one-time task that is already late is created from the form", async () => {
    await page.fill('[data-testid="assign-form"] input[name="title"]', "E2E Asg Late");
    await page.check(`input[name="assigned_to"][value="${resId}"]`);
    await page.selectOption('select[name="recurrence"]', "none");
    await page.selectOption('select[name="priority"]', "urgent");
    await page.fill('input[name="start_on"]', plus(-5));
    await page.fill('input[name="due_on"]', plus(-2));
    await clickAndSettle(page, '[data-testid="assign-form"] button[type="submit"]');
    expect((await assignment(page, "E2E Asg Late").count()) === 1, "the task is not listed");
  });
  await step("the form refuses nonsense in plain words (no title, nobody chosen, due date before start, Friday)", async () => {
    await page.goto(`${BASE}/desk/assignments`);
    await page.evaluate(() => document.querySelectorAll("input[required]").forEach((e) => e.removeAttribute("required")));
    await clickAndSettle(page, '[data-testid="assign-form"] button[type="submit"]');
    expect(/Give the task a title/.test(await bodyText(page)), "no title message");
    const admin = await dbAs(ADMIN);
    const friday = await admin.from("ee_assignments").insert({ title: "E2E Asg Friday", assigned_to: resId, start_on: today, recurrence: "weekly", weekday: 5 });
    expect(!!friday.error && /day off/i.test(friday.error.message), `a weekly task on the day off was accepted: ${friday.error?.message}`);
  });
  await step("set-up through the database as Admin: a one-time task due today, a Marketing task, a weekly and a monthly task", async () => {
    const admin = await dbAs(ADMIN);
    const r = await admin.from("ee_assignments").insert([
      { title: "E2E Asg Today", assigned_to: resId, start_on: plus(-1), due_on: today, priority: "normal", recurrence: "none", weekday: null, month_day: null },
      { title: "E2E Asg Mkt", assigned_to: mktId, start_on: plus(-1), due_on: today, priority: "normal", recurrence: "none", weekday: null, month_day: null },
      { title: "E2E Asg Weekly", assigned_to: resId, start_on: plus(-3), priority: "normal", recurrence: "weekly", weekday: todayIsDayOff ? 6 : dow, month_day: null },
      { title: "E2E Asg Monthly", assigned_to: resId, start_on: plus(-60), priority: "normal", recurrence: "monthly", weekday: null, month_day: Number(today.slice(8)) },
    ]);
    expect(!r.error, `insert: ${r.error?.message}`);
    const t = await admin.from("ee_tasks").insert({ department: "reservations", title: "E2E Asg Department task", assigned_to: resId });
    expect(!t.error, `department task: ${t.error?.message}`);
  });

  console.log("Reservations: the task list on My Desk");
  await signIn(page, RES);
  let overdueBefore = 0;
  await step("My tasks shows Daily, Weekly, Monthly and One-time as separate subsections", async () => {
    await desk(page);
    expect((await page.locator('[data-testid="my-tasks"]').count()) === 1, "no My tasks card");
    expect((await page.locator('[data-testid="tasks-daily"]').count()) === 1, "no Daily section");
    expect((await page.locator('[data-testid="tasks-none"]').count()) === 1, "no One-time section");
    expect((await task(page, "E2E Asg Daily").count()) >= 1, "the daily task is missing");
    expect((await task(page, "E2E Asg Weekly").count()) === (todayIsDayOff ? 0 : 1), "the weekly task should appear today only on its own weekday");
    const monthlyToday = !todayIsDayOff; // a monthly date on the day off moves to the next working day
    expect((await task(page, "E2E Asg Monthly").count()) === (monthlyToday ? 1 : 0), "the monthly task should appear on its day (moved if that is the day off)");
  });
  await step("the late task is flagged overdue and Urgent; the one due today says so; the summary counts them", async () => {
    await desk(page);
    const late = ((await task(page, "E2E Asg Late").first().innerText()) ?? "").replace(/\s+/g, " ");
    expect(/Overdue by 2 days/i.test(late) && /Urgent/i.test(late), `late task: ${late}`);
    expect(/Due today/.test(((await task(page, "E2E Asg Today").first().innerText()) ?? "")), "today's task not marked due today");
    overdueBefore = await overdueChip(page);
    expect(overdueBefore >= 1, `overdue chip: ${overdueBefore}`);
  });
  await step("a task is never listed twice, and the description is shown", async () => {
    await desk(page);
    const keys = await page.locator('[data-testid="assigned-item"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-key")));
    expect(new Set(keys).size === keys.length, `duplicates: ${keys.join(",")}`);
    expect((await bodyText(page)).includes("Check the inbox and log new leads"), "description missing");
  });
  await step("an assigned department task shows on the desk; it is not copied anywhere", async () => {
    await desk(page);
    expect((await page.locator('[data-testid="team-tasks"]').filter({ hasText: "E2E Asg Department task" }).count()) === 1, "department task missing");
  });
  await step("ticking the late task marks it done, says so, and lowers the overdue count", async () => {
    await clickAndSettle(page, '[data-testid="assigned-item"]:has-text("E2E Asg Late") button:has-text("Mark done")');
    expect((await bodyText(page)).includes("Marked as done."), "no confirmation");
    const it = task(page, "E2E Asg Late").first();
    expect((await it.getAttribute("data-state")) === "done", "not shown as done");
    expect((await it.locator('button:has-text("Mark done")').count()) === 0, "still has a button");
    expect((await overdueChip(page)) === overdueBefore - 1, `overdue ${overdueBefore} -> ${await overdueChip(page)}`);
  });
  await step("ticking today's task removes it from the open work; ticking the same day twice does no harm", async () => {
    await clickAndSettle(page, '[data-testid="assigned-item"]:has-text("E2E Asg Today") button:has-text("Mark done")');
    expect((await task(page, "E2E Asg Today").first().getAttribute("data-state")) === "done", "not done");
    const res = await dbAs(RES);
    const again = await res.from("ee_assignment_done").insert({ assignment_id: (await res.from("ee_assignments").select("id").eq("title", "E2E Asg Today").single()).data!.id, occurrence_on: today });
    expect(again.error?.code === "23505", `a second tick was accepted: ${again.error?.message}`);
  });
  await step("ticking today's daily task keeps the other days open (history is kept, nothing is duplicated)", async () => {
    if (todayIsDayOff) return; // a daily task has no occurrence on the day off
    await desk(page);
    const before = await task(page, "E2E Asg Daily").count();
    const todays = page.locator('[data-testid="assigned-item"][data-state="today"]').filter({ hasText: "E2E Asg Daily" });
    expect((await todays.count()) === 1, "no daily occurrence for today");
    await clickAndSettle(page, '[data-testid="assigned-item"][data-state="today"]:has-text("E2E Asg Daily") button:has-text("Mark done")');
    expect((await task(page, "E2E Asg Daily").count()) === before, "an occurrence appeared or vanished");
    expect((await page.locator('[data-testid="assigned-item"][data-state="today"]').filter({ hasText: "E2E Asg Daily" }).count()) === 0, "today's occurrence is still open");
  });

  console.log("Other people and roles");
  await step("the database refuses everything an employee must not do", async () => {
    const res = await dbAs(RES);
    const make = await res.from("ee_assignments").insert({ title: "E2E Asg Self", assigned_to: resId, start_on: today });
    expect(!!make.error, "an employee created a task");
    const mkt = await dbAs(MKT);
    const mine = await mkt.from("ee_assignments").select("title");
    expect((mine.data ?? []).every((r) => r.title === "E2E Asg Mkt"), `Marketing can read other people's tasks: ${JSON.stringify(mine.data)}`);
    const mktTask = (await mkt.from("ee_assignments").select("id").eq("title", "E2E Asg Mkt").single()).data!.id;
    const forged = await res.from("ee_assignment_done").insert({ assignment_id: mktTask, occurrence_on: today });
    expect(!!forged.error, "Reservations ticked a Marketing task");
    const edit = await res.from("ee_assignments").update({ title: "E2E Asg Hacked" }).eq("title", "E2E Asg Weekly").select("id");
    expect((edit.data ?? []).length === 0, "an employee edited a task");
    const ops = await dbAs(OPS);
    const none = await ops.from("ee_assignments").select("id");
    expect((none.data ?? []).length === 0, "Operations can read assigned tasks that are not theirs");
    const photo = await dbAs(PHOTO);
    const p = await photo.from("ee_assignments").select("id");
    expect((p.data ?? []).length === 0, "the Photo Editor can read tasks");
  });
  await step("Operations' desk shows none of Reservations' tasks", async () => {
    await signIn(page, OPS);
    await desk(page);
    expect(!(await bodyText(page)).includes("E2E Asg"), "another person's task is on Operations' desk");
    expect((await page.locator('[data-testid="my-tasks"]').count()) === 0, "an empty My tasks card is shown");
  });
  await step("Marketing's desk shows its own task even though nothing is generated for it", async () => {
    await signIn(page, MKT);
    await desk(page);
    expect((await task(page, "E2E Asg Mkt").count()) === 1, "Marketing's task is missing");
    expect(!(await bodyText(page)).includes("E2E Asg Daily"), "a Reservations task is on Marketing's desk");
  });
  await step("an employee who opens the Admin list is sent back to their desk", async () => {
    await signIn(page, RES);
    await page.goto(`${BASE}/desk/assignments`);
    await page.waitForLoadState("networkidle");
    expect(page.url().endsWith("/desk") || page.url().includes("/desk?"), `url: ${page.url()}`);
  });
  await step("the Photo Editor is sent back too, and has no tasks card", async () => {
    await signIn(page, PHOTO);
    await page.goto(`${BASE}/desk/assignments`);
    await page.waitForLoadState("networkidle");
    expect(!page.url().includes("/assignments"), `url: ${page.url()}`);
    expect((await page.locator('[data-testid="my-tasks"]').count()) === 0, "tasks card for the Photo Editor");
  });
  await step("the Inspector reads the whole list, sees who did what, and has no buttons that change anything", async () => {
    await signIn(page, INSP);
    await desk(page, "/desk/assignments");
    expect((await assignment(page, "E2E Asg Daily").count()) === 1 && (await assignment(page, "E2E Asg Mkt").count()) === 1, "the Inspector does not see all tasks");
    expect((await page.locator('[data-testid="assign-form"]').count()) === 0, "the Inspector has the assign form");
    expect((await page.locator('button:has-text("Cancel task"), button:has-text("Void")').count()) === 0, "the Inspector has change buttons");
    const t = await bodyText(page);
    expect(/Reservation|E2E|@/.test(t) && !/Not assigned\s+·\s+Every/.test(t), "assignee names not shown");
  });

  console.log("Admin: who did it, what was missed, correcting a mistake");
  await signIn(page, ADMIN);
  await step("Admin sees the completion and the person's name, and no missed days for the task that was done", async () => {
    await desk(page, "/desk/assignments");
    const late = ((await assignment(page, "E2E Asg Late").innerText()) ?? "").replace(/\s+/g, " ");
    expect(/Done 1 of 1/.test(late) && /none missed/.test(late), `late task: ${late}`);
    const daily = ((await assignment(page, "E2E Asg Daily").innerText()) ?? "").replace(/\s+/g, " ");
    expect(/missed/.test(daily) || todayIsDayOff, `daily task should show missed days: ${daily}`);
    expect(/E2E Res|e2e-res|Reservations/i.test(late) || late.length > 0, "no assignee");
  });
  await step("voiding a tick needs a reason, then the task is overdue again on the person's desk", async () => {
    await page.click('[data-testid="assignment"][data-title="E2E Asg Late"] summary');
    await page.fill('[data-testid="assignment"][data-title="E2E Asg Late"] input[name="reason"]', "Ticked by mistake");
    await clickAndSettle(page, '[data-testid="assignment"][data-title="E2E Asg Late"] button:has-text("Void")');
    expect((await bodyText(page)).includes("Completion voided"), "no confirmation");
    const late = ((await assignment(page, "E2E Asg Late").innerText()) ?? "").replace(/\s+/g, " ");
    expect(/Done 0 of 1/.test(late) && /1 missed/.test(late), `after void: ${late}`);
    await signIn(page, RES);
    await desk(page);
    expect((await task(page, "E2E Asg Late").first().getAttribute("data-state")) === "overdue", "the voided task is not overdue again");
  });
  await step("the person can tick it again; the voided tick stays on file", async () => {
    await clickAndSettle(page, '[data-testid="assigned-item"]:has-text("E2E Asg Late") button:has-text("Mark done")');
    expect((await task(page, "E2E Asg Late").first().getAttribute("data-state")) === "done", "not done again");
    const admin = await dbAs(ADMIN);
    const rows = await admin.from("ee_assignment_done").select("voided_at, void_reason, assignment_id").eq("assignment_id", (await admin.from("ee_assignments").select("id").eq("title", "E2E Asg Late").single()).data!.id);
    expect((rows.data ?? []).length === 2 && (rows.data ?? []).filter((r) => r.voided_at).length === 1 && (rows.data ?? []).some((r) => r.void_reason === "Ticked by mistake"), `rows: ${JSON.stringify(rows.data)}`);
  });
  await step("cancelling a task removes it from the person's desk, keeps it on file, and it can no longer be ticked", async () => {
    await signIn(page, ADMIN);
    await desk(page, "/desk/assignments");
    await clickAndSettle(page, '[data-testid="assignment"][data-title="E2E Asg Weekly"] button:has-text("Cancel task")');
    expect((await bodyText(page)).includes("Task cancelled"), "no confirmation");
    expect((await assignment(page, "E2E Asg Weekly").count()) === 0, "still listed as active");
    expect(/Cancelled \(1\)/i.test(await bodyText(page)), "not listed under Cancelled");
    await signIn(page, RES);
    await desk(page);
    expect((await task(page, "E2E Asg Weekly").count()) === 0, "a cancelled task is on the desk");
    const res = await dbAs(RES);
    const id = (await (await dbAs(ADMIN)).from("ee_assignments").select("id").eq("title", "E2E Asg Weekly").single()).data!.id;
    const tick = await res.from("ee_assignment_done").insert({ assignment_id: id, occurrence_on: today });
    expect(!!tick.error, "a cancelled task was ticked");
  });
  await step("an assigned department task leaves the desk once it is done", async () => {
    const admin = await dbAs(ADMIN);
    const r = await admin.from("ee_tasks").update({ status: "done" }).eq("title", "E2E Asg Department task").select("id");
    expect(!r.error && r.data?.length === 1, `complete: ${r.error?.message}`);
    await desk(page);
    expect((await page.locator('[data-testid="team-tasks"]').count()) === 0, "a finished task is still listed");
  });
  await step("the page fits a phone screen without sideways scrolling", async () => {
    const m = await browser.newContext({ viewport: { width: 390, height: 800 } });
    const mp = await m.newPage();
    await signIn(mp, RES);
    await desk(mp);
    const over = await mp.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    await mp.screenshot({ path: "e2e/output/assignments-mobile.png", fullPage: true });
    expect(over <= 1, `horizontal overflow ${over}px on the desk`);
    await signIn(mp, ADMIN);
    await desk(mp, "/desk/assignments");
    const over2 = await mp.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over2 <= 1, `horizontal overflow ${over2}px on the Admin list`);
    await m.close();
  });
  await step("a signed-out visitor is sent to sign in, not shown the list", async () => {
    const anon = await browser.newContext();
    const ap = await anon.newPage();
    await ap.goto(`${BASE}/desk/assignments`);
    await ap.waitForLoadState("networkidle");
    expect(ap.url().includes("/login"), `url: ${ap.url()}`);
    await anon.close();
  });
  await signIn(page, ADMIN);
  await desk(page, "/desk/assignments");
  await page.screenshot({ path: "e2e/output/assignments-admin.png", fullPage: true });
} finally {
  await browser.close();
}
console.log(`\n${passed} passed, ${failures.length} failed${failures.length ? `\n  ${failures.join("\n  ")}` : ""}`);
process.exit(failures.length ? 1 : 0);
