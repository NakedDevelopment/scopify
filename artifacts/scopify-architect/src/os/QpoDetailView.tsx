import { useMemo, useState } from "react";
import { Link } from "wouter";
import type { BillingState, QpoDeal } from "./types";
import { usd } from "./format";
import { boardStage, KANBAN_STAGES, stageLabel } from "./stages";
import { WORKFLOW_STEPS } from "./workflowSteps";
import { useQpoDetail } from "./useQpoDetail";
import { ClockTag, CourtTag } from "./v2Ui";
import { OsIcon } from "./osIcons";
import { roomHref } from "./ScopifyOsApp";
import { OutlineCard, type OutlinePayload } from "./OutlineCard";
import { goalLabel, PRACTICE_ASPIRATIONS } from "./goalLabels";
import { postUpdateQpo, v3FixtureMode } from "./qpoApi";

const DECLINE_REASONS = [
  "Outside my design focus",
  "Calendar is full",
  "Budget doesn’t fit the scope",
  "Other",
];

function hoursLeft(expiresAt?: string | null): number | null {
  if (!expiresAt) return null;
  const end = Date.parse(expiresAt);
  if (!Number.isFinite(end)) return null;
  return Math.ceil((end - Date.now()) / (1000 * 60 * 60));
}

function parseOutline(raw?: string): OutlinePayload {
  try {
    return JSON.parse(raw || "{}") as OutlinePayload;
  } catch {
    return {};
  }
}

