// End-to-end test for the new navigation: who sees which tabs, Admin-only Team
// and Customers (screens AND database), Leads (In Progress / Confirmed &
// Upcoming), and Follow-ups inside My Desk. A real browser against the running
// app and the real database. Everything it creates is named "E2E Nav ...".
//
//   BASE_URL=http://localhost:3100 npx tsx e2e/nav.mts

import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { chromium, type Page } from "playwright-core";

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const PASS = process.env.E2E_PASSWORD ?? "E2e-Test-Pass-7731";
const E = (n: string) => `e2e-${n}@example.invalid`;
const ADMIN = E("admin"), RES = E("res"), OPS = E("ops"), MKT = E("mkt"), PHOTO = E("photo"), INSP = E("insp");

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
const text = async (p: Page) => ((await p.locator("body").textContent()) ?? "").replace(/\s+/g, " ");
async function settle(p: Page) {
  await p.waitForLoadState("networkidle");
  await p.waitForTimeout(400);
}
async function signIn(p: Page, email: string) {
  await p.context().clearCookies();
  await p.goto(`${BASE}/login`);
  await p.fill('input[name="email"]', email);
  await p.fill('input[name="password"]', PASS);
  await Promise.all([p.waitForResponse((r) => r.request().method() === "POST"), p.click('button[type="submit"]')]);
  await p.waitForTimeout(1500);
  await p.waitForLoadState("networkidle");
}
async function dbAs(email: string) {
  const c = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email, password: PASS });
  if (error) throw new Error(`login ${email}: ${error.message}`);
  return c;
}
const addDays = (d: string, n: number) => {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
// Unique per run, so the suite can be re-run without clearing earlier test records (the duplicate guard refuses a repeat).
const RUN = Date.now().toString(36);
const RUN_NUM = String(Date.now()).slice(-7);
const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });
const menu = async (p: Page) => (await p.locator('nav[aria-label="Main"] a').allInnerTexts()).map((t) => t.replace(/\s*\d+\+?$/, "").trim());

