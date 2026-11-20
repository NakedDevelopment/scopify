import { useMemo, useState } from "react";
import { Link } from "wouter";
import { ArrowLeft, Check, Clock, Home } from "lucide-react";
import type { BillingState, QpoDeal } from "./types";
import { usd } from "./format";
import { boardStage, courtTag } from "./stages";
import { activeWorkflowIndex, WORKFLOW_STEPS } from "./workflowSteps";
import { useQpoDetail } from "./useQpoDetail";

const DECLINE_REASONS = [
  "Not a Good Fit",
  "Project Doesn't Require an Architect",
  "Too Many Active Projects",
  "Out of My Service Area",
];

function functionsBase(): string {
  return import.meta.env.BASE_URL.replace(/\/$/, "") || "";
}

function v3FixtureSearch(): string {
  try {
    return new URLSearchParams(window.location.search).get("v3fixture") === "1" ? "?v3fixture=1" : "";
  } catch {
    return "";
  }
}

function parseLineItems(raw?: string) {
  try {
    return JSON.parse(raw || "{}") as {
      renovations?: { name: string; value: number; spec?: string }[];
      additions?: { name: string; value: number }[];
      upgrades?: { name: string; value: number }[];
    };
  } catch {
    return {};
  }
}

function hoursLeft(expiresAt?: string | null): number | null {
  if (!expiresAt) return null;
  const end = Date.parse(expiresAt);
  if (!Number.isFinite(end)) return null;
  const h = Math.ceil((end - Date.now()) / (1000 * 60 * 60));
  return h;
}

const GOAL_LABELS: Record<string, string> = {
  "dedicated-office": "Dedicated office or study space",
  "ample-natural-light": "Ample natural light",
  "open-concept-living": "Open-concept living areas",
};

function goalChips(tags?: string, goals?: string): string[] {
  if (tags) {
    return tags
      .split(/[;,]/)
      .map((s) => s.trim())
      .filter(Boolean)
      .map((t) => GOAL_LABELS[t] || t.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()));
  }
  if (goals) return goals.split(/[,;]/).map((s) => s.trim()).filter(Boolean);
  return [];
}

