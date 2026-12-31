/** The three ways to save, as the intro draws them. */
export function Glyph({ kind, size = 20 }: { kind: "write" | "photo" | "voice"; size?: number }): JSX.Element {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} aria-hidden="true" focusable="false">
      {kind === "write" ? <path d="M4 6h16M4 12h16M4 18h10" /> : null}
      {kind === "photo" ? <><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="9" cy="10" r="1.6" /><path d="M21 16l-5-5-8 8" /></> : null}
      {kind === "voice" ? <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></> : null}
    </svg>
  );
}

/** Which step this is, as dots: states render, numerals never. */
export function Dots({ count, on }: { count: number; on: number }): JSX.Element {
  return <span className="onb-dots" aria-hidden="true">{Array.from({ length: count }, (_, at) => <span key={at} className={`onb-dot${at === on ? " onb-dot--on" : ""}`} />)}</span>;
}
