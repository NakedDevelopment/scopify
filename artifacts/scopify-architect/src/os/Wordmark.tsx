export function Wordmark({ size = 22 }: { size?: number }) {
  return (
    <span className="font-bold leading-none whitespace-nowrap" style={{ fontSize: size }}>
      <span className="sc-wordmark">
        Scopify<span style={{ fontSize: size * 0.44, verticalAlign: "super" }}>®</span>
      </span>
      <span className="sc-os" style={{ marginLeft: size * 0.3 }}>
        OS
      </span>
    </span>
  );
}