export function QpoDetailView({
  deal,
  email,
  billing,
  onBack,
  onMutate,
}: {
  deal: QpoDeal;
  email?: string;
  billing?: BillingState | null;
  onBack: () => void;
  onMutate: () => void;
}) {
  const { props, loading, error } = useQpoDetail(deal.id, email, deal);
  const [busy, setBusy] = useState<"accept" | "decline" | null>(null);
  const [declining, setDeclining] = useState(false);
  const [declineReason, setDeclineReason] = useState("");
  const [msg, setMsg] = useState("");

  const rank = (deal.otherArchitectCount ?? 0) + 1;
  const city = props?.homeowner_city || deal.city || "";
  const location = [city, deal.zip ? `ZIP ${deal.zip}` : ""].filter(Boolean).join(" · ");
  const stageIdx = activeWorkflowIndex({
    status: props?.qpo_status || deal.status,
    consultationStage: props?.qpo_workflow_stage || deal.consultationStage,
  });
  const stageId = boardStage(deal);
  const court =
    deal.status === "consultation-requested"
      ? "architect"
      : WORKFLOW_STEPS.some((s) => s.id === stageId)
        ? (stageId === "preparing-draft" || stageId === "issuing-final-contract" ? "architect" : "homeowner")
        : null;
  const leftH = hoursLeft(deal.expiresAt);
  const lineItems = useMemo(() => parseLineItems(props?.qpo_line_items || deal.lineItems), [props, deal.lineItems]);
  const lowEnd = Number(props?.qpo_low_end_cost ?? deal.lowEndCost) || 0;
  const chips = goalChips(props?.qpo_goal_tags, props?.qpo_project_goals || deal.projectGoals);

  async function post(action: string, data: Record<string, unknown>) {
    const res = await fetch(`${functionsBase()}/.netlify/functions/update-qpo`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ dealId: deal.id, action, email, data }),
    });
    const j = (await res.json().catch(() => ({}))) as { error?: string };
    return { ok: res.ok, status: res.status, j };
  }

  async function accept() {
    if (!email || busy) return;
    setBusy("accept");
    setMsg("");
  try {
      const res = await post("offer-consultation", { email });
      if (res.status === 402) {
        setMsg("Add a card on file before your first accept — open My Practice → My Account.");
        return;
      }
      if (!res.ok) throw new Error(res.j.error || "Accept failed");
      onMutate();
      onBack();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Accept failed");
    } finally {
      setBusy(null);
    }
  }

  async function decline() {
    if (!declineReason || busy) return;
    setBusy("decline");
    setMsg("");
    try {
      const res = await post("decline-consultation", { reason: declineReason });
      if (!res.ok) throw new Error(res.j.error || "Decline failed");
      onMutate();
      onBack();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Decline failed");
    } finally {
      setBusy(null);
    }
  }

  const name = props?.qpo_homeowner_name || deal.homeownerName;
  const showDecide = (props?.qpo_status || deal.status) === "consultation-requested";

  return (
    <div className="sc-os-detail">
      <button type="button" className="sc-os-back" onClick={onBack}>
        <ArrowLeft className="h-4 w-4" /> Back
      </button>
      <header className="sc-os-detail-head">
        <div>
          <h1 className="sc-os-detail-title">{name}</h1>
          <p className="sc-os-detail-loc">{location}</p>
        </div>
        <span className="sc-os-rank-pill">Rank #{rank} for this homeowner</span>
      </header>

      <div className="sc-os-stepbar" role="list" aria-label="Consultation progress">
        {WORKFLOW_STEPS.map((step, i) => (
          <div
            key={step.id}
            role="listitem"
            className={`sc-os-step${i === stageIdx ? " active" : i < stageIdx ? " done" : ""}`}
            title={step.label}
          >
            <span className="sc-os-step-label">{step.label}</span>
          </div>
        ))}
      </div>

      {loading && !props ? (
        <div className="sc-glass rounded-[18px] p-8">
          <div className="sc-skel h-32 w-full" />
        </div>
      ) : null}
      {error ? (
        <div className="sc-os-note warn" role="alert">
          {error}
        </div>
      ) : null}

      <div className="sc-os-detail-grid">
        <div className="sc-os-detail-col">
          {showDecide ? (
            <section className="sc-os-panel">
              <h2 className="sc-os-panel-h">Consultation Requested</h2>
              <div className="sc-os-panel-tags">
                <span className="sc-os-tag your-move">{courtTag(court as "architect")}</span>
                {leftH != null ? (
                  <span className={`sc-os-tag clock${leftH < 12 ? " urgent" : ""}`}>
                    <Clock className="h-3.5 w-3.5" />
                    {leftH}h left
                  </span>
                ) : null}
              </div>
              <div className="sc-os-panel-actions">
                <button type="button" className="sc-btn sc-os-btn-accept" disabled={!!busy} onClick={() => void accept()}>
                  <Check className="h-4 w-4" />
                  {busy === "accept" ? "Accepting…" : "Accept"}
                </button>
                <button
                  type="button"
                  className="sc-btn-ghost sc-os-btn-decline"
                  disabled={!!busy}
                  onClick={() => setDeclining(true)}
                >
                  Decline
                </button>
              </div>
              <p className="sc-os-panel-note">
                Accepting opens your calendar to {name.split(" ")[0]}. A $399 consultation fee applies after your free
                period.
                {billing?.freeConsultationsRemaining
                  ? ` ${billing.freeConsultationsRemaining} free consultation${billing.freeConsultationsRemaining === 1 ? "" : "s"} left.`
                  : null}
              </p>
              <p className="sc-os-panel-fine">On expiry: Auto-declines</p>
              {declining ? (
                <div className="sc-os-decline-box">
                  <p className="font-semibold text-sm text-[#094427]">Why are you declining?</p>
                  {DECLINE_REASONS.map((r) => (
                    <label key={r} className="sc-os-decline-opt">
                      <input
                        type="radio"
                        name="decline-reason"
                        checked={declineReason === r}
                        onChange={() => setDeclineReason(r)}
                      />
                      {r}
                    </label>
                  ))}
                  <div className="flex gap-2 mt-3 flex-wrap">
                    <button type="button" className="sc-btn-ghost" onClick={() => setDeclining(false)}>
                      Keep reviewing
                    </button>
                    <button
                      type="button"
                      className="sc-btn"
                      disabled={!declineReason || !!busy}
                      onClick={() => void decline()}
                    >
                      {busy === "decline" ? "Declining…" : "Yes, decline"}
                    </button>
                  </div>
                </div>
              ) : null}
              {msg ? <p className="sc-os-panel-fine text-[#802926]">{msg}</p> : null}
            </section>
          ) : null}

          <section className="sc-os-panel">
            <h2 className="sc-os-panel-h">
              <Home className="h-4 w-4" /> Their goals
            </h2>
            <div className="sc-os-chips">
              {chips.map((c) => (
                <span key={c} className="sc-os-chip">
                  {c}
                </span>
              ))}
            </div>
            {chips.length ? <p className="sc-os-match-line">✓ matches your aspirations</p> : null}
          </section>
        </div>

        <section className="sc-os-panel sc-os-qpo-panel">
          <h2 className="sc-os-panel-h">Qualified Project Outline</h2>
          <p className="sc-os-qpo-meta">
            {name} · ZIP {props?.qpo_homeowner_zip || deal.zip}
          </p>
          <div className="sc-os-qpo-lines">
            {(lineItems.renovations || []).map((row) => (
              <div key={row.name} className="sc-os-qpo-row">
                <LineRow
                  label={row.name}
                  value={row.value}
                  sub={row.spec ? `Good finishes · priced to ZIP ${deal.zip}` : undefined}
                />
              </div>
            ))}
            {(lineItems.upgrades || []).map((row) => (
              <div key={row.name} className="sc-os-qpo-row">
                <LineRow label={row.name} value={row.value} />
              </div>
            ))}
            {!lineItems.renovations?.length && !lineItems.upgrades?.length ? (
              <p className="text-sm text-[#687f8f]">{props?.qpo_scope_summary || deal.scope}</p>
            ) : null}
          </div>
          <div className="sc-os-qpo-total">
            <span>LOW END</span>
            <strong>{usd(lowEnd)}</strong>
          </div>
        </section>
      </div>
    </div>
  );
}

function LineRow({ label, value, sub }: { label: string; value: number; sub?: string }) {
  return (
    <>
      <div>
        <div className="font-semibold text-[#23292e]">{label}</div>
        {sub ? <div className="text-xs text-[#687f8f] mt-0.5">{sub}</div> : null}
      </div>
      <div className="font-bold text-[#094427] tabular-nums">{usd(value)}</div>
    </>
  );
}