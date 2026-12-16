// End-to-end test for the personal side of Home (achievements, announcements,
// next meeting, private notes, suggestions) and the objectives that moved to
// My Desk. A real browser against the running app and the real database, using
// the throwaway logins from README "Testing". Everything it creates is named
// "E2E ... <run id>" and the test tidies what it can (archives announcements
// and achievements, cancels the meeting, deletes its notes).
//
//   BASE_URL=http://localhost:3100 npx tsx e2e/culture.mts

import { mkdirSync, readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { chromium, type Browser, type Page } from "playwright-core";

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const PASS = process.env.E2E_PASSWORD ?? "E2e-Test-Pass-7731";
const ADMIN = "e2e-admin@example.invalid";
const RES = "e2e-res@example.invalid";
const OPS = "e2e-ops@example.invalid";
const MKT = "e2e-mkt@example.invalid";
const OUT = "e2e/output";
mkdirSync(OUT, { recursive: true });
const RUN = Date.now().toString(36);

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
const body = (page: Page) => page.evaluate(() => document.body.innerText.replace(/\s+/g, " "));
async function settle(page: Page, selector: string) {
  await Promise.all([page.waitForResponse((r) => r.request().method() === "POST"), page.click(selector)]);
  await page.waitForTimeout(1200);
  await page.waitForLoadState("networkidle");
}
async function press(p: Page, locator: ReturnType<Page["locator"]>) {
  await Promise.all([p.waitForResponse((x) => x.request().method() === "POST"), locator.click()]);
  await p.waitForLoadState("networkidle");
  await p.waitForTimeout(2500);
}
async function signIn(page: Page, email: string) {
  await page.goto(`${BASE}/login`);
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', PASS);
  await settle(page, 'button[type="submit"]');
}
const openAll = (page: Page) => page.evaluate(() => document.querySelectorAll("details").forEach((d) => (d.open = true)));
async function go(page: Page, path: string) {
  await page.goto(`${BASE}${path}`);
  await page.waitForLoadState("networkidle");
}
const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

const browser: Browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--no-sandbox"] });
const pages = new Map<string, Page>();
async function as(email: string): Promise<Page> {
  let p = pages.get(email);
  if (!p) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
    p = await ctx.newPage();
    await signIn(p, email);
    pages.set(email, p);
  }
  return p;
}
async function db(email: string) {
  const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { error } = await sb.auth.signInWithPassword({ email, password: PASS });
  if (error) throw new Error(`sign-in as ${email}: ${error.message}`);
  return sb;
}

console.log(`Personal Home test against ${BASE} (run ${RUN})`);

// Earlier runs leave their (cancelled) meeting behind; it is the test's own data, so the test removes it
// first, or "the next meeting" would be an old cancelled one.
{
  const sb = await db(ADMIN);
  const { error } = await sb.from("ee_events").delete().like("title", "E2E Meeting %");
  if (error) throw new Error(`could not tidy old test meetings: ${error.message}`);
}

// ---- The page itself ---------------------------------------------------------
const SECTIONS = ["welcome-name", "daily-quote", "vision", "achievements-card", "meeting-card", "announcements-card", "opportunities-card", "notes-card", "suggestions-card"];

await step("Home has every section for management and for an employee", async () => {
  for (const who of [ADMIN, RES]) {
    const p = await as(who);
    await go(p, "/home");
    for (const t of SECTIONS) expect((await p.locator(`[data-testid="${t}"]`).count()) === 1, `${who}: missing ${t}`);
    expect((await p.locator('[data-testid="welcome-date"]').textContent())?.trim().length, `${who}: no date line`);
  }
});

await step("Home carries no work: no tasks, objectives, bookings, leads, follow-ups, attendance or quick links", async () => {
  for (const who of [ADMIN, RES, OPS, MKT]) {
    const p = await as(who);
    await go(p, "/home");
    const main = (await p.locator("main").innerText()).replace(/\s+/g, " ");
    for (const bad of [/Tasks due/i, /Daily objectives/i, /Quick links/i, /Follow-ups/i, /Attendance/i, /Bookings?\b/i, /\bLeads\b/i, /Customers/i, /Profit/i, /objectives? (is|are) waiting/i]) {
      expect(!bad.test(main), `${who}: Home shows ${bad}`);
    }
  }
});

