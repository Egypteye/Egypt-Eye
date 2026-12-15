import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Empty, PageHeader, buttonClass, buttonQuietClass } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { KIND_LABELS, SERVICE_STATE_LABELS, groupByDate, monthGrid, parseView, shiftView, viewRange, viewTitle, weekDates, type CalendarItem, type CalendarKind, type CalendarView, type ServiceState } from "@/lib/calendar";
import { filterItems, hasServiceFilters, parseServiceFilters, serviceOptions, type ServiceFilters } from "@/lib/calendar-services";
import { addDays, dayOfMonth, formatDate, isIsoDate, todayInCairo, weekdayShort } from "@/lib/dates";
import { canSeeBirthdays, canSeeBookings, canSeeCalendar, canSeeCustomers, canSeeFollowups, taskDepartmentsFor } from "@/lib/roles";
import { calendarItems } from "@/lib/task-queries";
import { TASK_DEPARTMENT_LABELS, isTaskDepartment } from "@/lib/tasks";

export const metadata: Metadata = { title: "Calendar" };

type Params = { view?: string; date?: string; dept?: string; dest?: string; service?: string; guide?: string; driver?: string; status?: string; warn?: string };

/** A service looks different at each point in its life. */
const STATE_STYLE: Record<ServiceState, string> = {
  upcoming: "bg-nile/10 text-nile",
  today: "bg-nile text-cream",
  overdue: "bg-terracotta/15 text-terracotta ring-1 ring-terracotta/40",
  done: "bg-black/5 text-ink-soft",
};

const KIND_STYLE: Record<CalendarKind, string> = {
  service: "bg-nile/10 text-nile",
  followup: "bg-gold/20 text-gold-dark",
  task: "bg-ink/10 text-ink",
  event: "bg-terracotta/10 text-terracotta",
  birthday: "bg-sand text-ink-soft",
};

