import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Flash, buttonClass, inputClass } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { REVIEW_STATUSES, SUGGESTION_LABELS, SUGGESTION_TONES, canReply, suggestionBonusState } from "@/lib/culture";
import { getSuggestion, listSuggestionComments } from "@/lib/culture-queries";
import { formatDate } from "@/lib/dates";
import { formatEgp } from "@/lib/home";
import { listPeople } from "@/lib/home-queries";
import { isUuid } from "@/lib/queries";
import { canManageHome } from "@/lib/roles";
import { Lbl, SubPageHeader, Tile, pill, smallButton, smallPrimary } from "../../parts";
import {
  publishSuggestionAction,
  replySuggestionAction,
  reviewSuggestionAction,
  setSuggestionBonusAction,
  setSuggestionBonusPaidAction,
  unpublishSuggestionAction,
} from "../../culture-actions";

export const metadata: Metadata = { title: "Suggestion" };

export default async function SuggestionPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { id } = await params;
  const { ok, error } = await searchParams;
  const { supabase, staff } = await requireStaff();
  if (!isUuid(id)) notFound();
  // Somebody else's suggestion comes back empty from the database: not found.
  const s = await getSuggestion(supabase, id);
  if (!s) notFound();
  const manager = canManageHome(staff.role);
  const mine = s.user_id === staff.userId;
  const [thread, people] = await Promise.all([listSuggestionComments(supabase, id), manager ? listPeople(supabase) : Promise.resolve([])]);
  const author = people.find((p) => p.user_id === s.user_id);
  const bonus = suggestionBonusState(s);
  const bonusText = formatEgp(s.bonus_egp);

  return (
    <div className="mx-auto max-w-3xl">
      <Flash error={error} ok={ok} />
      <SubPageHeader title="Suggestion" backHref="/home/suggestions" backLabel="Suggestions" />

      <Tile tone="white" testId="suggestion-detail">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`${pill} ${SUGGESTION_TONES[s.status]}`} data-testid="suggestion-status">
            {SUGGESTION_LABELS[s.status]}
          </span>
          <span className="text-xs text-slate-500">
            {manager ? `From ${author ? (author.name ?? author.email) : "a former team member"} · ` : ""}
            {formatDate(s.created_at.slice(0, 10))}
          </span>
        </div>
        <h2 className="mt-2 text-xl font-semibold text-slate-800" data-testid="suggestion-title">
          {s.title}
        </h2>
        <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-700">{s.body}</p>
        {bonus !== "none" || s.recognition ? (
          <p className="mt-3 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-900" data-testid="suggestion-bonus">
            {s.recognition ? `Recognition: ${s.recognition}. ` : ""}
            {bonusText ? `Bonus: ${bonusText} (${bonus === "paid" ? "paid" : "approved, not paid yet"}).` : ""}
          </p>
        ) : null}
      </Tile>

      <h2 className="mb-2 mt-6 text-sm font-semibold text-slate-700">Conversation</h2>
      {thread.length === 0 ? (
        <p className="text-sm text-slate-600" data-testid="thread-empty">
          No replies yet. Management will answer here.
        </p>
      ) : (
        <ul className="space-y-2" data-testid="thread">
          {thread.map((c) => (
            <li
              key={c.id}
              data-testid={c.internal ? "comment-internal" : "comment"}
              className={`rounded-2xl px-4 py-2.5 text-sm ring-1 ${c.internal ? "bg-slate-100 text-slate-700 ring-slate-300" : c.from_management ? "bg-sky-50 text-slate-800 ring-sky-100" : "bg-white text-slate-800 ring-slate-200"}`}
            >
              <p className="mb-0.5 text-xs font-semibold text-slate-500">
                {c.internal ? "Internal note (never shown to the employee)" : c.from_management ? "Management" : mine ? "You" : "Employee"} · {formatDate(c.created_at.slice(0, 10))}
              </p>
              <p className="whitespace-pre-line">{c.body}</p>
            </li>
          ))}
        </ul>
      )}

      {mine && canReply(s.status) ? (
        <form action={replySuggestionAction.bind(null, s.id)} className="mt-3 space-y-2" data-testid="reply-form">
          <textarea name="body" required rows={3} maxLength={1000} placeholder={s.status === "needs_clarification" ? "Answer management's question" : "Add something"} className={inputClass} aria-label="Your reply" />
          <button type="submit" className={smallPrimary}>
            Send
          </button>
        </form>
      ) : null}

      {manager ? (
        <Tile tone="slate" className="mt-8" testId="suggestion-admin">
          <h2 className="mb-3 text-xs font-bold uppercase tracking-[0.14em] text-slate-600">Management</h2>

          {s.status !== "published" ? (
            <form action={reviewSuggestionAction.bind(null, s.id)} className="space-y-3" data-testid="review-form">
              <label className="block">
                <Lbl>Decision</Lbl>
                <select name="status" defaultValue={s.status === "submitted" ? "under_review" : REVIEW_STATUSES.includes(s.status as never) ? s.status : "approved"} className={inputClass}>
                  {REVIEW_STATUSES.map((r) => (
                    <option key={r} value={r}>
                      {SUGGESTION_LABELS[r]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <Lbl>Answer to the employee (needed to reject or ask a question)</Lbl>
                <textarea name="response" rows={3} maxLength={1000} className={inputClass} />
              </label>
              <label className="block">
                <Lbl>Internal comment (the employee never sees this)</Lbl>
                <textarea name="internal" rows={2} maxLength={1000} className={inputClass} />
              </label>
              <button type="submit" className={buttonClass}>
                Save review
              </button>
            </form>
          ) : (
            <p className="text-sm text-slate-600">This suggestion is published on Home. Take it down to change its status.</p>
          )}

          {s.status === "approved" ? (
            <form action={publishSuggestionAction.bind(null, s.id)} className="mt-5 space-y-3 border-t border-slate-200 pt-4" data-testid="publish-form">
              <p className="text-sm text-slate-700">Publishing shows this suggestion to everyone on Home. It is never published automatically.</p>
              <label className="flex min-h-11 items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" name="show_name" className="size-5" />
                Show {author ? (author.name ?? author.email) : "the author"}&rsquo;s name
              </label>
              <label className="block">
                <Lbl>Management response to show (optional)</Lbl>
                <textarea name="response" rows={2} maxLength={1000} defaultValue={s.response ?? ""} className={inputClass} />
              </label>
              <button type="submit" className={buttonClass} data-testid="publish">
                Publish on Home
              </button>
            </form>
          ) : null}

          {s.status === "published" ? (
            <form action={unpublishSuggestionAction.bind(null, s.id)} className="mt-4">
              <button type="submit" className={smallButton} data-testid="unpublish">
                Take down from Home
              </button>
            </form>
          ) : null}

          {s.status === "approved" || s.status === "published" ? (
            <div className="mt-5 border-t border-slate-200 pt-4" data-testid="bonus-section">
              <h3 className="mb-2 text-sm font-semibold text-slate-700">Bonus or recognition</h3>
              {bonus === "paid" ? (
                <p className="text-sm text-slate-600">The bonus has been paid and can no longer be changed.</p>
              ) : (
                <form action={setSuggestionBonusAction.bind(null, s.id)} className="space-y-3">
                  <label className="block">
                    <Lbl>Bonus in EGP (optional)</Lbl>
                    <input name="bonus" inputMode="numeric" defaultValue={s.bonus_egp ?? ""} placeholder="e.g. 500" className={inputClass} />
                  </label>
                  <label className="block">
                    <Lbl>Recognition (optional)</Lbl>
                    <input name="recognition" maxLength={200} defaultValue={s.recognition ?? ""} className={inputClass} />
                  </label>
                  <p className="text-xs text-slate-500">Saving approves the bonus. It stays unpaid until you mark it paid.</p>
                  <div className="flex gap-2">
                    <button type="submit" className={smallPrimary}>
                      Save
                    </button>
                    {s.bonus_egp !== null || s.recognition ? (
                      <button type="submit" name="clear" value="yes" className={smallButton}>
                        Clear
                      </button>
                    ) : null}
                  </div>
                </form>
              )}
              {bonus !== "none" ? (
                <form action={setSuggestionBonusPaidAction.bind(null, s.id)} className="mt-3">
                  <input type="hidden" name="paid" value={bonus === "paid" ? "no" : "yes"} />
                  <button type="submit" className={smallButton} data-testid="bonus-paid">
                    {bonus === "paid" ? "Mark as not paid" : "Mark bonus as paid"}
                  </button>
                </form>
              ) : null}
            </div>
          ) : null}
        </Tile>
      ) : null}
    </div>
  );
}
