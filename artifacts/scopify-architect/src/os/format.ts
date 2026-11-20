export function usd(n: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(
    Number.isFinite(n) ? n : 0,
  );
}

/** Avatar initials — prefer the architect’s name over the firm name. */
export function personInitials(name: string, firm?: string): string {
  const source = (name || firm || "").trim();
  if (!source) return "·";
  const parts = source.split(/[\s,._\-/]+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return source.charAt(0).toUpperCase();
}

export function firmInitials(name: string, firm?: string): string {
  const source = (firm || name || "").trim();
  if (!source) return "·";
  const parts = source.split(/[\s,._\-/]+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return source.charAt(0).toUpperCase();
}