export default async function CalendarPage({ searchParams }: { searchParams: Promise<Params> }) {
  const { supabase, staff } = await requireStaff();
  if (!canSeeCalendar(staff.role)) redirect("/");
  const params = await searchParams;
  const { view: viewRaw, date: dateRaw, dept = "" } = params;
  const filters = parseServiceFilters(params);

  const today = todayInCairo();
  const view: CalendarView = parseView(viewRaw);
  const date = isIsoDate(dateRaw) ? dateRaw : today;

  const allowed = taskDepartmentsFor(staff.role, staff.department);
  const departments = isTaskDepartment(dept) && allowed.includes(dept) ? [dept] : allowed;

  const { from, to } = viewRange(view, date);
  const items = await calendarItems(supabase, from, to, {
    followups: canSeeFollowups(staff.role),
    services: canSeeBookings(staff.role),
    birthdays: canSeeBirthdays(staff.role),
    customerLinks: canSeeCustomers(staff.role),
    departments,
    today,
  });
  // Filters apply to services; the options offered come from what is in view.
  const options = serviceOptions(items);
  const shown = filterItems(items, filters);
  const byDate = groupByDate(shown);
  const servicesInView = items.filter((i) => i.kind === "service");
  const warned = servicesInView.filter((i) => i.gaps && i.gaps.length > 0 && i.state !== "overdue").length;

  const link = (over: Partial<Params> & { filters?: ServiceFilters }) => {
    const q = new URLSearchParams();
    q.set("view", over.view ?? view);
    q.set("date", over.date ?? date);
    const d = over.dept ?? dept;
    if (d) q.set("dept", d);
    const f = over.filters ?? filters;
    for (const k of ["dest", "service", "guide", "driver", "status"] as const) if (f[k]) q.set(k, f[k]);
    if (f.warn) q.set("warn", "1");
    return `/calendar?${q.toString()}`;
  };

  return (
    <>
      <PageHeader title="Calendar" subtitle="Confirmed services, follow-ups, tasks, events and birthdays in one place. Inquiries never appear as services.">
        <Link href="/tasks" className={buttonQuietClass}>
          Tasks
        </Link>
      </PageHeader>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex gap-2" role="group" aria-label="Previous or next">
          <Link href={link({ date: shiftView(view, date, -1) })} className={buttonQuietClass} aria-label="Previous">
            ‹
          </Link>
          <Link href={link({ date: today })} className={buttonQuietClass}>
            Today
          </Link>
          <Link href={link({ date: shiftView(view, date, 1) })} className={buttonQuietClass} aria-label="Next">
            ›
          </Link>
        </div>
        <h2 className="text-lg font-bold text-ink" data-testid="calendar-title">
          {viewTitle(view, date)}
        </h2>
        <div className="ml-auto flex gap-2" role="group" aria-label="View">
          {(["month", "week", "day", "agenda"] as const).map((v) => (
            <Link key={v} href={link({ view: v })} className={v === view ? buttonClass : buttonQuietClass} data-testid={`view-${v}`}>
              {v === "month" ? "Month" : v === "week" ? "Week" : v === "day" ? "Day" : "List"}
            </Link>
          ))}
        </div>
      </div>

      {allowed.length > 1 ? (
        <nav className="mb-4 flex flex-wrap items-center gap-2 text-sm" aria-label="Department tasks">
          <span className="text-ink-soft">Tasks from:</span>
          <Link href={link({ dept: "" })} className={departments.length > 1 ? buttonClass : buttonQuietClass}>
            All
          </Link>
          {allowed.map((d) => (
            <Link key={d} href={link({ dept: d })} className={departments.length === 1 && departments[0] === d ? buttonClass : buttonQuietClass}>
              {TASK_DEPARTMENT_LABELS[d]}
            </Link>
          ))}
        </nav>
      ) : null}

      {canSeeBookings(staff.role) ? (
        <ServiceFilterBar view={view} date={date} dept={dept} filters={filters} options={options} warned={warned} />
      ) : null}

      <Legend />

      {view === "month" ? <Month date={date} today={today} byDate={byDate} link={link} /> : null}
      {view === "day" ? <DayView date={date} today={today} items={byDate.get(date) ?? []} /> : null}
      {view === "week" ? <Week date={date} today={today} byDate={byDate} /> : null}
      {view === "agenda" ? <Agenda from={from} to={to} today={today} byDate={byDate} /> : null}
    </>
  );
}

function Legend() {
  return (
    <ul className="mb-3 flex flex-wrap gap-2 text-xs" aria-label="Key">
      {(Object.keys(SERVICE_STATE_LABELS) as ServiceState[]).map((st) => (
        <li key={st} className={`rounded px-2 py-0.5 font-semibold ${STATE_STYLE[st]}`}>
          Service: {SERVICE_STATE_LABELS[st]}
        </li>
      ))}
      {(Object.keys(KIND_LABELS) as CalendarKind[])
        .filter((k) => k !== "service")
        .map((k) => (
          <li key={k} className={`rounded px-2 py-0.5 font-semibold ${KIND_STYLE[k]}`}>
            {KIND_LABELS[k]}
          </li>
        ))}
      <li className="rounded px-2 py-0.5 font-semibold text-ink-soft">! = missing pickup time, guide, driver or place</li>
    </ul>
  );
}

