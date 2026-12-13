import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";

// The only two values the app needs, and both are public by design (the
// website already ships them in its page source). There is no secret key in
// this app at all: it signs in AS the person using it, and the database
// decides what that person may see and change.
export const supabaseConfigured = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
);

/** A database client acting as whoever owns this request's session cookie. */
export async function createSupabase() {
  if (!supabaseConfigured) {
    throw new Error("The app is not connected to its database yet: set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.");
  }
  const cookieStore = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options);
        } catch {
          // Called while rendering a page, where cookies cannot be written.
          // Harmless: proxy.ts refreshes the session on every request.
        }
      },
    },
  });
}
