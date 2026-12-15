import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { isRole, isDepartmentValue, type Department, type Role } from "./roles";
import { createSupabase, supabaseConfigured } from "./supabase";
import { isTheme, type Theme } from "./theme";

export type Staff = { userId: string; email: string; name: string | null; role: Role; department: Department | null; jobTitle: string | null; avatarPath: string | null; theme: Theme | null };

/**
 * Who is signed in, and are they on the team? Uses getUser(), which asks the
 * auth server to verify the session, rather than trusting whatever the cookie
 * says. Cached per request so a page and its layout share one lookup.
 */
export const getSession = cache(async () => {
  if (!supabaseConfigured) return null;
  const supabase = await createSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { supabase, user: null, staff: null };

  // The staff table's own rule lets everyone read their own row.
  const { data } = await supabase
    .from("ee_staff")
    .select("user_id, email, name, role, active, job_title, avatar_path, department, theme")
    .eq("user_id", user.id)
    .maybeSingle();

  const staff: Staff | null =
    data && data.active && isRole(data.role)
      ? { userId: data.user_id, email: data.email, name: data.name, role: data.role, department: isDepartmentValue(data.department) ? data.department : null, jobTitle: data.job_title ?? null, avatarPath: data.avatar_path ?? null, theme: isTheme(data.theme) ? data.theme : null }
      : null;
  return { supabase, user, staff };
});

/**
 * The gate. Every page and every server action calls this first. A page's
 * redirect only decides what to draw; a server action is an endpoint anyone
 * can post to, so it must check for itself. And behind both, the database
 * refuses anything this person's role is not allowed to do.
 */
export async function requireStaff() {
  const session = await getSession();
  if (!session) throw new Error("The app is not connected to its database yet.");
  if (!session.user) redirect("/login");
  if (!session.staff) redirect("/no-access");
  return { supabase: session.supabase, staff: session.staff };
}
