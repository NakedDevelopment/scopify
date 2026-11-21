import { useState } from "react";
import { Link } from "wouter";
import type { QpoDeal } from "./types";
import { postUpdateQpo } from "./qpoApi";
import { OsIcon } from "./osIcons";

export function ConsultationRoomView({
  deal,
  backHref,
  done,
  email,
  onHeld,
}: {
  deal: QpoDeal;
  backHref: string;
  done?: boolean;
  email?: string;
  onHeld?: () => void;
}) {
  const [joined, setJoined] = useState(false);
  const [busy, setBusy] = useState(false);
  const first = deal.homeownerName.split(" ")[0] || deal.homeownerName;
  const when = deal.slotDateLabel && deal.slotTimeLabel ? `${deal.slotDateLabel} · ${deal.slotTimeLabel}` : "Today";

  if (done) {
    return (
      <>
        <Link className="back" href={backHref}>
          <OsIcon name="back" /> Back to {deal.homeownerName}
        </Link>
        <div className="os-top">
          <div className="h2">
            Consultation <span className="it">held.</span>
          </div>
        </div>
        <p className="lede">
          Both of you attended, so the homeowner’s $199 hold was released and your $399 consultation is on this cycle.
          You now have 48 business hours to send a draft.
        </p>
        <Link className="btn btn-d" href={backHref}>
          <OsIcon name="file" /> Prepare the draft
        </Link>
      </>
    );
  }

  return (
    <>
      <Link className="back" href={backHref}>
        <OsIcon name="back" /> Back to {deal.homeownerName}
      </Link>
      <div className="os-top">
        <div className="h2">
          Discovery with <span className="it">{first}.</span>
        </div>
      </div>
      <p className="help" style={{ margin: "-14px 0 22px" }}>
        {when} · 45 minutes · their outline is on the right
      </p>
      <div className="vroom">
        <div className="wait">You’re in the waiting room. {deal.homeownerName} will join shortly.</div>
        <div className="stage">
          <div className="vt">
            <span className="ini">{first.charAt(0)}</span>
            <span className="who">{deal.homeownerName}</span>
          </div>
          <div className="vt">
            <span className="ini" style={{ color: "#86ad95" }}>
              D
            </span>
            <span className="who">You</span>
          </div>
        </div>
        <div className="ctrls">
          <button type="button" className="cbtn" title="Mute" aria-label="Mute">
            <OsIcon name="mic" />
          </button>
          <button type="button" className="cbtn" title="Camera" aria-label="Camera">
            <OsIcon name="video" />
          </button>
          <button type="button" className="cbtn" title="Share outline" aria-label="Share outline">
            <OsIcon name="file" />
          </button>
          {joined ? (
            <button
              type="button"
              className="cbtn end"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                const res = await postUpdateQpo(deal.id, "complete-discovery", email);
                setBusy(false);
                if (res.ok) onHeld?.();
              }}
            >
              Leave call
            </button>
          ) : (
            <button type="button" className="cbtn join" onClick={() => setJoined(true)}>
              Join call
            </button>
          )}
        </div>
      </div>
    </>
  );
}