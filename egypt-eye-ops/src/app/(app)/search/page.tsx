import type { Metadata } from "next";
import Link from "next/link";
import { Card, Empty, PageHeader } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { SEARCH_KINDS, SEARCH_KIND_LABELS, cleanQuery, searchKindsFor, tooShort, MIN_QUERY } from "@/lib/search";
import { runSearch } from "@/lib/search-queries";

export const metadata: Metadata = { title: "Search" };

/**
 * Search is a normal page on the person's own session, not a public endpoint:
 * what they may find is decided first by their role (searchKindsFor), then by
 * the database's row rules. Nothing is suggested while typing, so there is no
 * second route that could leak a name.
 */
export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { supabase, staff } = await requireStaff();
  const kinds = searchKindsFor(staff.role);
  const q = cleanQuery((await searchParams).q);

  if (kinds.length === 0) {
    return (
      <>
        <PageHeader title="Search" />
        <Empty>Search is not part of your role. Everything you may open is in the menu.</Empty>
      </>
    );
  }

  const searched = q.length > 0 && !tooShort(q);
  const results = searched ? await runSearch(supabase, staff.role, staff.department, q) : null;
  const total = results ? SEARCH_KINDS.reduce((n, k) => n + results[k].length, 0) : 0;

  return (
    <>
      <PageHeader title="Search" subtitle={`Looking in: ${kinds.map((k) => SEARCH_KIND_LABELS[k].toLowerCase()).join(", ")}`} />
      <form action="/search" role="search" className="mb-5 flex gap-2">
        <input name="q" defaultValue={q} aria-label="Search" placeholder="Name, reference, phone or email" autoComplete="off" className="min-h-11 w-full rounded-xl border border-line bg-sand px-4 text-sm text-ink placeholder:text-faint" />
        <button type="submit" className="min-h-11 rounded-xl bg-brand px-5 text-sm font-semibold text-on-brand">
          Search
        </button>
      </form>

      {q.length > 0 && tooShort(q) ? <Empty>Type at least {MIN_QUERY} characters.</Empty> : null}
      {!searched && q.length === 0 ? <Empty>Type a name, a booking reference, a phone number or an email.</Empty> : null}
      {results && total === 0 ? <Empty>Nothing found for “{q}”.</Empty> : null}

      {results ? (
        <div className="grid gap-4 md:grid-cols-2" data-testid="search-results">
          {kinds
            .filter((k) => results[k].length > 0)
            .map((k) => (
              <Card key={k} title={`${SEARCH_KIND_LABELS[k]} · ${results[k].length}`}>
                <ul className="divide-y divide-line-soft">
                  {results[k].map((hit) => (
                    <li key={hit.key}>
                      <Link href={hit.href} className="flex min-h-11 flex-col justify-center py-2 hover:text-gold-dark">
                        <span className="text-sm font-semibold text-ink">{hit.title}</span>
                        {hit.detail ? <span className="text-xs text-ink-soft">{hit.detail}</span> : null}
                      </Link>
                    </li>
                  ))}
                </ul>
              </Card>
            ))}
        </div>
      ) : null}
    </>
  );
}
