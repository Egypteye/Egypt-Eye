// Global search finds a customer and an inquiry by a phone number typed another way, and by an
// Instagram handle with or without the @. Runs against the local stack (see scripts/local-stack).
//
//   E2E_ENV_FILE=... E2E_PASSWORD=... BASE_URL=http://127.0.0.1:3100 npx tsx e2e/searchsmart.mts
import { createClient } from "@supabase/supabase-js";
import { chromium } from "playwright-core";
import { readTestEnv } from "./_env";

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const PASS = process.env.E2E_PASSWORD ?? "";
const env = readTestEnv();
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
const expect = (c: unknown, m: string) => {
  if (!c) throw new Error(m);
};

const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
const { error: le } = await db.auth.signInWithPassword({ email: "e2e-admin@example.invalid", password: PASS });
if (le) throw new Error(`login failed: ${le.message}`);
const tag = `E2E Smart ${Date.now() % 100000}`;
const c = await db.from("ee_clients").insert({ name: `${tag} Customer`, phone: "+20 100 123 4567", instagram: "@smart.traveler" }).select("id").single();
expect(!c.error, `customer insert: ${c.error?.message}`);
const l = await db.from("ee_leads").insert({ name: `${tag} Lead`, phone: "+20 122 765 4321", instagram: "lead.handle" }).select("id").single();
expect(!l.error, `lead insert: ${l.error?.message}`);

const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
ctx.setDefaultTimeout(15000);
const page = await ctx.newPage();
await page.goto(`${BASE}/login`);
await page.fill('input[name="email"]', "e2e-admin@example.invalid");
await page.fill('input[name="password"]', PASS);
await page.click('button[type="submit"]');
await page.waitForURL(/\/home/);
const search = async (q: string) => {
  await page.goto(`${BASE}/search?q=${encodeURIComponent(q)}`);
  await page.waitForLoadState("networkidle").catch(() => {});
  const r = page.locator('[data-testid="search-results"]');
  return (await r.count()) ? await r.innerText() : "";
};

try {
  await step("a customer is found by their name", async () => expect((await search(tag)).includes(`${tag} Customer`), "not found"));
  await step("a customer is found by the number typed with the country code and spaces", async () => expect((await search("+20 100 123 4567")).includes(`${tag} Customer`), "not found"));
  await step("a customer is found by the number typed the local way", async () => expect((await search("0100 123 4567")).includes(`${tag} Customer`), "not found"));
  await step("a customer is found by Instagram handle with the @", async () => expect((await search("@smart.traveler")).includes(`${tag} Customer`), "not found"));
  await step("an inquiry is found by its number typed the local way", async () => expect((await search("0122 765 4321")).includes(`${tag} Lead`), "not found"));
  await step("an inquiry is found by its handle with the @", async () => expect((await search("@lead.handle")).includes(`${tag} Lead`), "not found"));
  await step("a number that belongs to nobody finds nobody", async () => {
    const t = await search("0199 999 9999");
    expect(!t.includes(tag), "found someone it should not");
  });
} finally {
  await browser.close();
}
console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
