/** Prototype v2 `logo()` — house mark plus the Scopify word. */
export function OsLogo({ height = 28, light = false }: { height?: number; light?: boolean }) {
  const fill = light ? "#fff" : "#233a2d";
  return (
    <svg viewBox="0 0 230 48" height={height} fill="none" aria-label="Scopify">
      <rect width="48" height="48" rx="11" fill="#4b5842" />
      <path
        d="M12.75 37.5 V21.75 L24 11.25 L35.25 21.75 V24.75 H27.75 A2.25 2.25 0 0 0 27.75 29.25 H35.25 V37.5 H19.5 V33 H29.25 V29.25"
        stroke="#d6a668"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <text x="62" y="34" fontFamily="Inter, sans-serif" fontWeight="700" fontSize="30" fill={fill} letterSpacing="-0.8">
        Scopify
        <tspan fontSize="13" dy="-14" fontWeight="600">
          ®
        </tspan>
      </text>
    </svg>
  );
}

export function Wordmark({ size = 22, light }: { size?: number; light?: boolean }) {
  return (
    <span
      className={`font-bold leading-none whitespace-nowrap${light ? " text-white" : ""}`}
      style={{ fontSize: size }}
    >
      <span className={light ? "text-white" : "sc-wordmark"}>
        Scopify<span style={{ fontSize: size * 0.44, verticalAlign: "super" }}>®</span>
      </span>
      {!light ? (
        <span className="sc-os" style={{ marginLeft: size * 0.3 }}>
          OS
        </span>
      ) : null}
    </span>
  );
}