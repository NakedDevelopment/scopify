import { usd } from "./format";

export type OutlineLine = {
  name: string;
  value: number;
  finish?: string;
  intensity?: string;
  floor?: string;
  note?: string;
  builtin?: boolean;
  qty?: string;
  spec?: string;
};

export type OutlinePayload = {
  renovations?: OutlineLine[];
  additions?: OutlineLine[];
  wholeHouse?: OutlineLine[];
  upgrades?: OutlineLine[];
};

function lineDetail(row: OutlineLine, zip: string): string {
  const parts: string[] = [];
  if (row.finish) parts.push(`${row.finish} finishes`);
  if (row.intensity) parts.push(row.intensity);
  if (row.qty) parts.push(row.qty);
  if (row.floor) parts.push(row.floor);
  if (row.builtin) parts.push("Built-in");
  if (row.note) parts.push(`“${row.note}”`);
  if (!parts.length && row.spec) return row.spec;
  if (!parts.length) return `Good finishes · priced to ZIP ${zip}`;
  return parts.join(" · ");
}

function Group({ cls, title, items, zip }: { cls: string; title: string; items: OutlineLine[]; zip: string }) {
  if (!items.length) return null;
  return (
    <div className={`grp ${cls}`}>
      <div className="gh">
        <span>{title}</span>
        <span>{items.length}</span>
      </div>
      {items.map((row) => (
        <div key={`${title}-${row.name}`} className="line">
          <div>
            {row.name}
            <small>{lineDetail(row, zip)}</small>
          </div>
          <span className="price">{usd(row.value)}</span>
        </div>
      ))}
    </div>
  );
}

export function OutlineCard({
  homeownerName,
  zip,
  lowEnd,
  payload,
  poweredByScopify,
}: {
  homeownerName: string;
  zip: string;
  lowEnd: number;
  payload: OutlinePayload;
  poweredByScopify?: boolean;
}) {
  const ren = payload.renovations || [];
  const add = payload.additions || [];
  const wh = payload.wholeHouse || [];
  const prem = (payload.upgrades || []).find((u) => /premium/i.test(u.name));

  return (
    <div className="card qpo">
      <div className="qpo-h">
        <h3>Qualified Project Outline</h3>
        <small>
          {poweredByScopify
            ? `Prepared for ${homeownerName} · ZIP ${zip} · Powered by Scopify`
            : `${homeownerName} · ZIP ${zip}`}
        </small>
      </div>
      <Group cls="r" title="Renovations" items={ren} zip={zip} />
      <Group cls="a" title="Additions" items={add} zip={zip} />
      <Group cls="w" title="Whole house" items={wh} zip={zip} />
      {prem ? (
        <div className="grp">
          <div className="line">
            <div>
              Contractor premium add-ons
              <small>Project management, protection, demolition logistics</small>
            </div>
            <span className="price">{usd(prem.value)}</span>
          </div>
        </div>
      ) : null}
      <div className="total">
        <span>TOTAL CONSTRUCTION COST — LOW END</span>
        <b>{usd(lowEnd)}</b>
      </div>
    </div>
  );
}