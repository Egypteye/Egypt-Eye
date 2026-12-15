// Screenshots of the upgraded app for the report. Read-only (it only flips the
// throwaway admin account's own theme, then sets it back to light).
//   BASE_URL=http://localhost:3100 npx tsx e2e/shots.mts
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const PASS = process.env.E2E_PASSWORD ?? "E2e-Test-Pass-7731";
mkdirSync("e2e/output", { recursive: true });
const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--no-sandbox"] });

async function run(email: string, tag: string, pages: [string, string][], width: number, themes: ("light" | "dark")[]) {
  const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 800 : 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/login`);
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', PASS);
  await Promise.all([page.waitForResponse((r) => r.request().method() === "POST"), page.click('button[type="submit"]')]);
  await page.waitForLoadState("networkidle").catch(() => {});
  for (const t of themes) {
    await page.goto(`${BASE}/home`);
    await Promise.all([page.waitForResponse((r) => r.request().method() === "POST"), page.click(`[data-theme-option="${t}"]`)]);
    await page.waitForTimeout(900);
    for (const [path, name] of pages) {
      await page.goto(`${BASE}${path}`);
      await page.waitForLoadState("networkidle").catch(() => {});
      await page.waitForTimeout(400);
      await page.screenshot({ path: `e2e/output/shot-${tag}-${name}-${width < 600 ? "phone" : "desktop"}-${t}.png`, fullPage: false });
    }
  }
  // put the test account back on light
  await page.goto(`${BASE}/home`);
  await Promise.all([page.waitForResponse((r) => r.request().method() === "POST"), page.click(`[data-theme-option="light"]`)]);
  await ctx.close();
}

const only = process.env.ONLY ?? "all";
if (only === "all") {
  await run("e2e-admin@example.invalid", "admin", [["/home", "home"], ["/desk", "desk"], ["/leads", "leads"], ["/search?q=E2E%20Svc", "search"], ["/calendar", "calendar"]], 1280, ["light", "dark"]);
  await run("e2e-admin@example.invalid", "admin", [["/home", "home"], ["/search?q=E2E%20Svc", "search"]], 375, ["light", "dark"]);
  await run("e2e-res@example.invalid", "res", [["/home", "home"], ["/leads", "leads"]], 1280, ["light", "dark"]);
}
if (only === "all" || only === "photo") await run("e2e-photo@example.invalid", "photo", [["/home", "home"]], 1280, ["dark"]);
await browser.close();
console.log("SHOTS DONE");
