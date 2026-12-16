// End-to-end test for lead analytics (Phase 10): a real browser against the running app and the real database.
// Needs the throwaway logins from README "Testing".
//
// It makes one inquiry of its own (unique service name) and closes it, so it can be re-run as often as you like
// WITHOUT resetting anything. The numbers on the page are checked against an independent count from the database.
//
//   BASE_URL=http://localhost:3100 npx tsx e2e/analytics.mts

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
const cairoToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const shift = (d: string, n: number) => { const [y, m, dd] = d.split("-").map(Number); return new Date(Date.UTC(y, m - 1, dd + n)).toISOString().slice(0, 10); };
const TODAY = cairoToday();
const FROM = shift(TODAY, -89);

const num = async (page: Page, id: string) => Number((await page.locator(`[data-testid="${id}"]`).first().innerText()).trim());
async function summary(page: Page) {
  return { total: await num(page, "an-total"), converted: await num(page, "an-converted"), lost: await num(page, "an-lost"), open: await num(page, "an-open") };
}
async function speedMeasured(page: Page, id: string) {
  const t = (await page.locator(`[data-testid="${id}-counts"]`).innerText()).replace(/\s+/g, " ");
  return { measured: Number((t.match(/(\d+) measured/) ?? [])[1]), noAnswer: Number((t.match(/(\d+) not answered/) ?? [])[1] ?? 0) };
}
/** The same numbers, counted separately straight from the database: not by the page's own code. */
async function truth(db: Awaited<ReturnType<typeof dbAs>>, from: string, to: string, owner: "all" | "none" | string = "all") {
  const rows: Array<{ id: string; status: string; booking_id: string | null; assigned_to: string | null }> = [];
  for (let off = 0; ; off += 1000) {
    let q = db.from("ee_leads").select("id, status, booking_id, assigned_to").gte("request_date", from).lte("request_date", to).order("id").range(off, off + 999);
    if (owner === "none") q = q.is("assigned_to", null);
    else if (owner !== "all") q = q.eq("assigned_to", owner);
    const r = await q;
    if (r.error) throw new Error(`leads: ${r.error.message}`);
    rows.push(...r.data);
    if (r.data.length < 1000) break;
  }
  const ids = [...new Set(rows.map((r) => r.booking_id).filter((x): x is string => !!x))];
  const status = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 100) {
    const b = await db.from("ee_bookings").select("id, status").in("id", ids.slice(i, i + 100));
    if (b.error) throw new Error(`bookings: ${b.error.message}`);
    for (const x of b.data) status.set(x.id, x.status);
  }
  let converted = 0, lost = 0, open = 0;
  for (const r of rows) {
    const b = r.booking_id ? status.get(r.booking_id) : undefined;
    if (b === "confirmed" || b === "completed") converted += 1;
    else if (b === "cancelled") lost += 1;
    else if (!b && r.status === "closed") lost += 1;
    else open += 1;
  }
  return { total: rows.length, converted, lost, open };
}

