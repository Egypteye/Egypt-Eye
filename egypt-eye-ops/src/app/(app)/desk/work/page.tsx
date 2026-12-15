import type { Metadata } from "next";
import Link from "next/link";
import { Card, Empty } from "@/components/ui";
import { WorkRow } from "@/components/DeskParts";
import { requireStaff } from "@/lib/auth";
import { todayInCairo } from "@/lib/dates";
import { KIND_LABELS, WORK_KINDS, deskScope, sortWork, type WorkKind } from "@/lib/desk";
import { loadDesk } from "@/lib/desk-queries";

export const metadata: Metadata = { title: "All my work" };

export default async function AllWorkPage({ searchParams }: { searchParams: Promise<{ kind?: string; waiting?: string }> }) {
  const { supabase, staff } = await requireStaff();
  const { kind, waiting } = await searchParams;
  const onlyWaiting = waiting === "1";
  const only = (WORK_KINDS as readonly string[]).includes(kind ?? "") ? (kind as WorkKind) : null;
  const scope = deskScope(staff.role, staff.department);
  const desk = await loadDesk(supabase, { userId: staff.userId, role: staff.role, department: staff.department }, todayInCairo());
  const items = sortWork(desk.items.filter((i) => (!only || i.kind === only) && (!onlyWaiting || i.bucket === "blocked")));
  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink">{only ? KIND_LABELS[only] : onlyWaiting ? "Waiting on others" : "All my work"}</h1>
          <p className="text-sm text-ink-soft">{scope.label} · {items.length} {items.length === 1 ? "item" : "items"}, most important first</p>
        </div>
        <Link href="/desk" className="text-sm font-semibold text-gold-dark underline">Back to My Desk</Link>
      </div>
      {desk.failed.length > 0 ? <p className="mb-3 rounded-lg border border-terracotta/40 bg-terracotta/10 px-3 py-2 text-sm text-terracotta">Some work could not be loaded ({desk.failed.join(", ")}). This list may be incomplete.</p> : null}
      <div className="mb-3 flex flex-wrap gap-2">
        <Link href="/desk/work" className={`rounded-full border px-3 py-1 text-sm font-semibold ${!only ? "border-brand bg-brand text-on-brand" : "border-line bg-sand text-ink"}`}>Everything</Link>
        {scope.kinds.map((k) => (
          <Link key={k} href={`/desk/work?kind=${k}`} className={`rounded-full border px-3 py-1 text-sm font-semibold ${only === k ? "border-brand bg-brand text-on-brand" : "border-line bg-sand text-ink"}`}>{KIND_LABELS[k]}</Link>
        ))}
      </div>
      {items.length === 0 ? <Empty>Nothing waiting here.</Empty> : <Card><ul className="space-y-2">{items.map((i) => <WorkRow key={i.key} item={i} />)}</ul></Card>}
    </>
  );
}
