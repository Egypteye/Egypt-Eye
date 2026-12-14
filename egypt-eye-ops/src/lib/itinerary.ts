// Itinerary and suppliers: pure helpers, no database, so scripts/check.mts can
// test them directly.
//
// An activity belongs to one service day. A supplier is someone or something
// Operations works with (guide, driver, vehicle, operator, photographer). No
// money lives here: what a supplier costs is kept apart (Phase 7), so nobody who
// can read an itinerary can read a cost.

export const SUPPLIER_KINDS = ["guide", "driver", "vehicle", "operator", "photographer", "other"] as const;
export type SupplierKind = (typeof SUPPLIER_KINDS)[number];

export const SUPPLIER_KIND_LABELS: Record<SupplierKind, string> = {
  guide: "Guide",
  driver: "Driver",
  vehicle: "Vehicle",
  operator: "Operator",
  photographer: "Photographer",
  other: "Other",
};

export const SUPPLIER_KIND_PLURAL: Record<SupplierKind, string> = {
  guide: "Guides",
  driver: "Drivers",
  vehicle: "Vehicles",
  operator: "Operators",
  photographer: "Photographers",
  other: "Other suppliers",
};

export function isSupplierKind(value: unknown): value is SupplierKind {
  return typeof value === "string" && (SUPPLIER_KINDS as readonly string[]).includes(value);
}

export type Supplier = {
  id: string;
  name: string;
  kind: SupplierKind;
  phone: string | null;
  notes: string | null;
  active: boolean;
};

export const ITEM_STATUSES = ["planned", "ready", "done", "cancelled"] as const;
export type ItemStatus = (typeof ITEM_STATUSES)[number];

export const ITEM_STATUS_LABELS: Record<ItemStatus, string> = {
  planned: "Planned",
  ready: "Ready",
  done: "Done",
  cancelled: "Cancelled",
};

export function isItemStatus(value: unknown): value is ItemStatus {
  return typeof value === "string" && (ITEM_STATUSES as readonly string[]).includes(value);
}

export type DayItem = {
  id: string;
  day_id: string;
  booking_id: string;
  sort_order: number;
  title: string;
  start_time: string | null;
  location: string | null;
  pickup_time: string | null;
  pickup_location: string | null;
  description: string | null;
  instructions: string | null;
  status: ItemStatus;
  guide_id: string | null;
  driver_id: string | null;
  vehicle_id: string | null;
  supplier_id: string | null;
};

/** The four supplier slots on an activity, in the order they are shown. */
export const ITEM_SLOTS = [
  { field: "guide_id", label: "Guide", kind: "guide" },
  { field: "driver_id", label: "Driver", kind: "driver" },
  { field: "vehicle_id", label: "Vehicle", kind: "vehicle" },
  { field: "supplier_id", label: "Other supplier", kind: null },
] as const;
export type SlotField = (typeof ITEM_SLOTS)[number]["field"];

/** "08:30:00" or "08:30" as "08:30"; anything else as null. */
export function timeOrNull(value: string | null | undefined): string | null {
  if (!value) return null;
  const m = /^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/.exec(value.trim());
  return m ? `${m[1]}:${m[2]}` : null;
}

/** A time typed in a form: empty is fine (null), a bad time is undefined. */
export function parseTimeInput(value: unknown): string | null | undefined {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) return null;
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(text) ? text : undefined;
}

/** In day order: timed activities first by time, untimed ones after, then by when they were added. */
export function sortItems<T extends Pick<DayItem, "start_time" | "sort_order" | "title">>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => {
    const ta = timeOrNull(a.start_time);
    const tb = timeOrNull(b.start_time);
    if (ta && tb && ta !== tb) return ta < tb ? -1 : 1;
    if (ta && !tb) return -1;
    if (!ta && tb) return 1;
    if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
    return a.title.localeCompare(b.title);
  });
}

/** Group a booking's activities by day, each day in day order. */
export function groupByDay<T extends Pick<DayItem, "day_id" | "start_time" | "sort_order" | "title">>(items: readonly T[]): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const item of items) {
    const list = out.get(item.day_id);
    if (list) list.push(item);
    else out.set(item.day_id, [item]);
  }
  for (const [key, list] of out) out.set(key, sortItems(list));
  return out;
}

/** The suppliers a slot may be filled from: the right kind, and active (or the one already there). */
export function suppliersForSlot(suppliers: readonly Supplier[], kind: SupplierKind | null, currentId: string | null): Supplier[] {
  return suppliers
    .filter((s) => (kind === null || s.kind === kind) && (s.active || s.id === currentId))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** A person-readable line for one activity: "06:00 · Pyramids". */
export function itemLine(item: Pick<DayItem, "start_time" | "title">): string {
  const t = timeOrNull(item.start_time);
  return t ? `${t} · ${item.title}` : item.title;
}

/** Count activities that are still to be done (not done, not cancelled). */
export function openCount(items: readonly Pick<DayItem, "status">[]): number {
  return items.filter((i) => i.status === "planned" || i.status === "ready").length;
}

/** Names of the suppliers on an activity, in slot order, skipping empty slots. */
export function itemSupplierNames(item: DayItem, byId: ReadonlyMap<string, Supplier>): { label: string; name: string; phone: string | null; archived: boolean }[] {
  const out: { label: string; name: string; phone: string | null; archived: boolean }[] = [];
  for (const slot of ITEM_SLOTS) {
    const id = item[slot.field];
    if (!id) continue;
    const s = byId.get(id);
    if (s) out.push({ label: slot.label, name: s.name, phone: s.phone, archived: !s.active });
  }
  return out;
}