await step("an employee sees no management controls on Home", async () => {
  const p = await as(RES);
  await go(p, "/home");
  await openAll(p);
  const t = await body(p);
  for (const bad of ["Edit the vision", "Write the vision", "Schedule a meeting", "Award an achievement", "Create an opportunity", "Write an announcement", "Review queue"]) {
    expect(!t.includes(bad), `employee sees "${bad}"`);
  }
});

// ---- Daily objectives moved to My Desk -----------------------------------------
await step("daily objectives live under My Desk: management adds one, an employee ticks it, management closes it", async () => {
  const a = await as(ADMIN);
  await go(a, "/desk/objectives");
  await openAll(a);
  await a.fill('input[name="title"]', `E2E Objective ${RUN}`);
  await settle(a, 'form:has(input[name="title"]) button[type="submit"]');
  expect((await body(a)).includes("Objective added."), "no confirmation");
  const r = await as(RES);
  await go(r, "/desk/objectives");
  const row = r.locator(`[data-testid="objective"]:has-text("E2E Objective ${RUN}")`);
  expect((await row.count()) === 1, "employee cannot see it");
  expect((await r.locator('input[name="title"]').count()) === 0, "employee has an add form");
  await press(r, row.locator('button:has-text("Mark done")'));
  expect((await row.textContent())?.includes("Undo"), "tick did not stick");
  const desk = await as(RES);
  await go(desk, "/desk");
  expect((await body(desk)).includes("Daily objectives"), "My Desk does not link to objectives");
  await go(a, "/desk/objectives");
  await press(a, a.locator(`[data-testid="objective"]:has-text("E2E Objective ${RUN}") button:has-text("Close")`));
  await go(r, "/desk/objectives");
  expect((await r.locator(`text=E2E Objective ${RUN}`).count()) === 0, "closed objective still shown");
});

// ---- Announcements ------------------------------------------------------------
let annId = "";
await step("a draft announcement is invisible to employees, even by its address", async () => {
  const a = await as(ADMIN);
  await go(a, "/home/announcements");
  await a.fill('#new input[name="title"]', `E2E Notice ${RUN}`);
  await a.fill('#new textarea[name="body"]', `E2E full text of the notice ${RUN}. It is longer than a preview so the detail page matters.`);
  await a.fill('#new input[name="category"]', "E2E");
  await press(a, a.locator('#new button[value="draft"]'));
  expect((await body(a)).includes("Saved as a draft"), "no draft confirmation");
  const row = a.locator(`[data-testid="announcement-row"]:has-text("E2E Notice ${RUN}")`);
  expect((await row.getAttribute("data-state")) === "draft", "not marked a draft for management");
  annId = ((await row.locator("a").getAttribute("href")) ?? "").split("/").pop() ?? "";
  expect(annId.length > 20, "no id");
  const r = await as(RES);
  await go(r, "/home");
  expect(!(await body(r)).includes(`E2E Notice ${RUN}`), "draft on an employee's Home");
  await go(r, "/home/announcements");
  expect(!(await body(r)).includes(`E2E Notice ${RUN}`), "draft in an employee's list");
  const resp = await r.goto(`${BASE}/home/announcements/${annId}`);
  expect(resp?.status() === 404, `employee opened the draft: ${resp?.status()}`);
});

await step("publishing shows it to employees; pinning puts it on top; its page shows the whole text", async () => {
  const a = await as(ADMIN);
  await go(a, `/home/announcements/${annId}`);
  await press(a, a.locator('[data-testid="announcement-publish"]'));
  expect((await body(a)).includes("Published."), "no publish confirmation");
  await press(a, a.locator('[data-testid="announcement-pin"]'));
  const r = await as(RES);
  await go(r, "/home");
  const first = r.locator('#announcements li[data-testid^="announcement"]').first();
  expect(((await first.textContent()) ?? "").includes(`E2E Notice ${RUN}`), "pinned notice is not first");
  expect(((await first.textContent()) ?? "").includes("Pinned"), "no pinned label");
  await first.locator("a").click();
  await r.waitForLoadState("networkidle");
  const t = await body(r);
  expect(t.includes(`E2E full text of the notice ${RUN}`) && t.includes("It is longer than a preview"), "detail page does not show the full text");
  expect((await r.locator('[data-testid="announcement-admin"]').count()) === 0, "employee sees management controls");
});

