// End-to-end test for global search and record links. A real browser, six roles.
//
// The point is the negative: a role must never see a record kind it is not
// offered, however it asks (the box, the address bar, a made-up route).
//
// It READS. The one write is an E2E-named task (tasks are cancelled, never
// erased), made with the Admin's own session to prove the task -> source links.
//
//   BASE_URL=http://localhost:3100 npx tsx e2e/search.mts

import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright-core";

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const PASS = process.env.E2E_PASSWORD ?? "E2e-Test-Pass-7731";
const ACCOUNTS = {
  admin: "e2e-admin@example.invalid",
  reservations: "e2e-res@example.invalid",
  operations: "e2e-ops@example.invalid",
  marketing: "e2e-mkt@example.invalid",
  inspector: "e2e-insp@example.invalid",
  photo_editor: "e2e-photo@example.invalid",
} as const;
type RoleName = keyof typeof ACCOUNTS;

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
async function db(email: string) {
  const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { error } = await sb.auth.signInWithPassword({ email, password: PASS });
  if (error) throw new Error(`sign-in as ${email}: ${error.message}`);
  return sb;
}
const browser: Browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--no-sandbox"] });
const ctxs: BrowserContext[] = [];
async function session(role: RoleName, width = 1280) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 } });
  ctxs.push(ctx);
  const page = await ctx.newPage();
  await page.goto(`${BASE}/login`);
  await page.fill('input[name="email"]', ACCOUNTS[role]);
  await page.fill('input[name="password"]', PASS);
  await Promise.all([page.waitForResponse((r) => r.request().method() === "POST"), page.click('button[type="submit"]')]);
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(600);
  return page;
}
const search = async (page: Page, q: string) => {
  await page.goto(`${BASE}/search?q=${encodeURIComponent(q)}`);
  await page.waitForLoadState("networkidle").catch(() => {});
  return (await page.locator("main").innerText()).toString();
};
// What the search FOUND (the page also repeats what was typed, which is not a result).
const found = async (page: Page) => ((await page.locator('[data-testid="search-results"]').count()) ? await page.locator('[data-testid="search-results"]').innerText() : "");
const headings = async (page: Page) => (await page.locator('[data-testid="search-results"] h2, [data-testid="search-results"] h3').allInnerTexts()).map((t) => t.trim().toLowerCase());

console.log(`Search test against ${BASE}`);

// Known records, found with the Admin's own session.
const adminDb = await db(ACCOUNTS.admin);
const { data: cust } = await adminDb.from("ee_clients").select("id, name").like("name", "E2E Svc%").is("merged_into", null).limit(1).maybeSingle();
const { data: lead } = await adminDb.from("ee_leads").select("id, name").like("name", "E2E Desk%").limit(1).maybeSingle();
const { data: booking } = await adminDb.from("ee_bookings").select("id, ref, client_id").limit(1).maybeSingle();
expect(cust && lead && booking, "test data to search for is missing");
const CUSTOMER = cust!.name as string;
const LEAD = lead!.name as string;
console.log(`  (searching for a customer, a lead and booking ${booking!.ref})`);

// ---- Admin: everything, with working links ------------------------------------
const admin = await session("admin");
await step("Admin: the header has a search box", async () => {
  expect((await admin.locator('[data-testid="global-search"]').count()) === 1, "no search box");
});
await step("Admin: a customer name finds the customer and the link opens that profile", async () => {
  const text = await search(admin, CUSTOMER);
  expect(text.includes(CUSTOMER), "customer not found");
  expect((await headings(admin)).some((h) => h.startsWith("customers")), "no Customers group");
  await admin.locator(`[data-testid="search-results"] a[href^="/customers/${cust!.id}"]`).first().click();
  await admin.waitForURL(new RegExp(`/customers/${cust!.id}`));
});
await step("Admin: a lead name finds the lead and links to it", async () => {
  await search(admin, LEAD);
  expect((await admin.locator(`[data-testid="search-results"] a[href="/followups/${lead!.id}"]`).count()) >= 1, "lead link missing");
});
await step("Admin: a booking reference finds the booking and links to it", async () => {
  await search(admin, booking!.ref);
  expect((await admin.locator(`[data-testid="search-results"] a[href="/bookings/${booking!.ref}"]`).count()) === 1, "booking link missing");
});
await step("Admin: the header box searches (type, press Enter)", async () => {
  await admin.goto(`${BASE}/home`);
  await admin.fill('[data-testid="global-search"]', LEAD);
  await Promise.all([admin.waitForURL(/\/search\?q=/), admin.press('[data-testid="global-search"]', "Enter")]);
  expect((await admin.locator("main").innerText()).includes(LEAD), "header search did not find the lead");
});
await step("a one-letter search asks for more and runs no query", async () => {
  const text = await search(admin, "a");
  expect(/at least 2 characters/i.test(text), "no short-search message");
  expect((await admin.locator('[data-testid="search-results"]').count()) === 0, "results shown for one letter");
});
await step("filter syntax typed into the box is treated as plain text (no error, no widened match)", async () => {
  const text = await search(admin, `x%,name.ilike.%`);
  expect(!/error|something went wrong/i.test(text.slice(0, 400)), "page errored");
  const all = await search(admin, `%`);
  expect(/at least 2 characters|Nothing found|Type a name/i.test(all), "a bare wildcard matched everything");
});
await step("there is no JSON search route to scrape", async () => {
  const r = await admin.request.get(`${BASE}/api/search?q=${encodeURIComponent(CUSTOMER)}`);
  expect(r.status() === 404, `status ${r.status()}`);
});

