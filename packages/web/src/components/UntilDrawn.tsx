import { useLayoutEffect, useRef, useState } from "react";

import { CREATURE_PRESENT } from "../character/sizes";
import { Companion } from "./Companion";

/** If home's own never says it is there, this one goes. */
const AT_MOST_MS = 3_000;

/**
 * WAKA DOES NOT GO AWAY WHILE HOME COMES IN (filmed 2026-12-30, 390x664: the waiting screen's
 * WAKA went, its thought stood in a bubble over nobody, and WAKA came back most of a second later).
 * The waiting screen ends when home knows what to say; its creature is drawn some frames
 * after. This is the same creature in the same place (`LoadingHome`), from the one to the other,
 * and it goes in the very moment the other is drawn (`waka-drawn`, `canvas/creature-layer`).
 * Nothing to press, nothing to read.
 *
 * NEVER TWO OF IT (filmed 2026-12-31): a page put over home for a moment may leave home's own on the screen, and what is
 * there already does not say so again. After about one save in three, a second WAKA stood behind it for three seconds.
 */
export function UntilDrawn(): JSX.Element | null {
  const node = useRef<HTMLDivElement>(null), [drawn, setDrawn] = useState(false);
  useLayoutEffect(() => {
    const home = node.current?.parentElement;
    if (drawn || !home) return;
    const go = () => setDrawn(true);
    if (home.querySelector<HTMLElement>(".jar-creature")?.style.visibility === "visible") { go(); return; }
    home.addEventListener("waka-drawn", go);
    const late = window.setTimeout(go, AT_MOST_MS);
    return () => { home.removeEventListener("waka-drawn", go); window.clearTimeout(late); };
  }, [drawn]);
  return drawn ? null : <div ref={node} className="waka-until-drawn" aria-hidden="true"><Companion size={CREATURE_PRESENT} pressable={false} /></div>;
}
