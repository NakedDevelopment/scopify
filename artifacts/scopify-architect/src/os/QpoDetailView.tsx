import { useMemo, useState } from "react";
import { Link } from "wouter";
import type { BillingState, QpoDeal } from "./types";
import { usd } from "./format";
import { boardStage, KANBAN_STAGES, stageLabel } from "./stages";
import { WORKFLOW_STEPS } from "./workflowSteps";
import { useQpoDetail } from "./useQpoDetail";
import { ClockTag, CourtTag } from "./v2Ui";
import { roomHref } from "./ScopifyOsApp";

const DECLINE_REASONS = [
  "Outside my design focus",
  "Calendar is full",
  "Budget doesn’t fit the scope",
  "Other",
];

function functionsBase(): string {
  return import.meta.env.BASE_URL.replace(/\/$/, "") || "";
}

function hoursLeft(expiresAt?: string | null): number | null {
  if (!expiresAt) return null;
  const end = Date.parse(expiresAt);
  if (!Number.isFinite(end)) return null;
  return Math.ceil((end - Date.now()) / (1000 * 60 * 60));
}

function parseLineItems(raw?: string) {
  try {
    return JSON.parse(raw || "{}") as {
      renovations?: { name: string; value: number; spec?: string }[];
      upgrades?: { name: string; value: number }[];
    };
  } catch {
    return {};
  }
}

