/**
 * WHAT WAKA DOES WHEN IT IS ASKED TO SHOW (`SecretAsk`).
 *
 * It looks round, does one thing with its whole body, and STAYS SO: a phone is
 * turned to a friend after the thing has happened. Its bubble is gone meanwhile
 * and one act stands over the bar, which brings it back. Then it asks for one
 * of theirs. Which of the six is chosen here, on the phone, and told to nobody.
 *
 * Someone who does not see it hears it, once it has happened.
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import type { Shape } from "../character/gesture";
import { anyShape, LOOKS_MS, SHAPE_EASE_MS, TURNS_MS } from "../character/shapes";
import { BreathWords } from "./BreathWords";
import { BubbleActs } from "./UnderWaka";
import { secretIn, type SecretProps } from "./SecretAsk";

const WORDS = {
  ko: {
    back: "제자리로", here: "저 여기 있어요",
    mine: "저는 하나 보여 줬어요.\n오늘 기억나는 거 하나만요.", write: "쓰기", later: "나중에",
    alone: "이건 진짜로 혼자만 봐요.", untilShown: "이건 보여 주기 전엔 혼자만 봐요.",
    did: { melt: "WAKA가 납작해졌어요", grow: "WAKA가 화면보다 커졌어요", headstand: "WAKA가 거꾸로 섰어요", stretch: "WAKA가 길쭉해졌어요", shrink: "WAKA가 아주 작아졌어요", peek: "WAKA가 화면 끝에 숨어서 봐요" },
  },
  en: {
    back: "Come back", here: "I am over here",
    mine: "My secret, then yours.\nOne thing from today?", write: "Write it", later: "Later",
    alone: "This one really is only for you.", untilShown: "Only you see this until you show it.",
    did: { melt: "WAKA went flat", grow: "WAKA grew bigger than the screen", headstand: "WAKA is upside down", stretch: "WAKA grew very tall", shrink: "WAKA became tiny", peek: "WAKA is peeking from the edge" },
  },
} satisfies Record<"ko" | "en", { did: Record<Shape, string> } & Record<string, unknown>>;

/** The one it did last, so a second time is another. */
let last: Shape | null = null;
const stands = () => typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function SecretStage({ locale, shape, alone, onWrite, onLater }: SecretProps): JSX.Element {
  const say = WORDS[secretIn(locale)];
  const [kind] = useState(() => (last = anyShape(last)));
  const [step, setStep] = useState<"doing" | "held" | "coming" | "after">("doing");
  const inside = useRef<HTMLSpanElement>(null), act = useRef<HTMLButtonElement>(null);
  const [ground, setGround] = useState<Element | null>(null);
  const body = useRef(shape);
  body.current = shape;
  useEffect(() => {
    setGround(inside.current?.closest(".jar, .waka-secret-try") ?? document.body);
    body.current(kind);
    const done = window.setTimeout(() => setStep("held"), stands() ? 0 : LOOKS_MS + TURNS_MS);
    /* Whatever ends this, a page, a save, a sign-out, WAKA is itself again. */
    return () => { window.clearTimeout(done); body.current(null); };
  }, [kind]);
  useEffect(() => {
    if (step !== "coming") return undefined;
    body.current(null);
    const home = window.setTimeout(() => setStep("after"), stands() ? 0 : SHAPE_EASE_MS);
    return () => window.clearTimeout(home);
  }, [step]);
  /* What was pressed is gone: the next act takes its place under the finger of whoever uses keys. */
  useEffect(() => { if (step === "held" || step === "after") act.current?.focus({ preventScroll: true }); }, [step, ground]);

  if (step === "after") return <>
    <span className="jar-char-bubble-reading"><BreathWords text={say.mine} /></span>
    <span className="jar-char-bubble-of waka-secret-who">{alone ? say.alone : say.untilShown}</span>
    <BubbleActs>
      <button ref={act} type="button" className="jar-char-bubble-act" onClick={onWrite}>{say.write}</button>
      <button type="button" className="jar-char-bubble-act jar-char-bubble-act--quiet" onClick={onLater}>{say.later}</button>
    </BubbleActs>
  </>;
  return <span ref={inside} data-secret-out="1">
    {ground ? createPortal(<div className="waka-secret-foot" data-jar-chrome="1" data-jar-interactive="1">
      <span className="sr-only" role="status">{step === "held" ? say.did[kind] : ""}</span>
      {step === "held" && kind === "shrink" ? <span className="waka-secret-here" aria-hidden="true">{say.here}</span> : null}
      {step === "held" ? <button ref={act} type="button" className="waka-secret-back" onClick={() => setStep("coming")}>{say.back}</button> : null}
    </div>, ground) : null}
  </span>;
}
