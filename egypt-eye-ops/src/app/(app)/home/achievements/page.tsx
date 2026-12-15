import type { Metadata } from "next";
import { Flash, buttonClass, inputClass } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { listAllAchievements, listMyAchievements } from "@/lib/culture-queries";
import { formatDate, todayInCairo } from "@/lib/dates";
import { listPeople } from "@/lib/home-queries";
import { canManageHome } from "@/lib/roles";
import { Lbl, SubPageHeader, Tile, pill, smallButton, smallPrimary } from "../parts";
import { awardAchievementAction, setAchievementArchivedAction, updateAchievementAction } from "../culture-actions";

export const metadata: Metadata = { title: "Achievements" };

/**
 * An employee's achievement history (their own, newest first). Management also
 * gets the form to award one, and everyone's achievements to edit or hide.
 */
export default async function AchievementsPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { supabase, staff } = await requireStaff();
  const { ok, error } = await searchParams;
  const manager = canManageHome(staff.role);
  const [mine, all, people] = await Promise.all([
    listMyAchievements(supabase, staff.userId),
    manager ? listAllAchievements(supabase) : Promise.resolve([]),
    manager ? listPeople(supabase) : Promise.resolve([]),
  ]);
  const nameOf = (id: string) => {
    const p = people.find((x) => x.user_id === id);
    return p ? (p.name ?? p.email) : "Former team member";
  };

  return (
    <div className="mx-auto max-w-3xl">
      <Flash error={error} ok={ok} />
      <SubPageHeader title="My achievements" subtitle="Recognition you have received, newest first." />

      {mine.length === 0 ? (
        <p className="rounded-2xl bg-white px-4 py-6 text-sm text-slate-600 ring-1 ring-black/5" data-testid="achievements-empty">
          Nothing here yet. When management recognises your work, it will appear here.
        </p>
      ) : (
        <ul className="space-y-2.5" data-testid="achievement-history">
          {mine.map((a) => (
            <li key={a.id} className="rounded-2xl bg-emerald-50/70 px-4 py-3 ring-1 ring-emerald-100" data-testid="achievement">
              <p className="font-semibold text-slate-800">{a.title}</p>
              {a.description ? <p className="mt-0.5 text-sm text-slate-600">{a.description}</p> : null}
              <p className="mt-1 text-xs text-slate-500">
                {formatDate(a.awarded_on)}
                {a.source ? ` · From ${a.source}` : ""}
              </p>
            </li>
          ))}
        </ul>
      )}

      {manager ? (
        <>
          <Tile id="award" tone="white" className="mt-8" testId="award-form">
            <h2 className="mb-3 text-sm font-semibold text-slate-700">Award an achievement</h2>
            <form action={awardAchievementAction} className="space-y-3">
              <label className="block">
                <Lbl>Who receives it?</Lbl>
                <select name="person" required defaultValue="" className={inputClass}>
                  <option value="" disabled>
                    Choose a person
                  </option>
                  {people.map((p) => (
                    <option key={p.user_id} value={p.user_id}>
                      {p.name ?? p.email}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <Lbl>Title</Lbl>
                <input name="title" required maxLength={120} className={inputClass} />
              </label>
              <label className="block">
                <Lbl>Description (optional)</Lbl>
                <textarea name="description" rows={3} maxLength={1000} className={inputClass} />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <Lbl>Date</Lbl>
                  <input name="awarded_on" type="date" defaultValue={todayInCairo()} className={inputClass} />
                </label>
                <label className="block">
                  <Lbl>Recognised by</Lbl>
                  <input name="source" maxLength={80} placeholder="Management" className={inputClass} />
                </label>
              </div>
              <button type="submit" className={buttonClass}>
                Award
              </button>
            </form>
          </Tile>

          <h2 className="mb-2 mt-8 text-sm font-semibold text-slate-700">Everyone&rsquo;s achievements</h2>
          {all.length === 0 ? (
            <p className="text-sm text-slate-600">None awarded yet.</p>
          ) : (
            <ul className="space-y-2.5" data-testid="all-achievements">
              {all.map((a) => (
                <li key={a.id} className={`rounded-2xl bg-white px-4 py-3 ring-1 ring-slate-200 ${a.archived ? "opacity-70" : ""}`} data-testid="achievement-row">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium text-slate-800">
                        {a.title} {a.archived ? <span className={`${pill} ml-1 bg-slate-200 text-slate-700`}>Hidden</span> : null}
                      </p>
                      <p className="text-xs text-slate-500">
                        {nameOf(a.user_id)} · {formatDate(a.awarded_on)}
                        {a.source ? ` · ${a.source}` : ""}
                      </p>
                    </div>
                    <form action={setAchievementArchivedAction.bind(null, a.id)}>
                      <input type="hidden" name="archived" value={a.archived ? "no" : "yes"} />
                      <button type="submit" className={smallButton}>
                        {a.archived ? "Show again" : "Hide"}
                      </button>
                    </form>
                  </div>
                  <details className="mt-2">
                    <summary className="cursor-pointer text-xs font-semibold text-slate-600 underline-offset-2 hover:underline">Edit</summary>
                    <form action={updateAchievementAction.bind(null, a.id)} className="mt-2 space-y-2">
                      <input name="title" required maxLength={120} defaultValue={a.title} className={inputClass} aria-label="Title" />
                      <textarea name="description" rows={2} maxLength={1000} defaultValue={a.description ?? ""} className={inputClass} aria-label="Description" />
                      <div className="grid grid-cols-2 gap-2">
                        <input name="awarded_on" type="date" defaultValue={a.awarded_on} className={inputClass} aria-label="Date" />
                        <input name="source" maxLength={80} defaultValue={a.source ?? ""} className={inputClass} aria-label="Recognised by" />
                      </div>
                      <button type="submit" className={smallPrimary}>
                        Save
                      </button>
                    </form>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : null}
    </div>
  );
}