await step("an announcement for one department is not shown to the others", async () => {
  const a = await as(ADMIN);
  await go(a, "/home/announcements");
  await a.fill('#new input[name="title"]', `E2E Ops-only ${RUN}`);
  await a.fill('#new textarea[name="body"]', "E2E for On-Ground only.");
  await a.selectOption('#new select[name="audience"]', "dept:operations");
  await press(a, a.locator('#new button[value="publish"]'));
  const o = await as(OPS);
  await go(o, "/home/announcements");
  expect((await body(o)).includes(`E2E Ops-only ${RUN}`), "operations cannot see it");
  const m = await as(MKT);
  await go(m, "/home/announcements");
  expect(!(await body(m)).includes(`E2E Ops-only ${RUN}`), "marketing can see it");
  const id = ((await a.locator(`[data-testid="announcement-row"]:has-text("E2E Ops-only ${RUN}") a`).getAttribute("href")) ?? "").split("/").pop();
  const resp = await m.goto(`${BASE}/home/announcements/${id}`);
  expect(resp?.status() === 404, `marketing opened it: ${resp?.status()}`);
});

await step("an employee cannot write, publish or archive an announcement by sending the form themselves", async () => {
  const sb = await db(RES);
  const ins = await sb.from("ee_announcements").insert({ title: `E2E forged ${RUN}`, body: "x", published: true });
  expect(ins.error, "an employee inserted an announcement");
  const upd = await sb.from("ee_announcements").update({ archived: true }).eq("id", annId).select("id");
  expect(!upd.error && (upd.data ?? []).length === 0, "an employee changed an announcement");
});

// ---- Next company meeting ------------------------------------------------------
await step("with no meeting there is a clean empty state", async () => {
  const sb = await db(ADMIN);
  const { data } = await sb.from("ee_events").select("id").eq("kind", "meeting").is("cancelled_at", null).gte("starts_on", today);
  if ((data ?? []).length > 0) return; // a real meeting exists: nothing to prove here, and none is touched
  const p = await as(RES);
  await go(p, "/home");
  expect((await p.locator('[data-testid="meeting-empty"]').count()) === 1, "no empty state");
});

await step("management schedules a meeting; everyone sees title, date, time, place, link and agenda", async () => {
  const a = await as(ADMIN);
  await go(a, "/home");
  await openAll(a);
  const f = '[data-testid="add-meeting"]';
  await a.fill(`${f} input[name="title"]`, `E2E Meeting ${RUN}`);
  await a.fill(`${f} input[name="starts_on"]`, addDays(today, 1));
  await a.fill(`${f} input[name="starts_time"]`, "10:30");
  await a.fill(`${f} input[name="place"]`, "E2E Boardroom");
  await a.fill(`${f} input[name="link"]`, "javascript:alert(1)");
  await a.fill(`${f} textarea[name="agenda"]`, "E2E agenda: plans for 2027");
  await press(a, a.locator(`${f} button[type="submit"]`));
  expect((await body(a)).includes("must start with http"), "an unsafe link was accepted");
  await openAll(a);
  await a.fill(`${f} input[name="title"]`, `E2E Meeting ${RUN}`);
  await a.fill(`${f} input[name="starts_on"]`, addDays(today, 1));
  await a.fill(`${f} input[name="starts_time"]`, "10:30");
  await a.fill(`${f} input[name="place"]`, "E2E Boardroom");
  await a.fill(`${f} input[name="link"]`, "https://meet.example.com/e2e");
  await a.fill(`${f} textarea[name="agenda"]`, "E2E agenda: plans for 2027");
  await press(a, a.locator(`${f} button[type="submit"]`));
  expect((await body(a)).includes("Meeting scheduled."), "no confirmation");
  for (const who of [RES, MKT]) {
    const p = await as(who);
    await go(p, "/home");
    const m = p.locator('[data-testid="meeting"]');
    const t = (await m.textContent()) ?? "";
    expect(t.includes(`E2E Meeting ${RUN}`) && t.includes("10:30") && t.includes("E2E Boardroom") && t.includes("E2E agenda"), `${who}: card says "${t}"`);
    expect((await m.locator('[data-testid="meeting-link"]').getAttribute("href")) === "https://meet.example.com/e2e", "link wrong");
    expect((await p.locator('[data-testid="edit-meeting"], [data-testid="cancel-meeting"], [data-testid="add-meeting"]').count()) === 0, `${who} has meeting controls`);
  }
});

