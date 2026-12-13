import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { buttonQuietClass } from "@/components/ui";
import { getSession } from "@/lib/auth";
import { signOut } from "../login/actions";

export const metadata: Metadata = { title: "No access" };
export const dynamic = "force-dynamic";

export default async function NoAccessPage() {
  const session = await getSession();
  if (!session?.user) redirect("/login");
  if (session.staff) redirect("/");

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-sm flex-col justify-center px-5 py-10 text-center">
      <h1 className="text-2xl font-bold text-ink">You&rsquo;re signed in, but not on the team</h1>
      <p className="mt-3 text-sm text-ink-soft">
        This login ({session.user.email}) hasn&rsquo;t been given access to Egypt Eye Operations. Ask an admin to
        add this email on the Team page.
      </p>
      <form action={signOut} className="mt-6">
        <button type="submit" className={buttonQuietClass}>
          Sign out
        </button>
      </form>
    </main>
  );
}
