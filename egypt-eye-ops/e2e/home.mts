// End-to-end test for the Home page: a real browser against the running app and
// the real database. Needs the throwaway logins from README "Testing"
// (e2e-admin@, e2e-res@, e2e-ops@, e2e-mkt@ example.invalid). Everything it
// creates is named "E2E ...".
//
//   BASE_URL=http://localhost:3100 npx tsx e2e/home.mts

import { mkdirSync, readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { chromium, type Browser, type Page } from "playwright-core";
import { cairoHour, greetingForHour, quoteForDate } from "../src/lib/home";

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const PASS = process.env.E2E_PASSWORD ?? "E2e-Test-Pass-7731";
const ADMIN = "e2e-admin@example.invalid";
const RES = "e2e-res@example.invalid";
const OPS = "e2e-ops@example.invalid";
const MKT = "e2e-mkt@example.invalid";
const OUT = "e2e/output";
mkdirSync(OUT, { recursive: true });

const env = Object.fromEntries(
  readFileSync(".env.local", "utf8")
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
  await page.waitForTimeout(1500);
  await page.waitForLoadState("networkidle");
}
async function signIn(page: Page, email: string) {
  await page.goto(`${BASE}/login`);
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', PASS);
  await settle(page, 'button[type="submit"]');
}
const openAll = (page: Page) => page.evaluate(() => document.querySelectorAll("details").forEach((d) => (d.open = true)));
async function home(page: Page) {
  await page.goto(`${BASE}/home`);
  await page.waitForLoadState("networkidle");
}
const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

const browser: Browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--no-sandbox"] });
const pages = new Map<string, Page>();
async function as(email: string): Promise<Page> {
  let p = pages.get(email);
  if (!p) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    p = await ctx.newPage();
    await signIn(p, email);
    pages.set(email, p);
  }
  return p;
}

console.log(`Home page test against ${BASE}`);

await step("a signed-out visitor is sent to the login page", async () => {
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  await p.goto(`${BASE}/home`);
  expect(new URL(p.url()).pathname === "/login", `landed on ${p.url()}`);
  await ctx.close();
});

await step("signing in lands on Home, with the Home link first in the menu", async () => {
  const p = await as(ADMIN);
  expect(new URL(p.url()).pathname === "/home", `landed on ${p.url()}`);
  const first = await p.locator('nav[aria-label="Main"] a').first().textContent();
  expect(first?.trim() === "Home", `first link is ${first}`);
});

await step("the welcome card shows the greeting, first name and department from the account", async () => {
  const p = await as(ADMIN);
  await home(p);
  const t = await body(p);
  expect(t.includes(greetingForHour(cairoHour())), `no greeting "${greetingForHour(cairoHour())}"`);
  expect((await p.locator('[data-testid="welcome-name"]').textContent())?.trim() === "E2E", "first name wrong");
  expect((await p.locator('[data-testid="welcome-role"]').textContent())?.trim() === "Management", "department wrong");
  expect((await p.locator('[data-testid="avatar-initials"]').textContent())?.trim() === "EA", "initials wrong");
});

await step("everyone sees the same quote of the day", async () => {
  const want = quoteForDate(today);
  for (const who of [ADMIN, RES, OPS, MKT]) {
    const p = await as(who);
    await home(p);
    const q = (await p.locator('[data-testid="daily-quote"]').textContent())?.replace(/[“”]/g, "").trim();
    expect(q === want, `${who} sees "${q}"`);
  }
});

await step("the vision starts empty and invites management", async () => {
  const p = await as(ADMIN);
  await home(p);
  expect(await p.locator('[data-testid="vision-empty"]').count(), "no empty-state");
  const r = await as(RES);
  await home(r);
  expect((await body(r)).includes("Management will share the 2027 vision"), "employee empty-state wrong");
});

await step("management writes the vision and everyone sees it; others get no editor", async () => {
  const p = await as(ADMIN);
  await home(p);
  await openAll(p);
  await p.fill('#vision input[name="title"]', "E2E vision headline");
  await p.fill('#vision textarea[name="body"]', "E2E vision body text.");
  await settle(p, '#vision button[type="submit"]');
  expect((await body(p)).includes("Vision saved."), "no confirmation");
  for (const who of [RES, OPS, MKT]) {
    const e = await as(who);
    await home(e);
    const t = await body(e);
    expect(t.includes("E2E vision headline") && t.includes("E2E vision body text."), `${who} cannot see the vision`);
    expect(!t.includes("Edit the vision") && (await e.locator("#vision form").count()) === 0, `${who} has a vision editor`);
  }
});