await step("an employee cannot create, move or cancel a meeting by sending the form themselves", async () => {
  const sb = await db(RES);
  const ins = await sb.from("ee_events").insert({ title: `E2E forged meeting ${RUN}`, starts_on: addDays(today, 2), kind: "meeting" });
  expect(ins.error, "an employee inserted a meeting");
  const upd = await sb.from("ee_events").update({ cancelled_at: new Date().toISOString() }).eq("title", `E2E Meeting ${RUN}`).select("id");
  expect(!upd.error && (upd.data ?? []).length === 0 || upd.error, "an employee cancelled a meeting");
  const still = await db(ADMIN);
  const { data } = await still.from("ee_events").select("cancelled_at").eq("title", `E2E Meeting ${RUN}`).single();
  expect(data && data.cancelled_at === null, "the meeting was cancelled");
});

await step("management reschedules it and the change shows; cancelling says Cancelled instead of dropping it", async () => {
  const a = await as(ADMIN);
  await go(a, "/home");
  await openAll(a);
  await a.fill('[data-testid="edit-meeting"] input[name="starts_time"]', "13:15");
  await press(a, a.locator('[data-testid="edit-meeting"] button[type="submit"]'));
  expect((await body(a)).includes("Meeting updated."), "no confirmation");
  const r = await as(RES);
  await go(r, "/home");
  expect(((await r.locator('[data-testid="meeting"]').textContent()) ?? "").includes("13:15"), "new time not shown");
  await go(a, "/home");
  await press(a, a.locator('[data-testid="cancel-meeting"]'));
  await go(r, "/home");
  const t = await body(r);
  expect(t.includes("Cancelled") && t.includes(`E2E Meeting ${RUN}`), "cancellation not shown");
  expect((await r.locator('[data-testid="meeting"]').count()) === 0, "a cancelled meeting is still shown as the next one");
});

// ---- Achievements --------------------------------------------------------------
await step("management awards an achievement; only that person sees it, on Home and in their history", async () => {
  const a = await as(ADMIN);
  await go(a, "/home");
  await a.click('[data-testid="award-link"]');
  await a.waitForURL(/\/home\/achievements/);
  await a.waitForLoadState("networkidle");
  expect(new URL(a.url()).pathname === "/home/achievements", `went to ${a.url()}`);
  await a.selectOption('#award select[name="person"]', { label: "E2E Res" });
  await a.fill('#award input[name="title"]', `E2E Award ${RUN}`);
  await a.fill('#award textarea[name="description"]', "E2E for excellent follow-up");
  await a.fill('#award input[name="source"]', "E2E Management");
  await press(a, a.locator('#award button[type="submit"]'));
  expect((await body(a)).includes("Achievement awarded."), "no confirmation");
  const r = await as(RES);
  await go(r, "/home");
  expect(((await r.locator('[data-testid="achievements-card"]').textContent()) ?? "").includes(`E2E Award ${RUN}`), "not on the employee's Home");
  await r.click('[data-testid="achievements-link"]');
  await r.waitForURL(/\/home\/achievements/);
  await r.waitForLoadState("networkidle");
  const t = await body(r);
  expect(new URL(r.url()).pathname === "/home/achievements" && t.includes(`E2E Award ${RUN}`) && t.includes("E2E for excellent follow-up") && t.includes("E2E Management"), "history page wrong");
  expect(!t.includes("Award an achievement") && (await r.locator('[data-testid="award-form"]').count()) === 0, "employee sees the award form");
  for (const who of [OPS, MKT]) {
    const p = await as(who);
    await go(p, "/home");
    expect(!(await body(p)).includes(`E2E Award ${RUN}`), `${who} sees it`);
    await go(p, "/home/achievements");
    expect(!(await body(p)).includes(`E2E Award ${RUN}`), `${who} sees it in history`);
  }
});

