import type { ReactNode } from "react";
import { usd } from "./format";

export function Italic({ children }: { children: ReactNode }) {
  return <span className="it">{children}</span>;
}

export function CourtTag({ court }: { court: "architect" | "homeowner" | null | string }) {
  if (court === "homeowner") return <span className="tag mute">Homeowner’s move</span>;
  if (court === "architect") return <span className="tag gold">Your move</span>;
  return <span className="tag mute">No clock</span>;
}

export function ClockTag({ hours }: { hours: number | null | undefined }) {
  if (hours == null) return null;
  return (
    <span className={`clock${hours < 12 ? " low" : ""}`}>
      <IconClock /> {hours}h left
    </span>
  );
}

export function PriceHiLo({ lo, hi, hideMobile }: { lo: number; hi: number; hideMobile?: boolean }) {
  const hiTail = usd(hi).slice(1);
  return (
    <span className={`price${hideMobile ? " hide-m" : ""}`} style={hideMobile ? { minWidth: 150, textAlign: "right" } : undefined}>
      {usd(lo)}–{hiTail}
    </span>
  );
}

function IconClock() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}

export function IconOut() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden>
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
    </svg>
  );
}

export function OsBadge({ n }: { n: number }) {
  if (n <= 0) return null;
  return <span className="bd">{n}</span>;
}