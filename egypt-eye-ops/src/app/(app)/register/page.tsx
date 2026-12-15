import { redirect } from "next/navigation";

// The Register is now Completed Services: only work that has been done, as a view of the same records.
// Planned and active bookings are on Leads and the Calendar. Old links and bookmarks land here.
export default async function RegisterRedirect({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; q?: string; ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const out = new URLSearchParams();
  for (const k of ["from", "to", "q", "ok", "error"] as const) if (sp[k]) out.set(k, sp[k] as string);
  redirect(`/completed${out.toString() ? `?${out.toString()}` : ""}`);
}