function ServiceFilterBar({ view, date, dept, filters, options, warned }: { view: CalendarView; date: string; dept: string; filters: ServiceFilters; options: ReturnType<typeof serviceOptions>; warned: number }) {
  const select = (name: "dest" | "service" | "guide" | "driver", label: string, values: string[]) => (
    <label className="text-xs font-semibold text-ink-soft">
      {label}
      <select name={name} defaultValue={filters[name]} className="mt-1 block min-h-11 w-full rounded-lg border border-black/15 bg-white px-2 text-sm text-ink">
        <option value="">All</option>
        {values.map((v) => (
          <option key={v} value={v}>
            {v}
          </option>
        ))}
        {filters[name] && !values.some((v) => v.toLowerCase() === filters[name].toLowerCase()) ? <option value={filters[name]}>{filters[name]}</option> : null}
      </select>
    </label>
  );
  return (
    <form method="get" action="/calendar" className="mb-3 rounded-xl border border-black/10 bg-white p-3 shadow-sm" data-testid="calendar-filters">
      <input type="hidden" name="view" value={view} />
      <input type="hidden" name="date" value={date} />
      {dept ? <input type="hidden" name="dept" value={dept} /> : null}
      <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {select("dest", "Destination", options.dest)}
        {select("service", "Service type", options.service)}
        {select("guide", "Guide", options.guide)}
        {select("driver", "Driver", options.driver)}
        <label className="text-xs font-semibold text-ink-soft">
          Booking status
          <select name="status" defaultValue={filters.status} className="mt-1 block min-h-11 w-full rounded-lg border border-black/15 bg-white px-2 text-sm text-ink">
            <option value="">Confirmed and completed</option>
            <option value="confirmed">Confirmed</option>
            <option value="completed">Completed</option>
          </select>
        </label>
        <label className="flex min-h-11 items-end gap-2 pb-2 text-sm text-ink">
          <input type="checkbox" name="warn" value="1" defaultChecked={filters.warn} className="size-5" />
          Missing details{warned > 0 ? ` (${warned})` : ""}
        </label>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="submit" className={buttonClass}>
          Apply
        </button>
        {hasServiceFilters(filters) ? (
          <Link href={`/calendar?view=${view}&date=${date}${dept ? `&dept=${dept}` : ""}`} className={buttonQuietClass}>
            Clear filters
          </Link>
        ) : (
          <span className="self-center text-xs text-ink-soft">Filters apply to services and hide other items while set.</span>
        )}
      </div>
    </form>
  );
}

