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
 * the world's own answer (`character/gesture.ts`): it gives way where it was
 * pressed, rolls over at five quick ones, and then it is still again. Founder, 2026-11-28: "when
 * tapping on the character in principle, it should also like move and react
 * even if the speech bubble is same every time."
 */
import { useCallback, useEffect, useLayoutEffect, useId, useRef, useState, type MutableRefObject } from "react";

import { OWNER_BEING, type Being } from "../character/body";
import { FLARE_REACH, FLARE_SECONDS, FLARE_SPREAD, GLASS_EASE_MS, REST_BLEED, coolRamp, lavenderRamp, restPose } from "../character/raster";
import { formatMessage, normalizeSupportedLocale, readStoredLocale } from "../lib/i18n";
import { onViewportSettle, renderScale } from "../canvas/scale";
import { MACHINE_CELLS, pixelate, rampFromCss, rasterGrain } from "../canvas/palette";
import { onStillnessChange, prefersStillness } from "../lib/motion";
import { BodyPlayer, GLAD, poseTransform, redraws, type BodyPose } from "../character/gesture";
import { onWakaFeels } from "../lib/waka-feels";
import { clamp01 } from "../lib/num";

/**
 * ═══ A PRESS ALSO MOVES IT, AS A TAP DOES AT HOME ═══════════════════════
 *
 * The pose is the world's (played through the same `BodyPlayer`), written by `poseTransform` on the element that holds
 * the body AND its light (`.waka-companion`), because the world draws its
 * aura where the moved body is, and so the press target travels with the
 * body that is being pressed. A transform never moves layout. The pivot is
 * the element's centre, which is the body's centre (the body is centred in
 * its box), as the world translates to the body's centre, turns and scales
 * there.
 *
 * Presses chain: the next begins from wherever the body is (see the player),
 * so tapping fast never snaps the body back, and it ends exactly at rest.
 */

/**
 * WHAT A PAGE CAN ASK OF ITS CREATURE, through the `handle` it passes in:
 * where the body is drawn (`spot`, its centre in the viewport, a live move
 * included, and its size), and to bring it to rest before something reads
 * that (`settle`): eased over `GESTURE_EASE_MS` when it is mid-move, at
 * once (synchronously) when it is already still. `done` always runs, even
 * if the creature goes away first.
 */
export interface CompanionHandle {
  spot: () => { x: number; y: number; size: number } | null;
  settle: (done: () => void) => void;
  /** Its body, for a move only its page knows of (`character/shapes.ts`). */
  body: (move: (moves: BodyPlayer, box: DOMRect | undefined, size: number) => void) => void;
}

/** How far an answer reaches past the body: a raised hand, and the light over its head. */
const ANSWER_BLEED = 0.4;

/** What it is drawn with: glasses, thinking, where it looks, what its body does. */
interface Stance { wear: number; ponder: number; look: { x: number; y: number }; bent: BodyPose | null }
const AT_REST: Stance = { wear: 0, ponder: 0, look: { x: 0, y: 0 }, bent: null };
let skipped = false;
/** A FRAME THAT CANNOT BE DRAWN IS SKIPPED, and WAKA stands as it stood: a throw in here came out of an effect and
    took the whole page with it (2026-12-31, 3 chats of 16). Said once, so it can still be found. */
function drawOrStay(node: HTMLCanvasElement, stood: MutableRefObject<Stance>, now: Stance, draw: (as: Stance) => void): void {
  for (const as of [now, stood.current, AT_REST]) {
    try { draw(as); stood.current = as; return; } catch (error) {
      if (!skipped) { skipped = true; console.error("[waka] a frame of WAKA was skipped", error); }
      /* half a drawing, and whatever it had clipped, go with the canvas's own reset */
      const { width } = node; node.width = width;
    }
  }
}

/** A ref whose first value is made once, on the first render, not built
    again (and thrown away) on every render after. */
function useLazyRef<T>(init: () => T): MutableRefObject<T> {
  const ref = useRef<T | null>(null);
  if (ref.current === null) ref.current = init();
  return ref as MutableRefObject<T>;
}

/** Whether reduced motion is asked for, kept current by the media query's
    own change event rather than asked again every frame. */
function useStillness(onChange: (still: boolean) => void): MutableRefObject<boolean> {
  const still = useLazyRef(prefersStillness);
  const told = useRef(onChange);
  told.current = onChange;
  useEffect(() => {
    still.current = prefersStillness();
    return onStillnessChange((on) => { still.current = on; told.current(on); });
  }, []);
  return still;
}

