import type { CalendarItem, ServiceFacts, ServiceState } from "./calendar";
import { formatTime } from "./dates";

// Pure: turns service days (the real records) into calendar items, and filters
// them. Nothing here is stored. A cancelled booking, an inquiry or a quote is
// never passed in, so it can never look like a confirmed service.

export type ServiceDayInput = {
  id: string;
  service_date: string;
  pickup_time: string | null;
  location: string | null;
  guide: string | null;
  driver: string | null;
  assigned_to: string | null;
  completed_at: string | null;
  booking: { ref: string; status: string; service_type: string | null; guests: number; client_name: string | null };
};

const blank = (v: string | null | undefined): boolean => !v || !v.trim();

export function serviceState(day: Pick<ServiceDayInput, "service_date" | "completed_at"> & { booking: { status: string } }, today: string): ServiceState {
  if (day.completed_at || day.booking.status === "completed") return "done";
  if (day.service_date === today) return "today";
  return day.service_date < today ? "overdue" : "upcoming";
}

/** What an upcoming or running day still needs. A finished day needs nothing. */
export function dayGaps(day: Pick<ServiceDayInput, "pickup_time" | "location" | "guide" | "driver">, state: ServiceState): string[] {
  if (state === "done") return [];
  const gaps: string[] = [];
  if (state === "overdue") gaps.push("Not recorded as completed");
  if (blank(day.pickup_time)) gaps.push("No pickup time");
  if (blank(day.guide)) gaps.push("No guide");
  if (blank(day.driver)) gaps.push("No driver");
  if (blank(day.location)) gaps.push("No location");
  return state === "overdue" ? gaps.filter((g) => g === "Not recorded as completed") : gaps;
}

/** Only confirmed and completed bookings become calendar services. */
export function isCalendarStatus(status: string): status is "confirmed" | "completed" {
  return status === "confirmed" || status === "completed";
}

export function toServiceItems(days: ServiceDayInput[], today: string): CalendarItem[] {
  const items: CalendarItem[] = [];
  for (const d of days) {
    if (!isCalendarStatus(d.booking.status)) continue;
    const state = serviceState(d, today);
    const facts: ServiceFacts = {
      status: d.booking.status,
      destination: d.location?.trim() || null,
      serviceType: d.booking.service_type?.trim() || null,
      guide: d.guide?.trim() || null,
      driver: d.driver?.trim() || null,
      guests: d.booking.guests,
    };
    items.push({
      id: `service-${d.id}`,
      date: d.service_date,
      time: formatTime(d.pickup_time),
      kind: "service",
      title: `${d.booking.ref} ${d.booking.client_name ?? ""}`.trim(),
      detail: d.location,
      href: `/bookings/${d.booking.ref}`,
      done: false,
      state,
      gaps: dayGaps(d, state),
      facts,
    });
  }
  return items;
}

export type ServiceFilters = {
  dest: string;
  service: string;
  guide: string;
  driver: string;
  status: string; // "", "confirmed", "completed"
  warn: boolean;
};

export const NO_SERVICE_FILTERS: ServiceFilters = { dest: "", service: "", guide: "", driver: "", status: "", warn: false };

export function parseServiceFilters(q: Record<string, string | undefined>): ServiceFilters {
  return {
    dest: (q.dest ?? "").trim(),
    service: (q.service ?? "").trim(),
    guide: (q.guide ?? "").trim(),
    driver: (q.driver ?? "").trim(),
    status: q.status === "confirmed" || q.status === "completed" ? q.status : "",
    warn: q.warn === "1",
  };
}

export function hasServiceFilters(f: ServiceFilters): boolean {
  return Boolean(f.dest || f.service || f.guide || f.driver || f.status || f.warn);
}

const same = (a: string | null, b: string): boolean => (a ?? "").toLowerCase() === b.toLowerCase();

/** Filters only the service items; every other kind passes through untouched unless a service filter is set, in which case it is hidden. */
export function filterItems(items: CalendarItem[], f: ServiceFilters): CalendarItem[] {
  if (!hasServiceFilters(f)) return items;
  return items.filter((i) => {
    if (i.kind !== "service" || !i.facts) return false;
    if (f.dest && !same(i.facts.destination, f.dest)) return false;
    if (f.service && !same(i.facts.serviceType, f.service)) return false;
    if (f.guide && !same(i.facts.guide, f.guide)) return false;
    if (f.driver && !same(i.facts.driver, f.driver)) return false;
    if (f.status && i.facts.status !== f.status) return false;
    if (f.warn && !(i.gaps && i.gaps.length > 0)) return false;
    return true;
  });
}

export type ServiceOptions = { dest: string[]; service: string[]; guide: string[]; driver: string[] };

/** The values to offer in each filter, taken from the services actually in view. */
export function serviceOptions(items: CalendarItem[]): ServiceOptions {
  const pick = (get: (f: ServiceFacts) => string | null) => {
    const seen = new Map<string, string>();
    for (const i of items) {
      const v = i.facts ? get(i.facts) : null;
      if (v && !seen.has(v.toLowerCase())) seen.set(v.toLowerCase(), v);
    }
    return [...seen.values()].sort((a, b) => a.localeCompare(b));
  };
  return { dest: pick((f) => f.destination), service: pick((f) => f.serviceType), guide: pick((f) => f.guide), driver: pick((f) => f.driver) };
}
