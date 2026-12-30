import { useLayoutEffect, useRef, useState } from "react";

import { CREATURE_PRESENT } from "../character/sizes";
import { Companion } from "./Companion";

/** If home's own never says it is there, this one goes. */
const AT_MOST_MS = 3_000;

/**
 * WAKA DOES NOT GO AWAY WHILE HOME COMES IN (filmed 2026-12-30, 390x664: the waiting screen's
 * WAKA went, its thought stood in a bubble over nobody, and WAKA came back most of a second later).
 * The waiting screen ends when home knows what to say; the world draws its creature some frames
 * after. This is the same creature in the same place (`LoadingHome`), from the one to the other,
 * and it goes in the very moment the other is drawn (`waka-drawn`, `canvas/creature-layer`).
 * Nothing to press, nothing to read.
 */
export function UntilDrawn(): JSX.Element | null {
  const node = useRef<HTMLDivElement>(null), [drawn, setDrawn] = useState(false);
  useLayoutEffect(() => {
    const world = node.current?.parentElement;
    if (drawn || !world) return;
    const go = () => setDrawn(true);
    world.addEventListener("waka-drawn", go);
    const late = window.setTimeout(go, AT_MOST_MS);
    return () => { world.removeEventListener("waka-drawn", go); window.clearTimeout(late); };
  }, [drawn]);
  return drawn ? null : <div ref={node} className="waka-until-drawn" aria-hidden="true"><Companion size={CREATURE_PRESENT} pressable={false} /></div>;
}