function goalIds(tags?: string, goals?: string): string[] {
  if (tags) {
    return tags
      .split(/[;,]/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  if (goals) {
    return goals
      .split(/[,;]/)
      .map((s) => s.trim())
      .filter(Boolean)
      .map((g) => g.toLowerCase().replace(/\s+/g, "-"));
  }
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
  feePercent = 9,
}: {
  deal: QpoDeal;
  email?: string;
  billing?: BillingState | null;
  basePath: string;
  onBack: () => void;
  onMutate: () => void;
  onAddCard?: () => void;
  feePercent?: number;
}) {
  const { props, loading, error } = useQpoDetail(deal.id, email, deal);
  const [busy, setBusy] = useState<string | null>(null);
  const [declining, setDeclining] = useState(false);
  const [declineReason, setDeclineReason] = useState("");
  const [msg, setMsg] = useState("");
  const [comments, setComments] = useState<Array<{ q: string; d: string | null }>>([
    { q: "Can phase 1 billing start after permits are filed?", d: null },
    { q: "Please add one more revision round in design development.", d: null },
  ]);

  const rank = (deal.otherArchitectCount ?? 0) + 1;
  const city = props?.homeowner_city || deal.city || "";
  const zip = props?.qpo_homeowner_zip || deal.zip;
  const stageId = boardStage(deal);
  const stageMeta = KANBAN_STAGES.find((s) => s.id === stageId);
  const showDecide =
    (props?.qpo_status || deal.status) === "consultation-requested" || deal.status === "consultation-requested";
  const si = showDecide ? -1 : KANBAN_STAGES.findIndex((s) => s.id === stageId);
  const court = showDecide ? "architect" : (stageMeta?.court ?? null);
  const leftH = hoursLeft(deal.expiresAt) ?? deal.hoursLeft;
  const outline = useMemo(
    () => parseOutline(props?.qpo_line_items || deal.lineItems),
    [props, deal.lineItems],
  );
  const lowEnd = Number(props?.qpo_low_end_cost ?? deal.lowEndCost) || 0;
  const highEnd = Number(props?.qpo_total_cost ?? deal.totalCost) || lowEnd;
  const goalIdList = goalIds(props?.qpo_goal_tags, props?.qpo_project_goals || deal.projectGoals);
  const fullOutline =
    deal.id === "L1" ||
    Boolean(outline.additions?.length || outline.wholeHouse?.length || outline.renovations?.some((r) => r.finish));

  async function runAction(action: string, data: Record<string, unknown> = {}) {
    if (!email && action !== "offer-consultation") return;
    setBusy(action);
    setMsg("");
    try {
      const res = await postUpdateQpo(deal.id, action, email, data);
      if (res.status === 402) {
        onAddCard?.();
        return;
      }
      if (!res.ok) throw new Error(res.j.error || `${action} failed`);
      onMutate();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : `${action} failed`);
    } finally {
      setBusy(null);
    }
  }

  async function accept() {
    if (!v3FixtureMode() && !email) return;
    if (billing?.needsCardToAccept && !billing?.cardOnFile) {
      onAddCard?.();
      return;
    }
    await runAction("offer-consultation", { email });
  }

  async function decline() {
    if (!declineReason) return;
    setBusy("decline-consultation");
    try {
      const res = await postUpdateQpo(deal.id, "decline-consultation", email, { reason: declineReason });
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
  const title = showDecide ? "Consultation Requested" : stageLabel(deal);
  const expiryNote = showDecide
    ? "Auto-declines"
    : stageMeta?.expiry || "See pipeline rules";

  let actions: React.ReactNode = null;
  if (showDecide) {
    actions = (
      <>
        <div className="row">
          <button type="button" className="btn btn-d" disabled={!!busy} onClick={() => void accept()}>
            <OsIcon name="check" /> Accept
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
  } else if (stageId === "scheduling-discovery") {
    actions = (
      <>
        <p>{name} is choosing a time from your availability.</p>
        <button type="button" className="btn btn-o btn-s" disabled={!!busy}>
          Send a reminder
        </button>
        <div className="callout info" style={{ marginTop: 14 }}>
          <span className="ic"><OsIcon name="info" /></span>
          <div>
            Prototype:{" "}
            <button type="button" className="link">
              simulate a booking
            </button>
          </div>
        </div>
      </>
    );
  } else if (stageId === "scheduled-discovery") {
    actions = (
      <>
        <div className="callout info" style={{ marginBottom: 14 }}>
          <span className="ic"><OsIcon name="video" /></span>
          <div>
            <b>
              {deal.slotDateLabel || "Thu, Nov 19"}
              {deal.slotTimeLabel ? ` · ${deal.slotTimeLabel}` : " · 10:00 am"}
            </b>{" "}
            · 45-minute video call
          </div>
        </div>
        <div className="row">
          <Link className="btn btn-d btn-s" href={roomHref(basePath, deal.id)}>
            <OsIcon name="video" /> Open consultation room
          </Link>
          <button
            type="button"
            className="btn btn-o btn-s"
            disabled={!!busy}
            onClick={() => void runAction("complete-discovery")}
          >
            Mark consultation held
          </button>
        </div>
      </>
    );
  } else if (stageId === "preparing-draft") {
    actions = (
      <>
        <p>
          Fee at {feePercent}% of the low end: <b className="num">{usd(lowEnd * (feePercent / 100))}</b>. The draft is
          non-binding.
        </p>
        <div className="row">
          <button
            type="button"
            className="btn btn-d btn-s"
            disabled={!!busy}
            onClick={() => void runAction("send-draft", { termsConfirmed: true })}
          >
            <OsIcon name="file" /> Send draft
          </button>
          <button type="button" className="btn btn-o btn-s" disabled={!!busy}>
            Extend 48 hours
          </button>
        </div>
      </>
    );
  } else if (stageId === "draft-under-review") {
    actions = (
      <>
        <p>
          {name} is reading the draft and can leave comments. You’ll answer each one before issuing the final.
        </p>
        <div className="callout info">
          <span className="ic"><OsIcon name="info" /></span>
          <div>
            Prototype:{" "}
            <button type="button" className="link">
              simulate comments arriving
            </button>
          </div>
        </div>
      </>
    );
  } else if (stageId === "issuing-final-contract") {
    const pending = comments.filter((c) => !c.d).length;
    actions = (
      <>
        <div className="lbl">Comments to answer · {pending} left</div>
        {comments.map((c, i) => (
          <div key={c.q} className="cmt" style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
            <span style={{ flex: 1, minWidth: 200 }}>“{c.q}”</span>
            {c.d ? (
              <span className={`tag${c.d === "Accepted" ? "" : " err"}`}>{c.d}</span>
            ) : (
              <>
                <button
                  type="button"
                  className="btn btn-o btn-s"
                  onClick={() => setComments((rows) => rows.map((row, j) => (j === i ? { ...row, d: "Accepted" } : row)))}
                >
                  Accept
                </button>
                <button
                  type="button"
                  className="btn btn-g btn-s"
                  onClick={() => setComments((rows) => rows.map((row, j) => (j === i ? { ...row, d: "Declined" } : row)))}
                >
                  Decline
                </button>
              </>
            )}
          </div>
        ))}
        <button
          type="button"
          className="btn btn-d"
          style={{ marginTop: 16 }}
          disabled={!!busy || pending > 0}
          onClick={() => void runAction("issue-final-contract", { termsConfirmed: true })}
        >
          <OsIcon name="pen" /> Issue final contract
        </button>
      </>
    );
  } else if (stageId === "awaiting-signature") {
    actions = (
      <>
        <p>
          Final contract issued. Waiting for {name} to sign. If the window passes, the price expires and you’ll re-issue.
        </p>
        <div className="callout info">
          <span className="ic"><OsIcon name="info" /></span>
          <div>
            Prototype:{" "}
            <button type="button" className="link">
              simulate the signature
            </button>
          </div>
        </div>
      </>
    );
  } else if (stageId === "client-converted" || deal.status === "converted") {
    actions = (
      <>
        <p>
          <b>Signed.</b> Contact details released.
        </p>
        <dl className="kv">
          <dt>Email</dt>
          <dd>{deal.homeownerEmail || `${first.toLowerCase()}@example.com`}</dd>
          <dt>Phone</dt>
          <dd>{deal.homeownerPhone || "(203) 555-0110"}</dd>
        </dl>
      </>
    );
  }

  const compactQpo = !fullOutline && (
    <div className="card qpo">
      <div className="qpo-h">
        <h3>Qualified Project Outline</h3>
        <small>
          {name} · ZIP {zip}
        </small>
      </div>
      <div className="grp">
        <div className="line">
          <div>
            {props?.qpo_scope_summary || deal.scope}
            <small>Good finishes · priced to ZIP {zip}</small>
          </div>
          <span className="price">{usd(lowEnd)}</span>
        </div>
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
  );

  return (
    <>
      <button type="button" className="back" onClick={onBack}>
        <OsIcon name="back" /> Back
      </button>
      <div className="os-top" style={{ marginBottom: 14 }}>
        <div className="h2">{name}</div>
        <span className="tag gold">Rank #{rank} for this homeowner</span>
      </div>
      <p className="help" style={{ margin: "-6px 0 22px" }}>
        {city} · ZIP {zip}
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
                  <button
                    type="button"
                    className="btn btn-d"
                    disabled={!declineReason || !!busy}
                    onClick={() => void decline()}
                  >
                    Pass on this outline
                  </button>
                </div>
              </div>
            ) : null}
            {msg ? <p className="help" style={{ color: "var(--error)" }}>{msg}</p> : null}
          </div>

          <div className="card soft" style={{ marginTop: 20 }}>
            <div className="card-t"><OsIcon name="home" /> Their goals</div>
            <div className="tags">
              {goalIdList.map((g) => {
                const match = PRACTICE_ASPIRATIONS.includes(g);
                return (
                  <span key={g} className={match ? "" : "tag mute"}>
                    {match ? "✓ " : ""}
                    {goalLabel(g)}
                  </span>
                );
              })}
            </div>
            <p className="help" style={{ marginTop: 10 }}>
              ✓ matches your aspirations
            </p>
          </div>
        </div>

        <div>
          {fullOutline ? (
            <OutlineCard homeownerName={name} zip={zip} lowEnd={lowEnd} payload={outline} poweredByScopify />
          ) : (
            compactQpo
          )}
        </div>
      </div>
    </>
  );
}