import type { Metadata } from "next";
import { Field, Flash, buttonClass } from "@/components/ui";
import { supabaseConfigured } from "@/lib/supabase";
import { buildStamp } from "@/lib/theme";
import { signIn } from "./actions";

export const metadata: Metadata = { title: "Sign in" };
export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-sm flex-col justify-center px-5 py-10">
      <p className="text-center text-xs font-bold uppercase tracking-[0.25em] text-gold-dark">Egypt Eye</p>
      <h1 className="mt-1 text-center text-3xl font-bold text-ink">Operations</h1>
      <p className="mt-1 mb-6 text-center text-sm text-ink-soft">Sign in with your work email.</p>

      {!supabaseConfigured ? (
        <p className="rounded-lg border border-terracotta/40 bg-terracotta/10 px-4 py-3 text-sm text-terracotta">
          This copy of the app isn&rsquo;t connected to its database yet. An admin needs to add the two
          connection settings (see the setup guide).
        </p>
      ) : (
        <form action={signIn} className="space-y-4 rounded-xl border border-line bg-sand p-5 shadow-sm">
          <Flash error={error} />
          <Field label="Email" name="email" type="email" required autoComplete="username" inputMode="email" />
          <Field label="Password" name="password" type="password" required autoComplete="current-password" />
          <button type="submit" className={`${buttonClass} w-full`}>
            Sign in
          </button>
        </form>
      )}
      <p data-testid="build-stamp" className="mt-6 text-center text-xs text-faint">
        {buildStamp(process.env).text}
      </p>
    </main>
  );
}
