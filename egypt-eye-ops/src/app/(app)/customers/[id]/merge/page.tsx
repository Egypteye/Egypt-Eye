import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Card, Empty, Flash, PageHeader, buttonClass, buttonQuietClass, inputClass } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { FIELD_LABELS, STAGE_LABELS, isFilled, searchText } from "@/lib/customers";
import { allCustomers, findCustomerMatches, getCustomer, isUuid } from "@/lib/queries";
import { canMergeCustomers } from "@/lib/roles";
import { matchesSearch } from "@/lib/customers";
import { mergeCustomersAction } from "../../actions";

export const metadata: Metadata = { title: "Merge customers" };

const COMPARE = ["name", "phone", "whatsapp", "email", "instagram", "other_socials", "nationality", "country", "language", "source", "notes"] as const;

export default async function MergePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ with?: string; q?: string; error?: string }>;
}) {
  const { supabase, staff } = await requireStaff();
  const { id } = await params;
  const { with: withId, q = "", error } = await searchParams;
  if (!canMergeCustomers(staff.role)) redirect(`/customers/${id}`);

  const keep = await getCustomer(supabase, id);
  if (!keep || keep.merged_into) notFound();
  const other = withId && isUuid(withId) && withId !== id ? await getCustomer(supabase, withId) : null;

  // Step 1: choose the other profile. Likely ones first (same phone, email or handle), or search.
  if (!other || other.merged_into) {
    const likely = await findCustomerMatches(supabase, { phone: keep.phone, whatsapp: keep.whatsapp, email: keep.email, instagram: keep.instagram, other: keep.other_socials }, id);
    const found = q ? (await allCustomers(supabase)).filter((c) => c.id !== id && !c.merged_into && matchesSearch(c, q)).slice(0, 15) : [];
    return (
      <>
        <PageHeader title={`Merge into ${keep.name}`} subtitle="Step 1 of 2: which profile is the same person?">
          <Link href={`/customers/${id}`} className="text-sm font-semibold text-gold-dark underline">
            ← Back to the profile
          </Link>
        </PageHeader>
        <Flash error={error} />
        <Card>
          {likely.length > 0 ? (
            <div className="mb-5">
              <p className="mb-2 text-sm font-semibold text-ink">Probably the same person (same contact details)</p>
              <ul className="space-y-2">
                {likely.map((m) => (
                  <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-black/10 px-3 py-2">
                    <span className="text-sm">
                      <span className="block font-semibold text-ink">{m.name}</span>
                      <span className="block text-xs text-ink-soft">Same {m.matched.join(" and ")}</span>
                    </span>
                    <Link href={`/customers/${id}/merge?with=${m.id}`} className={buttonClass}>
                      Compare
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <form role="search" className="flex gap-2">
            <input name="q" defaultValue={q} placeholder="Or search by name, phone, email or @instagram" aria-label="Find the other profile" className={`${inputClass} !mt-0`} autoComplete="off" />
            <button type="submit" className={buttonQuietClass}>
              Search
            </button>
          </form>
          {q ? (
            found.length === 0 ? (
              <div className="mt-3">
                <Empty>No other customer matches that.</Empty>
              </div>
            ) : (
              <ul className="mt-3 space-y-2">
                {found.map((m) => (
                  <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-black/10 px-3 py-2">
                    <span className="text-sm">
                      <span className="block font-semibold text-ink">{m.name}</span>
                      <span className="block text-xs text-ink-soft">{searchText(m).includes("@") ? "" : [m.phone, m.email, m.instagram].filter(Boolean).join(" · ") || "No contact details"}</span>
                    </span>
                    <Link href={`/customers/${id}/merge?with=${m.id}`} className={buttonClass}>
                      Compare
                    </Link>
                  </li>
                ))}
              </ul>
            )
          ) : null}
        </Card>
      </>
    );
  }

  // Step 2: compare, then confirm.
  return (
    <>
      <PageHeader title="Merge two profiles" subtitle="Step 2 of 2: check, then confirm.">
        <Link href={`/customers/${id}/merge`} className="text-sm font-semibold text-gold-dark underline">
          ← Choose a different profile
        </Link>
      </PageHeader>
      <Flash error={error} />
      <Card>
        <p className="mb-4 text-sm text-ink">
          <strong>{keep.name}</strong> stays. <strong>{other.name}</strong> is folded in: their bookings, follow-ups, notes and history move to
          {" "}{keep.name}, any detail {keep.name} is missing is filled in from {other.name}, and anything that differs is written into a note so
          nothing is lost. {other.name} is then archived with a pointer back here. This can&rsquo;t be undone with one click.
        </p>
        <div className="overflow-x-auto rounded-lg border border-black/10">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-black/10 text-xs uppercase tracking-wider text-ink-soft">
              <tr>
                <th className="px-3 py-2"> </th>
                <th className="px-3 py-2">Stays: {keep.name}</th>
                <th className="px-3 py-2">Folded in: {other.name}</th>
              </tr>
            </thead>
            <tbody>
              {COMPARE.map((k) => (
                <tr key={k} className="border-b border-black/5 align-top last:border-0">
                  <th className="px-3 py-2 text-xs font-semibold uppercase tracking-wider text-ink-soft">{FIELD_LABELS[k]}</th>
                  <td className="px-3 py-2 text-ink">{isFilled(keep[k]) ? String(keep[k]) : <span className="text-ink-soft">—</span>}</td>
                  <td className="px-3 py-2 text-ink">{isFilled(other[k]) ? String(other[k]) : <span className="text-ink-soft">—</span>}</td>
                </tr>
              ))}
              <tr className="align-top">
                <th className="px-3 py-2 text-xs font-semibold uppercase tracking-wider text-ink-soft">Journey</th>
                <td className="px-3 py-2 text-ink">
                  {STAGE_LABELS[keep.stage]} · {keep.bookings_count} booking{keep.bookings_count === 1 ? "" : "s"}
                </td>
                <td className="px-3 py-2 text-ink">
                  {STAGE_LABELS[other.stage]} · {other.bookings_count} booking{other.bookings_count === 1 ? "" : "s"}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <form action={mergeCustomersAction.bind(null, keep.id)} className="mt-4 space-y-3">
          <input type="hidden" name="remove" value={other.id} />
          <label className="flex items-start gap-2 text-sm text-ink">
            <input type="checkbox" name="confirm" value="yes" required className="mt-0.5 size-4" />
            <span>
              Yes, {other.name} and {keep.name} are the same person. Merge them.
            </span>
          </label>
          <div className="flex gap-2">
            <button type="submit" className={buttonClass}>
              Merge profiles
            </button>
            <Link href={`/customers/${id}`} className={buttonQuietClass}>
              Cancel
            </Link>
          </div>
        </form>
      </Card>
    </>
  );
}
