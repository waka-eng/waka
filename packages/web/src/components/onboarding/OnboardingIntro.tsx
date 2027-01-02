/**
 * ═══ WHY WAKA — ONE SCENE IN FOUR STEPS ══════════════════════════════════
 *
 * What is saved and forgotten, saving is one tap, WAKA reads what is kept, and
 * the people who care about the same things. Founder: "the transition should be smooth for the 4
 * onboarding pages too. the character should move etc continuously rather
 * than each screen feeling like its own."
 *
 * BROUGHT BACK (founder, 2027-01-01): "I really liked my old onboarding
 * experience, like with like the 4 things of like inspirations being fleeting
 * ... Why is it gone? Please bring it back." It had been cut to one page on
 * 2026-12-26 and to an example of two saves on 2026-12-28, without asking.
 * Its words, props, places and motions are the ones it had.
 *
 * ONE plate stays mounted, and Next (or a swipe, or an arrow key) moves a BEAT:
 *
 *   A → B  the forgotten saves dissolve into small lights, three of them the
 *          lights that rise from the three glyphs into the creature
 *   B → C  those lights orbit it, and one gathers bright
 *   C → D  that one is the light that passes between the two creatures once
 *          the other has walked in
 *
 * The creature is the page's one creature (`CreatureStage`), hopping between
 * its places; this file only leaves it a slot per beat. Under reduced motion
 * nothing travels: every prop is already where it ends.
 *
 * THE PLATE IS 390 WIDE and is scaled to the room there is. The scale is
 * OBSERVED (`ResizeObserver`), never read once.
 *
 * Signed out (`welcome`), the first beat is also the hello: the creature voices the familiar thought before the title contrasts it with
 * what actually happened; the quiet line holds the way to sign in and the other
 * language. On the beats after it that line is Skip. The buttons stand where
 * the next page's do, and before that page comes the creature hops to its place.
 */