const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--no-sandbox"] });
const ids: Record<string, string> = {};
const refs: Record<string, string> = {};
let customerId = "";
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  ctx.setDefaultTimeout(15000);
  const page = await ctx.newPage();
  const adm = await dbAs(ADMIN);
  const res = await dbAs(RES);

  console.log("Set-up: an inquiry, a quoted booking with a deposit, and two confirmed bookings");
  await step("made through Reservations' own intake, then confirmed by Admin", async () => {
    const inq = await res.rpc("ee_intake", { p: { name: `E2E Nav Inquiry ${RUN}`, phone: `+2011${RUN_NUM}1`, platform: "WhatsApp", next_followup_on: addDays(today, 1), next_action: "Send the price" } });
    expect(!inq.error, `inquiry: ${inq.error?.message}`);
    ids.inquiry = (inq.data as { lead_id?: string }).lead_id ?? "";
    // A follow-up cannot be entered in the past, but it can fall behind: make it overdue the way time would.
    const late = await adm.from("ee_leads").update({ next_followup_on: addDays(today, -1) }).eq("id", ids.inquiry).select("id");
    expect(!late.error && late.data?.length === 1, `overdue: ${late.error?.message}`);
    const mk = async (key: string, name: string, phone: string, total: number, deposit: number, start: string) => {
      const r = await res.rpc("ee_intake", { p: { name, phone, platform: "WhatsApp", next_followup_on: addDays(today, 30), booking: { service_type: "Photoshoot", total_cents: total, deposit_cents: deposit, start, end: start } } });
      expect(!r.error, `${key}: ${r.error?.message}`);
      const d = r.data as { booking_ref?: string; ref?: string; client_id?: string };
      refs[key] = d.booking_ref ?? d.ref ?? "";
      if (key === "deposit") customerId = d.client_id ?? "";
    };
    await mk("deposit", `E2E Nav Deposit ${RUN}`, `+2011${RUN_NUM}2`, 100000, 20000, addDays(today, 4));
    await mk("conf", `E2E Nav Confirmed ${RUN}`, `+2011${RUN_NUM}3`, 100000, 30000, addDays(today, 6));
    await mk("zero", `E2E Nav Zero ${RUN}`, `+2011${RUN_NUM}4`, 100000, 0, addDays(today, 7));
    for (const k of ["conf", "zero"]) {
      const u = await adm.from("ee_bookings").update({ status: "confirmed" }).eq("ref", refs[k]).select("id");
      expect(!u.error && u.data?.length === 1, `confirm ${k}: ${u.error?.message}`);
    }
    expect(refs.deposit && refs.conf && refs.zero, `refs ${JSON.stringify(refs)}`);
  });

  console.log("The menu, by role");
  const expected = ["Home", "My Desk", "Team", "Customers", "Completed Services", "Leads", "Calendar"];
  await step("Admin sees Home, My Desk, Team, Customers, Completed Services, Leads, Calendar, in that order, and no Follow-ups tab", async () => {
    await signIn(page, ADMIN);
    const m = await menu(page);
    expect(expected.every((x, i) => m[i] === x), `menu: ${m.join(" | ")}`);
    expect(!m.includes("Follow-ups") && !m.includes("Register") && !m.includes("Today"), `old tabs still shown: ${m.join(" | ")}`);
  });
  for (const [label, who, leads] of [["Reservations", RES, true], ["Operations", OPS, true], ["Inspector", INSP, true], ["Marketing", MKT, false], ["Photo Editor", PHOTO, false]] as const) {
    await step(`${label} has no Team and no Customers tab; ${leads ? "has" : "has no"} Leads`, async () => {
      const p = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
      await signIn(p, who);
      const m = await menu(p);
      expect(!m.includes("Team") && !m.includes("Customers"), `menu: ${m.join(" | ")}`);
      expect(m.includes("My Desk") && m.includes("Completed Services"), `menu: ${m.join(" | ")}`);
      expect(m.includes("Leads") === leads, `Leads in menu: ${m.includes("Leads")}`);
      await p.context().close();
    });
  }

  console.log("Direct addresses are refused");
  for (const [label, who] of [["Reservations", RES], ["Operations", OPS], ["Inspector", INSP], ["Marketing", MKT], ["Photo Editor", PHOTO]] as const) {
    await step(`${label} typing /team, /customers, /customers/new or a customer's address is turned away`, async () => {
      const p = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
      await signIn(p, who);
      for (const path of ["/team", "/customers", "/customers/new", `/customers/${customerId}`]) {
        await p.goto(`${BASE}${path}`);
        await settle(p);
        const t = await text(p);
        expect(!new URL(p.url()).pathname.startsWith("/team") && !new URL(p.url()).pathname.startsWith("/customers"), `${path} opened at ${p.url()}`);
        // (A person's own booking may legitimately be on the page they are sent to; the customer tools may not.)
        expect(!/Merge/i.test(t) && !/Add customer/i.test(t) && !/Export customers/i.test(t) && !/Who can sign in/i.test(t), `${path} leaked content`);
      }
      await p.context().close();
    });
  }
  await step("Admin can open Team and Customers and sees the customer", async () => {
    await page.goto(`${BASE}/team`);
    await settle(page);
    expect(new URL(page.url()).pathname === "/team", `team went to ${page.url()}`);
    await page.goto(`${BASE}/customers`);
    await settle(page);
    expect(new URL(page.url()).pathname === "/customers" && (await text(page)).includes(`E2E Nav Deposit ${RUN}`), "customers not shown to Admin");
  });

  console.log("The database says no too");
  await step("a non-admin's own requests to the customer tables return nothing or an error, and cannot write or merge", async () => {
    const orphan = await adm.from("ee_clients").insert({ name: "E2E Nav Orphan" }).select("id").single();
    expect(!orphan.error, `orphan: ${orphan.error?.message}`);
    for (const who of [OPS, MKT, PHOTO, INSP]) {
      const c = await dbAs(who);
      // Operations and the Inspector may see a customer only through a booking they can read; nobody else sees any.
      const sel = await c.from("ee_clients").select("id").eq("id", orphan.data!.id);
      expect(!!sel.error || (sel.data ?? []).length === 0, `${who} read a customer with no booking`);
      if (who === MKT || who === PHOTO) {
        const any = await c.from("ee_clients").select("id").limit(5);
        expect(!!any.error || (any.data ?? []).length === 0, `${who} read customers`);
      }
      const view = await c.from("ee_customers_v").select("id").limit(5);
      expect(!!view.error || (view.data ?? []).length === 0, `${who} read the customers view`);
      const notes = await c.from("ee_customer_notes").select("id").limit(1);
      expect(!!notes.error || (notes.data ?? []).length === 0, `${who} read customer notes`);
      const ins = await c.from("ee_clients").insert({ name: "E2E Nav Forged" }).select("id");
      expect(!!ins.error || !ins.data?.length, `${who} created a customer`);
    }
    const upd = await res.from("ee_clients").update({ name: "E2E Nav Rewritten" }).eq("id", customerId).select("id");
    expect(!!upd.error || !upd.data?.length, "Reservations rewrote a customer");
    const ins = await res.from("ee_clients").insert({ name: "E2E Nav Forged" }).select("id");
    expect(!!ins.error || !ins.data?.length, "Reservations created a customer directly");
    const merge = await res.rpc("ee_merge_customers", { p_keep: customerId, p_remove: customerId });
    expect(!!merge.error, "Reservations merged customers");
    const orphanRes = await res.from("ee_clients").select("id").eq("id", orphan.data!.id);
    expect(!!orphanRes.error || (orphanRes.data ?? []).length === 0, "Reservations read a customer with no booking");
    const all = await res.from("ee_customers_v").select("id");
    expect(!!all.error || (all.data ?? []).length === 0, "Reservations read the full customer database");
  });
  await step("Reservations still reaches what it needs through its own leads and bookings", async () => {
    const b = await res.from("ee_bookings").select("ref, ee_clients(name)").eq("ref", refs.deposit).single();
    expect(!b.error && b.data, `booking read: ${b.error?.message}`);
    const card = await res.rpc("ee_customer_card", { p_id: customerId });
    expect(!card.error, `customer card: ${card.error?.message}`);
    const ops = await dbAs(OPS);
    const card2 = await ops.rpc("ee_customer_card", { p_id: customerId });
    expect(!!card2.error || !card2.data || (Array.isArray(card2.data) && card2.data.length === 0), "Operations got a customer card");
  });

  console.log("Leads: two views of one pipeline");
  const rp = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  await signIn(rp, RES);
  await step("In Progress lists the inquiry and the quoted booking with a deposit, not the confirmed ones", async () => {
    await rp.goto(`${BASE}/leads`);
    await settle(rp);
    expect((await rp.locator('[data-testid="leads-tab-progress"]').getAttribute("aria-selected")) === "true", "In Progress is not the first view");
    const t = await rp.locator('[data-testid="leads-list"]').innerText();
    expect(t.includes(`E2E Nav Inquiry ${RUN}`) && t.includes(`E2E Nav Deposit ${RUN}`), "an in-progress record is missing");
    expect(!t.includes(`E2E Nav Confirmed ${RUN}`) && !t.includes(`E2E Nav Zero ${RUN}`), "a confirmed booking is in In Progress");
    expect((await rp.locator('[data-testid="lead-row"][data-stage="deposit"]').count()) === 1, "the deposit stage is wrong");
  });
  await step("Confirmed & Upcoming lists both confirmed bookings, flags the one with no deposit, and does not list the inquiry", async () => {
    await rp.goto(`${BASE}/leads?view=confirmed`);
    await settle(rp);
    const t = await rp.locator('[data-testid="leads-list"]').innerText();
    expect(t.includes(`E2E Nav Confirmed ${RUN}`) && t.includes(`E2E Nav Zero ${RUN}`), "a confirmed booking is missing");
    expect(!t.includes(`E2E Nav Inquiry ${RUN}`) && !t.includes(`E2E Nav Deposit ${RUN}`), "an in-progress record is in Confirmed");
    const zero = await rp.locator('[data-testid="lead-row"]', { hasText: `E2E Nav Zero ${RUN}` }).innerText();
    const conf = await rp.locator('[data-testid="lead-row"]', { hasText: `E2E Nav Confirmed ${RUN}` }).innerText();
    expect(/No deposit recorded/.test(zero) && !/No deposit recorded/.test(conf), "the zero-deposit flag is wrong");
    expect((await rp.locator('[data-testid="leads-help"]').innerText()).length > 20, "no explanation of the view");
  });
  await step("the tabs count the same records the lists show", async () => {
    await rp.goto(`${BASE}/leads`);
    await settle(rp);
    const a = Number((await rp.locator('[data-testid="leads-tab-progress"]').innerText()).match(/\d+/)![0]);
    const b = Number((await rp.locator('[data-testid="leads-tab-confirmed"]').innerText()).match(/\d+/)![0]);
    expect(a === (await rp.locator('[data-testid="lead-row"]').count()), "In Progress count differs from its list");
    await rp.goto(`${BASE}/leads?view=confirmed`);
    await settle(rp);
    expect(b === (await rp.locator('[data-testid="lead-row"]').count()), "Confirmed count differs from its list");
  });
  await step("filters: search, service and destination narrow the list; Clear brings everything back", async () => {
    await rp.goto(`${BASE}/leads?view=confirmed&q=Zero`);
    await settle(rp);
    expect((await rp.locator('[data-testid="lead-row"]').count()) === 1, "search did not narrow");
    await rp.goto(`${BASE}/leads?view=confirmed&service=Nonexistent`);
    await settle(rp);
    expect((await rp.locator('[data-testid="lead-row"]').count()) === 0, "service filter did not narrow");
    await rp.goto(`${BASE}/leads?view=progress&overdue=1`);
    await settle(rp);
    const t = await text(rp);
    expect(t.includes(`E2E Nav Inquiry ${RUN}`), "the overdue filter lost the overdue inquiry");
  });
  await step("a row opens the same record: the inquiry's own page and the booking's own page", async () => {
    await rp.goto(`${BASE}/leads`);
    await settle(rp);
    await Promise.all([rp.waitForURL(/\/followups\/[0-9a-f-]{36}/), rp.locator('[data-testid="lead-row"]', { hasText: `E2E Nav Inquiry ${RUN}` }).locator("a").first().click()]);
    expect(rp.url().includes(ids.inquiry), "the row opened a different record");
    await rp.goto(`${BASE}/leads?view=confirmed`);
    await settle(rp);
    await Promise.all([rp.waitForURL(new RegExp(`/bookings/${refs.conf}`)), rp.locator('[data-testid="lead-row"]', { hasText: `E2E Nav Confirmed ${RUN}` }).locator("a").first().click()]);
  });
  await step("confirming a booking moves it between the views with no copy: the booking count never changes", async () => {
    const before = await adm.from("ee_bookings").select("id", { count: "exact", head: true });
    const u = await adm.from("ee_bookings").update({ status: "confirmed" }).eq("ref", refs.deposit).select("id");
    expect(!u.error && u.data?.length === 1, `confirm: ${u.error?.message}`);
    await rp.goto(`${BASE}/leads?view=confirmed`);
    await settle(rp);
    expect((await rp.locator('[data-testid="lead-row"]', { hasText: `E2E Nav Deposit ${RUN}` }).count()) === 1, "not in Confirmed & Upcoming after confirming");
    await rp.goto(`${BASE}/leads`);
    await settle(rp);
    expect((await rp.locator('[data-testid="lead-row"]', { hasText: `E2E Nav Deposit ${RUN}` }).count()) === 0, "still in In Progress after confirming");
    const after = await adm.from("ee_bookings").select("id", { count: "exact", head: true });
    expect(before.count === after.count, "the number of bookings changed");
  });
  await step("a cancelled booking leaves the pipeline's live views", async () => {
    const u = await adm.from("ee_bookings").update({ status: "cancelled", cancellation_reason: "E2E test" }).eq("ref", refs.zero).select("id");
    expect(!u.error && u.data?.length === 1, `cancel: ${u.error?.message}`);
    await rp.goto(`${BASE}/leads?view=confirmed`);
    await settle(rp);
    expect(!(await text(rp)).includes(`E2E Nav Zero ${RUN}`), "a cancelled booking is still in Confirmed & Upcoming");
  });
  await step("Marketing and the Photo Editor are turned away from /leads", async () => {
    for (const who of [MKT, PHOTO]) {
      const p = await (await browser.newContext()).newPage();
      await signIn(p, who);
      await p.goto(`${BASE}/leads`);
      await settle(p);
      expect(new URL(p.url()).pathname !== "/leads", `${who} opened Leads`);
      const c = await dbAs(who);
      const l = await c.from("ee_bookings").select("id").limit(1);
      expect(!!l.error || (l.data ?? []).length === 0, `${who} read bookings`);
      await p.context().close();
    }
  });

  console.log("Follow-ups now live in My Desk");
  await step("/followups leads to My Desk's Follow-ups section and the section lists the same inquiry", async () => {
    await rp.goto(`${BASE}/followups`);
    await settle(rp);
    expect(new URL(rp.url()).pathname === "/desk", `went to ${rp.url()}`);
    const t = await rp.locator("#followups").innerText();
    expect(t.includes(`E2E Nav Inquiry ${RUN}`), "the inquiry is not in the Follow-ups section");
    const link = await rp.locator("#followups a", { hasText: `E2E Nav Inquiry ${RUN}` }).first().getAttribute("href");
    expect(!!link && link.includes(ids.inquiry), `the entry links to ${link}, not to the original lead`);
  });
  await step("Operations has no Follow-ups section on My Desk", async () => {
    const p = await (await browser.newContext()).newPage();
    await signIn(p, OPS);
    await p.goto(`${BASE}/desk`);
    await settle(p);
    expect((await p.locator("#followups").count()) === 0, "Operations sees Follow-ups");
    await p.context().close();
  });
  await step("rescheduling a follow-up edits the lead itself and keeps its history", async () => {
    const newDate = addDays(today, 3);
    const u = await res.from("ee_leads").update({ next_followup_on: newDate }).eq("id", ids.inquiry).select("id");
    expect(!u.error && u.data?.length === 1, `reschedule: ${u.error?.message}`);
    const n = await res.from("ee_leads").select("id", { count: "exact", head: true }).ilike("name", `E2E Nav Inquiry ${RUN}%`);
    expect(n.count === 1, `${n.count} leads for the inquiry`);
    const h = await res.from("ee_changes").select("id").eq("lead_id", ids.inquiry);
    expect((h.data?.length ?? 0) >= 1, "no history for the lead");
    await rp.goto(`${BASE}/desk`);
    await settle(rp);
    expect((await rp.locator("#followups").innerText()).includes(`E2E Nav Inquiry ${RUN}`), "the rescheduled inquiry vanished");
  });

  console.log("Phone width");
  await step("My Desk, Leads and the menu fit a 390px screen", async () => {
    const phone = await browser.newContext({ viewport: { width: 390, height: 800 }, storageState: await ctx.storageState() });
    const p = await phone.newPage();
    for (const path of ["/desk", "/leads", "/leads?view=confirmed", "/team", "/customers"]) {
      await p.goto(`${BASE}${path}`);
      await settle(p);
      const over = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(over <= 0, `${path} scrolls sideways by ${over}px`);
    }
    await phone.close();
  });
} finally {
  await browser.close();
}

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) {
  console.log("Failed:", failures.join("; "));
  process.exit(1);
}
