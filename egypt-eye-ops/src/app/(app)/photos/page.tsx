import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { DriveLink, PhotoJobForm } from "@/components/PhotoJobForm";
import { Card, Empty, Flash, PageHeader, ReadOnlyNote, buttonClass, buttonQuietClass } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { formatDate } from "@/lib/dates";
import { PHOTO_FILTERS, PHOTO_FILTER_LABELS, PHOTO_JOB_LABELS, countByFilter, inFilter, overdueRows, parsePhotoFilter, type PhotoQueueRow } from "@/lib/photos";
import { photoQueue } from "@/lib/photo-queries";
import { canManagePhotos, canSeeBookings, canSeePhotos, isPhotoEditor } from "@/lib/roles";

export const metadata: Metadata = { title: "Photos" };

type Params = { show?: string; ok?: string; error?: string };

export default async function PhotosPage({ searchParams }: { searchParams: Promise<Params> }) {
  const { supabase, staff } = await requireStaff();
  if (!canSeePhotos(staff.role)) redirect("/");
  const { show: showRaw, ok, error } = await searchParams;
  const show = parsePhotoFilter(showRaw);

  const all = await photoQueue(supabase);
  const counts = countByFilter(all);
  const late = overdueRows(all);
  const rows = all.filter((r) => inFilter(r, show));
  const editor = isPhotoEditor(staff.role);
  const canEdit = editor || canManagePhotos(staff.role);
  const links = canSeeBookings(staff.role);
  const here = `/photos?show=${show}`;

  return (
    <>
      <PageHeader title="Photos" subtitle="Photo editing and delivery, one line per booking." />
      <Flash error={error} ok={ok} />
      {!canEdit ? <ReadOnlyNote>You can see the photo list but not change it.</ReadOnlyNote> : null}

      {late.length > 0 ? (
        <p className="mb-4 rounded-lg border border-terracotta/40 bg-terracotta/10 px-4 py-3 text-sm font-medium text-terracotta" role="status" data-testid="photos-overdue">
          {late.length} {late.length === 1 ? "booking has" : "bookings have"} had the service but the photos are not delivered yet.
        </p>
      ) : null}

      <nav className="mb-4 flex flex-wrap gap-2" aria-label="Photo list">
        {PHOTO_FILTERS.filter((f) => !(editor && f === "not_required")).map((f) => (
          <Link key={f} href={`/photos?show=${f}`} className={f === show ? buttonClass : buttonQuietClass}>
            {PHOTO_FILTER_LABELS[f]} ({counts[f]})
          </Link>
        ))}
      </nav>

      {rows.length === 0 ? <Empty>Nothing here.</Empty> : null}
      <div className="grid gap-3" data-testid="photo-list">
        {rows.map((r) => (
          <PhotoCard key={r.job_id} row={r} editor={editor} canEdit={canEdit} link={links} returnTo={here} />
        ))}
      </div>
    </>
  );
}

function PhotoCard({ row: r, editor, canEdit, link, returnTo }: { row: PhotoQueueRow; editor: boolean; canEdit: boolean; link: boolean; returnTo: string }) {
  return (
    <Card className="p-4">
      <div data-testid="photo-card" data-ref={r.ref} data-status={r.status}>
        <div className="flex flex-wrap items-center gap-2">
          {link ? (
            <Link href={`/bookings/${r.ref}`} className="font-bold text-ink underline">
              {r.ref}
            </Link>
          ) : (
            <span className="font-bold text-ink">{r.ref}</span>
          )}
          <span className="text-ink">{r.first_name}</span>
          <span className="rounded bg-black/5 px-2 py-0.5 text-xs font-semibold text-ink">{PHOTO_JOB_LABELS[r.status]}</span>
          {r.overdue ? <span className="rounded bg-terracotta/10 px-2 py-0.5 text-xs font-semibold text-terracotta">Not delivered, service passed</span> : null}
        </div>
        <p className="mt-1 text-xs text-ink-soft">
          {r.service_type ?? "Service"}
          {r.first_date ? ` · ${formatDate(r.first_date)}${r.last_date && r.last_date !== r.first_date ? ` to ${formatDate(r.last_date)}` : ""}` : ""}
          {r.editor_name ? ` · Editor: ${r.editor_name}` : ""}
        </p>
        <div className="mt-1">
          <DriveLink href={r.drive_link} />
        </div>
        {r.notes && !canEdit ? <p className="mt-1 whitespace-pre-line text-sm text-ink-soft">{r.notes}</p> : null}
        {canEdit ? <PhotoJobForm id={r.job_id} status={r.status} driveLink={r.drive_link} notes={r.notes} isEditor={editor} returnTo={returnTo} /> : null}
      </div>
    </Card>
  );
}
