import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

// Runs before every page. Two jobs:
//  1. Keep the signed-in session fresh (the cookie is renewed here, because a
//     page that is only rendering cannot write cookies).
//  2. Send anyone who is not signed in to the login page, and anyone who is
//     signed in away from it.
// This is a convenience, not the security: every page and every action checks
// for itself, and the database refuses anything a person is not allowed to do.

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return response;

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
      },
    },
  });

  // Touching the session is what triggers the refresh.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const path = request.nextUrl.pathname;
  const onLogin = path === "/login";

  if ((!user && !onLogin) || (user && onLogin)) {
    const redirect = NextResponse.redirect(new URL(onLogin ? "/home" : "/login", request.url));
    // Carry the refreshed session cookie along with the redirect.
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    return redirect;
  }

  return response;
}

export const config = {
  // Everything except Next's own static files.
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
