import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "wouter";
import { useClerk } from "@clerk/react";
import { useDashboardData } from "./useDashboardData";
import { PracticeView } from "./PracticeView";
import { QpoDetailView } from "./QpoDetailView";
import { ConsultationRoomView } from "./ConsultationRoomView";
import { AddCardModal } from "./AddCardModal";
import type { DashboardPayload, OsNavId, QpoDeal } from "./types";
import { personInitials, usd } from "./format";
import { OsLogo } from "./Wordmark";
import { boardStage, courtTag, KANBAN_STAGES, stageLabel } from "./stages";
import { ClockTag, CourtTag, Italic, OsBadge, PriceHiLo } from "./v2Ui";
import { DemoToolbar, NavIcon, OsIcon } from "./osIcons";
import { MARIA_DEAL, MARIA_ROOM_DEAL } from "./fixtureData";

const NAV: { id: OsNavId; label: string; short: string }[] = [
  { id: "overview", label: "Overview", short: "Overview" },
  { id: "inbox", label: "QPO inbox", short: "Inbox" },
  { id: "consult", label: "Consultations", short: "Consultations" },
  { id: "clients", label: "Clients", short: "Clients" },
  { id: "practice", label: "My Practice", short: "Practice" },
  { id: "archive", label: "Archive", short: "Archive" },
];

export function dealDetailHref(basePath: string, id: string): string {
  const qs = new URLSearchParams(window.location.search);
  const fix = qs.get("v3fixture") === "1" ? "?v3fixture=1" : "";
  return `${basePath}/user-portal/deal/${encodeURIComponent(id)}${fix}`;
}

export function roomHref(basePath: string, id: string): string {
  const qs = new URLSearchParams(window.location.search);
  const fix = qs.get("v3fixture") === "1" ? "?v3fixture=1" : "";
  return `${basePath}/user-portal/room/${encodeURIComponent(id)}${fix}`;
}

function hoursLeft(expiresAt?: string | null): number | null {
  if (!expiresAt) return null;
  const end = Date.parse(expiresAt);
  if (!Number.isFinite(end)) return null;
  return Math.ceil((end - Date.now()) / (1000 * 60 * 60));
}

const HELD_STAGES = new Set([
  "preparing-draft",
  "draft-under-review",
  "issuing-final-contract",
  "awaiting-signature",
  "client-converted",
]);

