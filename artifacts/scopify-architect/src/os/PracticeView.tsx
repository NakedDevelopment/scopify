import { useState } from "react";
import { Link } from "wouter";
import { Briefcase, CreditCard, FileText, Target } from "lucide-react";
import type { DashboardPayload } from "./types";
import { usd } from "./format";

const TABS = [
  { id: "firm", label: "Firm" },
  { id: "avail", label: "Availability" },
  { id: "portfolio", label: "Portfolio" },
  { id: "contract", label: "Contract" },
  { id: "account", label: "My Account" },
] as const;

type TabId = (typeof TABS)[number]["id"];

const GOALS = [
  "Dedicated office or study space",
  "Ample natural light",
  "Open-concept living areas",
  "Built-ins and custom millwork",
  "Energy efficiency",
  "Room to gather and entertain",
];

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid gap-1 py-3 sm:grid-cols-[180px_1fr] border-b border-[#dbefeb] last:border-0">
      <dt className="sc-label">{label}</dt>
      <dd className="text-[#23292e]">{value}</dd>
    </div>
  );
}

export function PracticeView({ data }: { data: DashboardPayload }) {
  const [tab, setTab] = useState<TabId>("firm");
  const b = data.billing;
  const firm = data.practice?.firm || "—";
  const contact = data.practice?.contactName || "—";

  return (
    <>
      <div className="sc-os-top">
        <div>
          <span className="sc-os-eb">My Practice</span>
          <h1 className="sc-os-h1">
            How homeowners <span className="sc-wordmark">find you.</span>
          </h1>
        </div>
        <button type="button" className="sc-btn btn-sm">
          Save
        </button>
      </div>
      <div className="sc-os-ptabs">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`sc-os-ptab${tab === t.id ? " on" : ""}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "firm" && (
        <div className="sc-os-card space-y-4">
          <p className="text-sm text-[#3b4751]">
            Profile fields sync through <code className="text-xs">update-profile</code> on save. Identity stays in
            Account.
          </p>
          <DetailRow label="Firm name" value={firm} />
          <DetailRow label="Lead architect" value={contact} />
          <DetailRow label="Minimum construction budget" value="$150,000" />
          <DetailRow label="Service ZIP prefixes" value="068, 069, 064" />
          <div className="sc-os-card mt-4">
            <div className="sc-os-card-h flex items-center gap-2">
              <Target className="h-4 w-4" /> Aspirations
            </div>
            <p className="text-xs text-[#687f8f] mb-3">Goals you most want to design for — homeowners who pick them see you ranked higher.</p>
            <div className="sc-os-chips">
              {GOALS.slice(0, 4).map((g) => (
                <span key={g} className="sc-os-chip on">
                  {g}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === "avail" && (
        <div className="sc-os-card">
          <DetailRow label="Standing consultation days" value="Tue, Thu" />
          <DetailRow label="Overflow day" value="Fri" />
          <DetailRow label="Hours" value="9:00 am – 4:00 pm" />
          <p className="text-xs text-[#687f8f] mt-2">Consultations are 45-minute video calls.</p>
        </div>
      )}

      {tab === "portfolio" && (
        <div className="sc-os-note">
          Scopify places portfolio photos for you. Edit captions here; contact Scopify to change images.
          <div className="grid grid-cols-2 gap-3 mt-4">
            {["Westport kitchen + family room", "Greenwich primary suite", "Fairfield screened porch", "Darien mudroom addition"].map(
              (c) => (
                <div key={c} className="sc-os-photo-placeholder">
                  <div className="sc-os-photo-ph">Photo</div>
                  <input className="sc-os-photo-cap" defaultValue={c} readOnly aria-label="Caption" />
                </div>
              ),
            )}
          </div>
        </div>
      )}

      {tab === "contract" && (
        <div className="sc-os-card">
          <DetailRow label="Design fee" value="8% of construction (low end)" />
          <div className="flex items-center justify-between py-3">
            <span className="text-sm">Contract template</span>
            <button type="button" className="sc-btn-ghost text-xs">
              Replace
            </button>
          </div>
        </div>
      )}

      {tab === "account" && (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="sc-os-card">
            <div className="sc-os-card-h flex items-center gap-2">
              <Briefcase className="h-4 w-4" /> Plan
            </div>
            <div className="text-xl font-bold text-[#094427]">{b?.plan || "Practice"}</div>
            <p className="text-xs text-[#687f8f]">$99 per 30-day cycle · $399 per consultation after your free period</p>
          </div>
          <div className="sc-os-card">
            <div className="sc-os-card-h flex items-center gap-2">
              <CreditCard className="h-4 w-4" /> Card on file
            </div>
            {b?.cardOnFile ? (
              <p className="font-semibold">On file</p>
            ) : (
              <>
                <p className="text-sm text-[#687f8f]">Required before your first accept.</p>
                <button type="button" className="sc-btn btn-sm mt-2">
                  Add card
                </button>
              </>
            )}
          </div>
          <div className="sc-os-card md:col-span-2">
            <div className="sc-os-card-h flex items-center gap-2">
              <FileText className="h-4 w-4" /> Statements
            </div>
            <DetailRow label="Current cycle" value="In progress" />
            <DetailRow label="Spend this cycle" value={usd(99 + 399 * 2)} />
          </div>
          <Link href="/account" className="sc-btn md:col-span-2 inline-flex w-fit">
            Open account
          </Link>
        </div>
      )}
    </>
  );
}