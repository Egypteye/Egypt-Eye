import type { Metadata } from "next";
import Link from "next/link";
import { Empty, Flash, LinkButton, PageHeader, StageBadge, buttonClass, buttonQuietClass, inputClass } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { BOOKED_FILTERS, BOOKED_LABELS, STAGES, STAGE_LABELS, distinctValues, filterCustomers, isStage } from "@/lib/customers";
import { formatDate } from "@/lib/dates";
import { allCustomers } from "@/lib/queries";
import { canCreateCustomers, canExportCustomers } from "@/lib/roles";
import { telLink } from "@/lib/phone";

export const metadata: Metadata = { title: "Customers" };

const SHOWN = 200;

type Search = { q?: string; stage?: string; country?: string; source?: string; booked?: string; archived?: string; ok?: string; error?: string };

export default async function CustomersPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { supabase, staff } = await requireStaff();
  const sp = await searchParams;
  const q = sp.q ?? "";
  const stage = isStage(sp.stage) ? sp.stage : "";
  const booked = (BOOKED_FILTERS as readonly string[]).includes(sp.booked ?? "") ? (sp.booked as string) : "any";
  const showArchived = sp.archived === "1";

  const everyone = await allCustomers(supabase);
  const live = everyone.filter((c) => !c.merged_into);
  const matches = filterCustomers(everyone, { q, stage, country: sp.country, source: sp.source, booked, archived: showArchived });
  const rows = matches.slice(0, SHOWN);
  const sources = distinctValues(live, (c) => c.source);
  const active = [q, stage, sp.country, sp.source, booked !== "any" ? booked : "", showArchived ? "1" : ""].some(Boolean);

  // The same filters carry over to a download.
  const exportQuery = new URLSearchParams();
  for (const [k, v] of Object.entries({ q, stage, country: sp.country ?? "", source: sp.source ?? "", booked: booked === "any" ? "" : booked, archived: showArchived ? "1" : "" })) {
    if (v) exportQuery.set(k, v);
  }
  const download = (format: string) => `/customers/export?${new URLSearchParams([["format", format], ...exportQuery]).toString()}`;

  return (
    <>
      <PageHeader title="Customers" subtitle={`${matches.length} ${matches.length === 1 ? "person" : "people"}${active ? " match" : ""}${matches.length > SHOWN ? ` · showing the first ${SHOWN}` : ""}`}>
        {canCreateCustomers(staff.role) ? <LinkButton href="/customers/new">Add customer</LinkButton> : null}
      </PageHeader>
      <Flash error={sp.error} ok={sp.ok} />

      <form className="mb-4 space-y-3" role="search">
        <div className="flex gap-2">
          <input
            name="q"
            defaultValue={q}
            placeholder="Search name, phone, email or @instagram"
            aria-label="Search customers"
            className={`${inputClass} !mt-0`}
            autoComplete="off"
          />
          <button type="submit" className={buttonClass}>
            Search
          </button>
        </div>
        <details open={Boolean(stage || sp.country || sp.source || booked !== "any" || showArchived)} className="rounded-xl border border-black/10 bg-white">
          <summary className="flex min-h-11 cursor-pointer items-center px-4 text-sm font-semibold text-ink">Filters</summary>
          <div className="grid gap-3 border-t border-black/5 px-4 py-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="block text-xs font-semibold uppercase tracking-wider text-ink-soft">
              Stage
              <select name="stage" defaultValue={stage} className={inputClass}>
                <option value="">Any stage</option>
                {STAGES.map((s) => (
                  <option key={s} value={s}>
                    {STAGE_LABELS[s]}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-semibold uppercase tracking-wider text-ink-soft">
              Country or nationality
              <input name="country" defaultValue={sp.country ?? ""} placeholder="e.g. France" className={inputClass} autoComplete="off" />
            </label>
            <label className="block text-xs font-semibold uppercase tracking-wider text-ink-soft">
              Original source
              <select name="source" defaultValue={sp.source ?? ""} className={inputClass}>
                <option value="">Any source</option>
                {sources.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-semibold uppercase tracking-wider text-ink-soft">
              Bookings
              <select name="booked" defaultValue={booked} className={inputClass}>
                {BOOKED_FILTERS.map((b) => (
                  <option key={b} value={b}>
                    {BOOKED_LABELS[b]}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex min-h-11 items-center gap-2 text-sm text-ink sm:col-span-2">
              <input type="checkbox" name="archived" value="1" defaultChecked={showArchived} className="size-4" />
              Include archived customers
            </label>
            <div className="flex gap-2 sm:col-span-2 lg:justify-end">
              <button type="submit" className={buttonClass}>
                Apply
              </button>
              {active ? (
                <Link href="/customers" className={buttonQuietClass}>
                  Clear
                </Link>
              ) : null}
            </div>
          </div>
        </details>
      </form>

      {rows.length === 0 ? (
        <Empty>{active ? "No customer matches that." : canCreateCustomers(staff.role) ? "No customers yet. Add the first one." : "No customers yet."}</Empty>
      ) : (
        <>
          {/* A phone gets cards; a larger screen gets a table. */}
          <ul className="grid gap-2 sm:hidden">
            {rows.map((c) => (
              <li key={c.id}>
                <Link href={`/customers/${c.id}`} className="block rounded-xl border border-black/10 bg-white px-4 py-3 shadow-sm">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold text-ink">
                      {c.name}
                      {c.archived ? <span className="ml-2 text-xs font-normal text-ink-soft">(archived)</span> : null}
                    </p>
                    <StageBadge stage={c.stage} />
                  </div>
                  <p className="text-sm text-ink-soft tabular">{c.phone ?? c.whatsapp ?? c.email ?? c.instagram ?? "No contact details yet"}</p>
                  <p className="text-xs text-ink-soft">{[c.country ?? c.nationality, c.source, c.bookings_count ? `${c.bookings_count} ${c.bookings_count === 1 ? "booking" : "bookings"}` : null].filter(Boolean).join(" · ")}</p>
                </Link>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto rounded-xl border border-black/10 bg-white shadow-sm sm:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-black/10 text-xs uppercase tracking-wider text-ink-soft">
                <tr>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Stage</th>
                  <th className="px-4 py-3">Contact</th>
                  <th className="px-4 py-3">Country</th>
                  <th className="px-4 py-3">Source</th>
                  <th className="px-4 py-3">Trips</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id} className="border-b border-black/5 last:border-0 hover:bg-cream/50">
                    <td className="px-4 py-3">
                      <Link href={`/customers/${c.id}`} className="font-semibold text-ink underline decoration-gold-dark/40 hover:decoration-gold-dark">
                        {c.name}
                      </Link>
                      {c.archived ? <span className="ml-2 text-xs text-ink-soft">(archived)</span> : null}
                    </td>
                    <td className="px-4 py-3">
                      <StageBadge stage={c.stage} />
                    </td>
                    <td className="px-4 py-3 text-ink-soft">
                      {c.phone ? (
                        <a href={telLink(c.phone) ?? undefined} className="tabular hover:text-ink">
                          {c.phone}
                        </a>
                      ) : (
                        (c.whatsapp ?? c.email ?? "—")
                      )}
                      {c.instagram ? <span className="block text-xs">{c.instagram}</span> : null}
                    </td>
                    <td className="px-4 py-3 text-ink-soft">{c.country ?? c.nationality ?? "—"}</td>
                    <td className="px-4 py-3 text-ink-soft">{c.source ?? "—"}</td>
                    <td className="px-4 py-3 text-ink-soft">
                      {c.bookings_count > 0 ? `${c.bookings_count}${c.last_travel ? ` · last ${formatDate(c.last_travel)}` : ""}` : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {canExportCustomers(staff.role) ? (
        <p className="mt-6 flex flex-wrap items-center gap-2 text-sm text-ink-soft">
          Download {active ? "these" : "all"} customers with their bookings:
          <a href={download("xlsx")} className="font-semibold text-gold-dark underline">
            Excel
          </a>
          <a href={download("csv")} className="font-semibold text-gold-dark underline">
            CSV
          </a>
        </p>
      ) : null}
    </>
  );
}