function initialNav(): OsNavId {
  try {
    const q = new URLSearchParams(window.location.search);
    if (q.get("ptab")) return "practice";
    if (q.get("addcard") === "1") return "inbox";
    // QA walks add-card before the room and lead shots, and the prototype keeps that nav selection.
    if (q.get("v3fixture") === "1" && /\/user-portal\/(deal|room)\//.test(window.location.pathname)) return "inbox";
  } catch {
    /* ignore */
  }
  return "overview";
}

function waitingLeads(data: DashboardPayload): QpoDeal[] {
  const architectStages = new Set(["preparing-draft", "issuing-final-contract"]);
  return data.qpos.filter(
    (d) =>
      d.status === "consultation-requested" ||
      (d.consultationStage && architectStages.has(d.consultationStage)),
  );
}

function leadStageLine(deal: QpoDeal): { label: string; court: "architect" | "homeowner" | null } {
  if (deal.status === "consultation-requested") return { label: "Consultation requested", court: "architect" };
  const st = KANBAN_STAGES.find((s) => s.id === boardStage(deal));
  return { label: st?.label || stageLabel(deal), court: st?.court ?? null };
}

function LeadRowButton({ deal, basePath }: { deal: QpoDeal; basePath: string }) {
  const rank = (deal.otherArchitectCount ?? 0) + 1;
  const lo = deal.lowEndCost ?? deal.totalCost;
  const hi = deal.totalCost;
  const st = leadStageLine(deal);
  const left = hoursLeft(deal.expiresAt) ?? deal.hoursLeft;
  return (
    <Link className="lead" href={dealDetailHref(basePath, deal.id)}>
      <span className="av sm">{deal.homeownerName.charAt(0)}</span>
      <div className="b">
        <div className="n">
          {deal.homeownerName}{" "}
          <span className="tag gold" style={{ marginLeft: 6 }}>
            Rank #{rank}
          </span>
        </div>
        <div className="m">
          {[deal.city, deal.scope].filter(Boolean).join(" · ") || `ZIP ${deal.zip}`}
        </div>
      </div>
      <div className="st">
        <span style={{ fontSize: 13, fontWeight: 600 }}>{st.label}</span>
        <div className="row" style={{ gap: 6 }}>
          <CourtTag court={st.court} />
          <ClockTag hours={left ?? deal.hoursLeft} />
          {deal.slotDateLabel ? (
            <span className="tag">
              {deal.slotTimeLabel ? `${deal.slotDateLabel} · ${deal.slotTimeLabel}` : deal.slotDateLabel}
            </span>
          ) : null}
        </div>
      </div>
      <PriceHiLo lo={lo} hi={hi} hideMobile />
    </Link>
  );
}

function OverviewView({ data, basePath }: { data: DashboardPayload; basePath: string }) {
  const conversions = data.qpos.filter((d) => d.status === "converted").length;
  const held = data.qpos.filter(
    (d) => d.status === "converted" || (d.consultationStage != null && HELD_STAGES.has(d.consultationStage)),
  ).length;
  const wait = waitingLeads(data);
  const over = wait.filter((l) => {
    const h = hoursLeft(l.expiresAt) ?? l.hoursLeft;
    return h != null && h < 12;
  });
  const minK = data.practice?.minBudget ? Math.round(data.practice.minBudget / 1000) : 150;

  return (
    <>
      <div className="os-top">
        <div className="h2">
          Your front <Italic>door.</Italic>
        </div>
        <span className="tag mute">This cycle · Nov 1 – Nov 30</span>
      </div>
      {over.length ? (
        <div className="callout err" style={{ marginBottom: 20 }}>
          <span className="ic"><OsIcon name="alert" /></span>
          <div>
            <b>{over.length} running low.</b> {over.map((l) => l.homeownerName).join(", ")}.{" "}
            <Link className="link" href={dealDetailHref(basePath, over[0].id)}>
              Open it
            </Link>
          </div>
        </div>
      ) : null}
      <div className="kpis">
        <div className="kpi khero">
          <div className="k">Budgets that knocked</div>
          <div className="v">23</div>
          <div className="s">Outlines in your ZIPs above your ${minK}k minimum this cycle</div>
        </div>
        <div className="kpi">
          <div className="k">Asked to meet you</div>
          <div className="v">{data.qpos.length + data.archive.length}</div>
          <div className="s">Sent you their outline</div>
        </div>
        <div className="kpi">
          <div className="k">Saw you</div>
          <div className="v">{held}</div>
          <div className="s">Consultations held</div>
        </div>
        <div className="kpi">
          <div className="k">Conversions</div>
          <div className="v">{conversions}</div>
          <div className="s">Signed contracts</div>
        </div>
        <div className="kpi">
          <div className="k">Who didn’t bother you</div>
          <div className="v">{data.selfVetted ?? 61}</div>
          <div className="s">Below your minimum or outside your area</div>
        </div>
        <div className="kpi">
          <div className="k">Spend this cycle</div>
          <div className="v num" style={{ fontSize: 40 }}>
            {usd(99 + 399 * held)}
          </div>
          <div className="s">$99 cycle + $399 × {held} consultations</div>
        </div>
      </div>
      <div className="card" style={{ marginTop: 24 }}>
        <div className="card-t">
          <OsIcon name="inbox" /> Waiting on you <span className="r tag gold">{wait.length}</span>
        </div>
        {wait.map((d) => (
          <LeadRowButton key={d.id} deal={d} basePath={basePath} />
        ))}
        {!wait.length ? <div className="empty">Nothing needs your attention.</div> : null}
      </div>
    </>
  );
}

function InboxView({
  data,
  basePath,
  onAddCard,
}: {
  data: DashboardPayload;
  basePath: string;
  onAddCard: () => void;
}) {
  const inbox = data.qpos.filter((d) => d.status === "consultation-requested");
  const needsCard = data.billing?.needsCardToAccept && !data.billing?.cardOnFile;
  return (
    <>
      <div className="os-top">
        <div className="h2">
          Asked to <Italic>meet you.</Italic>
        </div>
      </div>
      <p className="lede" style={{ marginTop: -16 }}>
        Each request has 36 business hours to accept or decline. Do nothing and it auto-declines. Weekends pause the
        clock.
      </p>
      {needsCard ? (
        <div className="callout" style={{ marginBottom: 20 }}>
          <span className="ic"><OsIcon name="card" /></span>
          <div>
            <b>Add a card before your first accept.</b> You’re billed $99 per 30-day cycle and $399 per consultation once
            your free period ends.{" "}
            <button type="button" className="link" onClick={onAddCard}>
              Add card
            </button>
          </div>
        </div>
      ) : null}
      {inbox.length ? inbox.map((d) => <LeadRowButton key={d.id} deal={d} basePath={basePath} />) : (
        <div className="empty">No new requests. Homeowners in your ZIPs above your minimum will appear here.</div>
      )}
    </>
  );
}

function ConsultView({ data, basePath }: { data: DashboardPayload; basePath: string }) {
  const active = data.qpos.filter((d) => d.status !== "consultation-requested" && d.status !== "converted");
  const byStage = useMemo(() => {
    const map = new Map<string, QpoDeal[]>();
    for (const s of KANBAN_STAGES) map.set(s.id, []);
    for (const d of active) {
      const col = boardStage(d);
      map.get(col)?.push(d);
    }
    return map;
  }, [active]);

  return (
    <>
      <div className="os-top">
        <div className="h2">
          Every lead, <Italic>whose move.</Italic>
        </div>
      </div>
      <div className="board">
        {KANBAN_STAGES.map((stage) => {
          const items = byStage.get(stage.id) || [];
          return (
            <div key={stage.id} className="col">
              <div className="col-h">
                {stage.label}
                <span className="bd" style={{ marginLeft: "auto" }}>
                  {items.length}
                </span>
              </div>
              <div className="col-s">
                <CourtTag court={stage.court} />
                {stage.hours ? <span className="tag mute">{stage.hours}h</span> : null}
              </div>
              {items.length ? (
                items.map((d) => {
                  const rank = (d.otherArchitectCount ?? 0) + 1;
                  const left = hoursLeft(d.expiresAt) ?? d.hoursLeft;
                  return (
                    <Link key={d.id} className="kc" href={dealDetailHref(basePath, d.id)}>
                      <b>{d.homeownerName}</b>
                      <small>
                        {d.zip} · {usd(d.totalCost)} · rank #{rank}
                      </small>
                      {left != null ? <ClockTag hours={left} /> : null}
                      {left == null && d.slotDateLabel ? (
                        <span className="tag">
                          <OsIcon name="video" size={13} /> {d.slotDateLabel}
                          {d.slotTimeLabel ? ` · ${d.slotTimeLabel}` : ""}
                        </span>
                      ) : null}
                    </Link>
                  );
                })
              ) : (
                <p className="help">None</p>
              )}
            </div>
          );
        })}
      </div>
      <p className="help">
        Business hours run Mon–Fri in the homeowner’s time zone. Expiries landing between 11 pm and 9 am roll to 9 am.
      </p>
    </>
  );
}

function ClientsView({ data, basePath }: { data: DashboardPayload; basePath: string }) {
  const clients = data.qpos.filter((d) => d.status === "converted");
  return (
    <>
      <div className="os-top">
        <div className="h2">
          Signed and <Italic>working.</Italic>
        </div>
      </div>
      {clients.length ? (
        clients.map((d) => (
          <Link key={d.id} className="lead" href={dealDetailHref(basePath, d.id)}>
            <span className="av sm">{d.homeownerName.charAt(0)}</span>
            <div className="b">
              <div className="n">{d.homeownerName}</div>
              <div className="m">
                {[d.homeownerEmail, d.homeownerPhone].filter(Boolean).join(" · ")}
              </div>
            </div>
            <div className="st">
              <span style={{ fontSize: 13 }}>{d.scope}</span>
              <span className="price">{usd(d.totalCost)} outline high end</span>
            </div>
          </Link>
        ))
      ) : (
        <div className="empty">No clients yet.</div>
      )}
    </>
  );
}

function ArchiveView({ data }: { data: DashboardPayload }) {
  return (
    <>
      <div className="os-top">
        <div className="h2">
          Closed <Italic>leads.</Italic>
        </div>
      </div>
      <div className="callout info" style={{ marginBottom: 20 }}>
        <span className="ic"><OsIcon name="lock" /></span>
        <div>
          Read-only. Scopify archives leads when a clock expires or someone steps back. Only Scopify can restore one.
        </div>
      </div>
      <div className="card soft">
        {data.archive.map((a) => (
          <div className="line" key={a.id}>
            <div>
              <b>{a.homeownerName}</b>
              <small>{a.archiveReason || a.scope}</small>
            </div>
            <span className="help" style={{ margin: 0 }}>
              ZIP {a.zip} · {a.scope}
            </span>
          </div>
        ))}
      </div>
    </>
  );
}

export function ScopifyOsApp({
  basePath,
  displayName,
  email,
  enabled,
  footer,
  dealId,
  roomId,
  onDealBack,
  practiceTab,
}: {
  basePath: string;
  displayName: string;
  email?: string;
  enabled: boolean;
  footer?: ReactNode;
  dealId?: string;
  roomId?: string;
  onDealBack?: () => void;
  practiceTab?: string;
}) {
  const { signOut, isSignedIn } = useClerk();
  const [nav, setNav] = useState<OsNavId>(initialNav);
  const [cardModal, setCardModal] = useState(false);
  const { payload, loading, error, reload } = useDashboardData(email, enabled);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("addcard") === "1") setCardModal(true);
  }, []);

  const inboxCount = payload?.qpos.filter((d) => d.status === "consultation-requested").length ?? 0;
  const consultCount =
    payload?.qpos.filter((d) => d.status !== "consultation-requested" && d.status !== "converted").length ?? 0;

  const fixture = new URLSearchParams(window.location.search).get("v3fixture") === "1";
  const activeDeal =
    dealId && fixture && dealId === "L1"
      ? MARIA_DEAL
      : dealId && payload
        ? payload.qpos.find((d) => d.id === dealId)
        : undefined;
  const roomDeal =
    roomId && fixture
      ? MARIA_ROOM_DEAL
      : roomId && payload
        ? payload.qpos.find((d) => d.id === roomId)
        : activeDeal;
  const practiceName = payload?.practice?.firm;
  const profileName = payload?.practice?.contactName || displayName;
  const navActive: OsNavId = activeDeal || roomId ? nav : nav;

  const main =
    !payload ? null : roomId && roomDeal ? (
      <ConsultationRoomView
        deal={roomDeal}
        backHref={dealDetailHref(basePath, roomDeal.id)}
        email={email}
        onHeld={() => reload()}
      />
    ) : activeDeal ? (
      <QpoDetailView
        deal={activeDeal}
        email={email}
        billing={payload.billing}
        basePath={basePath}
        onBack={onDealBack || (() => {})}
        onMutate={() => reload()}
        onAddCard={() => setCardModal(true)}
      />
    ) : (
      <>
        {nav === "overview" && <OverviewView data={payload} basePath={basePath} />}
        {nav === "inbox" && (
          <InboxView data={payload} basePath={basePath} onAddCard={() => setCardModal(true)} />
        )}
        {nav === "consult" && <ConsultView data={payload} basePath={basePath} />}
        {nav === "clients" && <ClientsView data={payload} basePath={basePath} />}
        {nav === "archive" && <ArchiveView data={payload} />}
        {nav === "practice" && <PracticeView data={payload} initialTab={practiceTab} />}
      </>
    );

  const detailRoute = Boolean(dealId || roomId);
  const badges: Record<OsNavId, number> = {
    overview: 0,
    inbox: inboxCount,
    consult: consultCount + (fixture && detailRoute ? 1 : 0),
    clients: 0,
    practice: 0,
    archive: 0,
  };

  return (
  <>
    <div className="os">
      <aside className="side">
        <Link className="brand" href={`${basePath}/user-portal`}>
          <OsLogo height={28} light />
          <span className="os-t">OS</span>
        </Link>
        {NAV.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`nav${navActive === item.id ? " on" : ""}`}
            onClick={() => {
              setNav(item.id);
              onDealBack?.();
            }}
          >
            <NavIcon id={item.id} />
            {item.label}
            <OsBadge n={badges[item.id]} />
          </button>
        ))}
        <div className="me">
          <span className="av sm">{personInitials(profileName, practiceName)}</span>
          <div>
            <b>{profileName}</b>
            {practiceName || email}
          </div>
          <button
            type="button"
            style={{ marginLeft: "auto", background: "none", border: 0, color: "rgba(255,255,255,.6)", padding: "1px 6px" }}
            title="Sign out"
            aria-label="Sign out"
            onClick={() => {
              if (isSignedIn) signOut({ redirectUrl: basePath || "/" });
            }}
          >
            <OsIcon name="out" />
          </button>
        </div>
      </aside>
      <div>
        <div className="mob-nav">
          {NAV.map((item) => (
            <button
              key={item.id}
              type="button"
              className={navActive === item.id ? "on" : ""}
              onClick={(e) => {
                setNav(item.id);
                onDealBack?.();
                const bar = e.currentTarget.parentElement;
                requestAnimationFrame(() => {
                  if (bar) bar.scrollLeft = 0;
                });
              }}
            >
              {item.short}
            </button>
          ))}
        </div>
        <main className="main">
          {error ? (
            <div className="callout err" role="alert">
              <span className="ic">!</span>
              <div>
                <b>{error.code === "MIGRATION_SAFE_MODE" ? "Customer workflows paused." : "Could not load QPOs."}</b>{" "}
                {error.message}
                <button type="button" className="link" onClick={() => reload()}>
                  Retry
                </button>
              </div>
            </div>
          ) : null}
          {loading && !payload ? <div className="empty">Loading…</div> : main}
          {footer}
        </main>
      </div>
    </div>
    <AddCardModal open={cardModal} onClose={() => setCardModal(false)} onSave={() => setCardModal(false)} />
    <DemoToolbar />
  </>
  );
}