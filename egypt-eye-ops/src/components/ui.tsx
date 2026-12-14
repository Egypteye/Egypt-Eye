import Link from "next/link";
import type { ReactNode } from "react";
import { STAGE_HINTS, STAGE_LABELS, type Stage } from "@/lib/customers";
import { dueBucket, dueLabel, type DueBucket } from "@/lib/dates";
import { LEAD_STATUS_LABELS, STATUS_LABELS, type BookingStatus, type LeadStatus } from "@/lib/options";

// Shared building blocks. Server components only: no JavaScript is needed for
// any form in this app, which keeps it fast on a hotel's wifi and works even
// when a phone's browser is being difficult.

export const inputClass =
  "mt-1 block w-full min-h-11 rounded-lg border border-black/20 bg-white px-3 py-2 text-base text-ink shadow-sm " +
  "focus:border-gold-dark focus:outline-none focus:ring-2 focus:ring-gold/40 disabled:cursor-not-allowed disabled:bg-black/5 disabled:text-ink-soft";

const buttonBase =
  "inline-flex min-h-11 items-center justify-center rounded-lg px-4 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50";
export const buttonClass = `${buttonBase} bg-ink text-cream hover:bg-ink/90`;
export const buttonQuietClass = `${buttonBase} bg-black/5 text-ink hover:bg-black/10`;
export const buttonDangerClass = `${buttonBase} bg-terracotta/10 text-terracotta hover:bg-terracotta/20`;

const labelClass = "block text-xs font-semibold uppercase tracking-wider text-ink-soft";

type FieldProps = {
  label: string;
  name: string;
  type?: string;
  defaultValue?: string | number | null;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  list?: string;
  hint?: string;
  className?: string;
  inputMode?: "text" | "numeric" | "decimal" | "tel" | "email" | "url";
  min?: number | string;
  max?: number | string;
  step?: number | string;
  autoComplete?: string;
  maxLength?: number;
};

export function Field({ label, hint, className = "", defaultValue, ...rest }: FieldProps) {
  return (
    <label className={`block ${className}`}>
      <span className={labelClass}>
        {label}
        {rest.required ? <span className="text-terracotta"> *</span> : null}
      </span>
      <input {...rest} defaultValue={defaultValue ?? undefined} className={inputClass} />
      {hint ? <span className="mt-1 block text-xs text-ink-soft">{hint}</span> : null}
    </label>
  );
}

export function TextArea({
  label,
  name,
  defaultValue,
  placeholder,
  rows = 3,
  disabled,
  hint,
  className = "",
}: {
  label: string;
  name: string;
  defaultValue?: string | null;
  placeholder?: string;
  rows?: number;
  disabled?: boolean;
  hint?: string;
  className?: string;
}) {
  return (
    <label className={`block ${className}`}>
      <span className={labelClass}>{label}</span>
      <textarea
        name={name}
        rows={rows}
        defaultValue={defaultValue ?? undefined}
        placeholder={placeholder}
        disabled={disabled}
        className={inputClass}
      />
      {hint ? <span className="mt-1 block text-xs text-ink-soft">{hint}</span> : null}
    </label>
  );
}