await step("an admin sets a job title on the Team page and it shows on that person's Home", async () => {
  const p = await as(ADMIN);
  await p.goto(`${BASE}/team`);
  const row = p.locator('li:has-text("e2e-res@example.invalid")');
  await row.locator('input[name="job_title"]').fill("E2E Reservations Lead");
  await Promise.all([p.waitForResponse((r) => r.request().method() === "POST"), row.locator('button:has-text("Save title")').click()]);
  await p.waitForLoadState("networkidle");
  const r = await as(RES);
  await home(r);
  const role = (await r.locator('[data-testid="welcome-role"]').textContent())?.trim();
  expect(role === "E2E Reservations Lead · Reservations", `role line is "${role}"`);
});

await step("a person uploads their own photo, which is stored small and shown on Home", async () => {
  const r = await as(RES);
  await home(r);
  const png = await r.evaluate(async () => {
    const c = document.createElement("canvas");
    c.width = 1600;
    c.height = 1000;
    const x = c.getContext("2d")!;
    x.fillStyle = "#7fb7e6";
    x.fillRect(0, 0, 1600, 1000);
    x.fillStyle = "#f4d6a0";
    x.fillRect(600, 200, 400, 600);
    return c.toDataURL("image/png").split(",")[1];
  });
  await r.setInputFiles('[data-testid="avatar-input"]', { name: "me.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  await r.waitForSelector('[data-testid="avatar-img"]', { timeout: 15000 });
  const size = await r.evaluate(async () => {
    const img = document.querySelector<HTMLImageElement>('[data-testid="avatar-img"]')!;
    const res = await fetch(img.src);
    const blob = await res.blob();
    return { bytes: blob.size, w: img.naturalWidth, h: img.naturalHeight, type: blob.type };
  });
  expect(size.w === 400 && size.h === 400, `photo is ${size.w}x${size.h}`);
  expect(size.bytes < 200 * 1024, `photo is ${size.bytes} bytes`);
  expect(size.type === "image/jpeg", `type ${size.type}`);
  await r.screenshot({ path: `${OUT}/home-res.png`, fullPage: true });
});

await step("the photo is private: its address without a signed link is refused", async () => {
  const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  const list = await sb.storage.from("ee-avatars").list();
  expect((list.data ?? []).length === 0, "an anonymous caller can list photos");
  const raw = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/ee-avatars/x/avatar.jpg`);
  expect(raw.status >= 400, `public URL answered ${raw.status}`);
});

// ---- Objectives --------------------------------------------------------------
await step("management creates objectives for the company, a department and one person", async () => {
  const p = await as(ADMIN);
  await home(p);
  await openAll(p);
  const make = async (title: string, audience: string, person?: string, due?: string) => {
    await p.fill('#objectives input[name="title"]', title);
    await p.fill('#objectives textarea[name="body"]', "E2E description");
    if (due) await p.fill('#objectives input[name="due_on"]', due);
    await p.selectOption('#objectives select[name="audience"]', audience);
    if (person) await p.selectOption('#objectives select[name="person"]', { label: person });
    await settle(p, '#objectives form:has(input[name="title"]) button[type="submit"]');
    { const t = await body(p); expect(t.includes("Objective added."), `${title}: no confirmation (${p.url()}) ${t.slice(150, 330)}`); }
    await openAll(p);
  };
  await make("E2E Co objective", "everyone", undefined, addDays(today, 3));
  await make("E2E Marketing objective", "dept:marketing");
  await make("E2E Ops person objective", "person", "E2E Ops");
  await make("E2E Overdue objective", "everyone", undefined, addDays(today, -2));
});

await step("each person sees only the objectives meant for them", async () => {
  const seen = async (who: string) => {
    const p = await as(who);
    await home(p);
    return await p.locator('[data-testid="objective"]').allTextContents();
  };
  const has = (list: string[], t: string) => list.some((x) => x.includes(t));
  const res = await seen(RES), mkt = await seen(MKT), ops = await seen(OPS);
  expect(has(res, "E2E Co objective") && !has(res, "E2E Marketing objective") && !has(res, "E2E Ops person"), "reservations sees the wrong set");
  expect(has(mkt, "E2E Co objective") && has(mkt, "E2E Marketing objective") && !has(mkt, "E2E Ops person"), "marketing sees the wrong set");
  expect(has(ops, "E2E Co objective") && has(ops, "E2E Ops person objective") && !has(ops, "E2E Marketing objective"), "operations sees the wrong set");
  expect(has(res, "Overdue"), "an overdue objective is not marked");
});

await step("an employee ticks and unticks their own objective, and management sees the count", async () => {
  const r = await as(RES);
  await home(r);
  const card = r.locator('[data-testid="objective"]:has-text("E2E Co objective")');
  await Promise.all([r.waitForResponse((x) => x.request().method() === "POST"), card.locator('button:has-text("Mark done")').click()]);
  await r.waitForLoadState("networkidle");
  await r.waitForTimeout(1500);
  expect((await r.locator('[data-testid="objective"]:has-text("E2E Co objective")').textContent())?.includes("Done"), "not shown as done");
  const a = await as(ADMIN);
  await home(a);
  const t = (await a.locator('[data-testid="objective"]:has-text("E2E Co objective")').textContent()) ?? "";
  expect(/1 of \d+ done/.test(t), `admin sees "${t}"`);
  await Promise.all([r.waitForResponse((x) => x.request().method() === "POST"), r.locator('[data-testid="objective"]:has-text("E2E Co objective") button:has-text("Undo")').click()]);
  await r.waitForLoadState("networkidle");
  await r.waitForTimeout(1500);
  await a.reload();
  await a.waitForLoadState("networkidle");
  const t2 = (await a.locator('[data-testid="objective"]:has-text("E2E Co objective")').textContent()) ?? "";
  expect(/0 of \d+ done/.test(t2), `after undo admin sees "${t2}"`);
});

await step("an employee cannot tick someone else's objective, and has no way to add or close one", async () => {
  const r = await as(RES);
  await home(r);
  const t = await body(r);
  expect(!t.includes("Add an objective"), "an employee sees the add form");
  expect((await r.locator('#objectives button:has-text("Close")').count()) === 0, "an employee sees a Close button");
  // Straight to the database as that employee: all of these must be refused.
  const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  await sb.auth.signInWithPassword({ email: RES, password: PASS });
  const ins = await sb.from("ee_objectives").insert({ title: "E2E sneaky", scope: "company" });
  expect(ins.error, "an employee could insert an objective");
  const { data: marketing } = await sb.from("ee_objectives").select("id").eq("title", "E2E Marketing objective");
  expect((marketing ?? []).length === 0, "an employee can read another team's objective");
  const { data: other } = await createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY).from("ee_objectives").select("id");
  expect((other ?? []).length === 0, "an anonymous caller can read objectives");
});

await step("management closes an objective and it disappears for the team", async () => {
  const a = await as(ADMIN);
  await home(a);
  await Promise.all([a.waitForResponse((x) => x.request().method() === "POST"), a.locator('[data-testid="objective"]:has-text("E2E Overdue objective") button:has-text("Close")').click()]);
  await a.waitForLoadState("networkidle");
  const r = await as(RES);
  await home(r);
  expect(!(await body(r)).includes("E2E Overdue objective"), "a closed objective is still shown");
});

// ---- Announcements -----------------------------------------------------------
await step("management posts announcements to everyone, a department and selected people", async () => {
  const p = await as(ADMIN);
  await home(p);
  await openAll(p);
  const post = async (title: string, audience: string, important: boolean, ticks: string[] = []) => {
    await p.fill('#announcements input[name="title"]', title);
    await p.fill('#announcements textarea[name="body"]', "E2E message body");
    if (important) await p.check('#announcements input[name="important"]');
    await p.selectOption('#announcements select[name="audience"]', audience);
    for (const n of ticks) await p.check(`#announcements label:has-text("${n}") input[name="people"]`);
    await settle(p, '#announcements form:has(input[name="title"]) button[type="submit"]');
    expect((await body(p)).includes("Announcement published."), `${title}: no confirmation`);
    await openAll(p);
  };
  await post("E2E Everyone notice", "everyone", true);
  await post("E2E Marketing notice", "dept:marketing", false);
  await post("E2E Selected notice", "people", false, ["E2E Res"]);
});

await step("each person sees only announcements meant for them, and important ones stand out", async () => {
  const t = async (who: string) => {
    const p = await as(who);
    await home(p);
    return await body(p);
  };
  const res = await t(RES), mkt = await t(MKT), ops = await t(OPS);
  expect(res.includes("E2E Everyone notice") && res.includes("E2E Selected notice") && !res.includes("E2E Marketing notice"), "reservations sees the wrong set");
  expect(mkt.includes("E2E Everyone notice") && mkt.includes("E2E Marketing notice") && !mkt.includes("E2E Selected notice"), "marketing sees the wrong set");
  expect(ops.includes("E2E Everyone notice") && !ops.includes("E2E Marketing notice") && !ops.includes("E2E Selected notice"), "operations sees the wrong set");
  const o = await as(OPS);
  expect((await o.locator('[data-testid="announcement-important"]').count()) === 1, "important announcement not distinguished");
  expect((await o.locator('[data-testid="announcement-important"]').textContent())?.includes("Important"), "no Important badge");
});

await step("management can remove an announcement from the page; employees cannot", async () => {
  const r = await as(RES);
  await home(r);
  expect((await r.locator('#announcements button:has-text("Remove from page")').count()) === 0, "an employee sees a remove button");
  const a = await as(ADMIN);
  await home(a);
  await Promise.all([a.waitForResponse((x) => x.request().method() === "POST"), a.locator('li:has-text("E2E Selected notice") button:has-text("Remove from page")').click()]);
  await a.waitForLoadState("networkidle");
  await home(r);
  expect(!(await body(r)).includes("E2E Selected notice"), "a removed announcement is still shown");
});

// ---- Missions ----------------------------------------------------------------
const mission = (p: Page, t: string) => p.locator(`[data-testid="mission"]:has-text("${t}")`);
async function press(p: Page, locator: ReturnType<Page["locator"]>) {
  await Promise.all([p.waitForResponse((x) => x.request().method() === "POST"), locator.click()]);
  await p.waitForLoadState("networkidle");
  await p.waitForTimeout(1500);
}

await step("management creates a mission with a bonus, a deadline and one place", async () => {
  const p = await as(ADMIN);
  await home(p);
  await openAll(p);
  await p.fill('#missions input[name="title"]', "E2E Mission A");
  await p.fill('#missions textarea[name="body"]', "E2E mission description");
  await p.fill('#missions input[name="bonus"]', "500");
  await p.fill('#missions input[name="deadline"]', addDays(today, 10));
  await settle(p, '#missions form:has(input[name="title"]) button[type="submit"]');
  expect((await body(p)).includes("Mission published."), "no confirmation");
  const t = (await mission(p, "E2E Mission A").textContent()) ?? "";
  expect(t.includes("EGP 500") && t.includes("0 of 1 taken"), `card says "${t}"`);
  await openAll(p);
  await p.fill('#missions input[name="title"]', "E2E Mission B");
  await p.fill('#missions input[name="bonus"]', "");
  await p.selectOption('#missions select[name="audience"]', "dept:operations");
  await settle(p, '#missions form:has(input[name="title"]) button[type="submit"]');
  expect((await body(p)).includes("Mission published."), "second mission: no confirmation");
});

await step("a mission for one department is invisible to the others", async () => {
  const m = await as(MKT);
  await home(m);
  expect((await mission(m, "E2E Mission A").count()) === 1 && (await mission(m, "E2E Mission B").count()) === 0, "marketing sees the wrong missions");
  const o = await as(OPS);
  await home(o);
  expect((await mission(o, "E2E Mission B").count()) === 1, "operations cannot see its own mission");
});

await step("showing interest does not take a place; taking one does, and the limit holds", async () => {
  const r = await as(RES);
  await home(r);
  await press(r, mission(r, "E2E Mission A").locator('button:has-text("interested")'));
  expect((await mission(r, "E2E Mission A").textContent())?.includes("0 of 1 taken"), "interest took a place");
  const o = await as(OPS);
  await home(o);
  await press(o, mission(o, "E2E Mission A").locator('button:has-text("Take it")'));
  expect((await mission(o, "E2E Mission A").textContent())?.includes("1 of 1 taken"), "taking did not count");
  await home(r);
  const t = (await mission(r, "E2E Mission A").textContent()) ?? "";
  expect(t.includes("All places are taken") && !t.includes("Take it"), `second person is still offered it: "${t}"`);
  // Even by going straight to the database as the second person.
  const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  await sb.auth.signInWithPassword({ email: RES, password: PASS });
  const { data: m } = await sb.from("ee_missions").select("id").eq("title", "E2E Mission A").single();
  const take = await sb.rpc("ee_mission_claim", { p_mission: m!.id, p_action: "accepted" });
  expect(take.error, "the database let a second person take a one-place mission");
});

await step("a person hands in a mission, and management approves it", async () => {
  const o = await as(OPS);
  await home(o);
  await o.fill('[data-testid="mission"]:has-text("E2E Mission A") textarea[name="note"]', "E2E done, see photos");
  await press(o, mission(o, "E2E Mission A").locator('button:has-text("Hand in for review")'));
  expect((await mission(o, "E2E Mission A").textContent())?.includes("Waiting for review"), "not waiting for review");
  const a = await as(ADMIN);
  await home(a);
  const t = (await mission(a, "E2E Mission A").textContent()) ?? "";
  expect(t.includes("E2E Ops") && t.includes("E2E done, see photos"), `admin sees "${t}"`);
  await press(a, mission(a, "E2E Mission A").locator('button:has-text("Approve")'));
  expect((await mission(a, "E2E Mission A").textContent())?.includes("Bonus not paid yet"), "no unpaid-bonus marker");
});

await step("management confirms the bonus was paid, and the employee sees it", async () => {
  const a = await as(ADMIN);
  await press(a, mission(a, "E2E Mission A").locator('button:has-text("Mark bonus as paid")'));
  expect((await mission(a, "E2E Mission A").textContent())?.includes("Bonus paid"), "not marked paid");
  const o = await as(OPS);
  await home(o);
  expect((await mission(o, "E2E Mission A").textContent())?.includes("Your bonus has been paid"), "the employee is not told");
  await press(a, mission(a, "E2E Mission A").locator('button:has-text("Mark as not paid")'));
  expect((await mission(a, "E2E Mission A").textContent())?.includes("Bonus not paid yet"), "paid cannot be undone");
});

await step("sending a mission back needs a note and lets the person hand it in again", async () => {
  const o = await as(OPS);
  await home(o);
  await press(o, mission(o, "E2E Mission B").locator('button:has-text("Take it")'));
  await press(o, mission(o, "E2E Mission B").locator('button:has-text("Hand in for review")'));
  const a = await as(ADMIN);
  await home(a);
  await press(a, mission(a, "E2E Mission B").locator('button:has-text("Send back")'));
  expect((await mission(a, "E2E Mission B").textContent())?.includes("Waiting for review"), "sent back without a note");
  await a.fill('[data-testid="mission"]:has-text("E2E Mission B") input[name="note"]', "E2E please add the receipt");
  await press(a, mission(a, "E2E Mission B").locator('button:has-text("Send back")'));
  await home(o);
  const t = (await mission(o, "E2E Mission B").textContent()) ?? "";
  expect(t.includes("E2E please add the receipt") && t.includes("Hand in again"), `employee sees "${t}"`);
  await press(o, mission(o, "E2E Mission B").locator('button:has-text("Hand in again")'));
  expect((await mission(o, "E2E Mission B").textContent())?.includes("Waiting for review"), "not resubmitted");
});

await step("an employee cannot approve, pay or edit missions", async () => {
  const o = await as(OPS);
  await home(o);
  const t = await body(o);
  expect(!t.includes("Create a mission") && (await o.locator('#missions button:has-text("Approve"), #missions button:has-text("Mark bonus as paid"), #missions button:has-text("Close mission"), #missions button:has-text("Send back")').count()) === 0, "management controls are visible to an employee");
  const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  await sb.auth.signInWithPassword({ email: OPS, password: PASS });
  const { data: m } = await sb.from("ee_missions").select("id").eq("title", "E2E Mission A").single();
  const me = (await sb.auth.getUser()).data.user!.id;
  expect((await sb.rpc("ee_mission_review", { p_mission: m!.id, p_user: me, p_approve: true, p_note: "" })).error, "an employee could review");
  expect((await sb.rpc("ee_mission_bonus_paid", { p_mission: m!.id, p_user: me, p_paid: true })).error, "an employee could mark a bonus paid");
  const upd = await sb.from("ee_mission_claims").update({ state: "approved" }).eq("mission_id", m!.id).select();
  expect(upd.error || (upd.data ?? []).length === 0, "an employee could write a claim directly");
});

await step("management closes a mission and it leaves the employees' view", async () => {
  const a = await as(ADMIN);
  await home(a);
  await press(a, mission(a, "E2E Mission B").locator('button:has-text("Close mission")'));
  const m = await as(MKT);
  await home(m);
  expect((await mission(m, "E2E Mission B").count()) === 0, "closed mission still shown to others");
});

// ---- Events and quick links ---------------------------------------------------
await step("management adds an event that everyone sees; only management can add or remove", async () => {
  const a = await as(ADMIN);
  await home(a);
  await openAll(a);
  await a.fill('#events input[name="title"]', "E2E Team dinner");
  await a.fill('#events input[name="starts_on"]', addDays(today, 5));
  await a.fill('#events input[name="note"]', "E2E at the Nile");
  await settle(a, '#events form:has(input[name="title"]) button[type="submit"]');
  expect((await body(a)).includes("Event added."), "no confirmation");
  const m = await as(MKT);
  await home(m);
  const t = await body(m);
  expect(t.includes("E2E Team dinner") && t.includes("E2E at the Nile"), "event not shown");
  expect(!t.includes("Add an event") && (await m.locator('#events button:has-text("Remove")').count()) === 0, "employee sees event controls");
});

await step("quick links follow the role: Marketing gets no bookings links, Admin gets Team", async () => {
  const links = async (who: string) => {
    const p = await as(who);
    await home(p);
    return (await p.locator("#links a").allTextContents()).join("|");
  };
  const mkt = await links(MKT), ops = await links(OPS), admin = await links(ADMIN);
  expect(!/Customers|Leads|Dashboard|Follow-ups|Team/.test(mkt) && mkt.includes("Calendar") && mkt.includes("Completed Services"), `marketing links: ${mkt}`);
  expect(ops.includes("Leads") && ops.includes("Calendar") && !ops.includes("Team") && !ops.includes("Customers"), `operations links: ${ops}`);
  expect(admin.includes("Team") && admin.includes("Customers") && admin.includes("Completed Services"), `admin links: ${admin}`);
});

await step("the booking dashboard at / is untouched", async () => {
  const a = await as(ADMIN);
  await a.goto(`${BASE}/`);
  expect(new URL(a.url()).pathname === "/", `went to ${a.url()}`);
  const m = await as(MKT);
  await m.goto(`${BASE}/`);
  expect(new URL(m.url()).pathname === "/home", `marketing went to ${m.url()}`);
});

await step("on a 375px phone the page stacks in one column with no sideways scroll", async () => {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 800 }, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  await signIn(p, ADMIN);
  await home(p);
  const m = await p.evaluate(() => {
    const tiles = [...document.querySelectorAll("main section")].map((s) => s.getBoundingClientRect());
    return { scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth, lefts: [...new Set(tiles.map((t) => Math.round(t.left)))], n: tiles.length };
  });
  expect(m.scrollW <= m.innerW, `page is ${m.scrollW}px wide on a ${m.innerW}px screen`);
  expect(m.lefts.length === 1 && m.n >= 7, `tiles not stacked: ${JSON.stringify(m)}`);
  await p.screenshot({ path: `${OUT}/home-phone.png`, fullPage: true });
  await ctx.close();
});

await step("on a desktop the cards sit side by side in an uneven grid", async () => {
  const a = await as(ADMIN);
  await home(a);
  const tiles = await a.evaluate(() => [...document.querySelectorAll("main section")].map((s) => { const r = s.getBoundingClientRect(); return { w: Math.round(r.width), l: Math.round(r.left), t: Math.round(r.top) }; }));
  const widths = new Set(tiles.map((t) => Math.round(t.w / 20)));
  expect(widths.size >= 3, `cards are all the same width: ${JSON.stringify(tiles.map((t) => t.w))}`);
  expect(new Set(tiles.map((t) => t.t)).size < tiles.length, "no two cards share a row");
  await a.screenshot({ path: `${OUT}/home-desktop.png`, fullPage: true });
});

await browser.close();
console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) {
  console.log("Failed:\n - " + failures.join("\n - "));
  process.exit(1);
}
