// Photo delivery: pure helpers, no database, so scripts/check.mts can test them.
//
// A job is separate from the booking's own status: a booking can be Confirmed
// with photos Editing, or Completed with photos still Waiting for editing.
// No photos are stored here, only a link to wherever they live (Google Drive).

export const PHOTO_JOB_STATUSES = ["not_required", "photos_pending", "waiting_for_editing", "editing", "ready_for_review", "delivered"] as const;
export type PhotoJobStatus = (typeof PHOTO_JOB_STATUSES)[number];

export const PHOTO_JOB_LABELS: Record<PhotoJobStatus, string> = {
  not_required: "Not required",
  photos_pending: "Photos pending",
  waiting_for_editing: "Waiting for editing",
  editing: "Editing",
  ready_for_review: "Ready for review",
  delivered: "Delivered",
};

/** What the Photo Editor may set. Delivery is confirmed by the team, not by the editor. */
export const EDITOR_STATUSES: readonly PhotoJobStatus[] = ["waiting_for_editing", "editing", "ready_for_review"];

export function isPhotoJobStatus(value: unknown): value is PhotoJobStatus {
  return typeof value === "string" && (PHOTO_JOB_STATUSES as readonly string[]).includes(value);
}

/** One row of the photo list, as the database function gives it (see ee_photo_queue). */
export type PhotoQueueRow = {
  job_id: string;
  ref: string;
  first_name: string;
  service_type: string | null;
  first_date: string | null;
  last_date: string | null;
  booking_status: string;
  status: PhotoJobStatus;
  drive_link: string | null;
  notes: string | null;
  editor_name: string | null;
  editing_started_at: string | null;
  completed_at: string | null;
  delivered_at: string | null;
  overdue: boolean;
};

export const PHOTO_FILTERS = ["queue", "waiting", "delivered", "not_required", "all"] as const;
export type PhotoFilter = (typeof PHOTO_FILTERS)[number];

export const PHOTO_FILTER_LABELS: Record<PhotoFilter, string> = {
  queue: "Editing queue",
  waiting: "Waiting for photos",
  delivered: "Delivered",
  not_required: "Not required",
  all: "All",
};

export function parsePhotoFilter(value: unknown): PhotoFilter {
  return typeof value === "string" && (PHOTO_FILTERS as readonly string[]).includes(value) ? (value as PhotoFilter) : "queue";
}

const QUEUE: readonly PhotoJobStatus[] = ["waiting_for_editing", "editing", "ready_for_review"];

export function inFilter(row: Pick<PhotoQueueRow, "status">, filter: PhotoFilter): boolean {
  switch (filter) {
    case "queue":
      return QUEUE.includes(row.status);
    case "waiting":
      return row.status === "photos_pending";
    case "delivered":
      return row.status === "delivered";
    case "not_required":
      return row.status === "not_required";
    default:
      return true;
  }
}

export function countByFilter(rows: readonly Pick<PhotoQueueRow, "status">[]): Record<PhotoFilter, number> {
  const out = { queue: 0, waiting: 0, delivered: 0, not_required: 0, all: rows.length } as Record<PhotoFilter, number>;
  for (const r of rows) for (const f of PHOTO_FILTERS) if (f !== "all" && inFilter(r, f)) out[f] += 1;
  return out;
}

/** Overdue first (the longest-waiting service first), then by service date; a job with no date goes last. */
export function sortPhotoRows(rows: readonly PhotoQueueRow[]): PhotoQueueRow[] {
  return [...rows].sort((a, b) => {
    if (a.overdue !== b.overdue) return a.overdue ? -1 : 1;
    const ad = a.first_date ?? "9999-12-31";
    const bd = b.first_date ?? "9999-12-31";
    return ad === bd ? a.ref.localeCompare(b.ref) : ad < bd ? -1 : 1;
  });
}

export function overdueRows(rows: readonly PhotoQueueRow[]): PhotoQueueRow[] {
  return rows.filter((r) => r.overdue);
}

/** A plain web address, nothing else. The photos themselves are never stored in the database. */
export function isDriveLink(value: string): boolean {
  return value.length <= 500 && /^https?:\/\/[^\s]+$/i.test(value);
}

/** The statuses a person may choose from on a job that is currently `current`. */
export function statusChoices(isEditor: boolean, current: PhotoJobStatus): readonly PhotoJobStatus[] {
  if (!isEditor) return PHOTO_JOB_STATUSES;
  return QUEUE.includes(current) ? EDITOR_STATUSES : [];
}