const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--no-sandbox"] });
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  ctx.setDefaultTimeout(15000);
  const page = await ctx.newPage();
  const resId = await userId(RES);
  const admin = await dbAs(ADMIN);
  const SVC = `E2E Svc ${RUN}`;
  const REASON = `E2E reason ${RUN}`;

  console.log("Admin sees the analytics");
  await signIn(page, ADMIN);
  await step("My Desk offers 'Lead analytics' to Admin, and it opens with every section", async () => {
    await go(page, "/desk");
    expect((await page.locator('a[href="/desk/analytics"]').count()) >= 1, "no Lead analytics shortcut");
    await go(page, "/desk/analytics");
    for (const id of ["analytics-summary", "an-platform", "an-service", "an-employee", "an-speed", "analytics-filters", "analytics-range"]) {
      expect((await page.locator(`[data-testid="${id}"]`).count()) >= 1, `missing ${id}`);
    }
    expect((await page.locator('[data-testid="analytics-failed"]').count()) === 0, "a part could not be loaded");
    expect((await page.locator('[data-testid="analytics-truncated"]').count()) === 0, "range cut off");
  });
  await step("the totals match an independent count from the database (last 90 days, everyone)", async () => {
    await go(page, "/desk/analytics");
    const s = await summary(page);
    const t = await truth(admin, FROM, TODAY);
    expect(s.total === t.total && s.converted === t.converted && s.lost === t.lost && s.open === t.open, `page ${JSON.stringify(s)}, database ${JSON.stringify(t)}`);
    expect(s.converted + s.lost + s.open === s.total, "outcomes do not add up to the total");
  });
  await step("the conversion line shows its counts, or says too few / n/a, and never a bare percentage", async () => {
    const rate = (await page.locator('[data-testid="an-rate"]').innerText()).trim();
    const counts = (await page.locator('[data-testid="an-rate-counts"]').innerText()).trim();
    const s = await summary(page);
    const finished = s.converted + s.lost;
    if (finished === 0) expect(rate === "n/a", `rate ${rate}`);
    else if (finished < 10) expect(/too few/i.test(rate), `rate ${rate} with ${finished} finished`);
    else expect(/^\d+%$/.test(rate), `rate ${rate}`);
    expect(finished === 0 ? /no finished/.test(counts) : new RegExp(`${s.converted} of ${finished} finished`).test(counts), `counts: ${counts}`);
  });
  await step("people are listed A to Z with 'Nobody yet' last", async () => {
    const labels = await page.locator('[data-testid="an-employee-row"]').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.label ?? ""));
    expect(labels.length >= 1, "no owner rows");
    const named = labels.filter((l) => l !== "Nobody yet");
    expect(named.join("|") === [...named].sort((a, b) => a.localeCompare(b)).join("|"), `not A to Z: ${labels.join(", ")}`);
    expect(labels.indexOf("Nobody yet") === -1 || labels.indexOf("Nobody yet") === labels.length - 1, "Nobody yet is not last");
  });

  console.log("An inquiry of its own, followed through");
  let leadId = "";
  let before = { s: { total: 0, converted: 0, lost: 0, open: 0 }, measured: 0, fu: 0 };
  const followupsOf = async (name: string) => {
    const el = page.locator('[data-testid="an-followup"]', { hasText: name });
    return (await el.count()) ? Number((await el.first().innerText()).replace(/\D+/g, " ").trim().split(" ").pop()) : 0;
  };
  await step("note the numbers before", async () => {
    await go(page, "/desk/analytics");
    before = { s: await summary(page), measured: (await speedMeasured(page, "an-response")).measured, fu: await followupsOf("E2E Res") };
  });
  await step("Reservations records an inquiry that arrived 2 hours ago and answers it", async () => {
    const res = await dbAs(RES);
    const arrived = new Date(Date.now() - 2 * 3600000).toISOString();
    const l = await res.rpc("ee_intake", { p: { name: `E2E Analytics Lea ${RUN}`, phone: `+2010${RUN_NUM}9`, platform: "WhatsApp", interested_in: SVC, received_at: arrived, next_followup_on: shift(TODAY, 30) } });
    expect(!l.error, `intake: ${l.error?.message}`);
    leadId = (l.data as { lead_id: string }).lead_id;
    const f = await res.rpc("ee_log_followup", { p_lead: leadId, p_done_on: TODAY, p_note: "E2E analytics answer", p_itinerary: null, p_next: shift(TODAY, 30) });
    expect(!f.error, `followup: ${f.error?.message}`);
  });
  await step("it shows up: one more inquiry, still open, its own service row, one more measured answer, one more follow-up for Reservations", async () => {
    await go(page, "/desk/analytics");
    const s = await summary(page);
    expect(s.total === before.s.total + 1 && s.open === before.s.open + 1 && s.lost === before.s.lost && s.converted === before.s.converted, `before ${JSON.stringify(before.s)} after ${JSON.stringify(s)}`);
    const row = page.locator(`[data-testid="an-service-row"][data-label="${SVC}"]`);
    expect((await row.count()) === 1, "no service row");
    const t = (await row.innerText()).replace(/\s+/g, " ");
    expect(/1 inquiry/.test(t) && /0 booked · 0 lost · 1 open/.test(t) && /n\/a/.test(t), `row: ${t}`);
    const m = (await speedMeasured(page, "an-response")).measured;
    expect(m === before.measured + 1, `measured ${before.measured} -> ${m}`);
    expect((await followupsOf("E2E Res")) === before.fu + 1, "follow-up count did not go up by one");
    const median = (await page.locator('[data-testid="an-response-value"]').innerText()).trim();
    expect(/^(\d+ (minutes?|hours?)|\d+ days)$/.test(median), `median ${median}`);
  });
  await step("closing it with a reason moves it to Lost, and the reason is listed", async () => {
    const res = await dbAs(RES);
    const c = await res.rpc("ee_close_lead", { p_lead: leadId, p_reason: REASON });
    expect(!c.error, `close: ${c.error?.message}`);
    await go(page, "/desk/analytics");
    const s = await summary(page);
    expect(s.total === before.s.total + 1 && s.lost === before.s.lost + 1 && s.open === before.s.open, `before ${JSON.stringify(before.s)} after ${JSON.stringify(s)}`);
    const t = (await page.locator(`[data-testid="an-service-row"][data-label="${SVC}"]`).innerText()).replace(/\s+/g, " ");
    expect(/0 booked · 1 lost · 0 open/.test(t) && /0%|too few/.test(t), `row: ${t}`);
    const reason = page.locator('[data-testid="an-reason"]', { hasText: REASON });
    expect((await reason.count()) === 1 && /1$/.test((await reason.innerText()).trim()), "reason not listed once");
  });

  console.log("Filters");
  await step("filtering by owner shows only that person's inquiries, matching the database", async () => {
    await go(page, `/desk/analytics?owner=${resId}`);
    const s = await summary(page);
    const t = await truth(admin, FROM, TODAY, resId);
    expect(s.total === t.total && s.converted === t.converted && s.lost === t.lost && s.open === t.open, `page ${JSON.stringify(s)}, database ${JSON.stringify(t)}`);
    const labels = await page.locator('[data-testid="an-employee-row"]').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.label ?? ""));
    expect(labels.length === 1 && labels[0] === "E2E Res", `owner rows: ${labels.join(", ")}`);
  });
  await step("'Nobody yet' and a date range narrower than the data match the database too", async () => {
    await go(page, "/desk/analytics?owner=none");
    const s = await summary(page);
    const t = await truth(admin, FROM, TODAY, "none");
    expect(s.total === t.total && s.open === t.open && s.lost === t.lost && s.converted === t.converted, `page ${JSON.stringify(s)}, database ${JSON.stringify(t)}`);
    await go(page, `/desk/analytics?from=${TODAY}&to=${TODAY}`);
    const day = await summary(page);
    const td = await truth(admin, TODAY, TODAY);
    expect(day.total === td.total && day.lost === td.lost && day.open === td.open && day.converted === td.converted, `today: page ${JSON.stringify(day)}, database ${JSON.stringify(td)}`);
    expect(day.total >= 1, "today's own inquiry is not counted");
  });
  await step("a backwards range and a huge range are corrected, and the page says so", async () => {
    await go(page, `/desk/analytics?from=${TODAY}&to=${FROM}`);
    expect((await page.locator('[data-testid="analytics-notice"]').count()) === 1, "no notice for a backwards range");
    await go(page, `/desk/analytics?from=2015-01-01&to=${TODAY}`);
    expect((await page.locator('[data-testid="analytics-notice"]').count()) === 1, "no notice for a huge range");
    await go(page, "/desk/analytics?from=garbage&owner=%27%3B--");
    expect((await page.locator('[data-testid="analytics-failed"]').count()) === 0 && (await page.locator('[data-testid="an-total"]').count()) === 1, "a garbage address broke the page");
  });
  await step("no money is shown, and the page says why", async () => {
    await go(page, "/desk/analytics");
    const t = await bodyText(page);
    expect(!/\bUSD\b|\$\s?\d|\bprofit\b|\bmargin\b/i.test(t.replace(/no money figures[^.]*\./i, "").replace(/\(value, cost, profit\)/i, "")), "a money figure is on the page");
    expect(/no money figures/i.test(t), "the page does not say why there is no money");
    expect(/not ranked/i.test(t), "no 'not ranked' note");
  });

  console.log("Who can open it");
  await step("the Inspector can open it; Reservations, Operations, Marketing and Photo Editor are sent back to My Desk", async () => {
    await signIn(page, INSP);
    await go(page, "/desk/analytics");
    expect(new URL(page.url()).pathname === "/desk/analytics" && (await page.locator('[data-testid="an-total"]').count()) === 1, "Inspector could not open it");
    for (const who of [RES, OPS, MKT, PHOTO]) {
      await signIn(page, who);
      await go(page, "/desk/analytics");
      expect(new URL(page.url()).pathname === "/desk", `${who} stayed on ${new URL(page.url()).pathname}`);
      expect((await page.locator('a[href="/desk/analytics"]').count()) === 0, `${who} is offered the shortcut`);
    }
  });

  console.log("Phone layout");
  await step("the analytics page does not scroll sideways on a phone", async () => {
    const phone = await browser.newContext({ viewport: { width: 390, height: 800 } });
    phone.setDefaultTimeout(15000);
    const p = await phone.newPage();
    await signIn(p, ADMIN);
    await go(p, "/desk/analytics");
    const wide = await p.evaluate("document.documentElement.scrollWidth > window.innerWidth + 1");
    expect(!wide, "scrolls sideways at 390px");
    await p.screenshot({ path: "e2e/output/analytics-phone.png", fullPage: true });
    await phone.close();
  });
  await signIn(page, ADMIN);
  await go(page, "/desk/analytics");
  await page.screenshot({ path: "e2e/output/analytics.png", fullPage: true });
} finally {
  await browser.close();
}
console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) console.log(`failed: ${failures.join(" | ")}`);
process.exit(failures.length ? 1 : 0);
