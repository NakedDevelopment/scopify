import { useMemo, useState, type ReactNode } from "react";
import { Link } from "wouter";
import { useClerk } from "@clerk/react";
import { Archive, Briefcase, Calendar, Inbox, LayoutGrid, LogOut, RefreshCw, Users } from "lucide-react";
import { Wordmark } from "./Wordmark";
import { boardStage, courtTag, KANBAN_STAGES } from "./stages";
import { personInitials, usd } from "./format";
import { useDashboardData } from "./useDashboardData";
import { PracticeView } from "./PracticeView";
import { QpoDetailView } from "./QpoDetailView";
import type { DashboardPayload, OsNavId, QpoDeal } from "./types";

const NAV: { id: OsNavId; label: string; icon: typeof LayoutGrid }[] = [
  { id: "overview", label: "Overview", icon: LayoutGrid },
  { id: "inbox", label: "QPO inbox", icon: Inbox },
  { id: "consult", label: "Consultations", icon: Calendar },
  { id: "clients", label: "Clients", icon: Users },
  { id: "practice", label: "My Practice", icon: Briefcase },
  { id: "archive", label: "Archive", icon: Archive },
];

export function dealDetailHref(basePath: string, id: string): string {
  const qs = new URLSearchParams(window.location.search);
  const fix = qs.get("v3fixture") === "1" ? "?v3fixture=1" : "";
  return `${basePath}/user-portal/deal/${encodeURIComponent(id)}${fix}`;
}

function waitingLeads(data: DashboardPayload): QpoDeal[] {
  const architectStages = new Set(["preparing-draft", "issuing-final-contract"]);
  return data.qpos.filter(
    (d) =>
      d.status === "consultation-requested" ||
      (d.consultationStage && architectStages.has(d.consultationStage)),
  );
}

function Kpi({ label, value, sub, dark }: { label: string; value: string; sub?: string; dark?: boolean }) {
  return (
    <div className={`sc-os-kpi${dark ? " dark" : ""}`}>
      <div className="k">{label}</div>
      <div className="v">{value}</div>
      {sub ? <div className="s">{sub}</div> : null}
    </div>
  );
}

function WaitRow({ deal, basePath, borderTop }: { deal: QpoDeal; basePath: string; borderTop?: boolean }) {
  const rank = (deal.otherArchitectCount ?? 0) + 1;
  const meta = [deal.city, deal.scope].filter(Boolean).join(" · ");
  return (
    <Link className={`sc-os-wait-row${borderTop ? " bordered" : ""}`} href={dealDetailHref(basePath, deal.id)}>
      <span className="sc-os-av sc-os-av-row">{deal.homeownerName.charAt(0)}</span>
      <div className="b">
        <div className="n">
          {deal.homeownerName} <span className="sc-os-rank-inline">Rank #{rank}</span>
        </div>
        <div className="m">{meta || `ZIP ${deal.zip}`}</div>
      </div>
      <div className="cost">
        {usd(deal.lowEndCost)}
        <span>to {usd(deal.totalCost)}</span>
      </div>
    </Link>
  );
}

function LeadRow(props: { deal: QpoDeal; basePath: string }) {
  return <WaitRow {...props} />;
}

function OverviewView({ data, basePath }: { data: DashboardPayload; basePath: string }) {
  const conversions = data.qpos.filter((d) => d.status === "converted").length;
  const held = data.qpos.filter((d) => d.discoveryHeldAt || d.consultDate || d.status === "converted").length;
  const asked = data.qpos.length + data.archive.length;
  return (
    <>
      <div className="sc-os-top">
        <div>
          <span className="sc-os-eb">This cycle</span>
          <h1 className="sc-os-h1">
            Your <span className="sc-wordmark">front door.</span>
          </h1>
        </div>
      </div>
      <div className="sc-os-kpis">
        <Kpi
          label="Budgets that knocked"
          value={data.selfVetted != null ? String(Math.min(23, data.selfVetted)) : "—"}
          sub="Outlines in your ZIPs above your minimum"
        />
        <Kpi label="Asked to meet you" value={String(asked)} sub="Sent you their outline" />
        <Kpi label="Saw you" value={String(held)} sub="Consultations held" />
        <Kpi label="Conversions" value={String(conversions)} sub="Signed contracts" dark />
        <Kpi
          label="Who didn't bother you"
          value={data.selfVetted != null ? String(data.selfVetted) : "—"}
          sub="Below your minimum or outside your area"
        />
        <Kpi
          label="Spend this cycle"
          value={usd(99 + 399 * Math.max(held, 0))}
          sub={`$99 cycle + $399 × ${held} consultations`}
        />
      </div>
      <div className="sc-os-card sc-os-card-flush">
        <div className="sc-os-card-h sc-os-card-h-pad">Waiting on you</div>
        {waitingLeads(data).length ? (
          waitingLeads(data).map((d, i) => (
            <WaitRow key={d.id} deal={d} basePath={basePath} borderTop={i > 0} />
          ))
        ) : (
          <p className="sc-os-empty sc-os-empty-inset">Nothing needs your attention right now.</p>
        )}
      </div>
    </>
  );
}