/**
 * 0..1, eased toward `on` over `GLASS_EASE_MS` (easeOutCubic) — the glasses
 * and the thinking face going on and off. Not motion of its own: it answers
 * the page changing what the creature is doing. Under reduced motion, or
 * with no frames to draw on, it is simply there.
 */
function useEased(goal: boolean | number): number {
  const on = Number(goal);
  const [value, setValue] = useState(on);
  const now = useRef(value);
  useEffect(() => {
    const target = on;
    const from = now.current;
    if (from === target) return undefined;
    const set = (v: number) => { now.current = v; setValue(v); };
    if (prefersStillness() || typeof requestAnimationFrame !== "function") { set(target); return undefined; }
    const began = performance.now();
    const span = GLASS_EASE_MS * Math.min(1, Math.abs(target - from));
    let frame = 0;
    const step = (at: number) => {
      /* a frame carries the time it STARTED, which can be before `began`; with only a hair left to go that was a
         look of a hundred bodies the other way, and an eye with a radius below zero (2026-12-31) */
      const t = clamp01((at - began) / span);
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
export function Companion({ size = 72, being = OWNER_BEING, cool = false, lavender = false, pixel = false, label = "WAKA", eyes = "open", pressable = true, flareKey = 0, glasses = false, thinking = false, look, handle, feels = false, hearing, fine = 1 }: {
  /** Drawn this many times finer, for a body that is going to be made that much larger. */
  fine?: number;
  /** This is the WAKA in front: it answers a yes, a no and a later (`lib/waka-feels`). */
  feels?: boolean;
  /** It leans in to listen, and dips once as this goes up: how many words it has heard. Between them it is still. */
  hearing?: number;
  /** Something it is attending to: which way to turn its head (`towards`). */
  look?: { x: number; y: number } | null;
  size?: number;
  /** Filled while this creature is on screen: where its body is drawn, and
      a way to bring it to rest (see `CompanionHandle`). */
  handle?: MutableRefObject<CompanionHandle | null>;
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
  /** Another person, visiting through an introduction: lavender light (`lavenderRamp`), or the light of their own colour (`lib/people-colour`). */
  lavender?: boolean | [number, number, number];
  /** And at a coarser resolution: the same `MACHINE_CELLS` step the world
      bakes an agent's body at, so the face beside a line is the face on the
      agent's wall. Founder, 2026-10-15: "bring the pixelated agent". */
  pixel?: boolean;
  label?: string;
}): JSX.Element {
  const canvas = useRef<HTMLCanvasElement>(null);
  /* A pinch magnifies this bitmap without changing anything the effect below
     depends on, so a settled zoom — or a screen ratio that changed under the
     page — is itself a reason to redraw at the scale `renderScale` now
     answers (see `canvas/scale.ts`). */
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
  const live = useLazyRef<{ flareAt: number | null; moves: BodyPlayer; settled: Array<() => void> }>(() => ({ flareAt: null, moves: new BodyPlayer(), settled: [] }));
  /** Whoever was waiting on a landing hears back: now, or (`later`) once
      the commit that is removing this creature has finished, so what they
      read next is the creature that replaced it, if one did. */
  const tellLanded = useCallback((later = false) => {
    const waiting = live.current.settled.splice(0);
    if (!waiting.length) return;
    const tell = () => waiting.forEach((done) => done());
    if (later) queueMicrotask(tell); else tell();
  }, [live]);
  /** The element that holds the body and its light: what a move moves. */
  const holder = useRef<HTMLSpanElement>(null);
  useEffect(() => () => {
    cancelAnimationFrame(timer.current.frame); window.clearTimeout(timer.current.hold);
    /* Gone before it landed: whoever was waiting on it still hears back,
       after this commit, never through this dying creature. */
    tellLanded(true);
  }, [tellLanded]);
  const sized = useRef(size);
  sized.current = size;
  const tick = useCallback((now: number) => {
    const state = live.current;
    let going = false;
    if (state.flareAt !== null) {
      const left = Math.max(0, 1 - (now - state.flareAt) / (FLARE_SECONDS * 1000));
      setFlare(left);
      if (left > 0) going = true; else state.flareAt = null;
    }
    /* Reduced motion switched on mid-move eases the body to rest rather
       than finishing the move or dropping it. */
    state.moves.hold(still.current, now);
    const pose = state.moves.pose(now);
    const node = holder.current;
    if (node) node.style.transform = pose ? poseTransform(pose, sized.current) : "";
    /* the drawing itself only where the drawing changes; the rest is the compositor's */
    if (redraws(pose) || bent.current) { bent.current = redraws(pose) ? pose : null; paint.current(); }
    if (!pose) tellLanded();
    else if (!state.moves.resting(now)) going = true;
    if (going) timer.current.frame = requestAnimationFrame(tick);
  }, []);
  const run = useCallback(() => {
    cancelAnimationFrame(timer.current.frame);
    timer.current.frame = requestAnimationFrame(tick);
  }, [tick]);
  const still = useStillness((on) => { if (on && live.current.moves.active(performance.now())) run(); });
  /** Eases any move to rest; `done` once the body is still. */
  const settle = useCallback((done?: () => void) => {
    const state = live.current;
    const now = performance.now();
    if (!state.moves.active(now) || typeof requestAnimationFrame !== "function") {
      /* idle: the player (and the move it played last) is kept */
      if (holder.current) holder.current.style.transform = "";
      done?.();
      return;
    }
    state.moves.settle(now);
    if (done) state.settled.push(done);
    run();
  }, [run]);
  useEffect(() => {
    if (!handle) return undefined;
    const mine: CompanionHandle = {
      spot: () => {
        const box = canvas.current?.getBoundingClientRect();
        if (!box?.width) return null;
        /* The canvas is the padded box, the same bleed on every side, so its
           centre is the body's centre: where it is DRAWN, a press's move
           included (a transform moves the box's centre exactly where it
           moves the body's). */
        return { x: box.left + box.width / 2, y: box.top + box.height / 2, size: sized.current };
      },
      settle: (done) => settle(done),
      body: (move) => {
        const { moves } = live.current;
        moves.hold(still.current, performance.now());
        move(moves, canvas.current?.getBoundingClientRect(), sized.current);
        run();
      },
    };
    handle.current = mine;
    return () => { if (handle.current === mine) handle.current = null; };
  }, [handle, settle, live, run, still]);
  const shine = useCallback(() => {
    cancelAnimationFrame(timer.current.frame); window.clearTimeout(timer.current.hold);
    setFlare(1);
    const span = FLARE_SECONDS * 1000;
    if (still.current || typeof requestAnimationFrame !== "function") {
      live.current.flareAt = null;
      timer.current.hold = window.setTimeout(() => setFlare(0), span);
      /* a move already in flight still eases home under its own frames, and
         whoever waits on its landing is told when it lands, or now if it has */
      if (typeof requestAnimationFrame === "function" && live.current.moves.active(performance.now())) run();
      else tellLanded();
      return;
    }
    live.current.flareAt = performance.now();
    run();
  }, [run, still]);
  /* A creature that stops taking presses eases out of any move a press began. */
  useEffect(() => { if (!pressable) settle(); }, [pressable, settle]);
  /** A press: the light, and the body gives way where it was pressed. */
  const press = useCallback((event: { detail: number; clientX: number; clientY: number }) => {
    shine();
    if (typeof requestAnimationFrame !== "function") return;
    /* Landing for someone (the walk home is waiting on it): a press only
       lights it, so the walk is never held up by a new move. */
    if (live.current.settled.length) return;
    live.current.moves.hold(still.current, performance.now());
    const box = canvas.current?.getBoundingClientRect(), from = (at: number, middle: number) => Math.max(-0.5, Math.min(0.5, (at - middle) / sized.current));
    /* from the keyboard: on the top of its head */
    if (event.detail && box) live.current.moves.poke(performance.now(), from(event.clientX, box.left + box.width / 2), from(event.clientY, box.top + box.height / 2));
    else live.current.moves.poke(performance.now(), 0, -0.3);
    run();
  }, [shine, run, still]);
  useEffect(() => { if (flareKey) shine(); }, [flareKey, shine]);
  useEffect(() => {
    if (!feels) return undefined;
    const answers = onWakaFeels((feeling) => {
      if (live.current.settled.length || typeof requestAnimationFrame !== "function") return;
      live.current.moves.hold(still.current, performance.now());
      live.current.moves.play(feeling, performance.now());
      if (GLAD.has(feeling)) shine(); else run();
    });
    /* the next press ends it, whatever it is */
    const end = () => { const { moves } = live.current; if (moves.kind) { moves.settle(performance.now()); run(); } };
    window.addEventListener("pointerdown", end, true); window.addEventListener("keydown", end, true);
    return () => { answers(); window.removeEventListener("pointerdown", end, true); window.removeEventListener("keydown", end, true); };
  }, [feels, live, run, shine]);
  const listens = hearing !== undefined;
  useEffect(() => {
    if (!listens) return undefined;
    const { moves } = live.current;
    moves.hold(still.current, performance.now());
    moves.play("lean", performance.now()); run();
    return () => { moves.settle(performance.now()); run(); };
  }, [listens, live, run]);
  const heard = useRef(hearing ?? 0);
  useEffect(() => { const more = hearing !== undefined && hearing > heard.current; if (hearing !== undefined) heard.current = hearing; if (more) { live.current.moves.hear(performance.now()); run(); } }, [hearing, live, run]);
  const wear = useEased(glasses);
  const ponder = useEased(thinking);
  const lookX = useEased(look?.x ?? 0), lookY = useEased(look?.y ?? 0);

  const bent = useRef<BodyPose | null>(null), paint = useRef(() => {}), stood = useRef(AT_REST);
  /* BEFORE ITS BOX IS PAINTED, never after: one waiting screen hands over to
     the next as home comes, and a creature drawn a moment late went out and
     came back at every hand-over on a slow phone (2026-12-29). */
  useLayoutEffect(() => {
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
    const pad = Math.ceil(size * (feels ? ANSWER_BLEED : REST_BLEED));
    const box = size + pad * 2;
    const dpr = renderScale(box, box) * fine;
    node.width = Math.ceil(box * dpr);
    node.height = Math.ceil(box * dpr);
    const g = node.getContext("2d");
    if (!g) return;
    /* FULLY LIT, ALWAYS. The world dims the creature to report how little is
       alive in your field — a reading of your material. A page is not a
       reading of anything, so a dim companion there would be saying
       something untrue about you. */
    const ramp = lavenderRamp(coolRamp(rampFromCss(document.documentElement), cool), lavender);
    /* THE WORLD'S FILM ON THE BODY. Founder, 2026-10-15, of the waiting
       page's creature beside the home screen's: "use exact same code". The
       world bakes its creature with this grain; without it a page's creature
       is the same shape in a smoother, whiter material. */
    const tile = rasterGrain(ramp.dorm);
    const grain = tile ? g.createPattern(tile, "repeat") : null;
    const show = (draw: (as: Stance) => void) => drawOrStay(node, stood, { wear, ponder, look: { x: lookX, y: lookY }, bent: bent.current }, draw);
    if (!pixel) {
      paint.current = () => show((as) => {
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.clearRect(0, 0, node.width, node.height);
        g.scale(dpr, dpr);
        g.translate(pad, pad);
        restPose(g, size, ramp, being, 1, dpr, grain, eyes, as.wear, as.ponder, as.look, as.bent);
      });
      paint.current();
      return;
    }
    /* another agent's coarser body is moved, and not bent */
    paint.current = () => {};
    show((as) => {
      /* Drawn whole, then stepped: the world quantises the BODY sprite, so the
         cells here are counted across the body, not across the padded box. */
      const sharp = document.createElement("canvas");
      sharp.width = node.width;
      sharp.height = node.height;
      const sg = sharp.getContext("2d");
      if (!sg) return;
      sg.scale(dpr, dpr);
      sg.translate(pad, pad);
      restPose(sg, size, ramp, being, 1, dpr, grain, eyes, as.wear, as.ponder, as.look);
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.drawImage(pixelate(sharp, MACHINE_CELLS * (box / size)), 0, 0);
    });
  }, [size, being, cool, lavender, pixel, eyes, wear, ponder, lookX, lookY, zoomed, fine, feels]);

  /* The element is the padded box too, so the drawing is not squashed back
     into `size` by CSS — which would reintroduce the crop as a scale. */
  const pad = Math.ceil(size * REST_BLEED);
  const box = size + pad * 2;
  /* One that answers draws a raised hand and a small light past its box; the box, and what is pressed, stay the body's. */
  const drawn = size + 2 * Math.ceil(size * (feels ? ANSWER_BLEED : REST_BLEED));
  const lightStyle = {
    ["--waka-companion-size" as string]: `${box}px`,
    ["--waka-companion-reach" as string]: String(1 + flare * FLARE_REACH),
    ["--waka-companion-spread" as string]: String(1 + flare * FLARE_SPREAD),
  };
  const body = (
    <canvas
      ref={canvas}
      className="waka-companion-body"
      style={{ width: drawn, height: drawn, margin: (box - drawn) / 2 }}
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
    <span ref={holder} className="waka-companion" style={lightStyle} data-lit={flare > 0 ? "" : undefined}>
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
