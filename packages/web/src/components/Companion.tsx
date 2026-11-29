/**
 * ═══ THE COMPANION, OFF THE WORLD'S CANVAS ══════════════════════════════
 *
 * Founder, of the home screen: "this is my only favorite screen of the
 * experience." And then: "do the rest pose so the creature can be on every
 * screen."
 *
 * WHAT MAKES THAT SCREEN THE FAVOURITE. It holds ONE object; the light on it
 * comes from INSIDE that object rather than from a gradient behind an empty
 * room; the one sentence is the brightest thing there; nothing is doing
 * bookkeeping. The first of those is the whole finding — this product is a
 * companion, and four of its five surfaces had sent it away. "Nothing here
 * feels 몽글몽글", said of an empty conversation, is the same observation
 * from the other side: a conversation with WAKA that has no WAKA in it.
 *
 * A PAGE DOES NOT RUN THE WORLD. The frame loop draws the creature sixty
 * times a second out of live simulation state — yaw, pitch, blink, gaze, a
 * bob, four drifting aura layers, a machine-cell grid. None of that is
 * wanted on a page somebody came to read, and a page cannot have it anyway.
 * `restPose` in `character/raster.ts` is that same drawing with every
 * behaviour set to zero, built from the anatomy both it and the loop import;
 * `rest-pose.test.ts` fails if either grows its own copy of a number.
 *
 * THE AURA IS CSS, AND THAT IS NOT THE CHEAP VERSION. On the world the
 * aura is composited into the frame because it interacts with what is alive
 * in the field. On a page there is no field, so it is a fact rather than a
 * reading — and a radial gradient states a fact without a canvas big enough
 * to hold its own falloff, which is what the first attempt at this got wrong
 * (the glow was clipped by the scroller it sat in).
 *
 * IT DOES NOT MOVE ON ITS OWN. There is no idle loop here and inventing one
 * would be motion nobody asked for. The founder's law stands: nothing moves
 * unless the user moved it. A press is the user moving it, so a press plays
 * one of the world's own moves (`character/flourish.ts`), never the one it
 * played last, and then it is still again. Founder, 2026-11-28: "when
 * tapping on the character in principle, it should also like move and react
 * even if the speech bubble is same every time."
 */
import { useCallback, useEffect, useId, useRef, useState } from "react";

import { OWNER_BEING, type Being } from "../character/body";
import { FLARE_REACH, FLARE_SECONDS, FLARE_SPREAD, GLASS_EASE_MS, REST_BLEED, coolRamp, restPose } from "../character/raster";
import { formatMessage, normalizeSupportedLocale, readStoredLocale } from "../lib/locales";
import { onViewportSettle, renderScale } from "../canvas/scale";
import { MACHINE_CELLS, pixelate, rampFromCss, rasterGrain } from "../canvas/palette";
import { prefersStillness } from "../lib/motion";
import { FlourishPlayer, type FlourishPose } from "../character/flourish";

/**
 * ═══ A PRESS ALSO MOVES IT, AS A TAP DOES AT HOME ═══════════════════════
 *
 * The pose is the world's (`flourishPose`, played through the same
 * `FlourishPlayer`), written as a CSS transform on the body's own canvas, so
 * it never moves layout and the aura box it sits in (four bodies wide) has
 * room for the highest leap. Scale and squash pivot at the feet, as the
 * world's body stands on its ground; the turn pivots at the body's middle,
 * where the world's `ctx.rotate` turns it.
 *
 * Presses chain: one mid-move layers the next over it (see the player), so
 * tapping fast never snaps the body back, and it ends exactly at rest.
 */
/** The transform for `pose` on a body `size` tall whose transform-origin is its feet. */
function poseTransform(pose: FlourishPose, size: number): string {
  const half = size / 2;
  return `translate(${pose.dx}px, ${pose.lift}px) translateY(${-half}px) rotate(${pose.rot}rad) translateY(${half}px) scale(${pose.sx * (1 + pose.sq)}, ${pose.sy * (1 - pose.sq)})`;
}

