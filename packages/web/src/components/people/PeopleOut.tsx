/**
 * ═══ OUT TO LOOK, AND HOME AGAIN ═══
 *
 * WAKA's own walk (`character/walk`), going somewhere: from where home drew it, out
 * past the right edge, a breath outside, and back to its spot, where home takes it
 * over at rest. The home draws none while it is out, and its light goes down and
 * comes up with it. Played once, answering one press.
 *
 * ON A WIDE WINDOW the edge is far, so it goes three bodies and is out of sight there.
 *
 * IT ALWAYS COMES BACK: a tab that stops drawing, or a page opened over it, ends it.
 */
import { useEffect, useRef, type MutableRefObject } from "react";

import { renderScale } from "../../canvas/scale";
import { rampFromCss, rasterGrain } from "../../canvas/palette";
import type { SimApi } from "../../canvas/simulation";
import { OWNER_BEING } from "../../character/body";
import { REST_BLEED, turnedPose } from "../../character/raster";
import { placeStep, walkBeat, WALK_HEADROOM, WALK_MS } from "../../character/walk";
import { clamp01, smoothstep } from "../../lib/num";

export type HomeCreature = MutableRefObject<Pick<SimApi, "creatureAt" | "settleIn" | "settleOut" | "wake"> | null>;
/** How long it is out of sight. */
const OUT_MS = 700;
const ALL_MS = WALK_MS * 2 + OUT_MS;

export function PeopleOut({ home, onAway, onBack }: { home: HomeCreature; onAway: (away: boolean) => void; onBack: () => void }): JSX.Element {
  const canvas = useRef<HTMLCanvasElement>(null), told = useRef({ onAway, onBack });
  told.current = { onAway, onBack };
  useEffect(() => {
    const node = canvas.current, g = node?.getContext("2d"), from = home.current?.creatureAt();
    let frame = 0, away = false, over = false;
    const settle = () => { if (!away) return; away = false; told.current.onAway(false); home.current?.settleIn(); home.current?.wake(); };
    const end = () => { if (over) return; over = true; settle(); told.current.onBack(); };
    if (!node || !g || !from) { end(); return undefined; }
    const size = from.size, box = size + Math.ceil(size * (REST_BLEED + WALK_HEADROOM)) * 2, dpr = renderScale(box, box);
    node.width = node.height = Math.ceil(box * dpr); node.style.width = node.style.height = `${box}px`;
    const ramp = rampFromCss(document.documentElement), tile = rasterGrain(ramp.dorm), grain = tile ? g.createPattern(tile, "repeat") : null;
    const far = Math.min(window.innerWidth - from.x + size, size * 4), fades = far < window.innerWidth - from.x + size;
    const start = performance.now(), backstop = window.setTimeout(end, ALL_MS + 1200);
    const step = (now: number) => {
      const t = now - start, back = t > WALK_MS + OUT_MS, w = back ? t - WALK_MS - OUT_MS : t;
      const beat = walkBeat(Math.min(w, WALK_MS), back ? -1 : 1, size), along = back ? 1 - beat.travel : beat.travel;
      node.style.transform = `translate(${from.x - box / 2 + far * along}px, ${from.y - box / 2}px)`;
      node.style.opacity = fades ? String(1 - smoothstep(clamp01((along - 0.6) / 0.4))) : "1";
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, node.width, node.height); g.scale(dpr, dpr);
      placeStep(g, size, box, beat, beat.land);
      turnedPose(g, size, ramp, OWNER_BEING, 1, dpr, beat.yaw, beat.stride, 0, grain);
      /* Drawn first, then the home lets go of its own: never a frame with none. */
      if (!away && t < ALL_MS) { away = true; told.current.onAway(true); home.current?.settleOut(); }
      if (t < ALL_MS) frame = requestAnimationFrame(step); else end();
    };
    frame = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(frame); window.clearTimeout(backstop); settle(); };
  }, [home]);
  return <canvas ref={canvas} className="waka-people-gone" aria-hidden="true" />;
}
