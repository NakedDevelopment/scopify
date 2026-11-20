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