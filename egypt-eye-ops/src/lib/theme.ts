// A person's colour theme. Pure, so it can be checked offline.
//
// The choice belongs to each person (it is stored on their own staff row and in a
// cookie so the very first paint is already right, with no flash). It is never a
// company-wide setting.

export const THEMES = ["light", "dark", "system"] as const;
export type Theme = (typeof THEMES)[number];

export const THEME_COOKIE = "ee-theme";
export const DEFAULT_THEME: Theme = "light";

export const THEME_LABELS: Record<Theme, string> = { light: "Light", dark: "Dark", system: "Auto" };
export const THEME_HINTS: Record<Theme, string> = { light: "Light theme", dark: "Dark theme", system: "Follow my device" };

export function isTheme(value: unknown): value is Theme {
  return typeof value === "string" && (THEMES as readonly string[]).includes(value);
}

/** Anything that is not one of the three known themes falls back to the default. */
export function parseTheme(value: unknown): Theme {
  return isTheme(value) ? value : DEFAULT_THEME;
}

/** "Build 097af4f · preview": which version of the app is this? Never throws, never leaks anything but the public commit id. */
export function buildStamp(env: Readonly<Record<string, string | undefined>>): { sha: string; where: string; text: string } {
  const sha = /^[0-9a-f]{7,40}$/i.test(env.VERCEL_GIT_COMMIT_SHA ?? "") ? (env.VERCEL_GIT_COMMIT_SHA as string).slice(0, 7).toLowerCase() : "local";
  const where = env.VERCEL_ENV === "production" ? "live" : env.VERCEL_ENV === "preview" ? "preview" : env.VERCEL_ENV ? env.VERCEL_ENV : "local";
  return { sha, where, text: `Build ${sha} · ${where}` };
}
