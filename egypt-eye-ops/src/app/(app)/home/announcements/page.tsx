import type { Metadata } from "next";
import Link from "next/link";
import { Flash, buttonClass, inputClass } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { announcementState, snippet } from "@/lib/culture";
import { listAnnouncementsForPage } from "@/lib/culture-queries";
import { formatDate } from "@/lib/dates";
import { audienceLabel } from "@/lib/home";
import { listPeople } from "@/lib/home-queries";
import { canManageHome } from "@/lib/roles";
import { Lbl, SubPageHeader, Tile, WhoFor, pill, smallPrimary } from "../parts";
import { saveAnnouncementAction } from "../culture-actions";

export const metadata: Metadata = { title: "Announcements" };

/**
 * Every announcement the signed-in person may read. For an employee that is
 * the published ones for them; for management it also includes drafts and
 * archived ones, labelled, with a form to write a new one.
 */
export default async function AnnouncementsPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { supabase, staff } = await requireStaff();
  const { ok, error } = await searchParams;
  const manager = canManageHome(staff.role);
  const [items, people] = await Promise.all([listAnnouncementsForPage(supabase), manager ? listPeople(supabase) : Promise.resolve([])]);
  const nameOf = (id: string) => {
    const p = people.find((x) => x.user_id === id);
    return p ? (p.name ?? p.email) : null;
  };

  return (
    <div className="mx-auto max-w-3xl">
      <Flash error={error} ok={ok} />
      <SubPageHeader title="Company announcements" subtitle={manager ? "Write, publish, pin and archive. A draft is visible to management only." : "News from management, newest and pinned first."} />

      {manager ? (
        <Tile id="new" tone="white" className="mb-5" testId="announcement-form">
          <h2 className="mb-3 text-sm font-semibold text-slate-700">New announcement</h2>
          <form action={saveAnnouncementAction} className="space-y-3">
            <label className="block">
              <Lbl>Title</Lbl>
              <input name="title" required maxLength={120} className={inputClass} />
            </label>
            <label className="block">
              <Lbl>Content</Lbl>
              <textarea name="body" required rows={5} maxLength={2000} className={inputClass} />
            </label>
            <label className="block">
              <Lbl>Category (optional)</Lbl>
              <input name="category" maxLength={40} placeholder="e.g. News, Policy, Celebration" className={inputClass} />
            </label>
            <div className="flex flex-wrap gap-x-6 gap-y-1">
              <label className="flex min-h-11 items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" name="pinned" className="size-5" />
                Pin to the top
              </label>
              <label className="flex min-h-11 items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" name="important" className="size-5" />
                Mark as important
              </label>
            </div>
            <WhoFor people={people} allowPeople allowPerson={false} />
            <div className="flex flex-wrap gap-2">
              <button type="submit" name="intent" value="publish" className={buttonClass}>
                Publish now
              </button>
              <button type="submit" name="intent" value="draft" className="inline-flex min-h-11 items-center rounded-lg bg-black/5 px-4 text-sm font-semibold text-ink hover:bg-black/10">
                Save as draft
              </button>
            </div>
          </form>
        </Tile>
      ) : null}

      {items.length === 0 ? (
        <p className="rounded-2xl bg-white px-4 py-6 text-sm text-slate-600 ring-1 ring-black/5" data-testid="announcements-empty">
          No announcements yet.
        </p>
      ) : (
        <ul className="space-y-2.5" data-testid="announcement-list">
          {items.map((a) => {
            const state = announcementState(a);
            return (
              <li key={a.id} data-testid="announcement-row" data-state={state}>
                <Link
                  href={`/home/announcements/${a.id}`}
                  className={`block rounded-2xl px-4 py-3 ring-1 transition hover:ring-sky-300 ${a.important ? "bg-rose-50 ring-rose-200" : "bg-white ring-slate-200"} ${state === "archived" ? "opacity-70" : ""}`}
                >
                  <span className="flex flex-wrap items-center gap-1.5">
                    {state === "draft" ? <span className={`${pill} bg-slate-800 text-white`}>Draft</span> : null}
                    {state === "archived" ? <span className={`${pill} bg-slate-200 text-slate-700`}>Archived</span> : null}
                    {a.pinned ? <span className={`${pill} bg-amber-100 text-amber-900`}>Pinned</span> : null}
                    {a.important ? <span className={`${pill} bg-rose-100 text-rose-800`}>Important</span> : null}
                    {a.category ? <span className={`${pill} bg-slate-100 text-slate-600`}>{a.category}</span> : null}
                    <span className="font-medium text-slate-800">{a.title}</span>
                  </span>
                  <span className="mt-1 block text-sm text-slate-600">{snippet(a.body, 160)}</span>
                  <span className="mt-1 block text-xs text-slate-500">
                    {formatDate((a.published_at ?? a.created_at).slice(0, 10))}
                    {manager ? ` · For: ${audienceLabel({ audience: a.audience, department: a.department, people: a.people }, nameOf)}` : ""}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-6">
        <Link href="/home" className={smallPrimary}>
          Back to Home
        </Link>
      </p>
    </div>
  );
}
