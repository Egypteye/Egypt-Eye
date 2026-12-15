import type { ReactNode } from "react";
import { inputClass } from "@/components/ui";
import { audienceOptions } from "@/lib/home";
import type { Person } from "@/lib/home-queries";

// Small shared pieces for the Home page and its sub-pages: a soft pastel card,
// a heading, the "+ add something" disclosure, and the "who is it for" picker.

export type Tone = "white" | "sky" | "emerald" | "violet" | "amber" | "rose" | "slate";

export const TONES: Record<Tone, string> = {
  white: "border-slate-200/80 bg-white",
  sky: "border-sky-100 bg-sky-50/70",
  emerald: "border-emerald-100 bg-emerald-50/70",
  violet: "border-violet-100 bg-violet-50/70",
  amber: "border-amber-100 bg-amber-50/70",
  rose: "border-rose-100 bg-rose-50/60",
  slate: "border-slate-200/80 bg-slate-50/80",
};

export const HEADING: Record<Tone, string> = {
  white: "text-slate-600",
  sky: "text-sky-800",
  emerald: "text-emerald-800",
  violet: "text-violet-800",
  amber: "text-amber-800",
  rose: "text-rose-800",
  slate: "text-slate-600",
};

/** A soft pastel card. Each section keeps one colour so the page reads at a glance. */
export function Tile({ id, tone, className = "", testId, children }: { id?: string; tone: Tone; className?: string; testId?: string; children: ReactNode }) {
  return (
    <section id={id} data-testid={testId} className={`scroll-mt-24 rounded-3xl border p-5 shadow-sm ${TONES[tone]} ${className}`}>
      {children}
    </section>
  );
}

export function Heading({ tone, children, aside }: { tone: Tone; children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 className={`text-xs font-bold uppercase tracking-[0.14em] ${HEADING[tone]}`}>{children}</h2>
      {aside}
    </div>
  );
}

export const pill = "inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold";
export const smallButton =
  "inline-flex min-h-9 items-center justify-center rounded-full bg-white/90 px-3.5 text-xs font-semibold text-slate-700 ring-1 ring-slate-200 transition hover:bg-white hover:ring-slate-300";
export const smallPrimary =
  "inline-flex min-h-9 items-center justify-center rounded-full bg-slate-800 px-3.5 text-xs font-semibold text-white transition hover:bg-slate-700";
export const linkQuiet = "text-xs font-semibold text-slate-600 underline-offset-2 hover:text-slate-900 hover:underline";

/** Management's "add something" box: a plain disclosure, no JavaScript. */
export function AddBox({ label, children, open = false, testId }: { label: string; children: ReactNode; open?: boolean; testId?: string }) {
  return (
    <details open={open} data-testid={testId} className="group mt-4 rounded-2xl border border-dashed border-slate-300 bg-white/60 open:bg-white">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-4 text-sm font-semibold text-slate-700 [&::-webkit-details-marker]:hidden">
        <span aria-hidden className="text-lg leading-none text-slate-400 group-open:rotate-45">
          +
        </span>
        {label}
      </summary>
      <div className="border-t border-slate-100 px-4 py-4">{children}</div>
    </details>
  );
}

export function Lbl({ children }: { children: ReactNode }) {
  return <span className="block text-xs font-semibold uppercase tracking-wider text-slate-500">{children}</span>;
}

export function WhoFor({ people, allowPeople, allowPerson }: { people: Person[]; allowPeople: boolean; allowPerson: boolean }) {
  const options = audienceOptions({ allowPeople, allowPerson });
  return (
    <div className="space-y-3">
      <label className="block">
        <Lbl>Who is it for?</Lbl>
        <select name="audience" defaultValue="everyone" className={inputClass}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      {allowPerson ? (
        <label className="block">
          <Lbl>If &ldquo;One person&rdquo;, who?</Lbl>
          <select name="person" defaultValue="" className={inputClass}>
            <option value="">—</option>
            {people.map((p) => (
              <option key={p.user_id} value={p.user_id}>
                {p.name ?? p.email}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {allowPeople ? (
        <fieldset>
          <legend>
            <Lbl>If &ldquo;Selected people&rdquo;, tick them</Lbl>
          </legend>
          <div className="mt-1 grid gap-1 sm:grid-cols-2">
            {people.map((p) => (
              <label key={p.user_id} className="flex min-h-9 items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" name="people" value={p.user_id} className="size-4" />
                {p.name ?? p.email}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}
    </div>
  );
}

export function firstName(name: string | null, email: string): string {
  const source = (name ?? "").trim() || email.split("@")[0];
  const first = source.split(/[\s._-]+/).filter(Boolean)[0] ?? source;
  return first.charAt(0).toUpperCase() + first.slice(1);
}

/** A page for one of the Home sub-sections: a back link, a heading, content. */
export function SubPageHeader({ title, subtitle, backHref = "/home", backLabel = "Home" }: { title: string; subtitle?: string; backHref?: string; backLabel?: string }) {
  return (
    <div className="mb-5">
      <a href={backHref} className="text-xs font-semibold text-slate-500 hover:text-slate-800">
        ← {backLabel}
      </a>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-800 sm:text-3xl">{title}</h1>
      {subtitle ? <p className="mt-1 text-sm text-slate-600">{subtitle}</p> : null}
    </div>
  );
}