/**
 * Where a companion's body is at rest, whatever move it is in the middle of:
 * the crossing hand-off lands on this, so it must not land on a leap.
 */
export function restingRect(node: Element): DOMRect {
  const body = node instanceof HTMLElement ? node : null;
  if (!body) return node.getBoundingClientRect();
  const was = body.style.transform;
  body.style.transform = "";
  const box = body.getBoundingClientRect();
  body.style.transform = was;
  return box;
}


/**
 * 0..1, eased toward `on` over `GLASS_EASE_MS` (easeOutCubic) — the glasses
 * and the thinking face going on and off. Not motion of its own: it answers
 * the page changing what the creature is doing. Under reduced motion, or
 * with no frames to draw on, it is simply there.
 */
function useEased(on: boolean): number {
  const [value, setValue] = useState(on ? 1 : 0);
  const now = useRef(value);
  useEffect(() => {
    const target = on ? 1 : 0;
    const from = now.current;
    if (from === target) return undefined;
    const set = (v: number) => { now.current = v; setValue(v); };
    if (prefersStillness() || typeof requestAnimationFrame !== "function") { set(target); return undefined; }
    const began = performance.now();
    const span = GLASS_EASE_MS * Math.abs(target - from);
    let frame = 0;
    const step = (at: number) => {
      const t = Math.min(1, (at - began) / span);
      set(from + (target - from) * (1 - Math.pow(1 - t, 3)));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [on]);
  return value;
}

/**
 * ═══ AND A PRESS LIGHTS IT, AS IT DOES AT HOME ══════════════════════════
 *
 * Founder: the creature "should be clickable to light up" — like home, where a
 * press raises the loop's flare to 1 and it decays over `FLARE_SECONDS`,
 * strengthening the aura by `FLARE_REACH` and widening it by `FLARE_SPREAD`.
 * The same three numbers drive this one, imported from the anatomy, so a
 * page's creature and the world's light the same way.
 *
 * This is not the world moving on its own: it answers a press, and only the
 * light changes — no outline, no fill, no scale (light is the only meaning
 * channel). Under reduced motion the light comes on and goes off at the end of
 * the same span without easing.
 *
 * `pressable={false}` where the creature sits inside something that is
 * already a press target (a switcher row, a portrait in a list), so it never
 * steals the press the row is for.
 */
export function Companion({ size = 72, being = OWNER_BEING, cool = false, pixel = false, label = "WAKA", eyes = "open", pressable = true, flareKey = 0, glasses = false, thinking = false }: {
  size?: number;
  /** Change it to light the creature as a press would — for a page that
      answers something the person did elsewhere (an answer landing in it).
      0 never lights. */
  flareKey?: number;
  /** False inside another interactive element: the row keeps its press. */
  pressable?: boolean;
  /** "shut" while it reads (onboarding's intro and reading screens). The same
      body with its eyes at the loop's blink floor — see `EYE_SHUT`. */
  eyes?: "open" | "shut";
  /** The reading glasses the world's creature puts on while it reviews your
      saves with you (`think` in the loop) — the same pair, from the same
      `drawGlasses`. They ease on and off over `GLASS_EASE_MS`. */
  glasses?: boolean;
  /** The face it wears with them at home: eyes up and to one side, a little
      narrowed. Eases with the same timing. */
  thinking?: boolean;
  /** Whose body. Your own by default; an agent's is `agentBeing(agentId)`. */
  being?: Being;
  /** An agent is the same creature in colder light (`coolRamp`). */
  cool?: boolean;
  /** And at a coarser resolution: the same `MACHINE_CELLS` step the world
      bakes an agent's body at, so the face beside a line is the face on the
      agent's wall. Founder, 2026-10-15: "bring the pixelated agent". */
  pixel?: boolean;
  label?: string;
}): JSX.Element {
  const canvas = useRef<HTMLCanvasElement>(null);
  /* A pinch magnifies this bitmap without changing anything the effect below
     depends on, so a settled zoom is itself a reason to redraw at the scale
     `renderScale` now answers (see `canvas/scale.ts`). */
  const [zoomed, setZoomed] = useState(0);
  useEffect(() => onViewportSettle(() => setZoomed((n) => n + 1), { height: false }), []);
  /* The language this browser chose, which is the language the page around
     it speaks (`writeStoredLocale` on every language choice). Read here
     rather than from the session so a creature drawn before sign-in — the
     door, the loading screen — still names its press in the reader's words. */
  const locale = normalizeSupportedLocale(readStoredLocale());
  /** The flare, 1 at the press and 0 at rest. */
  const [flare, setFlare] = useState(0);
  /* ONE FRAME LOOP FOR THE LIGHT AND THE MOVE, so a press schedules one frame
     a tick however many things it set going. */
  const timer = useRef<{ frame: number; hold: number }>({ frame: 0, hold: 0 });
  const live = useRef<{ flareAt: number | null; moves: FlourishPlayer }>({ flareAt: null, moves: new FlourishPlayer() });
  useEffect(() => () => { cancelAnimationFrame(timer.current.frame); window.clearTimeout(timer.current.hold); }, []);
  const sized = useRef(size);
  sized.current = size;
  /** Back to rest at once: no move, no transform. */
  const settle = useCallback(() => {
    live.current.moves.stop();
    if (canvas.current) canvas.current.style.transform = "";
  }, []);
  const tick = useCallback((now: number) => {
    const state = live.current;
    let going = false;
    if (state.flareAt !== null) {
      const left = Math.max(0, 1 - (now - state.flareAt) / (FLARE_SECONDS * 1000));
      setFlare(left);
      if (left > 0) going = true; else state.flareAt = null;
    }
    const pose = state.moves.pose(now, sized.current);
    const node = canvas.current;
    if (node) node.style.transform = pose ? poseTransform(pose, sized.current) : "";
    if (pose) going = true;
    if (going) timer.current.frame = requestAnimationFrame(tick);
  }, []);
  const run = useCallback(() => {
    cancelAnimationFrame(timer.current.frame);
    timer.current.frame = requestAnimationFrame(tick);
  }, [tick]);
  const shine = useCallback(() => {
    cancelAnimationFrame(timer.current.frame); window.clearTimeout(timer.current.hold);
    setFlare(1);
    const span = FLARE_SECONDS * 1000;
    const still = prefersStillness();
    if (still || typeof requestAnimationFrame !== "function") {
      live.current.flareAt = null;
      settle();
      timer.current.hold = window.setTimeout(() => setFlare(0), span);
      return;
    }
    live.current.flareAt = performance.now();
    run();
  }, [run, settle]);
  /* A creature that stops taking presses stops any move a press began. */
  useEffect(() => { if (!pressable) settle(); }, [pressable, settle]);
  /** A press: the light, and (motion allowed) a move other than the last. */
  const press = useCallback(() => {
    shine();
    if (prefersStillness() || typeof requestAnimationFrame !== "function") return;
    live.current.moves.play(performance.now());
    run();
  }, [shine, run]);
  useEffect(() => { if (flareKey) shine(); }, [flareKey, shine]);
  const wear = useEased(glasses);
  const ponder = useEased(thinking);

  useEffect(() => {
    const node = canvas.current;
    if (!node) return;
    /* THROUGH `renderScale`, BECAUSE `devicePixelRatio` HAS ONE HOME.
       `render-scale.test.ts` holds that line and caught this on the way in:
       a second reader of the ratio is a second thing that can disagree with
       the world about how sharp the creature should be. */
    /* ROOM FOR THE PARTS THAT STICK OUT. Founder: "the character is cut off
       on the left and right." A nub reaches `REST_BLEED` of the size past
       the box the body is drawn in — see the constant, which derives it from
       the anatomy rather than restating it — so the canvas is that much
       larger on every side and the drawing is moved into the middle of it.
       Rounded up to a whole pixel so the translate never lands on a half. */
    const pad = Math.ceil(size * REST_BLEED);
    const box = size + pad * 2;
    const dpr = renderScale(box, box);
    node.width = Math.ceil(box * dpr);
    node.height = Math.ceil(box * dpr);
    const g = node.getContext("2d");
    if (!g) return;
    g.clearRect(0, 0, node.width, node.height);
    g.scale(dpr, dpr);
    g.translate(pad, pad);
    /* FULLY LIT, ALWAYS. The world dims the creature to report how little is
       alive in your field — a reading of your material. A page is not a
       reading of anything, so a dim companion there would be saying
       something untrue about you. */
    const ramp = coolRamp(rampFromCss(document.documentElement), cool);
    /* THE WORLD'S FILM ON THE BODY. Founder, 2026-10-15, of the waiting
       page's creature beside the home screen's: "use exact same code". The
       world bakes its creature with this grain; without it a page's creature
       is the same shape in a smoother, whiter material. */
    const tile = rasterGrain(ramp.dorm);
    const grain = tile ? g.createPattern(tile, "repeat") : null;
    if (!pixel) {
      restPose(g, size, ramp, being, 1, dpr, grain, eyes, wear, ponder);
      return;
    }
    /* Drawn whole, then stepped: the world quantises the BODY sprite, so the
       cells here are counted across the body, not across the padded box. */
    const sharp = document.createElement("canvas");
    sharp.width = node.width;
    sharp.height = node.height;
    const sg = sharp.getContext("2d");
    if (!sg) return;
    sg.scale(dpr, dpr);
    sg.translate(pad, pad);
    restPose(sg, size, ramp, being, 1, dpr, grain, eyes, wear, ponder);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(pixelate(sharp, MACHINE_CELLS * (box / size)), 0, 0);
  }, [size, being, cool, pixel, eyes, wear, ponder, zoomed]);

  /* The element is the padded box too, so the drawing is not squashed back
     into `size` by CSS — which would reintroduce the crop as a scale. */
  const pad = Math.ceil(size * REST_BLEED);
  const box = size + pad * 2;
  const lightStyle = {
    ["--waka-companion-size" as string]: `${box}px`,
    ["--waka-companion-reach" as string]: String(1 + flare * FLARE_REACH),
    ["--waka-companion-spread" as string]: String(1 + flare * FLARE_SPREAD),
  };
  const body = (
    <canvas
      ref={canvas}
      className="waka-companion-body"
      /* The feet: the bottom of the body, `pad` above the canvas's edge. */
      style={{ width: box, height: box, ...(pressable ? { transformOrigin: `50% ${pad + size}px` } : {}) }}
      /* The world's canvas is unlabelled by a standing founder decision
         because it is a whole scene. This is one fixed illustration of one
         thing, so it can say what it is in a word, and does — unless it is
         the face of a button, which then says it instead. */
      {...(pressable ? { "aria-hidden": true } : { role: "img", "aria-label": label })}
    />
  );
  /* THE BUTTON IS NAMED FOR THE CREATURE, AND THE PRESS IS ITS HINT (code
     review, 2026-11-08). Named "Light up X", every portrait read as a verb
     and the chat's companions lost the agent's name they used to carry. The
     name is the creature's own; what a press does is said as a description. */
  const hint = useId();
  return (
    <span className="waka-companion" style={lightStyle} data-lit={flare > 0 ? "" : undefined}>
      {pressable ? (
        <button type="button" className="waka-companion-press" onClick={press}
          aria-label={label || "WAKA"} aria-describedby={hint}>
          {body}
          <span id={hint} className="sr-only">{formatMessage(locale, "companionLightUp", { name: label || "WAKA" })}</span>
        </button>
      ) : body}
    </span>
  );
}
