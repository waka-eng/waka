/**
 * THE SKY THAT GOES BY WHILE WAKA WALKS TO THEIR PRINCIPLES, AND BACK.
 *
 * Founder, 2026-10-15: "i like the background that appears when the character
 * is walking from now to principle. Also have the same background when moving
 * from principle to now." The points stream past, streaked by their speed,
 * and go out as WAKA stops: the walk is over, and nothing stays of it.
 *
 * ONLY THE WALK (founder, 2026-12-30, of a page: "못생겼고 헷갈림"). The points
 * stood round the page as arcs once the walk was over, and swept into them once
 * a day. At rest they were scratches in a ring round WAKA, brighter than its
 * light, that said nothing. REPLACES "time travel effect to show these are
 * timeless principles" (2026-10-15) at rest; the walk still shows it.
 *
 * With less motion asked for there is no walk, so there is nothing here.
 */
import { useEffect, useRef } from "react";

import { onViewportSettle, renderScale } from "../canvas/scale";
import { prefersStillness } from "../lib/motion";
import { CROSS_GLIDE_MS, CROSS_TURN_MS, CROSS_WALK_MS } from "./CrossingCompanion";

const STARS = 170;
const DIMMEST = 0.26;

/* Brightest near the middle, and falling away toward the page's edges (founder,
   2026-10-15, "make it a lot prettier"). `ring` is a star's distance from the
   middle as a share of the sky's reach. */
function falloff(ring: number): number {
  return Math.max(0, 1 - Math.pow(Math.max(0, ring - 0.18) / 0.82, 1.6));
}

function unit(i: number, salt: number): number {
  const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/** `dir`: the way WAKA walks, so the sky goes by the other way. */
export function TimelessSky({ dir, going }: { dir: 1 | -1; going: "in" | "out" }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const node = canvas.current;
    const g = node?.getContext("2d");
    if (!node || !g || prefersStillness()) return undefined;
    const css = getComputedStyle(document.documentElement);
    const light = css.getPropertyValue("--jar-live").trim() || "#fff2dc";
    /* MEASURED WHENEVER IT CHANGES, NOT ONCE (design audit, 2026-12-06, Law
       6): sized at mount only, a turned phone stretched the points. The next
       frame draws them where they now belong. */
    let width = 0, height = 0, reach = 0;
    let middle = { x: 0, y: 0 };
    let stars: { r: number; a: number; bright: number; w: number }[] = [];
    const fit = () => {
      width = node.clientWidth || window.innerWidth;
      height = node.clientHeight || window.innerHeight;
      const dpr = renderScale(width, height);
      node.width = Math.ceil(width * dpr);
      node.height = Math.ceil(height * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      middle = { x: width / 2, y: height * 0.12 };
      reach = Math.hypot(Math.max(middle.x, width - middle.x), height - middle.y);
      stars = Array.from({ length: STARS }, (_, i) => ({
        r: Math.sqrt(unit(i, 1)) * reach,
        a: unit(i, 2) * Math.PI * 2,
        bright: 0.25 + unit(i, 3) * 0.75,
        w: unit(i, 4) < 0.08 ? 1.1 : 0.6,
      }));
    };
    fit();
    const watch = typeof ResizeObserver === "function" ? new ResizeObserver(() => {
      if (width === (node.clientWidth || window.innerWidth) && height === (node.clientHeight || window.innerHeight)) return;
      fit();
    }) : null;
    watch?.observe(node);
    /* AND WHEN THE SCREEN'S RATIO CHANGES UNDER IT (founder's iPhone,
       2026-12-10, see `onViewportSettle`): the box keeps its size, so the
       observer above never hears of it. */
    const offRatio = onViewportSettle(fit, { height: false });

    /* `shift` slides the sky sideways, `streak` is how fast it is going, drawn as a tail behind each point. */
    const draw = (shift: number, streak: number, alpha: number) => {
      g.clearRect(0, 0, width, height);
      g.strokeStyle = light;
      g.lineCap = "round";
      for (const star of stars) {
        if (star.r < 6) continue;
        const x = middle.x + Math.cos(star.a) * star.r + shift;
        const y = middle.y + Math.sin(star.a) * star.r;
        g.globalAlpha = star.bright * alpha * Math.max(falloff(star.r / reach), 0.35);
        g.lineWidth = star.w;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + streak, y);
        g.stroke();
      }
      g.globalAlpha = 1;
    };

    /* THE SAME SKY BOTH WAYS: it arrives from the side WAKA walks toward and
       slows as it goes, only mirrored, and goes out in its last quarter. The
       streak is the speed, so it is longest where the motion is fastest. */
    const away = -dir, across = width * 0.55;
    const from = going === "in" ? CROSS_TURN_MS * 0.5 : CROSS_GLIDE_MS + CROSS_TURN_MS * 0.5;
    const lasts = CROSS_WALK_MS + CROSS_TURN_MS;
    const begin = performance.now();
    let frame = 0;
    const fly = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - begin - from) / lasts));
      if (t >= 1) { g.clearRect(0, 0, width, height); return; }
      const gone = 1 - Math.pow(1 - t, 3), speed = 3 * Math.pow(1 - t, 2);
      const alpha = Math.min(1, t * 4) * (DIMMEST + (1 - DIMMEST) * 0.6 * Math.sin(Math.PI * t)) * Math.min(1, (1 - t) / 0.25);
      draw(-away * across * (1 - gone), -away * speed * 26, alpha);
      frame = requestAnimationFrame(fly);
    };
    frame = requestAnimationFrame(fly);
    return () => { cancelAnimationFrame(frame); watch?.disconnect(); offRatio(); };
  }, [dir, going]);

  return <canvas ref={canvas} className="waka-timeless" aria-hidden="true" />;
}
