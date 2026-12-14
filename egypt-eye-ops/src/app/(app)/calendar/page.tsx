import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Empty, PageHeader, buttonClass, buttonQuietClass } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { KIND_LABELS, groupByDate, monthGrid, parseView, shiftView, viewRange, viewTitle, weekDates, type CalendarItem, type CalendarKind, type CalendarView } from "@/lib/calendar";
import { addDays, dayOfMonth, formatDate, isIsoDate, todayInCairo, weekdayShort } from "@/lib/dates";
import { canSeeBirthdays, canSeeBookings, canSeeCalendar, canSeeFollowups, taskDepartmentsFor } from "@/lib/roles";
import { calendarItems } from "@/lib/task-queries";
import { TASK_DEPARTMENT_LABELS, isTaskDepartment } from "@/lib/tasks";

export const metadata: Metadata = { title: "Calendar" };

type Params = { view?: string; date?: string; dept?: string };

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
  const { view: viewRaw, date: dateRaw, dept = "" } = await searchParams;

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
    departments,
  });
  const byDate = groupByDate(items);

  const link = (over: Partial<Params>) => {
    const q = new URLSearchParams();
    q.set("view", over.view ?? view);
    q.set("date", over.date ?? date);
    const d = over.dept ?? dept;
    if (d) q.set("dept", d);
    return `/calendar?${q.toString()}`;
  };

  return (
    <>
      <PageHeader title="Calendar" subtitle="Follow-ups, services, tasks, events and birthdays in one place.">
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
          {(["month", "week", "agenda"] as const).map((v) => (
            <Link key={v} href={link({ view: v })} className={v === view ? buttonClass : buttonQuietClass}>
              {v === "month" ? "Month" : v === "week" ? "Week" : "List"}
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

      <Legend />

      {view === "month" ? <Month date={date} today={today} byDate={byDate} link={link} /> : null}
      {view === "week" ? <Week date={date} today={today} byDate={byDate} /> : null}
      {view === "agenda" ? <Agenda from={from} to={to} today={today} byDate={byDate} /> : null}
    </>
  );
}

function Legend() {
  return (
    <ul className="mb-3 flex flex-wrap gap-2 text-xs" aria-label="Key">
      {(Object.keys(KIND_LABELS) as CalendarKind[]).map((k) => (
        <li key={k} className={`rounded px-2 py-0.5 font-semibold ${KIND_STYLE[k]}`}>
          {KIND_LABELS[k]}
        </li>
      ))}
    </ul>
  );
}

function ItemLine({ item }: { item: CalendarItem }) {
  const inner = (
    <>
      {item.time ? <span className="font-semibold">{item.time} </span> : null}
      <span className={item.done ? "line-through opacity-60" : ""}>{item.title}</span>
      {item.detail ? <span className="opacity-70"> · {item.detail}</span> : null}
    </>
  );
  const cls = `block truncate rounded px-1.5 py-0.5 text-xs ${KIND_STYLE[item.kind]}`;
  return item.href ? (
    <Link href={item.href} className={cls} data-kind={item.kind} data-testid="calendar-item" title={`${KIND_LABELS[item.kind]}: ${item.title}`}>
      {inner}
    </Link>
  ) : (
    <span className={cls} data-kind={item.kind} data-testid="calendar-item">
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
