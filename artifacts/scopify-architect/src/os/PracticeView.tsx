import { useEffect, useState } from "react";
import { useUser } from "@clerk/react";
import type { DashboardPayload } from "./types";
import { usd } from "./format";
import { Italic } from "./v2Ui";
import { postUpdateProfile } from "./qpoApi";
import { PRACTICE_ASPIRATIONS } from "./goalLabels";

const TABS = [
  { id: "firm", label: "Firm" },
  { id: "avail", label: "Availability" },
  { id: "portfolio", label: "Portfolio" },
  { id: "contract", label: "Contract" },
  { id: "account", label: "My Account" },
] as const;

type TabId = (typeof TABS)[number]["id"];

const GOALS = [
  ["old-charm-character", "Old-house charm and character"],
  ["historic-preservation", "Meets my town’s historic preservation rules"],
  ["open-concept-living", "Open-concept living areas"],
  ["ample-natural-light", "Ample natural light"],
  ["built-ins-millwork", "Built-ins and custom millwork"],
  ["energy-efficiency", "Energy efficiency"],
];

const ASP = ["old-charm-character", "built-ins-millwork", "ample-natural-light", "sense-of-place", "historic-preservation"];

export function PracticeView({
  data,
  initialTab,
}: {
  data: DashboardPayload;
  initialTab?: string;
}) {
  const { user } = useUser();
  const link = user?.publicMetadata?.scopify as { contactId?: string } | undefined;
  const contactId = link?.contactId;
  const start = (TABS.find((t) => t.id === initialTab)?.id || "firm") as TabId;
  const [tab, setTab] = useState<TabId>(start);
  useEffect(() => {
    const t = TABS.find((x) => x.id === initialTab)?.id;
    if (t) setTab(t);
  }, [initialTab]);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const b = data.billing;
  const firm = data.practice?.firm || "Hollow Architecture";
  const contact = data.practice?.contactName || "Dana Hollow";

  async function savePractice() {
    setSaving(true);
    setSaveMsg(null);
    try {
      if (!contactId) {
        setSaveMsg("Practice saved (fixture).");
        return;
      }
      const res = await postUpdateProfile(contactId, {
        firm,
        takesRefinishOnly: true,
        specializations: PRACTICE_ASPIRATIONS.join(";"),
        serviceZips: "068, 069, 064",
        minBudget: 150000,
        feeRate: 9,
      });
      if (!res.ok) throw new Error(res.j.error || "Save failed");
      setSaveMsg("Practice saved.");
    } catch (e) {
      setSaveMsg(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  let body: React.ReactNode = null;
  if (tab === "firm") {
    body = (
      <>
        <div className="card">
          <div className="row2">
            <div>
              <div className="field-l">Firm name</div>
              <input className="inp" defaultValue={firm} readOnly />
            </div>
            <div>
              <div className="field-l">Lead architect</div>
              <input className="inp" defaultValue={contact} readOnly />
            </div>
          </div>
          <div className="row2" style={{ marginTop: 18 }}>
            <div>
              <div className="field-l">License</div>
              <input className="inp" defaultValue="CT ARC.0012944" readOnly />
            </div>
            <div>
              <div className="field-l">Minimum construction budget</div>
              <input className="inp num" defaultValue={usd(150000)} readOnly />
            </div>
          </div>
          <div style={{ marginTop: 18 }}>
            <div className="field-l">
              Service ZIP prefixes <small>First 3 digits, comma-separated</small>
            </div>
            <input className="inp" defaultValue="068, 069, 064" readOnly />
          </div>
        </div>
        <div className="card" style={{ marginTop: 20 }}>
          <div className="card-t">
            Aspirations <span className="r tag gold">{ASP.length} of 3–6</span>
          </div>
          <p className="help" style={{ margin: "-8px 0 16px" }}>
            The goals you most want to design for. Homeowners who pick them see you ranked higher.
          </p>
          <div className="chips">
            {GOALS.map(([id, label]) => {
              const on = ASP.includes(id);
              return (
                <button key={id} type="button" className={`chip${on ? " on" : ""}`}>
                  {on ? <span className="pl">✓</span> : null}
                  {label}
                </button>
              );
            })}
          </div>
        </div>
        <div className="card soft" style={{ marginTop: 20, display: "flex", gap: 18, alignItems: "center" }}>
          <div style={{ flex: 1 }}>
            <b>Skip refinish-only projects</b>
            <p className="help" style={{ margin: "4px 0 0" }}>
              Surface-only outlines go to interior designers instead.
            </p>
          </div>
          <button type="button" className="switch on" aria-label="Skip refinish-only" />
        </div>
      </>
    );
  } else if (tab === "avail") {
    body = (
      <div className="card">
        <div className="field-l">Standing consultation days</div>
        <div className="chips">
          {["Mon", "Tue", "Wed", "Thu", "Fri"].map((d) => (
            <button key={d} type="button" className={`chip${["Tue", "Thu"].includes(d) ? " on" : ""}`}>
              {d}
            </button>
          ))}
        </div>
        <div className="field-l" style={{ marginTop: 24 }}>
          Overflow day
        </div>
        <div className="seg">
          {["None", "Mon", "Tue", "Wed", "Thu", "Fri"].map((d) => (
            <button key={d} type="button" className={d === "Fri" ? "on" : ""}>
              {d}
            </button>
          ))}
        </div>
        <p className="help" style={{ marginTop: 18 }}>
          Consultations are 45-minute video calls. Homeowners can reschedule once, at least 24 hours ahead.
        </p>
      </div>
    );
  } else if (tab === "portfolio") {
    body = (
      <>
        <div className="callout info" style={{ marginBottom: 20 }}>
          <span className="ic">◇</span>
          <div>
            Scopify places your portfolio photos so every architect looks their best. You can edit captions. To change a
            photo, contact your Scopify rep.
          </div>
        </div>
        <div className="tiles" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(240px,1fr))", gap: 18 }}>
          {["Shingle-style addition, Westport", "Kitchen and breakfast room, Southport"].map((c, i) => (
            <div key={c}>
              <div className="ph">
                <small>Photo {i + 1} · placed by Scopify</small>
              </div>
              <input className="inp" style={{ marginTop: 10, fontSize: 14, padding: "12px 14px" }} defaultValue={c} readOnly />
            </div>
          ))}
        </div>
      </>
    );
  } else if (tab === "contract") {
    body = (
      <div className="card">
        <div className="field-l">
          Design fee <small>% of construction cost, used on drafts</small>
        </div>
        <div className="row">
          <input className="inp num" style={{ maxWidth: 120 }} defaultValue="9" readOnly />
          <span className="help" style={{ margin: 0 }}>
            On a $250,000 outline: <b className="num" style={{ color: "var(--ink)" }}>{usd(22500)}</b>
          </span>
        </div>
        <div className="field-l" style={{ marginTop: 24 }}>
          Contract template
        </div>
        <div className="line" style={{ border: "1.5px solid var(--line)", borderRadius: 14, padding: "14px 16px" }}>
          <div>
            <b>{firm} — Design Services v3</b>
            <small>Uploaded Sep 12 · used for every draft</small>
          </div>
          <span className="btn btn-o btn-s">Replace</span>
        </div>
      </div>
    );
  } else {
    body = (
      <>
        <div className="card">
          <div className="card-t">Plan</div>
          <b>Practice</b>
          <p className="help" style={{ marginTop: 4 }}>
            $99 per 30-day cycle · $399 per consultation after your free period
          </p>
        </div>
        <div className="card" style={{ marginTop: 20 }}>
          <div className="card-t">Card on file</div>
          {b?.cardOnFile ? (
            <div className="line">
              <div>
                <b>Visa •••• 4242</b>
                <small>Expires 08/29</small>
              </div>
              <button type="button" className="btn btn-o btn-s">
                Update
              </button>
            </div>
          ) : (
            <>
              <p className="help" style={{ margin: "0 0 14px" }}>
                Required before your first accept.
              </p>
              <button type="button" className="btn btn-d btn-s">
                + Add card
              </button>
            </>
          )}
        </div>
        <div className="card" style={{ marginTop: 20 }}>
          <div className="card-t">Statements</div>
          {[
            ["Nov 1 – Nov 30", "In progress"],
            ["Oct 1 – Oct 31", "$1,296"],
          ].map(([period, amt]) => (
            <div key={period} className="stmt">
              <span>{period}</span>
              <b className="num">{amt}</b>
            </div>
          ))}
        </div>
      </>
    );
  }

  return (
    <>
      <div className="os-top">
        <div className="h2">
          How homeowners <Italic>find you.</Italic>
        </div>
        <button type="button" className="btn btn-d btn-s" disabled={saving} onClick={() => void savePractice()}>
          Save
        </button>
      </div>
      {saveMsg ? <p className="help">{saveMsg}</p> : null}
      <div className="tabs">
        {TABS.map((t) => (
          <button key={t.id} type="button" className={`tab${tab === t.id ? " on" : ""}`} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      {body}
    </>
  );
}