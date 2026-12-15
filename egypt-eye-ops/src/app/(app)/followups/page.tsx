import { redirect } from "next/navigation";

// Follow-ups no longer have a page or a menu tab of their own: they are a section of My Desk,
// working on the same lead records. This keeps old bookmarks, and the messages that the lead
// actions send back to "/followups", landing in the right place.
export default async function FollowupsRedirect({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const out = new URLSearchParams();
  if (sp.ok) out.set("ok", sp.ok);
  if (sp.error) out.set("error", sp.error);
  const map: Record<string, string> = { q: "fq", platform: "fplatform", show: "fshow", when: "fwhen", owner: "fowner" };
  for (const [from, to] of Object.entries(map)) if (sp[from]) out.set(to, sp[from] as string);
  const query = out.toString();
  redirect(`/desk${query ? `?${query}` : ""}#followups`);
}
