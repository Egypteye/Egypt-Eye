// Reads the Supabase address/key the browser suites talk to (besides the app itself).
// Safety: these suites create and change records, so they refuse to run against anything but the
// local test stack (scripts/local-stack) unless E2E_ALLOW_LIVE=1 is set deliberately.
import { readFileSync } from "node:fs";

export function readTestEnv(): Record<string, string> {
  const file = process.env.E2E_ENV_FILE ?? ".env.local";
  const env = Object.fromEntries(
    readFileSync(file, "utf8")
      .split("\n")
      .filter((l) => l.includes("="))
      .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
  );
  const url = env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const local = /^https?:\/\/(127\.0\.0\.1|localhost)[:/]/.test(url);
  if (!local && process.env.E2E_ALLOW_LIVE !== "1") {
    console.error(`Refusing to run: ${file} points at a non-local database. Use the local stack (scripts/local-stack) or set E2E_ALLOW_LIVE=1 on purpose.`);
    process.exit(2);
  }
  return env;
}
