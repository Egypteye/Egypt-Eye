import { redirect } from "next/navigation";

/**
 * Only same-site relative paths are accepted as a place to return to, so a
 * crafted form cannot bounce someone to another website after a save.
 */
export function safeReturnTo(raw: FormDataEntryValue | null | undefined, fallback: string): string {
  if (typeof raw !== "string") return fallback;
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\") || /[\r\n]/.test(raw)) return fallback;
  return raw;
}

/** Redirect to `path`, adding or replacing query parameters. Never returns. */
export function go(path: string, params: Record<string, string | undefined> = {}): never {
  const url = new URL(path, "http://local");
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) url.searchParams.delete(key);
    else url.searchParams.set(key, value);
  }
  redirect(url.pathname + url.search + url.hash);
}

const MAX = 240;

/** Back to the page with a red message. Never returns. */
export function fail(path: string, message: string): never {
  return go(path, { error: message.slice(0, MAX), ok: undefined });
}

/** Back to the page with a green message. Never returns. */
export function done(path: string, message?: string): never {
  return go(path, { ok: message?.slice(0, MAX), error: undefined });
}