await step("an employee cannot award themselves an achievement or change one", async () => {
  const sb = await db(RES);
  const { data: me } = await sb.auth.getUser();
  const ins = await sb.from("ee_achievements").insert({ user_id: me.user!.id, title: `E2E self ${RUN}` });
  expect(ins.error, "an employee awarded themselves");
  const upd = await sb.from("ee_achievements").update({ title: "E2E hijacked" }).eq("user_id", me.user!.id).select("id");
  expect(upd.error || (upd.data ?? []).length === 0, "an employee edited an achievement");
});

await step("management hides an achievement and it leaves the person's history; showing it brings it back", async () => {
  const a = await as(ADMIN);
  await go(a, "/home/achievements");
  const row = a.locator(`[data-testid="achievement-row"]:has-text("E2E Award ${RUN}")`);
  await press(a, row.locator('button:has-text("Hide")'));
  const r = await as(RES);
  await go(r, "/home/achievements");
  expect(!(await body(r)).includes(`E2E Award ${RUN}`), "hidden achievement still shown");
  await go(a, "/home/achievements");
  await press(a, a.locator(`[data-testid="achievement-row"]:has-text("E2E Award ${RUN}") button:has-text("Show again")`));
  await go(r, "/home/achievements");
  expect((await body(r)).includes(`E2E Award ${RUN}`), "not back");
  await go(a, "/home/achievements");
  await press(a, a.locator(`[data-testid="achievement-row"]:has-text("E2E Award ${RUN}") button:has-text("Hide")`)); // tidy: leave it hidden
});

// ---- Private notes -------------------------------------------------------------
await step("a note is saved, can be edited, and is still there after signing out and back in", async () => {
  const r = await as(RES);
  await go(r, "/home");
  await r.fill('[data-testid="note-input"]', `E2E private note ${RUN}`);
  await press(r, r.locator('#notes form:has([data-testid="note-input"]) button[type="submit"]'));
  expect((await body(r)).includes("Note saved."), "no confirmation");
  const note = r.locator(`[data-testid="note"]:has-text("E2E private note ${RUN}")`);
  expect((await note.count()) === 1, "note not listed");
  await openAll(r);
  await r.fill(`[data-testid="note"]:has-text("E2E private note ${RUN}") textarea`, `E2E private note ${RUN} (edited)`);
  await press(r, r.locator(`[data-testid="note"]:has-text("E2E private note ${RUN}") button:has-text("Save")`));
  expect((await body(r)).includes("Note updated."), "no edit confirmation");
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const fresh = await ctx.newPage();
  await signIn(fresh, RES);
  await go(fresh, "/home");
  expect((await body(fresh)).includes(`E2E private note ${RUN} (edited)`), "note did not persist across a new sign-in");
  await ctx.close();
});

await step("nobody else sees it: not another employee, and not management, on the page or by asking the database", async () => {
  for (const who of [ADMIN, OPS, MKT]) {
    const p = await as(who);
    await go(p, "/home");
    expect(!(await body(p)).includes(`E2E private note ${RUN}`), `${who} sees the note on Home`);
    const sb = await db(who);
    const { data, error } = await sb.from("ee_notes").select("id, body").like("body", `E2E private note ${RUN}%`);
    expect(!error && (data ?? []).length === 0, `${who} read the note from the database`);
  }
  const admin = await db(ADMIN);
  const upd = await admin.from("ee_notes").update({ body: "E2E admin edit" }).like("body", `E2E private note ${RUN}%`).select("id");
  expect(upd.error || (upd.data ?? []).length === 0, "management edited an employee's note");
  const del = await admin.from("ee_notes").delete().like("body", `E2E private note ${RUN}%`).select("id");
  expect(del.error || (del.data ?? []).length === 0, "management deleted an employee's note");
  const plant = await admin.from("ee_notes").insert({ user_id: (await (await db(RES)).auth.getUser()).data.user!.id, body: "E2E planted" });
  expect(plant.error, "management planted a note in someone's name");
});

