import { useId } from "react";

/* ═══ THE PRINCIPLES STAR (founder, 2026-11-28, choosing "8. Star with
   sparkles" of eight, then "i like star without the dots"; the cut
   asterisk before it was "so ugly and cut off") ═══ A plump five-point star
   with round, soft tips, the same body and ivory light as the creature.
   Whole, set in from the edge where the spark sat. Home wears it as the
   door to Principles; Principles itself leaves by the one "<" (2026-12-26). */
const STAR_POINTS = "12.00,5.30 14.35,9.66 19.23,10.55 15.80,14.14 16.47,19.05 12.00,16.90 7.53,19.05 8.20,14.14 4.77,10.55 9.65,9.66";

/** The star home wears as the door to Principles. The span around it holds the
    glow, a pre-blurred light whose opacity alone animates. */
export function PrinciplesAsterisk(): JSX.Element {
  const fill = `waka-star-${useId().replace(/:/g, "")}`;
  return (
    <span className="waka-principles-mark">
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <defs>
          <radialGradient id={fill} gradientUnits="userSpaceOnUse" cx="12" cy="10.6" r="9">
            <stop offset="0" stopColor="#fffdf8" />
            <stop offset="0.6" stopColor="#f2e9d9" />
            <stop offset="1" stopColor="#c9bfad" />
          </radialGradient>
        </defs>
        <g>
          <polygon points={STAR_POINTS} fill={`url(#${fill})`} stroke={`url(#${fill})`} strokeWidth="4.4" strokeLinejoin="round" />
        </g>
      </svg>
    </span>
  );
}