export function SelectField({
  label,
  name,
  options,
  defaultValue,
  disabled,
  className = "",
}: {
  label: string;
  name: string;
  options: readonly { value: string; label: string }[];
  defaultValue?: string | null;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <label className={`block ${className}`}>
      <span className={labelClass}>{label}</span>
      <select name={name} defaultValue={defaultValue ?? undefined} disabled={disabled} className={inputClass}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Typing suggestions for a field. A free-text field still accepts anything. */
export function Datalist({ id, options }: { id: string; options: readonly string[] }) {
  return (
    <datalist id={id}>
      {options.map((o) => (
        <option key={o} value={o} />
      ))}
    </datalist>
  );
}

export function Flash({ error, ok }: { error?: string; ok?: string }) {
  if (!error && !ok) return null;
  return (
    <p
      role={error ? "alert" : "status"}
      className={`mb-4 rounded-lg border px-4 py-3 text-sm font-medium ${
        error ? "border-terracotta/40 bg-terracotta/10 text-terracotta" : "border-nile/30 bg-nile/10 text-nile"
      }`}
    >
      {error ?? ok}
    </p>
  );
}

export function Card({
  title,
  children,
  action,
  className = "",
}: {
  title?: string;
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-xl border border-black/10 bg-white shadow-sm ${className}`}>
      {title ? (
        <div className="flex items-center justify-between gap-3 border-b border-black/5 px-4 py-3">
          <h2 className="text-sm font-bold uppercase tracking-wider text-ink">{title}</h2>
          {action}
        </div>
      ) : null}
      <div className="px-4 py-4">{children}</div>
    </section>
  );
}

const STATUS_STYLES: Record<BookingStatus, string> = {
  inquiry: "bg-black/5 text-ink-soft",
  quoted: "bg-gold/20 text-gold-dark",
  confirmed: "bg-nile/15 text-nile",
  completed: "bg-ink text-cream",
  cancelled: "bg-terracotta/15 text-terracotta",
};

export function StatusBadge({ status }: { status: BookingStatus }) {
  return (
    <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ${STATUS_STYLES[status]}`}>
      {STATUS_LABELS[status]}
    </span>
  );
}

const LEAD_STATUS_STYLES: Record<LeadStatus, string> = {
  open: "bg-gold/20 text-gold-dark",
  booked: "bg-nile/15 text-nile",
  closed: "bg-black/5 text-ink-soft",
};

export function LeadStatusBadge({ status }: { status: LeadStatus }) {
  return (
    <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ${LEAD_STATUS_STYLES[status]}`}>
      {LEAD_STATUS_LABELS[status]}
    </span>
  );
}

const STAGE_STYLES: Record<Stage, string> = {
  new_lead: "bg-black/5 text-ink-soft",
  inquiring: "bg-gold/20 text-gold-dark",
  followup: "bg-terracotta text-cream",
  booked: "bg-nile/15 text-nile",
  traveling: "bg-nile text-cream",
  completed: "bg-ink text-cream",
  returning: "bg-gold text-ink",
  inactive: "bg-black/5 text-ink-soft line-through decoration-ink-soft/40",
};

/** Where a customer is in their journey with us (worked out, never typed). */
export function StageBadge({ stage }: { stage: Stage }) {
  return (
    <span title={STAGE_HINTS[stage]} className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold ${STAGE_STYLES[stage]}`}>
      {STAGE_LABELS[stage]}
    </span>
  );
}

const DUE_STYLES: Record<DueBucket, string> = {
  overdue: "bg-terracotta text-cream",
  today: "bg-gold text-ink",
  upcoming: "bg-nile/10 text-nile",
  none: "bg-black/5 text-ink-soft",
};

/** The next follow-up, as the one thing you should be able to read at a glance. */
export function DueBadge({ next, today }: { next: string | null | undefined; today: string }) {
  const bucket = dueBucket(next, today);
  return (
    <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ${DUE_STYLES[bucket]}`}>
      {dueLabel(next, today)}
    </span>
  );
}

export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold text-ink">{title}</h1>
        {subtitle ? <p className="text-sm text-ink-soft">{subtitle}</p> : null}
      </div>
      {children ? <div className="flex flex-wrap items-center gap-2">{children}</div> : null}
    </div>
  );
}

export function LinkButton({
  href,
  children,
  quiet,
}: {
  href: string;
  children: ReactNode;
  quiet?: boolean;
}) {
  return (
    <Link href={href} className={quiet ? buttonQuietClass : buttonClass}>
      {children}
    </Link>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-xl border border-dashed border-black/20 bg-white px-5 py-10 text-center text-sm text-ink-soft">
      {children}
    </p>
  );
}

export function ReadOnlyNote({ children }: { children: ReactNode }) {
  return <p className="rounded-lg bg-black/5 px-3 py-2 text-xs text-ink-soft">{children}</p>;
}
