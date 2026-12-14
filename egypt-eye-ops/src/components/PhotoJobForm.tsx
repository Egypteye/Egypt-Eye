import { buttonClass, inputClass } from "@/components/ui";
import { PHOTO_JOB_LABELS, isDriveLink, statusChoices, type PhotoJobStatus } from "@/lib/photos";
import { savePhotoJobAction } from "@/app/(app)/photos/actions";

/**
 * The small form for one photo job: status, link, notes. Shared by the photo
 * list and the booking page. The Photo Editor is offered only the editing
 * statuses, and nothing at all while the photos are not in or already delivered.
 */
export function PhotoJobForm({
  id,
  status,
  driveLink,
  notes,
  isEditor,
  returnTo,
}: {
  id: string;
  status: PhotoJobStatus;
  driveLink: string | null;
  notes: string | null;
  isEditor: boolean;
  returnTo: string;
}) {
  const choices = statusChoices(isEditor, status);
  if (choices.length === 0) {
    return <p className="text-xs text-ink-soft">{status === "photos_pending" ? "Waiting for the photos to arrive." : "Nothing to change here."}</p>;
  }
  return (
    <form action={savePhotoJobAction} className="mt-2 grid gap-2 sm:grid-cols-6" data-testid="photo-form">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="return_to" value={returnTo} />
      <label className="block sm:col-span-2">
        <span className="block text-xs font-semibold uppercase tracking-wider text-ink-soft">Status</span>
        <select name="status" defaultValue={status} className={inputClass}>
          {(choices.includes(status) ? choices : [status, ...choices]).map((s) => (
            <option key={s} value={s}>
              {PHOTO_JOB_LABELS[s]}
            </option>
          ))}
        </select>
      </label>
      <label className="block sm:col-span-4">
        <span className="block text-xs font-semibold uppercase tracking-wider text-ink-soft">Link to the photos</span>
        <input name="drive_link" type="url" defaultValue={driveLink ?? ""} placeholder="https://drive.google.com/..." maxLength={500} className={inputClass} />
      </label>
      <label className="block sm:col-span-6">
        <span className="block text-xs font-semibold uppercase tracking-wider text-ink-soft">Notes</span>
        <textarea name="notes" defaultValue={notes ?? ""} rows={2} maxLength={2000} className={inputClass} />
      </label>
      <div className="sm:col-span-6">
        <button type="submit" className={buttonClass}>
          Save
        </button>
      </div>
    </form>
  );
}

/** The link as a clickable address (only ever a plain http(s) link; anything else is shown as text). */
export function DriveLink({ href }: { href: string | null }) {
  if (!href) return null;
  return isDriveLink(href) ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className="break-all text-sm font-semibold text-gold-dark underline">
      Open the photos
    </a>
  ) : (
    <span className="break-all text-sm text-ink-soft">{href}</span>
  );
}
