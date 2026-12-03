import { NextRequest, NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/http/safeNext";

// Landing point for every Supabase Auth email link — signup confirmation,
// password recovery, and (if ever enabled) magic links all redirect here
// with a `code` param. Exchanging it for a session is what actually
// verifies the email / authorizes the password reset; nothing here trusts
// the request beyond that exchange succeeding.
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  // Narrowed to a path on this site. Concatenated onto `origin`, which has
  // no trailing slash, an unchecked value could change the host outright:
  // "@evil.example.com" and ".evil.example.com" both do. See safeNext.ts.
  const next = safeNextPath(searchParams.get("next"));

  if (code) {
    const supabase = await createServerSupabaseClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(`${origin}${next}`);
    }
  }

  return NextResponse.redirect(`${origin}/account/login?error=auth`);
}
