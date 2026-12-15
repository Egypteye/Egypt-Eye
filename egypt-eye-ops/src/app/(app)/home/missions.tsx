import { inputClass } from "@/components/ui";
import { formatDate } from "@/lib/dates";
import { CLAIM_LABELS, MISSION_STATUS_LABELS, audienceLabel, formatEgp, missionStatus } from "@/lib/home";
import type { MissionView } from "@/lib/home-queries";
import { claimMissionAction, reviewMissionAction, setBonusPaidAction, setMissionStatusAction, submitMissionAction } from "./actions";
import { pill, smallButton, smallPrimary } from "./parts";

// ---- Missions ---------------------------------------------------------------

export function MissionList({ missions, today, manager, nameOf }: { missions: MissionView[]; today: string; manager: boolean; nameOf: (id: string) => string | null }) {
  if (missions.length === 0) {
    return <p className="text-sm text-slate-600">No extra missions at the moment. Check back soon.</p>;
  }
  return (
    <ul className="grid gap-3">
      {missions.map((m) => {
        const status = missionStatus(m, m.taken, today);
        const bonus = formatEgp(m.bonus_egp);
        return (
          <li key={m.id} className={`flex flex-col rounded-2xl p-4 ring-1 ${status === "open" && m.mine?.state !== "approved" ? "bg-white/85 ring-violet-100" : "bg-slate-50/80 opacity-90 ring-slate-200"}`} data-testid="mission" data-state={m.mine?.state === "approved" ? "completed" : status}>
            <div className="flex flex-wrap items-center gap-1.5">
              {bonus ? <span className={`${pill} bg-emerald-100 text-emerald-800`}>Bonus {bonus}</span> : null}
              <span className={`${pill} bg-violet-100 text-violet-800`}>{MISSION_STATUS_LABELS[status]}</span>
            </div>
            <p className="mt-2 font-medium text-slate-800">{m.title}</p>
            {m.description ? <p className="mt-1 text-sm text-slate-600">{m.description}</p> : null}
            <p className="mt-2 text-xs text-slate-500">
              {m.deadline ? `By ${formatDate(m.deadline)} · ` : ""}
              {m.taken} of {m.max_takers} taken
              {manager ? ` · ${audienceLabel({ eligible: m.eligible, department: m.department, people: m.people }, nameOf)}` : ""}
            </p>

            <div className="mt-3 border-t border-violet-100 pt-3">
              {manager ? <ManagerClaims mission={m} nameOf={nameOf} /> : <MyClaim mission={m} status={status} />}
              {manager ? (
                <form action={setMissionStatusAction.bind(null, m.id)} className="mt-3">
                  <input type="hidden" name="status" value={m.status === "open" ? "closed" : "open"} />
                  <button type="submit" className={smallButton}>
                    {m.status === "open" ? "Close mission" : "Reopen mission"}
                  </button>
                </form>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** What an employee can do with a mission, depending on where they are with it. */
function MyClaim({ mission: m, status }: { mission: MissionView; status: ReturnType<typeof missionStatus> }) {
  const mine = m.mine;
  const claim = claimMissionAction.bind(null, m.id);

  if (mine?.state === "submitted") {
    return <p className="text-sm text-violet-800">{CLAIM_LABELS.submitted}. Management will get back to you.</p>;
  }
  if (mine?.state === "approved") {
    return (
      <p className="text-sm text-emerald-800">
        Approved. Thank you!{m.bonus_egp !== null ? (mine.bonus_paid_at ? " Your bonus has been paid." : " Your bonus is on its way.") : ""}
      </p>
    );
  }
  if (mine?.state === "accepted" || mine?.state === "rejected") {
    return (
      <div className="space-y-2">
        {mine.state === "rejected" ? (
          <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
            {CLAIM_LABELS.rejected}
            {mine.review_note ? `: ${mine.review_note}` : "."}
          </p>
        ) : (
          <p className="text-sm text-slate-600">It&rsquo;s yours. Hand it in when it&rsquo;s done.</p>
        )}
        <form action={submitMissionAction.bind(null, m.id)} className="space-y-2">
          <textarea name="note" rows={2} maxLength={1000} placeholder="What did you do? (optional)" className={inputClass} aria-label="What did you do?" />
          <button type="submit" className={smallPrimary}>
            {mine.state === "rejected" ? "Hand in again" : "Hand in for review"}
          </button>
        </form>
        {mine.state === "accepted" ? (
          <form action={claim}>
            <input type="hidden" name="action" value="withdraw" />
            <button type="submit" className="text-xs text-slate-500 underline-offset-2 hover:underline">
              I can&rsquo;t do this one after all
            </button>
          </form>
        ) : null}
      </div>
    );
  }
  if (status !== "open") {
    return <p className="text-sm text-slate-500">{status === "full" ? "All places are taken." : status === "expired" ? "The deadline has passed." : "This mission is closed."}</p>;
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <form action={claim}>
        <input type="hidden" name="action" value="accepted" />
        <button type="submit" className={smallPrimary}>
          Take it
        </button>
      </form>
      {mine?.state === "interested" ? (
        <form action={claim}>
          <input type="hidden" name="action" value="withdraw" />
          <button type="submit" className={smallButton}>
            Not interested after all
          </button>
        </form>
      ) : (
        <form action={claim}>
          <input type="hidden" name="action" value="interested" />
          <button type="submit" className={smallButton}>
            I&rsquo;m interested
          </button>
        </form>
      )}
    </div>
  );
}

/** Management's view of a mission: who is on it, what needs a decision, who still needs paying. */
function ManagerClaims({ mission: m, nameOf }: { mission: MissionView; nameOf: (id: string) => string | null }) {
  const claims = m.claims ?? [];
  if (claims.length === 0) return <p className="text-sm text-slate-500">Nobody has responded yet.</p>;
  return (
    <ul className="space-y-3">
      {claims.map((c) => (
        <li key={c.user_id} className="text-sm" data-testid="claim">
          <p className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-slate-800">{nameOf(c.user_id) ?? "Former team member"}</span>
            <span className={`${pill} bg-violet-100 text-violet-800`}>{CLAIM_LABELS[c.state]}</span>
            {c.state === "approved" && m.bonus_egp !== null ? (
              <span className={`${pill} ${c.bonus_paid_at ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>{c.bonus_paid_at ? "Bonus paid" : "Bonus not paid yet"}</span>
            ) : null}
          </p>
          {c.submission_note ? <p className="mt-1 text-slate-600">&ldquo;{c.submission_note}&rdquo;</p> : null}
          {c.state === "submitted" ? (
            <div className="mt-2 space-y-2">
              <form action={reviewMissionAction.bind(null, m.id, c.user_id)} className="space-y-2">
                <input name="note" maxLength={600} placeholder="Note (needed if you send it back)" className={inputClass} aria-label="Note for the employee" />
                <div className="flex gap-2">
                  <button type="submit" name="decision" value="approve" className={smallPrimary}>
                    Approve
                  </button>
                  <button type="submit" name="decision" value="reject" className={smallButton}>
                    Send back
                  </button>
                </div>
              </form>
            </div>
          ) : null}
          {c.state === "approved" && m.bonus_egp !== null ? (
            <form action={setBonusPaidAction.bind(null, m.id, c.user_id)} className="mt-2">
              <input type="hidden" name="paid" value={c.bonus_paid_at ? "no" : "yes"} />
              <button type="submit" className={smallButton}>
                {c.bonus_paid_at ? "Mark as not paid" : "Mark bonus as paid"}
              </button>
            </form>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

