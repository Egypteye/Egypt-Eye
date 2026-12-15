"use server";

import { cookies } from "next/headers";
import { requireStaff } from "@/lib/auth";
import { THEME_COOKIE, isTheme } from "@/lib/theme";

/**
 * Remember my theme: in my own staff row (so it follows me to my phone and back)
 * and in a cookie (so the next page is drawn right from its first pixel).
 * Writes only the signed-in person's own row, through a database function.
 */
export async function setThemeAction(theme: string): Promise<{ ok: boolean }> {
  const { supabase } = await requireStaff();
  if (!isTheme(theme)) return { ok: false };
  const { error } = await supabase.rpc("ee_set_my_theme", { p_theme: theme });
  if (error) return { ok: false };
  (await cookies()).set(THEME_COOKIE, theme, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax", secure: process.env.NODE_ENV === "production" });
  return { ok: true };
}
