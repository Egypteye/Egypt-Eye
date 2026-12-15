import type { Metadata } from "next";
import Link from "next/link";
import { Flash } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { SUGGESTION_LABELS, SUGGESTION_STATUSES, SUGGESTION_TONES, isSuggestionStatus, snippet } from "@/lib/culture";
import { listMySuggestions, listSuggestionsForReview } from "@/lib/culture-queries";
import { formatDate } from "@/lib/dates";
import { listPeople } from "@/lib/home-queries";
import { canManageHome } from "@/lib/roles";
import { SubPageHeader, pill } from "../parts";

export const metadata: Metadata = { title: "Suggestions" };

/**
 * An employee sees their own suggestions and where each one stands. Management
 * sees the review queue (everyone's), filtered by status. The database is what
 * keeps an employee's list to their own; this page only asks.
 */
export default async function SuggestionsPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; status?: string }> }) {
  const { supabase, staff } = await requireStaff();
  const { ok, error, status } = await searchParams;
  const manager = canManageHome(staff.role);
  const filter = manager && isSuggestionStatus(status) ? status : null;
  const [items, people] = await Promise.all([
    manager ? listSuggestionsForReview(supabase, filter) : listMySuggestions(supabase, staff.userId),
    manager ? listPeople(supabase) : Promise.resolve([]),
  ]);
  const nameOf = (id: string) => {
    const p = people.find((x) => x.user_id === id);
    return p ? (p.name ?? p.email) : "Former team member";
  };

  return (
    <div className="mx-auto max-w-3xl">
      <Flash error={error} ok={ok} />
      <SubPageHeader
        title={manager ? "Suggestions to review" : "My suggestions"}
        subtitle={manager ? "Ideas sent privately by the team. Nothing is shown to anyone else unless you publish it." : "Your ideas, sent privately to management, and where each one stands."}
      />

      {manager ? (
        <nav className="mb-4 flex flex-wrap gap-1.5" aria-label="Filter by status" data-testid="suggestion-filter">
          <Link href="/home/suggestions" className={`${pill} ${!filter ? "bg-brand text-on-brand" : "bg-sand text-ink-soft ring-1 ring-line"}`}>
            All
          </Link>
          {SUGGESTION_STATUSES.map((s) => (
            <Link key={s} href={`/home/suggestions?status=${s}`} className={`${pill} ${filter === s ? "bg-brand text-on-brand" : "bg-sand text-ink-soft ring-1 ring-line"}`}>
              {SUGGESTION_LABELS[s]}
            </Link>
          ))}
        </nav>
      ) : null}

      {items.length === 0 ? (
        <p className="rounded-2xl bg-sand px-4 py-6 text-sm text-ink-soft ring-1 ring-line-soft" data-testid="suggestions-empty">
          {manager ? "No suggestions here." : "You have not sent a suggestion yet. You can write one on Home."}
        </p>
      ) : (
        <ul className="space-y-2.5" data-testid="suggestion-list">
          {items.map((s) => (
            <li key={s.id}>
              <Link href={`/home/suggestions/${s.id}`} className="block rounded-2xl bg-sand px-4 py-3 ring-1 ring-line transition hover:ring-info-line" data-testid="suggestion-row">
                <span className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-ink">{s.title}</span>
                  <span className={`${pill} ${SUGGESTION_TONES[s.status]}`}>{SUGGESTION_LABELS[s.status]}</span>
                </span>
                <span className="mt-1 block text-sm text-ink-soft">{snippet(s.body, 150)}</span>
                <span className="mt-1 block text-xs text-ink-soft">
                  {manager ? `${nameOf(s.user_id)} · ` : ""}
                  {formatDate(s.created_at.slice(0, 10))}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