await step("a person deletes their own note", async () => {
  const r = await as(RES);
  await go(r, "/home");
  await press(r, r.locator(`[data-testid="note"]:has-text("E2E private note ${RUN}") button:has-text("Delete")`));
  expect((await body(r)).includes("Note deleted."), "no confirmation");
  expect(!(await body(r)).includes(`E2E private note ${RUN}`), "note still listed");
});

// ---- Suggestions ---------------------------------------------------------------
let sugId = "";
await step("an employee sends a suggestion privately and sees it as Submitted", async () => {
  const r = await as(RES);
  await go(r, "/home");
  await r.fill('[data-testid="suggestion-form"] input[name="title"]', `E2E Idea ${RUN}`);
  await r.fill('[data-testid="suggestion-form"] textarea[name="body"]', `E2E idea text ${RUN}: a shared photo library`);
  await press(r, r.locator('[data-testid="suggestion-form"] button[type="submit"]'));
  expect((await body(r)).includes("sent privately to management"), "no confirmation");
  const mine = r.locator(`[data-testid="my-suggestion"]:has-text("E2E Idea ${RUN}")`);
  expect(((await mine.textContent()) ?? "").includes("Submitted"), "status not shown");
  sugId = ((await mine.getAttribute("href")) ?? "").split("/").pop() ?? "";
  expect(sugId.length > 20, "no id");
});

await step("nobody else can see it: not colleagues, not on Home, not by address, not from the database", async () => {
  for (const who of [OPS, MKT]) {
    const p = await as(who);
    await go(p, "/home");
    expect(!(await body(p)).includes(`E2E Idea ${RUN}`), `${who} sees it on Home`);
    const resp = await p.goto(`${BASE}/home/suggestions/${sugId}`);
    expect(resp?.status() === 404, `${who} opened it: ${resp?.status()}`);
    const sb = await db(who);
    const { data } = await sb.from("ee_suggestions").select("id").eq("id", sugId);
    expect((data ?? []).length === 0, `${who} read it from the database`);
  }
});

await step("management sees it in the review queue and asks a question; the internal comment stays internal", async () => {
  const a = await as(ADMIN);
  await go(a, "/home/suggestions");
  const row = a.locator(`[data-testid="suggestion-row"]:has-text("E2E Idea ${RUN}")`);
  expect((await row.count()) === 1, "not in the queue");
  await row.click();
  await a.waitForLoadState("networkidle");
  await a.selectOption('[data-testid="review-form"] select[name="status"]', "needs_clarification");
  await press(a, a.locator('[data-testid="review-form"] button[type="submit"]'));
  expect((await body(a)).includes("Write the question you need answered"), "a question was allowed with no words");
  await a.selectOption('[data-testid="review-form"] select[name="status"]', "needs_clarification");
  await a.fill('[data-testid="review-form"] textarea[name="response"]', "E2E which library did you mean?");
  await a.fill('[data-testid="review-form"] textarea[name="internal"]', `E2E INTERNAL doubt ${RUN}`);
  await press(a, a.locator('[data-testid="review-form"] button[type="submit"]'));
  expect((await body(a)).includes("Review saved."), "no confirmation");
  expect((await a.locator('[data-testid="comment-internal"]').count()) === 1, "management cannot see its own internal comment");
  const r = await as(RES);
  await go(r, `/home/suggestions/${sugId}`);
  const t = await body(r);
  expect(t.includes("Needs clarification") && t.includes("E2E which library did you mean?"), "the employee does not see the question");
  expect(!t.includes("INTERNAL") && (await r.locator('[data-testid="comment-internal"]').count()) === 0, "the employee sees an internal comment");
  const sb = await db(RES);
  const { data } = await sb.from("ee_suggestion_comments").select("body").eq("suggestion_id", sugId);
  expect((data ?? []).length >= 1 && !(data ?? []).some((c) => /INTERNAL/.test(c.body)), "the database handed the employee an internal comment");
});