function DayView({ date, today, items }: { date: string; today: string; items: CalendarItem[] }) {
  return (
    <section className="rounded-xl border border-black/10 bg-white shadow-sm" data-testid="calendar-day" data-date={date}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/5 px-4 py-3">
        <h3 className={`text-sm font-bold ${date === today ? "text-gold-dark" : "text-ink"}`}>
          {formatDate(date)}
          {date === today ? " · Today" : ""}
        </h3>
        <Link href={`/ops?date=${date}`} className="text-sm font-semibold text-gold-dark underline">
          Open the day sheet
        </Link>
      </div>
      {items.length === 0 ? (
        <p className="px-4 py-6 text-sm text-ink-soft">Nothing on this day.</p>
      ) : (
        <ul className="divide-y divide-black/5">
          {items.map((i) => (
            <li key={i.id} className="space-y-1 px-4 py-3" data-testid="day-item">
              <ItemLine item={i} />
              {i.facts ? (
                <p className="text-xs text-ink-soft">
                  {i.facts.serviceType ?? "Service"} · {i.facts.guests} {i.facts.guests === 1 ? "guest" : "guests"} · Guide {i.facts.guide ?? "none"} · Driver {i.facts.driver ?? "none"}
                </p>
              ) : null}
              {i.gaps && i.gaps.length > 0 ? (
                <p className="text-xs font-semibold text-terracotta" data-testid="day-gaps">
                  {i.gaps.join(" · ")}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ItemLine({ item }: { item: CalendarItem }) {
  const warn = item.gaps && item.gaps.length > 0 ? item.gaps.join(", ") : null;
  const inner = (
    <>
      {warn && item.state !== "overdue" ? <span aria-label="Missing details" className="mr-0.5 font-bold">!</span> : null}
      {item.time ? <span className="font-semibold">{item.time} </span> : null}
      <span className={item.done ? "line-through opacity-60" : ""}>{item.title}</span>
      {item.detail ? <span className="opacity-70"> · {item.detail}</span> : null}
    </>
  );
  const style = item.kind === "service" && item.state ? STATE_STYLE[item.state] : KIND_STYLE[item.kind];
  const cls = `block truncate rounded px-1.5 py-0.5 text-xs ${style}`;
  return item.href ? (
    <Link href={item.href} className={cls} data-kind={item.kind} data-state={item.state} data-warn={warn ? "1" : undefined} data-testid="calendar-item" title={`${KIND_LABELS[item.kind]}${item.state ? ` (${SERVICE_STATE_LABELS[item.state]})` : ""}: ${item.title}${warn ? `. Missing: ${warn}` : ""}`}>
      {inner}
    </Link>
  ) : (
    <span className={cls} data-kind={item.kind} data-state={item.state} data-testid="calendar-item">
      {inner}
    </span>
  );
}

const MAX_PER_CELL = 3;

function Month({ date, today, byDate, link }: { date: string; today: string; byDate: Map<string, CalendarItem[]>; link: (o: { view?: CalendarView; date?: string }) => string }) {
  const grid = monthGrid(date);
  const head = weekDates(grid.first);
  return (
    <div className="overflow-hidden rounded-xl border border-black/10 bg-white shadow-sm" data-testid="calendar-month">
      <div className="grid grid-cols-7 border-b border-black/5 bg-black/[0.03] text-center text-xs font-semibold uppercase tracking-wider text-ink-soft">
        {head.map((d) => (
          <div key={d} className="py-2">
            {weekdayShort(d)}
          </div>
        ))}
      </div>
      {grid.weeks.map((week) => (
        <div key={week[0]} className="grid grid-cols-7 border-b border-black/5 last:border-b-0">
          {week.map((d) => {
            const list = byDate.get(d) ?? [];
            const inMonth = d.slice(0, 7) === grid.month;
            return (
              <div key={d} className={`min-h-20 border-r border-black/5 p-1 last:border-r-0 sm:min-h-28 ${inMonth ? "" : "bg-black/[0.02] text-ink-soft"}`} data-date={d}>
                <Link href={link({ view: "week", date: d })} className={`mb-1 inline-block rounded px-1 text-xs font-semibold ${d === today ? "bg-ink text-cream" : ""}`}>
                  {dayOfMonth(d)}
                </Link>
                <div className="space-y-0.5">
                  {list.slice(0, MAX_PER_CELL).map((i) => (
                    <ItemLine key={i.id} item={i} />
                  ))}
                  {list.length > MAX_PER_CELL ? (
                    <Link href={link({ view: "week", date: d })} className="block px-1 text-xs font-semibold text-ink-soft">
                      +{list.length - MAX_PER_CELL} more
                    </Link>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function Week({ date, today, byDate }: { date: string; today: string; byDate: Map<string, CalendarItem[]> }) {
  return (
    <div className="grid gap-2 sm:grid-cols-7" data-testid="calendar-week">
      {weekDates(date).map((d) => {
        const list = byDate.get(d) ?? [];
        return (
          <section key={d} className={`rounded-xl border bg-white p-2 shadow-sm ${d === today ? "border-ink" : "border-black/10"}`} data-date={d}>
            <h3 className="mb-1 text-xs font-bold uppercase tracking-wider text-ink">
              {weekdayShort(d)} {dayOfMonth(d)}
            </h3>
            <div className="space-y-1">
              {list.length === 0 ? <p className="text-xs text-ink-soft">Nothing</p> : list.map((i) => <ItemLine key={i.id} item={i} />)}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function Agenda({ from, to, today, byDate }: { from: string; to: string; today: string; byDate: Map<string, CalendarItem[]> }) {
  const days: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) if (byDate.has(d)) days.push(d);
  if (days.length === 0) return <Empty>Nothing on the calendar for these dates.</Empty>;
  return (
    <div className="space-y-3" data-testid="calendar-agenda">
      {days.map((d) => (
        <section key={d} className="rounded-xl border border-black/10 bg-white shadow-sm" data-date={d}>
          <h3 className={`border-b border-black/5 px-4 py-2 text-sm font-bold ${d === today ? "text-gold-dark" : "text-ink"}`}>
            {formatDate(d)}
            {d === today ? " · Today" : ""}
          </h3>
          <div className="space-y-1 p-3">
            {(byDate.get(d) ?? []).map((i) => (
              <ItemLine key={i.id} item={i} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
