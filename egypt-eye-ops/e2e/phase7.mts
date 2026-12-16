// End-to-end test for Phase 7 (quotes, costs and profit): a real browser against the running app and
// the real database. Needs the throwaway logins from README "Testing". Everything it creates is named "E2E Money ...".
//
//   BASE_URL=http://localhost:3100 npx tsx e2e/phase7.mts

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
  await page.waitForTimeout(2200);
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
async function regionText(page: Page, testId: string) {
  const el = page.locator(`[data-testid="${testId}"]`);
  if ((await el.count()) === 0) return "";
  return ((await el.first().textContent()) ?? "").replace(/\s+/g, " ");
}
async function dbAs(email: string) {
  const c = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email, password: PASS });
  if (error) throw new Error(`login ${email}: ${error.message}`);
  return c;
}
const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });

const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--no-sandbox"] });
let ref = "";
let leadId = "";
let ref2 = "";
const line = (label: string) => `[data-testid="cost-line"]:has-text("${label}")`;
const addCost = async (page: Page, kind: string | null, label: string, amount: string, supplier?: string) => {
  const f = '[data-testid="add-cost-form"]';
  if (kind) await page.selectOption(`${f} select[name="kind"]`, kind);
  await page.fill(`${f} input[name="label"]`, label);
  await page.fill(`${f} input[name="amount"]`, amount);
  if (supplier) await page.selectOption(`${f} select[name="supplier_id"]`, { label: supplier });
  await clickAndSettle(page, `${f} button[type="submit"]`);
};
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  ctx.setDefaultTimeout(15000);
  const page = await ctx.newPage();

  console.log("Set-up: two bookings, one with an inquiry to quote on");
  await step("Reservations creates a booking (total $1,000, deposit $200) and a second one", async () => {
    const res = await dbAs(RES);
    const mk = async (name: string, total: number, phone: string) => {
      const { data, error } = await res.rpc("ee_intake", {
        p: { name, phone, platform: "WhatsApp", pax: 2, booking: { service_type: "Photoshoot", total_cents: total, deposit_cents: 20000, start: today, end: today } },
      });
      expect(!error, `intake failed: ${error?.message}`);
      return (data as { booking_ref: string }).booking_ref;
    };
    ref = await mk("E2E Money Maya", 100000, "+201234567892");
    ref2 = await mk("E2E Money Nour", 80000, "+201234567893");
    const admin = await dbAs(ADMIN);
    const l = await admin.from("ee_leads").select("id").eq("name", "E2E Money Maya").limit(1);
    leadId = l.data?.[0]?.id ?? "";
    expect(!!leadId, "no inquiry was created with the booking");
    const o = await dbAs(OPS);
    const s = await o.from("ee_suppliers").insert({ name: "E2E Money Guide", kind: "guide" }).select("id");
    expect(!s.error, `supplier: ${s.error?.message}`);
  });

  console.log("Reservations: quotes and estimates");
  await signIn(page, RES);
  await step("a quote is saved as version 1, then a second as version 2, with who and when", async () => {
    const f = '[data-testid="add-quote-form"]';
    for (const [amount, note] of [["1200", "first offer"], ["1100", "after discount"]]) {
      await page.goto(`${BASE}/followups/${leadId}`);
      await page.fill(`${f} input[name="amount"]`, amount);
      await page.fill(`${f} input[name="note"]`, note);
      await clickAndSettle(page, `${f} button[type="submit"]`);
    }
    const t = await regionText(page, "quote-list");
    expect(/Quote 1.*\$1,200.*first offer/.test(t) && /Quote 2.*\$1,100.*after discount/.test(t), `quotes: ${t}`);
    expect(/E2E Res/.test(t), "does not say who");
  });
  await step("a blank or zero quote is refused and nothing is added", async () => {
    const f = '[data-testid="add-quote-form"]';
    await page.goto(`${BASE}/followups/${leadId}`);
    await page.evaluate(() => document.querySelector('[data-testid="add-quote-form"] input[name="amount"]')?.removeAttribute("required"));
    await clickAndSettle(page, `${f} button[type="submit"]`);
    expect((await bodyText(page)).includes("Enter the quoted price"), "no message for blank");
    await page.fill(`${f} input[name="amount"]`, "0");
    await clickAndSettle(page, `${f} button[type="submit"]`);
    expect((await bodyText(page)).includes("more than zero"), "no message for zero");
    expect((await page.locator('[data-testid="quote"]').count()) === 2, "a quote was added");
  });
  await step("the booking shows the last quote against the agreed price", async () => {
    await page.goto(`${BASE}/bookings/${ref}`);
    const t = await regionText(page, "quote-vs-agreed");
    expect(/\$1,100/.test(t) && /quote 2/.test(t) && /\$100 below/.test(t), `quote line: ${t}`);
  });
  await step("Reservations sees a Costs card with estimates only, and no profit", async () => {
    const title = await page.locator("h2, h3").filter({ hasText: /^Costs/ }).allTextContents();
    expect(title.join("|") === "Costs", `titles: ${title.join("|")}`);
    expect((await page.locator('[data-testid="profit"]').count()) === 0, "profit shown");
    expect((await page.locator('[data-testid="cost-total-actual"]').count()) === 0, "actual total offered");
    const kinds = await page.locator('[data-testid="add-cost-form"] select[name="kind"] option').allTextContents();
    expect(kinds.length === 1 && /Estimate/.test(kinds[0]), `kinds: ${kinds.join("|")}`);
    expect((await bodyText(page)).includes("none entered"), "no 'none entered' for an empty total");
  });
  await step("an estimate is added and shows in the estimate total", async () => {
    await addCost(page, null, "E2E Money Guide fee", "400");
    expect(/\$400/.test(await regionText(page, "cost-total-estimate")), `total: ${await regionText(page, "cost-total-estimate")}`);
    expect((await page.locator(line("E2E Money Guide fee")).count()) === 1, "line missing");
  });
  await step("a blank amount is refused, so a forgotten amount can never look like a free service", async () => {
    const f = '[data-testid="add-cost-form"]';
    await page.evaluate(() => document.querySelector('[data-testid="add-cost-form"] input[name="amount"]')?.removeAttribute("required"));
    await page.fill(`${f} input[name="label"]`, "E2E Money Blank");
    await clickAndSettle(page, `${f} button[type="submit"]`);
    expect((await bodyText(page)).includes("Enter the amount"), "no message");
    expect((await page.locator(line("E2E Money Blank")).count()) === 0, "a blank line was added");
  });
  await signOut(page);

  console.log("Operations: actual costs");
  await signIn(page, OPS);
  await step("Operations sees no estimate lines and no quote, and may add only actual costs", async () => {
    await page.goto(`${BASE}/bookings/${ref}`);
    expect((await page.locator(line("E2E Money Guide fee")).count()) === 0, "an estimate is visible to Operations");
    expect((await page.locator('[data-testid="cost-total-estimate"]').count()) === 0, "estimate total shown");
    expect(/none entered/.test(await regionText(page, "cost-total-actual")), "actual total not 'none entered'");
    expect((await page.locator('[data-testid="quote-vs-agreed"]').count()) === 0, "quote shown to Operations");
    expect((await page.locator('[data-testid="profit"]').count()) === 0, "profit shown");
    const kinds = await page.locator('[data-testid="add-cost-form"] select[name="kind"] option').allTextContents();
    expect(kinds.length === 1 && /Actual/.test(kinds[0]), `kinds: ${kinds.join("|")}`);
  });
  await step("an actual cost can be tied to a supplier, and a wrong one is voided with a reason and kept on file", async () => {
    await addCost(page, null, "E2E Money Guide paid", "350", "E2E Money Guide");
    expect(/\$350/.test(await regionText(page, "cost-total-actual")), "total");
    expect(/E2E Money Guide/.test(await regionText(page, "cost-lines")), "supplier not shown");
    await addCost(page, null, "E2E Money Typo", "999");
    expect(/\$1,349/.test(await regionText(page, "cost-total-actual")), `total with typo: ${await regionText(page, "cost-total-actual")}`);
    const typo = line("E2E Money Typo");
    await page.locator(`${typo} summary`).click();
    await page.evaluate(() => document.querySelectorAll('[data-testid="void-cost-form"] input[name="reason"]').forEach((i) => i.removeAttribute("required")));
    await clickAndSettle(page, `${typo} [data-testid="void-cost-form"] button[type="submit"]`);
    expect((await bodyText(page)).includes("Give a reason"), "no reason message");
    await page.locator(`${typo} summary`).click();
    await page.fill(`${typo} input[name="reason"]`, "Typed the wrong number");
    await clickAndSettle(page, `${typo} [data-testid="void-cost-form"] button[type="submit"]`);
    expect(/\$350/.test(await regionText(page, "cost-total-actual")) && !/\$1,349/.test(await regionText(page, "cost-total-actual")), "voided line still counted");
    const t = await regionText(page, "cost-lines");
    expect(/Voided: Typed the wrong number/.test(t) && /E2E Money Typo/.test(t), `voided line gone: ${t}`);
    expect((await page.locator(`${typo} [data-testid="void-cost-form"]`).count()) === 0, "a voided line can be voided again");
  });
  await signOut(page);

  console.log("Admin and Inspector: profit");
  await signIn(page, ADMIN);
  await step("Admin sees both kinds, the profit from the actual cost, and may add either kind", async () => {
    await page.goto(`${BASE}/bookings/${ref}`);
    const title = await page.locator("h2, h3").filter({ hasText: /^Costs/ }).allTextContents();
    expect(title.join("|") === "Costs and profit", `titles: ${title.join("|")}`);
    expect(/\$400/.test(await regionText(page, "cost-total-estimate")) && /\$350/.test(await regionText(page, "cost-total-actual")), "totals");
    const p = await regionText(page, "profit");
    expect(/actual cost \$350/.test(p) && /\$650/.test(p) && /65%/.test(p), `profit: ${p}`);
    const kinds = await page.locator('[data-testid="add-cost-form"] select[name="kind"] option').allTextContents();
    expect(kinds.length === 2, `kinds: ${kinds.join("|")}`);
  });
  await step("with no cost at all, profit is 'not known', never the whole price", async () => {
    await page.goto(`${BASE}/bookings/${ref2}`);
    const el = page.locator('[data-testid="profit"]');
    expect((await el.getAttribute("data-missing")) === "no-cost", "not flagged as missing");
    const t = await regionText(page, "profit");
    expect(/not known/.test(t) && !/\$800/.test(t), `profit: ${t}`);
  });
  await step("with only an estimate, profit says it is based on estimates", async () => {
    await addCost(page, "estimate", "E2E Money Car", "200");
    const p = await regionText(page, "profit");
    expect(/estimated cost \$200/.test(p) && /\$600/.test(p) && /Based on estimates/.test(p), `profit: ${p}`);
  });
  await signOut(page);
  await signIn(page, INSP);
  await step("the Inspector reads costs, quotes and profit but is offered no form and cannot write", async () => {
    await page.goto(`${BASE}/bookings/${ref}`);
    expect(/\$650/.test(await regionText(page, "profit")), "no profit for the Inspector");
    expect((await page.locator('[data-testid="add-cost-form"]').count()) === 0 && (await page.locator('[data-testid="void-cost-form"]').count()) === 0, "write forms offered");
    expect((await bodyText(page)).includes("read these costs but not change"), "no read-only note");
    expect((await page.locator('[data-testid="quote-vs-agreed"]').count()) === 1, "no quote line");
    await page.goto(`${BASE}/followups/${leadId}`);
    expect((await page.locator('[data-testid="quote"]').count()) === 2 && (await page.locator('[data-testid="add-quote-form"]').count()) === 0, "quotes or form wrong");
    const insp = await dbAs(INSP);
    const w = await insp.from("ee_costs").insert({ booking_id: (await insp.from("ee_bookings").select("id").eq("ref", ref).single()).data!.id, kind: "estimate", label: "x", amount_cents: 1 });
    expect(!!w.error, "inspector inserted a cost");
  });
  await signOut(page);

  console.log("The database itself, bypassing the screens");
  await step("Reservations cannot add an actual, Operations cannot add an estimate, nobody can edit or delete a line", async () => {
    const admin = await dbAs(ADMIN);
    const bid = (await admin.from("ee_bookings").select("id").eq("ref", ref).single()).data!.id as string;
    const res = await dbAs(RES);
    const r1 = await res.from("ee_costs").insert({ booking_id: bid, kind: "actual", label: "x", amount_cents: 1 });
    expect(!!r1.error, "reservations added an actual");
    const ops = await dbAs(OPS);
    const r2 = await ops.from("ee_costs").insert({ booking_id: bid, kind: "estimate", label: "x", amount_cents: 1 });
    expect(!!r2.error, "operations added an estimate");
    const line = (await admin.from("ee_costs").select("id").eq("label", "E2E Money Guide paid").single()).data!.id as string;
    const e = await admin.from("ee_costs").update({ amount_cents: 1 }).eq("id", line);
    expect(!!e.error && /cannot be edited/.test(e.error.message), `edit: ${e.error?.message}`);
    const d = await admin.from("ee_costs").delete().eq("id", line).select("id");
    expect(!!d.error || (d.data ?? []).length === 0, "a cost line was deleted");
    const q = await res.from("ee_quotes").update({ amount_cents: 1 }).eq("lead_id", leadId).select("id");
    expect(!!q.error || (q.data ?? []).length === 0, "a quote was edited");
  });
  await step("Marketing and the Photo Editor see no costs or quotes and cannot add any", async () => {
    for (const who of [MKT, PHOTO]) {
      const c = await dbAs(who);
      const a = await c.from("ee_costs").select("id");
      const b = await c.from("ee_quotes").select("id");
      expect((a.data ?? []).length === 0 && (b.data ?? []).length === 0, `${who} can read money rows`);
      const w = await c.from("ee_quotes").insert({ lead_id: leadId, amount_cents: 100 });
      expect(!!w.error, `${who} added a quote`);
    }
  });
  await step("costs never appear in the booking's general history", async () => {
    const admin = await dbAs(ADMIN);
    const bid = (await admin.from("ee_bookings").select("id").eq("ref", ref).single()).data!.id as string;
    const h = await admin.from("ee_changes").select("field, new_value").eq("booking_id", bid);
    expect(!(h.data ?? []).some((r) => /cost|E2E Money/i.test(`${r.field} ${r.new_value}`)), "a cost leaked into the history");
  });
  await step("the booking total and deposit were not touched by quotes or costs", async () => {
    const admin = await dbAs(ADMIN);
    const b = await admin.from("ee_bookings").select("total_cents, deposit_cents").eq("ref", ref).single();
    expect(b.data?.total_cents === 100000 && b.data?.deposit_cents === 20000, `booking: ${JSON.stringify(b.data)}`);
  });
} finally {
  await browser.close();
}
console.log(`\n${passed} passed, ${failures.length} failed`);
process.exit(failures.length ? 1 : 0);