await step("the employee answers, it goes back under review, and the employee cannot review it", async () => {
  const r = await as(RES);
  await go(r, `/home/suggestions/${sugId}`);
  await r.fill('[data-testid="reply-form"] textarea[name="body"]', "E2E the shared one in Drive");
  await press(r, r.locator('[data-testid="reply-form"] button[type="submit"]'));
  expect((await body(r)).includes("Under review"), "not back under review");
  expect((await r.locator('[data-testid="suggestion-admin"]').count()) === 0, "the employee sees the review controls");
  const sb = await db(RES);
  const bad = await sb.rpc("ee_suggestion_review", { p_id: sugId, p_status: "approved", p_response: "x", p_internal: null });
  expect(bad.error, "an employee approved their own suggestion");
  const direct = await sb.from("ee_suggestions").update({ status: "approved" }).eq("id", sugId).select("id");
  expect(direct.error || (direct.data ?? []).length === 0, "an employee wrote the status directly");
});

await step("approving does not publish; publishing is a separate step, with the name only if management chooses", async () => {
  const a = await as(ADMIN);
  await go(a, `/home/suggestions/${sugId}`);
  await a.selectOption('[data-testid="review-form"] select[name="status"]', "approved");
  await a.fill('[data-testid="review-form"] textarea[name="response"]', "E2E we will do it");
  await press(a, a.locator('[data-testid="review-form"] button[type="submit"]'));
  const m = await as(MKT);
  await go(m, "/home");
  expect(!(await body(m)).includes(`E2E Idea ${RUN}`), "approved but unpublished suggestion is on everyone's Home");
  await press(a, a.locator('[data-testid="publish"]')); // name NOT shown
  expect((await body(a)).includes("Published on Home."), "no publish confirmation");
  await go(m, "/home");
  const card = m.locator(`[data-testid="published-suggestion"]:has-text("E2E Idea ${RUN}")`);
  const t = (await card.textContent()) ?? "";
  expect(t.includes("E2E we will do it") && !t.includes("E2E Res"), `published card says "${t}"`);
  expect((await m.locator(`[data-testid="my-suggestion"]:has-text("E2E Idea ${RUN}")`).count()) === 0, "a colleague's private row appears under their own suggestions");
  // taking it down, then publishing again with the name shown
  await go(a, `/home/suggestions/${sugId}`);
  await press(a, a.locator('[data-testid="unpublish"]'));
  await go(m, "/home");
  expect(!(await body(m)).includes(`E2E Idea ${RUN}`), "taken-down suggestion still shown");
  await go(a, `/home/suggestions/${sugId}`);
  await a.check('[data-testid="publish-form"] input[name="show_name"]');
  await press(a, a.locator('[data-testid="publish"]'));
  await go(m, "/home");
  expect(((await m.locator(`[data-testid="published-suggestion"]:has-text("E2E Idea ${RUN}")`).textContent()) ?? "").includes("E2E Res"), "the name was not shown after management chose to show it");
});

await step("a bonus needs management to assign it, is unpaid until marked paid, and the employee sees its state", async () => {
  const a = await as(ADMIN);
  await go(a, `/home/suggestions/${sugId}`);
  await a.fill('[data-testid="bonus-section"] input[name="bonus"]', "250");
  await a.fill('[data-testid="bonus-section"] input[name="recognition"]', "E2E Idea of the month");
  await press(a, a.locator('[data-testid="bonus-section"] form:has(input[name="bonus"]) button[type="submit"]').first());
  expect((await body(a)).includes("approved and still unpaid"), "no confirmation");
  const r = await as(RES);
  await go(r, `/home/suggestions/${sugId}`);
  let t = (await r.locator('[data-testid="suggestion-bonus"]').textContent()) ?? "";
  expect(t.includes("EGP 250") && t.includes("not paid yet") && t.includes("E2E Idea of the month"), `employee sees "${t}"`);
  await go(a, `/home/suggestions/${sugId}`);
  await press(a, a.locator('[data-testid="bonus-paid"]'));
  await go(r, `/home/suggestions/${sugId}`);
  t = (await r.locator('[data-testid="suggestion-bonus"]').textContent()) ?? "";
  expect(t.includes("paid") && !t.includes("not paid"), `employee sees "${t}" after payment`);
  const sb = await db(RES);
  const bad = await sb.rpc("ee_suggestion_bonus", { p_id: sugId, p_bonus_egp: 99999, p_recognition: "x" });
  expect(bad.error, "an employee set their own bonus");
});

