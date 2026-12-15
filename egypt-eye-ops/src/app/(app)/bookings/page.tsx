import { redirect } from "next/navigation";

// The list of bookings is now the Leads page (In Progress, and Confirmed & Upcoming), or Completed
// Services once a booking is done. Individual bookings (/bookings/<ref>) are unchanged.
export default async function BookingsRedirect({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; ok?: string; error?: string }> }) {
  const { q, status, ok, error } = await searchParams;
  const out = new URLSearchParams();
  if (q) out.set("q", q);
  if (ok) out.set("ok", ok);
  if (error) out.set("error", error);
  if (status === "completed") redirect(`/completed${q ? `?q=${encodeURIComponent(q)}` : ""}`);
  if (status === "cancelled") {
    out.set("closed", "1");
  } else if (status === "confirmed") {
    out.set("view", "confirmed");
  }
  redirect(`/leads${out.toString() ? `?${out.toString()}` : ""}`);
}