// ---- Task -> source links (Admin) ---------------------------------------------
await step("Admin: a task made about a booking and a lead links to both", async () => {
  const title = "E2E Search Task";
  const { data: existing } = await adminDb.from("ee_tasks").select("id").eq("title", title).maybeSingle();
  if (!existing) {
    const { error } = await adminDb.from("ee_tasks").insert({ title, department: "reservations", booking_id: booking!.id, lead_id: lead!.id });
    if (error) throw new Error(`could not make the test task: ${error.message}`);
  } else {
    await adminDb.from("ee_tasks").update({ status: "todo", booking_id: booking!.id, lead_id: lead!.id }).eq("id", existing.id);
  }
  await admin.goto(`${BASE}/tasks?dept=reservations`);
  const row = admin.locator('[data-testid="task-row"]', { hasText: title });
  expect((await row.locator(`[data-testid="task-source"] a[href="/bookings/${booking!.ref}"]`).count()) === 1, "booking link missing on the task");
  expect((await row.locator(`[data-testid="task-source"] a[href="/followups/${lead!.id}"]`).count()) === 1, "lead link missing on the task");
});

// ---- Everyone else: only what they are offered --------------------------------
const expectKinds: Record<RoleName, { has: string[]; never: string[] }> = {
  admin: { has: ["customers"], never: [] },
  reservations: { has: ["leads"], never: ["customers", "team"] },
  operations: { has: [], never: ["customers", "leads", "team"] },
  marketing: { has: [], never: ["customers", "leads", "bookings", "team"] },
  inspector: { has: ["leads"], never: ["customers", "team"] },
  photo_editor: { has: [], never: ["customers", "leads", "bookings", "tasks", "team"] },
};
for (const role of ["reservations", "operations", "marketing", "inspector", "photo_editor"] as RoleName[]) {
  const page = await session(role);
  await step(`${role}: searching a customer's name shows no Customers group${role === "photo_editor" || role === "marketing" ? " and no trace of the name at all" : ""}`, async () => {
    await search(page, CUSTOMER);
    const text = await found(page);
    const h = await headings(page);
    for (const k of expectKinds[role].never) expect(!h.some((x) => x.startsWith(k)), `${role} was shown a ${k} group`);
    expect(!(await page.locator(`a[href^="/customers/"]`).count()), `${role} was given a customer link`);
    if (role === "photo_editor" || role === "marketing") expect(!text.includes(CUSTOMER), `${role} saw the customer's name`);
  });
  await step(`${role}: searching a lead's name ${expectKinds[role].has.includes("leads") ? "finds the lead" : "shows no lead"}`, async () => {
    await search(page, LEAD);
    const text = await found(page);
    if (expectKinds[role].has.includes("leads")) expect(text.includes(LEAD), "lead not found for a role that works with leads");
    else {
      // Operations reads bookings, and a booking shows its client's name, so the name may appear inside a booking row: that is not a lead.
      expect(!(await headings(page)).some((h) => h.startsWith("leads")) && !(await page.locator(`a[href^="/followups/"]`).count()), `${role} was shown a lead`);
      if (role !== "operations") expect(!text.includes(LEAD), `${role} saw the lead's name`);
    }
  });
  await step(`${role}: a booking reference ${role === "operations" || role === "reservations" || role === "inspector" ? "finds the booking" : "finds nothing"}`, async () => {
    await search(page, booking!.ref);
    const n = await page.locator(`a[href="/bookings/${booking!.ref}"]`).count();
    if (role === "operations" || role === "reservations" || role === "inspector") expect(n >= 1, "booking not found");
    else expect(n === 0, `${role} was shown a booking`);
  });
  if (role === "photo_editor") {
    await step("photo_editor: no search box in the header, and the search page says it is not part of the role", async () => {
      await page.goto(`${BASE}/home`);
      expect((await page.locator('[data-testid="global-search"]').count()) === 0, "box shown");
      const text = await search(page, CUSTOMER);
      expect(/not part of your role/i.test(text), "no explanation");
    });
  }
  await step(`${role}: addresses that try to widen the search (kinds=customers, scope=all) change nothing`, async () => {
    const text = await search(page, `${CUSTOMER}&kinds=customers&scope=all&role=admin`);
    expect(!(await page.locator(`a[href^="/customers/"]`).count()), "a customer link appeared");
    void text;
    await page.goto(`${BASE}/search?q=${encodeURIComponent(CUSTOMER)}&kinds=customers&scope=all&role=admin`);
    expect(!(await found(page)).includes(CUSTOMER) || role === "operations" || role === "reservations" || role === "inspector", "the extra parameters widened the search");
    expect(!(await page.locator(`a[href^="/customers/"]`).count()), "a customer link appeared via parameters");
  });
}

// ---- Phone: the box is there and nothing scrolls sideways ---------------------
await step("on a phone the search box is visible and the page does not scroll sideways", async () => {
  const phone = await session("admin", 375);
  await phone.goto(`${BASE}/home`);
  const box = phone.locator('[data-testid="global-search"]');
  expect(await box.isVisible(), "box not visible on phone");
  const over = await phone.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over <= 1, `page is ${over}px too wide`);
  await phone.goto(`${BASE}/search?q=${encodeURIComponent(CUSTOMER)}`);
  const over2 = await phone.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over2 <= 1, `search page is ${over2}px too wide`);
});

for (const c of ctxs) await c.close();
await browser.close();
console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) console.log(`Failed: ${failures.join("; ")}`);
console.log("DONE");
process.exit(failures.length ? 1 : 0);