function InboxView({ data, basePath }: { data: DashboardPayload; basePath: string }) {
  const inbox = data.qpos.filter((d) => d.status === "consultation-requested");
  return (
    <>
      <div className="sc-os-top">
        <div>
          <span className="sc-os-eb">QPO inbox</span>
          <h1 className="sc-os-h1">
            Asked to <span className="sc-wordmark">meet you.</span>
          </h1>
        </div>
      </div>
      <p className="sc-os-lede">Each request has 36 business hours to accept or decline. Weekends pause the clock.</p>
      {data.billing?.needsCardToAccept ? (
        <div className="sc-os-note warn">Add a card before your first accept — required by billing policy.</div>
      ) : null}
      {inbox.length ? (
        <div className="sc-os-card sc-os-card-flush">
          {inbox.map((d, i) => (
            <WaitRow key={d.id} deal={d} basePath={basePath} borderTop={i > 0} />
          ))}
        </div>
      ) : (
        <p className="sc-os-empty">No new requests in your ZIPs above your minimum.</p>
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
      if (!map.has(col)) map.set(col, []);
      map.get(col)!.push(d);
    }
    return map;
  }, [active]);

  return (
    <>
      <div className="sc-os-top">
        <div>
          <span className="sc-os-eb">Consultations</span>
          <h1 className="sc-os-h1">
            Every lead, <span className="sc-wordmark">whose move.</span>
          </h1>
        </div>
      </div>
      <div className="sc-os-board">
        {KANBAN_STAGES.map((stage) => {
          const items = byStage.get(stage.id) || [];
          return (
            <div key={stage.id} className="sc-os-col">
              <div className="sc-os-col-h">
                {stage.label}
                <span className="n">{items.length}</span>
              </div>
              <div className="court small">
                {courtTag(stage.court)} {stage.hours ? ` · ${stage.hours}h` : ""}
              </div>
              {items.length ? (
                items.map((d) => (
                  <Link key={d.id} className="sc-os-bcard" href={dealDetailHref(basePath, d.id)}>
                    <div className="n">{d.homeownerName}</div>
                    <div className="m">
                      {d.zip} · {usd(d.totalCost)}
                    </div>
                    {d.slotDateLabel ? (
                      <span className="sc-os-tag ok">
                        {d.slotDateLabel} · {d.slotTimeLabel}
                      </span>
                    ) : null}
                  </Link>
                ))
              ) : (
                <div className="sc-os-empty">None</div>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}

function ClientsView({ data, basePath }: { data: DashboardPayload; basePath: string }) {
  const clients = data.qpos.filter((d) => d.status === "converted");
  return (
    <>
      <div className="sc-os-top">
        <div>
          <span className="sc-os-eb">Clients</span>
          <h1 className="sc-os-h1">
            Signed and <span className="sc-wordmark">working.</span>
          </h1>
        </div>
      </div>
      {clients.length ? clients.map((d) => <LeadRow key={d.id} deal={d} basePath={basePath} />) : (
        <p className="sc-os-empty">No clients yet.</p>
      )}
    </>
  );
}

function ArchiveView({ data }: { data: DashboardPayload }) {
  return (
    <>
      <div className="sc-os-top">
        <div>
          <span className="sc-os-eb">Archive</span>
          <h1 className="sc-os-h1">
            Closed <span className="sc-wordmark">leads.</span>
          </h1>
        </div>
      </div>
      <p className="sc-os-lede">Read-only. Scopify archives leads when a clock expires or someone steps back.</p>
      <div className="sc-os-card">
        {data.archive.map((a) => (
          <div key={a.id} className="sc-os-li">
            <span className="l">
              {a.homeownerName}
              <span className="s">{a.archiveReason || a.scope}</span>
            </span>
            <span className="f">ZIP {a.zip}</span>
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
  onDealBack,
}: {
  basePath: string;
  displayName: string;
  email?: string;
  enabled: boolean;
  footer?: ReactNode;
  dealId?: string;
  onDealBack?: () => void;
}) {
  const { signOut, isSignedIn } = useClerk();
  const [nav, setNav] = useState<OsNavId>("overview");
  const { payload, loading, error, reload } = useDashboardData(email, enabled);

  const inboxCount = payload?.qpos.filter((d) => d.status === "consultation-requested").length ?? 0;
  const consultCount =
    payload?.qpos.filter((d) => d.status !== "consultation-requested" && d.status !== "converted").length ?? 0;

  const activeDeal = dealId && payload ? payload.qpos.find((d) => d.id === dealId) : undefined;
  const practiceName = payload?.practice?.firm;
  const profileName = payload?.practice?.contactName || displayName;
  const navActive: OsNavId =
    activeDeal?.status === "consultation-requested"
      ? "inbox"
      : activeDeal
        ? "consult"
        : nav;

  const body =
    !payload ? null : activeDeal ? (
      <QpoDetailView
        deal={activeDeal}
        email={email}
        billing={payload.billing}
        onBack={onDealBack || (() => {})}
        onMutate={() => reload()}
      />
    ) : (
      <>
        {nav === "overview" && <OverviewView data={payload} basePath={basePath} />}
        {nav === "inbox" && <InboxView data={payload} basePath={basePath} />}
        {nav === "consult" && <ConsultView data={payload} basePath={basePath} />}
        {nav === "clients" && <ClientsView data={payload} basePath={basePath} />}
        {nav === "archive" && <ArchiveView data={payload} />}
        {nav === "practice" && <PracticeView data={payload} />}
      </>
    );

  return (
    <div className="sc-os-shell sc-os-dash">
      <aside className="sc-os-side sc-os-side-dark">
        <div className="sc-os-brand">
          <img src={`${basePath}/logo.svg`} alt="" className="h-7 w-7 brightness-0 invert" />
          <Wordmark size={17} light />
        </div>
        <nav className="mt-2 flex flex-col gap-1">
          {NAV.map((item) => {
            const count =
              item.id === "inbox" ? inboxCount : item.id === "consult" ? consultCount : 0;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                className={`sc-os-nav${navActive === item.id ? " on" : ""}`}
                onClick={() => {
                  setNav(item.id);
                  if (dealId && onDealBack) onDealBack();
                }}
              >
                <Icon className="h-4 w-4 shrink-0 opacity-80" />
                {item.label}
                {count > 0 ? <span className="sc-os-ct">{count}</span> : null}
              </button>
            );
          })}
        </nav>
        <div className="sc-os-side-foot">
          <span className="sc-os-av sc-os-av-on-dark">{personInitials(profileName, practiceName)}</span>
          <div className="min-w-0 flex-1">
            <div className="font-semibold text-sm text-white truncate">{profileName}</div>
            <div className="text-xs text-white/65 truncate">{practiceName || email}</div>
          </div>
          <button
            type="button"
            className="sc-os-logout"
            aria-label="Sign out"
            onClick={() => {
              if (isSignedIn) signOut({ redirectUrl: basePath || "/" });
            }}
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </aside>
      <div className="sc-os-main">
        {error && (
          <div className="sc-os-note warn mb-4" role="alert">
            <div>
              <b>{error.code === "MIGRATION_SAFE_MODE" ? "Customer workflows paused." : "Could not load QPOs."}</b>{" "}
              {error.message}
              {error.code === "MIGRATION_SAFE_MODE" ? (
                <span>
                  {" "}
                  Use <code>?v3fixture=1</code> for design QA, or enable customer actions when migration completes.
                </span>
              ) : null}
            </div>
            <button type="button" className="sc-btn-ghost mt-3" onClick={() => reload()}>
              <RefreshCw className="h-4 w-4" /> Retry
            </button>
          </div>
        )}
        {loading && !payload ? (
          <div className="sc-glass space-y-4 rounded-[18px] p-8">
            <div className="sc-skel h-4 w-48" />
            <div className="sc-skel h-4 w-full" />
            <div className="sc-skel h-32 w-full" />
          </div>
        ) : (
          body
        )}
        {footer}
      </div>
    </div>
  );
}