function goalChips(tags?: string, goals?: string): string[] {
  if (tags) {
    return tags
      .split(/[;,]/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  if (goals) return goals.split(/[,;]/).map((s) => s.trim()).filter(Boolean);
  return [];
}

export function QpoDetailView({
  deal,
  email,
  billing,
  basePath,
  onBack,
  onMutate,
  onAddCard,
}: {
  deal: QpoDeal;
  email?: string;
  billing?: BillingState | null;
  basePath: string;
  onBack: () => void;
  onMutate: () => void;
  onAddCard?: () => void;
}) {
  const { props, loading, error } = useQpoDetail(deal.id, email, deal);
  const [busy, setBusy] = useState<"accept" | "decline" | null>(null);
  const [declining, setDeclining] = useState(false);
  const [declineReason, setDeclineReason] = useState("");
  const [msg, setMsg] = useState("");

  const rank = (deal.otherArchitectCount ?? 0) + 1;
  const city = props?.homeowner_city || deal.city || "";
  const stageId = boardStage(deal);
  const stageMeta = KANBAN_STAGES.find((s) => s.id === stageId);
  const si =
    deal.status === "consultation-requested"
      ? -1
      : KANBAN_STAGES.findIndex((s) => s.id === stageId);
  const court =
    deal.status === "consultation-requested" ? "architect" : (stageMeta?.court ?? null);
  const leftH = hoursLeft(deal.expiresAt) ?? deal.hoursLeft;
  const lineItems = useMemo(() => parseLineItems(props?.qpo_line_items || deal.lineItems), [props, deal.lineItems]);
  const lowEnd = Number(props?.qpo_low_end_cost ?? deal.lowEndCost) || 0;
  const highEnd = Number(props?.qpo_total_cost ?? deal.totalCost) || lowEnd;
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
    if (billing?.needsCardToAccept && !billing?.cardOnFile) {
      onAddCard?.();
      return;
    }
    setBusy("accept");
    setMsg("");
    try {
      const res = await post("offer-consultation", { email });
      if (res.status === 402) {
        onAddCard?.();
        return;
      }
      if (!res.ok) throw new Error(res.j.error || "Accept failed");
      onMutate();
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
  const first = name.split(" ")[0];
  const showDecide = (props?.qpo_status || deal.status) === "consultation-requested";
  const title = showDecide ? "Consultation Requested" : stageLabel(deal);
  const expiryNote =
    deal.status === "consultation-requested"
      ? "Auto-declines"
      : stageMeta?.id === "scheduling-discovery"
        ? "Auto-archives if not booked"
        : "See pipeline rules";

  let actions: React.ReactNode = null;
  if (showDecide) {
    actions = (
      <>
        <div className="row">
          <button type="button" className="btn btn-d" disabled={!!busy} onClick={() => void accept()}>
            Accept
          </button>
          <button type="button" className="btn btn-x" disabled={!!busy} onClick={() => setDeclining(true)}>
            Decline
          </button>
        </div>
        <p className="help">
          Accepting opens your calendar to {first}. A $399 consultation fee applies after your free period.
        </p>
      </>
    );
  } else if (stageId === "scheduled-discovery") {
    actions = (
      <>
        <div className="callout info" style={{ marginBottom: 14 }}>
          <span className="ic">◇</span>
          <div>
            <b>
              {deal.slotDateLabel || "Thu, Nov 19"} {deal.slotTimeLabel ? `· ${deal.slotTimeLabel}` : "· 10:00 am"}
            </b>{" "}
            · 45-minute video call
          </div>
        </div>
        <div className="row">
          <Link className="btn btn-d btn-s" href={roomHref(basePath, deal.id)}>
            Open consultation room
          </Link>
        </div>
      </>
    );
  } else if (stageId === "scheduling-discovery") {
    actions = (
      <>
        <p>
          {name} is choosing a time from your availability.
        </p>
        <button type="button" className="btn btn-o btn-s">
          Send a reminder
        </button>
      </>
    );
  } else if (stageId === "preparing-draft") {
    actions = (
      <>
        <p>
          Fee at 9% of the low end: <b className="num">{usd(lowEnd * 0.09)}</b>. The draft is non-binding.
        </p>
        <div className="row">
          <button type="button" className="btn btn-d btn-s">
            Send draft
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      <button type="button" className="back" onClick={onBack}>
        ← Back
      </button>
      <div className="os-top" style={{ marginBottom: 14 }}>
        <div className="h2">{name}</div>
        <span className="tag gold">Rank #{rank} for this homeowner</span>
      </div>
      <p className="help" style={{ margin: "-6px 0 22px" }}>
        {city} · ZIP {props?.qpo_homeowner_zip || deal.zip}
      </p>

      <div className="stages">
        {WORKFLOW_STEPS.map((step, i) => (
          <span key={step.id} className={i < si ? "done" : i === si ? "now" : ""}>
            {step.label}
          </span>
        ))}
      </div>

      {loading && !props ? <div className="empty">Loading outline…</div> : null}
      {error ? (
        <div className="callout err" role="alert">
          {error}
        </div>
      ) : null}

      <div className="lead-grid">
        <div>
          <div className="card">
            <div className="card-t">
              {title}
              <span className="r row" style={{ gap: 6 }}>
                <CourtTag court={court} />
                <ClockTag hours={leftH} />
              </span>
            </div>
            {actions}
            <p className="help" style={{ marginTop: 16 }}>
              On expiry: {expiryNote}
            </p>
            {declining ? (
              <div style={{ marginTop: 16 }}>
                <div className="tiles" style={{ gap: 8 }}>
                  {DECLINE_REASONS.map((r) => (
                    <button
                      key={r}
                      type="button"
                      className="tile"
                      style={{ minHeight: 0 }}
                      onClick={() => setDeclineReason(r)}
                    >
                      {r}
                    </button>
                  ))}
                </div>
                <div className="row" style={{ marginTop: 14 }}>
                  <button type="button" className="btn btn-g" onClick={() => setDeclining(false)}>
                    Cancel
                  </button>
                  <button type="button" className="btn btn-d" disabled={!declineReason || !!busy} onClick={() => void decline()}>
                    Pass on this outline
                  </button>
                </div>
              </div>
            ) : null}
            {msg ? <p className="help" style={{ color: "var(--error)" }}>{msg}</p> : null}
          </div>

          <div className="card soft" style={{ marginTop: 20 }}>
            <div className="card-t">Their goals</div>
            <div className="tags">
              {chips.map((c) => (
                <span key={c}>✓ {c}</span>
              ))}
            </div>
            {chips.length ? (
              <p className="help" style={{ marginTop: 10 }}>
                ✓ matches your aspirations
              </p>
            ) : null}
          </div>
        </div>

        <div>
          <div className="card qpo">
            <div className="qpo-h">
              <h3>Qualified Project Outline</h3>
              <small>
                {name} · ZIP {props?.qpo_homeowner_zip || deal.zip}
              </small>
            </div>
            <div className="grp">
              {(lineItems.renovations || []).map((row) => (
                <div key={row.name} className="line">
                  <div>
                    {row.name}
                    <small>Good finishes · priced to ZIP {deal.zip}</small>
                  </div>
                  <span className="price">{usd(row.value)}</span>
                </div>
              ))}
              {!lineItems.renovations?.length ? (
                <div className="line">
                  <div>
                    {props?.qpo_scope_summary || deal.scope}
                    <small>Good finishes · priced to ZIP {deal.zip}</small>
                  </div>
                  <span className="price">{usd(lowEnd)}</span>
                </div>
              ) : null}
              {(lineItems.upgrades || []).map((row) => (
                <div key={row.name} className="line">
                  <div>{row.name}</div>
                  <span className="price">{usd(row.value)}</span>
                </div>
              ))}
              {highEnd > lowEnd ? (
                <div className="line">
                  <div>Contractor premium add-ons</div>
                  <span className="price">{usd(highEnd - lowEnd)}</span>
                </div>
              ) : null}
            </div>
            <div className="total">
              <span>LOW END</span>
              <b>{usd(lowEnd)}</b>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}