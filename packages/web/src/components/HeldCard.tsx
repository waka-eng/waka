/**
 * MY PHONE, IN SOMEBODY ELSE'S HANDS (docs/goals/waka-as-a-card.md).
 *
 * The lines face them and they press the one they want to hear about. It lights, and it
 * turns round to me with that line in what WAKA says. Then we talk.
 *
 * WHICH WAY IT READS. Lying between two people one of them always reads upside down: so while it
 * lies flat the words face them, and held up they are upright for whoever holds it.
 * Where the phone does not say how it lies without a question (every iPhone), it is taken
 * to lie flat, and one press on 똑바로 keeps it upright for good. That press wins over
 * the sensor too. On a computer nothing lies between anybody, and it is upright.
 *
 * MY END IS THE PHONE'S OWN FOOT and never turns. While the words face them only 똑바로 stands there, so no
 * one press of theirs leaves the card; 끝 comes once it faces me, and leads to the card's own page.
 *
 * NOTHING ELSE OF MINE. `CardGate` shows only this whatever the address, so Back, a reload and
 * a link end here. Going back is answered by the card again, a drag from the phone's edge
 * begins nothing, and the page under it holds the same lines. The phone's own way home and
 * other apps' notices are the phone's: no page can stop those.
 *
 * WHAT THEY PRESSED IS TOLD TO NOBODY: it is not sent, not kept, and gone when this closes.
 */
import { BubbleActs, useUnderWaka } from "./UnderWaka";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { CREATURE_PRESENT } from "../character/sizes";
import { Companion } from "./Companion";
import { CreatureStage } from "./onboarding/CreatureStage";
import { watchFlat } from "../lib/lies-flat";
import { t, type MessageKey, type SupportedLocale } from "../lib/locales";
import { prefersStillness, scriptEasing } from "../lib/motion";
import type { ProfileStorageScope } from "../lib/profile-storage";
import { useStaysOnCard } from "../lib/stays-on-card";
import { textLang } from "../lib/text-lang";
import { cardKeepsUpright, keepCardUpright, readCard, setCardHands } from "../lib/waka-card";

/** How long the pressed line stands lit before it turns round, and how long turning takes. */
export const LIT_MS = 1300, TURN_MS = 950;
const SETTLED_MS = 500, EDGE = 24;
/** A thumb and no mouse: something that can lie on a table between two people. */
const canLie = () => typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;

export default function HeldCard({ scope, locale }: { scope: ProfileStorageScope; locale: SupportedLocale }): JSX.Element {
  const say = (key: MessageKey) => t(locale, key), lang = locale === "ko-KR" ? "ko" : "en";
  const [lines] = useState(() => readCard(scope)), [lies] = useState(canLie);
  const [upright, setUpright] = useState(() => cardKeepsUpright(scope)), [flat, setFlat] = useState(true);
  const [pressed, setPressed] = useState<number | null>(null), [mine, setMine] = useState(false);
  const facesThem = lies && !upright && flat && !mine;

  /* ── it stays the card, however they try to leave it ── */
  useStaysOnCard(true);
  /* 똑바로 is also the way to 끝. Pressed for that alone, with nothing pressed after it, it does not say how they like it. */
  const forTheWayOut = useRef(false);
  const leave = () => { if (forTheWayOut.current) keepCardUpright(scope, false); setCardHands(scope, "back"); };
  useEffect(() => { if (!lines.length) leave(); }, []);
  useEffect(() => {
    const begins = (event: TouchEvent) => { const at = event.touches[0]?.clientX ?? EDGE; if (event.cancelable && (at < EDGE || at > window.innerWidth - EDGE)) event.preventDefault(); };
    document.addEventListener("touchstart", begins, { passive: false });
    return () => document.removeEventListener("touchstart", begins);
  }, []);

  /* ── how it lies, and turning ── */
  useEffect(() => lies && !upright ? watchFlat(setFlat) ?? undefined : undefined, [lies, upright]);
  const side = useRef<HTMLDivElement>(null), faced = useRef(facesThem), settled = useRef(false);
  useEffect(() => { const timer = window.setTimeout(() => { settled.current = true; }, SETTLED_MS); return () => window.clearTimeout(timer); }, []);
  useLayoutEffect(() => {
    if (faced.current === facesThem) return;
    faced.current = facesThem;
    /* The first the phone says of itself is how it lay already: nothing turned. */
    if (!settled.current || prefersStillness() || typeof side.current?.animate !== "function") return;
    const [from, to] = facesThem ? ["0deg", "180deg"] : ["180deg", "0deg"];
    side.current.animate([{ rotate: from, scale: "1" }, { scale: ".62" }, { rotate: to, scale: "1" }], { duration: TURN_MS, easing: scriptEasing("settle") });
  }, [facesThem]);
  useEffect(() => {
    if (pressed === null || mine) return undefined;
    const timer = window.setTimeout(() => setMine(true), LIT_MS);
    return () => window.clearTimeout(timer);
  }, [pressed, mine]);

  /* A new page to the ear each time it changes hands. */
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => { head.current?.focus({ preventScroll: true }); }, [mine]);

  const [under, wrap] = useUnderWaka();
  const line = pressed === null ? null : lines[pressed]!, one = lines.length === 1;
  const waka = <span className="waka-card-waka" data-lit={pressed !== null && !mine || undefined} aria-hidden="true"><Companion size={CREATURE_PRESENT} pressable={false} flareKey={pressed === null ? 0 : 1} /></span>;
  return wrap(<CreatureStage><main className="waka-card" lang={lang}>
    <div className="waka-card-side" ref={side} data-faces={facesThem ? "them" : "me"}>
      {mine && line ? <div key="mine" className="waka-card-words waka-card-words--mine">
        <div className="jar-char-bubble-body waka-card-says">
          <h1 ref={head} tabIndex={-1}><span className="waka-card-asked">{say("handCardAsked")}</span><span className="sr-only">: </span><span className="waka-card-line-said" lang={textLang(line.words)}>{line.words}</span></h1>
          {one ? null : <BubbleActs><button type="button" className="jar-char-bubble-act" onClick={() => { setPressed(null); setMine(false); }}>{say("handCardAnother")}</button></BubbleActs>}
        </div>
      </div> : <div key="theirs" className="waka-card-words">
        <h1 ref={head} tabIndex={-1} id="card-asks">{say(one ? "handCardPress" : "handCardWhich")}{one ? null : <span className="waka-card-how">{say("handCardWhichHow")}</span>}</h1>
        <ul className="waka-card-lines" aria-labelledby="card-asks" data-pressed={pressed !== null || undefined}>{lines.map(({ words }, at) => <li key={at}>
          <button type="button" className="waka-card-line" lang={textLang(words)} aria-pressed={pressed === at} aria-disabled={pressed !== null && pressed !== at || undefined} onClick={() => { if (pressed === null) { forTheWayOut.current = false; setPressed(at); } }}>{words}</button>
        </li>)}</ul>
      </div>}
      {waka}
      {under}
    </div>
    <footer className="waka-card-mine">
      {lies && !mine ? <button type="button" onClick={() => { forTheWayOut.current = !upright; keepCardUpright(scope, !upright); setUpright(!upright); }}>{say(upright ? "handCardFace" : "handCardUpright")}</button> : null}
      {facesThem ? null : <button type="button" onClick={leave}>{say("handCardDone")}</button>}
    </footer>
  </main></CreatureStage>);
}
