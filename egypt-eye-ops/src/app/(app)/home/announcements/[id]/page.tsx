import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Flash, buttonClass, inputClass } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { announcementState } from "@/lib/culture";
import { getAnnouncement } from "@/lib/culture-queries";
import { formatDate } from "@/lib/dates";
import { audienceLabel } from "@/lib/home";
import { listPeople } from "@/lib/home-queries";
import { isUuid } from "@/lib/queries";
import { canManageHome } from "@/lib/roles";
import { Lbl, SubPageHeader, Tile, pill, smallButton, smallPrimary } from "../../parts";
import { setAnnouncementStateAction, updateAnnouncementAction } from "../../culture-actions";

export const metadata: Metadata = { title: "Announcement" };

export default async function AnnouncementPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { id } = await params;
  const { ok, error } = await searchParams;
  const { supabase, staff } = await requireStaff();
  if (!isUuid(id)) notFound();
  // The database decides: an employee asking for a draft, an archived one or
  // one meant for someone else gets nothing back, so this is "not found".
  const a = await getAnnouncement(supabase, id);
  if (!a) notFound();
  const manager = canManageHome(staff.role);
  const people = manager ? await listPeople(supabase) : [];
  const nameOf = (uid: string) => {
    const p = people.find((x) => x.user_id === uid);
    return p ? (p.name ?? p.email) : null;
  };
  const state = announcementState(a);
  const change = (name: string, label: string, primary = false) => (
    <form action={setAnnouncementStateAction.bind(null, a.id)}>
      <input type="hidden" name="change" value={name} />
      <button type="submit" className={primary ? smallPrimary : smallButton} data-testid={`announcement-${name}`}>
        {label}
      </button>
    </form>
  );

  return (
    <div className="mx-auto max-w-3xl">
      <Flash error={error} ok={ok} />
      <SubPageHeader title="Announcement" backHref="/home/announcements" backLabel="All announcements" />
      <Tile tone="white" testId="announcement-detail">
        <div className="flex flex-wrap items-center gap-1.5">
          {state === "draft" ? <span className={`${pill} bg-slate-800 text-white`}>Draft: employees cannot see this</span> : null}
          {state === "archived" ? <span className={`${pill} bg-slate-200 text-slate-700`}>Archived</span> : null}
          {a.pinned ? <span className={`${pill} bg-amber-100 text-amber-900`}>Pinned</span> : null}
          {a.important ? <span className={`${pill} bg-rose-100 text-rose-800`}>Important</span> : null}
          {a.category ? <span className={`${pill} bg-slate-100 text-slate-600`}>{a.category}</span> : null}
        </div>
        <h2 className="mt-2 text-2xl font-semibold leading-snug text-slate-800" data-testid="announcement-title">
          {a.title}
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          {a.published_at ? `Published ${formatDate(a.published_at.slice(0, 10))}` : `Written ${formatDate(a.created_at.slice(0, 10))}`}
          {manager ? ` · For: ${audienceLabel({ audience: a.audience, department: a.department, people: a.people }, nameOf)}` : ""}
        </p>
        <div className="mt-4 whitespace-pre-line text-base leading-relaxed text-slate-700" data-testid="announcement-body">
          {a.body}
        </div>
      </Tile>

      {manager ? (
        <Tile tone="slate" className="mt-4" testId="announcement-admin">
          <h2 className="mb-3 text-xs font-bold uppercase tracking-[0.14em] text-slate-600">Management</h2>
          <div className="flex flex-wrap gap-2">
            {a.published ? change("unpublish", "Take back to draft") : change("publish", "Publish", true)}
            {a.pinned ? change("unpin", "Unpin") : change("pin", "Pin to the top")}
            {a.archived ? change("restore", "Restore") : change("archive", "Archive")}
          </div>
          <details className="mt-4 rounded-2xl border border-dashed border-slate-300 bg-white/70 open:bg-white">
            <summary className="flex min-h-11 cursor-pointer list-none items-center px-4 text-sm font-semibold text-slate-700 [&::-webkit-details-marker]:hidden">Edit the text</summary>
            <form action={updateAnnouncementAction.bind(null, a.id)} className="space-y-3 border-t border-slate-100 px-4 py-4">
              <label className="block">
                <Lbl>Title</Lbl>
                <input name="title" required maxLength={120} defaultValue={a.title} className={inputClass} />
              </label>
              <label className="block">
                <Lbl>Content</Lbl>
                <textarea name="body" required rows={6} maxLength={2000} defaultValue={a.body} className={inputClass} />
              </label>
              <label className="block">
                <Lbl>Category (optional)</Lbl>
                <input name="category" maxLength={40} defaultValue={a.category ?? ""} className={inputClass} />
              </label>
              <label className="flex min-h-11 items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" name="important" defaultChecked={a.important} className="size-5" />
                Mark as important
              </label>
              <button type="submit" className={buttonClass}>
                Save
              </button>
            </form>
          </details>
        </Tile>
      ) : null}
    </div>
  );
}