// ---- Layout ----------------------------------------------------------------------
await step("on a 375px phone every card stacks in one column with no sideways scroll, for management and an employee", async () => {
  for (const who of [ADMIN, RES]) {
    const ctx = await browser.newContext({ viewport: { width: 375, height: 800 }, deviceScaleFactor: 2 });
    const p = await ctx.newPage();
    await signIn(p, who);
    await go(p, "/home");
    const m = await p.evaluate(() => {
      const tiles = [...document.querySelectorAll("main section")].map((s) => s.getBoundingClientRect());
      return { scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth, lefts: [...new Set(tiles.map((t) => Math.round(t.left)))], n: tiles.length };
    });
    expect(m.scrollW <= m.innerW, `${who}: page is ${m.scrollW}px wide on a ${m.innerW}px screen`);
    expect(m.lefts.length === 1 && m.n >= 9, `${who}: tiles not stacked: ${JSON.stringify(m)}`);
    await p.screenshot({ path: `${OUT}/culture-phone-${who === ADMIN ? "admin" : "employee"}.png`, fullPage: true });
    await ctx.close();
  }
});

await step("on a desktop the cards form an uneven grid with a prominent vision, for management and an employee", async () => {
  for (const who of [ADMIN, RES]) {
    const p = await as(who);
    await go(p, "/home");
    const tiles = await p.evaluate(() => [...document.querySelectorAll("main section")].map((s) => { const r = s.getBoundingClientRect(); return { w: Math.round(r.width), t: Math.round(r.top), h: Math.round(r.height), id: s.getAttribute("data-testid") ?? s.id }; }));
    expect(new Set(tiles.map((t) => Math.round(t.w / 20))).size >= 2, `${who}: all the same width`);
    expect(new Set(tiles.map((t) => t.t)).size < tiles.length, `${who}: nothing shares a row`);
    const vision = tiles.find((t) => t.id === "vision")!;
    const quote = tiles.find((t) => t.id === "daily-quote" || t.id === "")!;
    expect(vision.w > 600, `${who}: the vision card is only ${vision.w}px wide`);
    void quote;
    const sw = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(sw <= 0, `${who}: sideways scroll of ${sw}px`);
    await p.screenshot({ path: `${OUT}/culture-desktop-${who === ADMIN ? "admin" : "employee"}.png`, fullPage: true });
  }
});

await step("the other pages still work: the booking dashboard, My Desk and the menu order", async () => {
  const a = await as(ADMIN);
  await a.goto(`${BASE}/`);
  expect(new URL(a.url()).pathname === "/", `went to ${a.url()}`);
  await go(a, "/desk");
  expect((await body(a)).includes("My Desk"), "My Desk broken");
  const labels = (await a.locator('nav[aria-label="Main"] a').allTextContents()).map((t) => t.trim());
  expect(labels[0] === "Home" && labels[1].startsWith("My Desk"), `menu starts ${labels.slice(0, 3).join(" | ")}`);
});

// ---- Tidy up what the test made ------------------------------------------------------
await step("tidy: the test's announcements are archived and its meeting is removed", async () => {
  const a = await as(ADMIN);
  const sb = await db(ADMIN);
  const { data } = await sb.from("ee_announcements").select("id").like("title", `E2E %${RUN}`).eq("archived", false);
  for (const row of data ?? []) {
    await go(a, `/home/announcements/${row.id}`);
    await press(a, a.locator('[data-testid="announcement-archive"]'));
  }
  const { data: left } = await sb.from("ee_announcements").select("id").like("title", `E2E %${RUN}`).eq("archived", false);
  expect((left ?? []).length === 0, "an announcement is still live");
  const gone = await sb.from("ee_events").delete().like("title", `E2E Meeting ${RUN}`);
  expect(!gone.error, "could not remove the test meeting");
});

await browser.close();
console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) {
  console.log("Failed:\n - " + failures.join("\n - "));
  process.exit(1);
}