import { Suspense, lazy, useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";

import { supportedLocales, t, type SupportedLocale } from "../../lib/i18n";
import type { MessageKey } from "../../lib/i18n";
import type { Way } from "../../lib/front-door";
import { OWNER_BEING } from "../../character/body";
import { WALK_MS } from "../../character/walk";
import { prefersStillness } from "../../lib/motion";
import { CreatureSlot, TRAVEL_MS, useHeard, type SlotLook } from "./CreatureStage";
import { Dots, Glyph } from "./Glyphs";
import { SayBubble } from "./SayBubble";
import { Fine, QuietLine } from "./Skeleton";

/* Three presses away, so the first screen does not wait for it. */
const WalkingCompanion = lazy(() => import("../WalkingCompanion").then((one) => ({ default: one.WalkingCompanion })));

const PLATE_W = 390;
/** The part of the frame that is ever drawn on: from the farthest save to the last line. */
const PLATE_H = 600;
const LAST = 3;

export interface IntroWelcome {
  onLocale: (locale: SupportedLocale) => void;
  onSignIn: () => void;
}

function useFit() {
  const ref = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(1);
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      const box = entry?.contentRect;
      if (box?.width && box.height) setFit(Math.min(1.1, box.width / PLATE_W, box.height / PLATE_H));
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return { ref, fit };
}

/* ── where the creature stands in each beat (its footprint's top-left) ── */
const CREATURE: Array<SlotLook & { left: number; top: number }> = [
  { size: "small", left: 157, top: 430 },
  { size: "large", left: 125, top: 141, motion: "catch" },
  { size: "large", left: 125, top: 253, eyes: "closed", motion: "lift" },
  { size: "medium", left: 66, top: 300, motion: "lean" },
];

/* ── the five props: a forgotten save in A, a light after it ──
   THE PILE RECEDES INTO THE DARK (founder, 2026-12-10): the newest nearest and
   brightest, the older ones smaller and dimmer above it: time going back.
   Dim is not gone (fading never deletes); nothing moves until Next. */
type SavedFrom = "linkedin" | "x" | "note" | "screenshot" | "video";
interface Card { top: number; w: number; h: number; r: string; dim: number; source: SavedFrom; line: MessageKey }
const CARDS: Card[] = [
  { top: 256, w: 318, h: 58, r: "-1deg", dim: 1, source: "linkedin", line: "onboardingPileLine" },
  { top: 204, w: 284, h: 52, r: "1.5deg", dim: 0.88, source: "x", line: "onboardingPileLight" },
  { top: 158, w: 250, h: 46, r: "-1.5deg", dim: 0.76, source: "note", line: "onboardingPileRead" },
  { top: 118, w: 218, h: 40, r: "1deg", dim: 0.65, source: "screenshot", line: "onboardingPileWalk" },
  { top: 84, w: 188, h: 34, r: "-0.5deg", dim: 0.52, source: "video", line: "onboardingPilePlace" },
];
/** After a prop has travelled to its new place, that beat's own motion starts. */
const SETTLE = 0.6;
/* The other one sets off this long after D begins and walks `WALK_MS`; the
   light passes between them only once it has arrived. */
const SET_OFF_MS = 400;
const ARRIVED = `${(SET_OFF_MS + WALK_MS) / 1000}s`;

interface Light { left: number; top: number; size: number; colour: string; glow: string; animation: string; dx?: string; d?: string }
/* FROM JUST ABOVE ITS GLYPH, never over it (founder, 2026-12-15: "i dont like
   the dot cover the icons"). */
const rise = (at: number, dx: string, delay: number, colour: string): Light =>
  ({ left: at, top: 576, size: 12, colour, glow: `0 0 18px ${colour}`, dx, animation: `onb-rise 2.4s var(--ease-settle) ${SETTLE + delay}s infinite` });
const orbit = (d: string, size: number, duration: string, delay: string, colour: string): Light =>
  ({ left: 190, top: 300, size, colour, glow: `0 0 14px ${colour}`, d,
    animation: `onb-orbit ${duration} linear ${delay} infinite, onb-thin 6s var(--ease-settle) ${SETTLE}s infinite alternate` });
const GATHER: Light = { left: 189, top: 196, size: 14, colour: "#fff7e6", glow: "0 0 30px 8px rgba(255,240,210,0.6)",
  animation: `onb-gather 6s var(--ease-settle) ${SETTLE}s infinite alternate` };
const PASS: Light = { left: 150, top: 324, size: 12, colour: "#fff6e4", glow: "0 0 22px 4px rgba(255,240,210,0.7)",
  animation: `onb-pass 5s var(--ease-settle) ${ARRIVED} infinite alternate both` };

/** Each prop's light in beats B, C and D; null is gone, into the creature. */
const LIGHTS: Array<[Light | null, Light | null, Light | null]> = [
  [rise(69, "60px", 0, "#f3ebd8"), orbit("92px", 10, "5s", "0s", "#f3ebd8"), null],
  [null, orbit("78px", 9, "4s", "-1.3s", "#efe3c8"), null],
  [rise(189, "0px", 0.8, "#f8f2e6"), orbit("104px", 8, "6s", "-3s", "#f8f2e6"), null],
  [null, GATHER, PASS],
  [rise(309, "-60px", 1.6, "#efe3c8"), orbit("86px", 9, "4.6s", "-2.2s", "#f3ebd8"), null],
];
/** Where a light that is gone goes, per beat: into that beat's creature. */
const INTO = [{ left: 195, top: 470 }, { left: 195, top: 193 }, { left: 195, top: 305 }, { left: 116, top: 338 }];

function prop(card: Card, index: number, beat: number): CSSProperties {
  if (beat === 0) return { left: (PLATE_W - card.w) / 2, top: card.top, width: card.w, height: card.h, borderRadius: 14, transform: `rotate(${card.r})`, opacity: card.dim, animation: "none" };
  const light = LIGHTS[index]![beat - 1];
  if (!light) return { ...INTO[beat]!, width: 4, height: 4, borderRadius: "50%", background: "#f3ebd8", opacity: 0, animation: "none" };
  return { left: light.left, top: light.top, width: light.size, height: light.size, borderRadius: "50%",
    background: light.colour, boxShadow: light.glow, opacity: 1, animation: light.animation,
    ["--dx" as string]: light.dx ?? "0px", ["--d" as string]: light.d ?? "0px" };
}

const TEXT: Array<{ top: number; title: MessageKey }> = [
  { top: 540, title: "onboardingPileTitle" },
  { top: 300, title: "onboardingTapTitle" },
  { top: 470, title: "onboardingReadTitle" },
  { top: 470, title: "onboardingPeopleTitle" },
];
const WAYS: Array<{ glyph: "write" | "photo" | "voice"; word: MessageKey }> = [
  { glyph: "write", word: "onboardingTapThought" }, { glyph: "photo", word: "onboardingTapScreenshot" }, { glyph: "voice", word: "onboardingTapVoice" },
];

/** A found thing looks like the place it came from. These invented examples
 * use small, monochrome source marks, only as part of the illustration. */
function SourceMark({ source }: { source: SavedFrom }): JSX.Element {
  if (source === "note") return <Glyph kind="write" size={24} />;
  if (source === "screenshot") return <Glyph kind="photo" size={24} />;
  return <svg width={24} height={24} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">
    {source === "linkedin" ? <path fillRule="evenodd" d="M3 1.5h18A1.5 1.5 0 0 1 22.5 3v18a1.5 1.5 0 0 1-1.5 1.5H3A1.5 1.5 0 0 1 1.5 21V3A1.5 1.5 0 0 1 3 1.5Zm2 7v11h3.3v-11H5Zm1.65-4.3a1.9 1.9 0 1 0 0 3.8 1.9 1.9 0 0 0 0-3.8ZM10.5 8.5v11h3.3v-6c0-1.55.6-2.25 1.7-2.25s1.6.7 1.6 2.25v6h3.4v-6.8c0-2.8-1.5-4.4-3.9-4.4-1.5 0-2.5.65-3 1.5V8.5h-3.1Z"/> : null}
    {source === "x" ? <path d="M3 2h5.6l4.7 6.5L19 2h2.5l-7 8.3L22 22h-5.5l-5.3-7.8L4.5 22H2l8-9.5L3 2Zm4.1 2 10.5 16h1.5L8.5 4H7.1Z"/> : null}
    {source === "video" ? <path fillRule="evenodd" d="M3 5h18a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Zm7 3v8l6-4-6-4Z"/> : null}
  </svg>;
}

/** What was pressed, and the lights in its place while what it opens is coming. */
function Heard({ waits, children }: { waits: boolean; children: string }): JSX.Element {
  if (!waits) return <>{children}</>;
  return <span className="onb-heard"><span>{children}</span><span className="chat-thinking-dots" aria-hidden="true"><i /><i /><i /></span></span>;
}

export function OnboardingIntro({ locale, onDone, welcome, waitsFor = null, trouble = false }: { locale: SupportedLocale; onDone: () => void; welcome?: IntroWelcome; /** Pressed, and what it opens is still coming (`first-hello.tsx`): WAKA hops at once, and then the lights stand where the press was. */ waitsFor?: Way | null; /** What was pressed could not be had: WAKA says so, and the act is to try again. */ trouble?: boolean }): JSX.Element {
  const say = (key: MessageKey) => t(locale, key);
  const busy = waitsFor !== null;
  useHeard(busy);
  /* a press brought over a reload stands where it was made */
  const [beat, setBeat] = useState(waitsFor === "account" ? LAST : 0);
  /** Pressed on: the scene fades and the creature hops to where the next page has it. */
  const [leaving, setLeaving] = useState(busy);
  const { ref, fit } = useFit();
  const start = useRef<{ x: number; y: number } | null>(null);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => { if (trouble && !busy) setLeaving(false); }, [trouble, busy]);
  const first = beat === 0, last = beat === LAST, still = leaving || busy;

  const leave = (then: () => void) => {
    if (still) return;
    setLeaving(true);
    timer.current = window.setTimeout(then, prefersStillness() ? 0 : TRAVEL_MS);
  };
  const step = (by: 1 | -1) => { if (!still && !trouble) setBeat((value) => Math.max(0, Math.min(LAST, value + by))); };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "ArrowRight") step(1);
      if (event.key === "ArrowLeft") step(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [still, trouble]);
  const up = (event: PointerEvent) => {
    const from = start.current; start.current = null;
    if (!from) return;
    const dx = event.clientX - from.x, dy = event.clientY - from.y;
    if (Math.abs(dx) >= 48 && Math.abs(dx) >= Math.abs(dy)) step(dx < 0 ? 1 : -1);
  };

  const here = CREATURE[beat]!, words = TEXT[beat]!;
  return (
    <main className="onb onb--lift onb-entry onb-intro" data-beat={beat} data-leaving={leaving ? "" : undefined}
      onPointerDown={(event) => { start.current = { x: event.clientX, y: event.clientY }; }} onPointerUp={up} onPointerCancel={() => { start.current = null; }}>
      {leaving ? (
        /* the next page's own frame, empty: the creature is there before the page is */
        <div className="onb-stage onb-ahead" aria-hidden="true"><div className="onb-entry-top"><div className="onb-entry-say" /><div className="onb-tail-gap" /><CreatureSlot size="large" /></div></div>
      ) : null}
      <div className="onb-stage">
        <div className="onb-fit" ref={ref}>
          <div className="onb-plate" style={{ ["--onb-fit" as string]: fit }}>
            <div className="onb-props" aria-hidden="true">
              {CARDS.map((card, index) => (
                <div key={index} className="onb-bit" style={prop(card, index, beat)}>
                  <div className="onb-bit-face"><SourceMark source={card.source} /><p style={{ fontSize: `${1 - index * 0.07}em` }}>{say(card.line)}</p></div>
                </div>
              ))}
            </div>
            {first ? <div className="onb-hello"><SayBubble say={`hello-${locale}`}><p>{say("onboardingHello")}</p></SayBubble></div> : null}
            {leaving ? null : <CreatureSlot size={here.size} eyes={here.eyes} motion={here.motion} place={beat} style={{ position: "absolute", left: here.left, top: here.top }} />}
            {last && !leaving ? (
              <span className="onb-walker"><span className="onb-creature-real"><Suspense fallback={null}>
                <WalkingCompanion size={88} being={OWNER_BEING} cool distance={150} delayMs={SET_OFF_MS} />
              </Suspense></span></span>
            ) : null}
            {beat === 1 ? <div className="onb-glyphs" aria-hidden="true">
              {WAYS.map((way, at) => <span key={way.glyph} className="onb-glyph" style={{ animationDelay: `${at * 0.8}s` }}><Glyph kind={way.glyph} /><span>{say(way.word)}</span></span>)}
            </div> : null}
            {/* read out as it changes: the press that changed it keeps its place */}
            {/* WAKA is never drawn under its smallest size, so on a small screen the first line makes room below it */}
            <div className="onb-words" aria-live="polite" style={{ top: beat === 0 ? `calc(${words.top}px + max(0, 0.75 - var(--onb-fit, 1)) * 250px)` : words.top }}>
              <div key={`${beat}-${trouble}`} className="onb-beat-words">
                <h1 className="onb-title">{trouble ? <span role="alert">{say("notReached")}</span> : say(words.title)}</h1>
              </div>
            </div>
          </div>
        </div>
        <div className="onb-ways" onPointerDown={(event) => event.stopPropagation()}>
          <Dots count={LAST + 1} on={beat} />
          <button type="button" className="onb-peb onb-peb--lit" disabled={still} aria-busy={waitsFor === "account" || undefined}
            onClick={() => { if (trouble) onDone(); else if (last) leave(onDone); else step(1); }}>
            <Heard waits={waitsFor === "account"}>{say(trouble ? "worldRetry" : last ? "onboardingStart" : welcome && first ? "onboardingBegin" : "onboardingNext")}</Heard>
          </button>
          <QuietLine>
            {welcome && first ? <button type="button" className="onb-quiet" disabled={still} aria-busy={waitsFor === "sign-in" || undefined} onClick={() => leave(welcome.onSignIn)}><Heard waits={waitsFor === "sign-in"}>{say("onboardingSignInLine")}</Heard></button> : null}
            {welcome && first ? supportedLocales.filter(option => option.code !== locale).map(option => (
              /* named in its own words: the language you would switch to */
              <button key={option.code} type="button" className="onb-quiet" lang={option.code} disabled={still}
                aria-label={`${say("profileLanguageLabel")}: ${option.nativeLabel}`}
                onClick={() => welcome.onLocale(option.code)}>{option.nativeLabel}</button>
            )) : null}
            {(welcome && first) || last ? null : <button type="button" data-skip className="onb-quiet" disabled={still} onClick={() => leave(onDone)}>{say("onboardingSkip")}</button>}
          </QuietLine>
          <Fine />
        </div>
      </div>
    </main>
  );
}
