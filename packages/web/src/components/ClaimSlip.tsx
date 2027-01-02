/**
 * WHAT THE CREATURE ASKS IN A REVIEW SITTING, SAID IN ITS BUBBLE.
 *
 * Founder, 2026-12-27, of the dark card under the creature with its two
 * answers pushed to the card's edges and "Later" loose below: "why not
 * centered", then "i also think this design can be prettier". It was the
 * act home already has a form for (`PrincipleQuestion`: the creature says a
 * sentence about the person in its bubble and the answers stand in the
 * bubble's foot, the yes in full ink, the others quiet), drawn a second
 * way. So every card of a sitting is that form now: one bubble over the
 * creature, where home stands it; what is asked, centred, in the size
 * everything read is set in (`--t-read`); and the answers in the foot, with
 * "Later" the quiet last one.
 *
 * REPLACES (docs/six-laws.md, Law 5, 2026-12-27): the dark slip under the
 * creature ("on the low material, not a bright slab", 2026-11-29), the two
 * peer answers with chevrons at the slip's edges (2026-10-15), "Later" on a
 * line of its own under them (2026-11-29, 2026-12-06), the edge of the next
 * card behind the front one (2026-10-15) and the tag that named the answer
 * on the slip's edge mid-drag (2026-10-15).
 *
 * WHAT IS KEPT, because each still does a job. The bubble can be thrown
 * sideways to answer (founder, 2026-10-15: "drag on laptop, swipe on
 * mobile, to give this sense of a very easy yes or no"): right is the yes,
 * left the no, and the answer it is moving toward lights in the foot.
 * ArrowRight and ArrowLeft answer on the focused bubble; a press that never
 * moved (or Enter) goes deeper (`onOpen`). The answer is sent at the press,
 * a failed one says so in the bubble and gives the same card back, and a
 * slow one shows the three lights in the foot (waiting never speaks). The
 * class names are the slip's, so what was written about its behaviour
 * still finds it.
 *
 * A reading is the creature's own sentence (`tone="reading"`); a pick is
 * the person's own words, quoted as a save under a line that says who
 * noticed it (`tone="pick"`, `AgentPick`).
 */
import { BubbleActs } from "./UnderWaka";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";

import { DRAG_SLOP_PX, decideSwipe, swipeProgress } from "../lib/claim-swipe";
import { prefersStillness } from "../lib/motion";
import { textLang } from "../lib/text-lang";

export const SLIP_LEAVE_MS = 240;
/* ONE ANSWER PER PRESS, ACROSS CARDS. Under reduced motion the slip leaves in
   the same click it is answered in, and the next claim's slip mounts under
   the pointer — so a double-click answered two claims (found in review). A
   card is a new component, so the guard lives here, shared by all of them. */
const ANSWER_GAP_MS = 300;
let lastAnsweredAt = 0;
/* FOCUS GOES TO WHAT COMES NEXT. Each card is keyed by its claim, so the one
   that had focus unmounts after its answer and focus fell to the page. When
   the answer came from a focused card, the next card — or the "why not" list
   that follows a let-go — takes focus instead (review, 2026-10-15). */
let carryFocus = false;
/** For whatever mounts after a card was answered from the keyboard. */
export function takeCarriedFocus(): boolean {
  const carried = carryFocus;
  carryFocus = false;
  return carried;
}
/** Kept for the agent's pick, whose callers and tests speak of keeping. */
export type PickAnswer = "keep" | "not";

/* Sideways is the only way out: the pull-down into a chat went with the
   chat button (founder, 2026-10-15: "remove chat about it under the claim"). */
interface Drag { pointerId: number; startX: number; startY: number; lastX: number; lastAt: number; velocity: number; moved: boolean }

export function ClaimSlip({ id, tone, label, labelKeep, labelNot, savingLabel, failureLabel, said, header, later, children, onAnswer, onLeft, onOpen, className, opinion }: {
  id: string;
  /** A further class on the bubble's root. */
  className?: string;
  /** A reading WAKA made of you (its own sentence) or a sentence your agent picked (yours, quoted). */
  tone: "reading" | "pick";
  /** What the slip says, for assistive technology. */
  label: string;
  labelKeep: string;
  labelNot: string;
  savingLabel?:string;
  failureLabel?:string;
  /** A failure the sitting itself has to say here: its bubble is the creature's only voice. */
  said?: string;
  /** A quiet line over what is asked: who noticed it, or when it was last answered. */
  header?: ReactNode;
  /** "Later": the quiet last answer. Nothing is sent; the sitting is left
      and the card stays due. */
  later?: { label: string; onLater: () => void };
  /** A tap (no drag) or Enter on the slip: go deeper into what it says. */
  onOpen?: () => void;
  /** The slip's contents. */
  children: ReactNode;
  onAnswer: (answer: PickAnswer, thought?: string) => void | boolean | Promise<boolean>;
  /** Optional accompanying opinion; it never supplies a verdict on someone's behalf. */
  opinion?: { label: string; cancel: string; value: string; change: (text: string) => void };
  onLeft: (answer: PickAnswer) => void;
}) {
  const slip = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (takeCarriedFocus()) slip.current?.focus({ preventScroll: true });
  }, []);
  const drag = useRef<Drag | null>(null);
  const [dx, setDx] = useState(0);
  const [held, setHeld] = useState(false);
  const [leaving, setLeaving] = useState<PickAnswer | null>(null);
  const [saving,setSaving]=useState(false);
  const [opinionOpen, setOpinionOpen] = useState(false);
  const [failed,setFailed]=useState(false);
  const attempt=useRef(0);
  const committing=useRef(false);
  const timer = useRef<number | null>(null);
  const still = prefersStillness();
  /* AN ANSWER ON ITS WAY OUT IS FINISHED EVEN IF THE SLIP IS TAKEN AWAY
     (code review, 2026-11-29: Yes, then Later inside the leave trip, asked
     the same card again in the next sitting). The answer was sent at the
     press; if the slip unmounts before its trip ends, the advance it owes
     (`onLeft`) still happens, once the answer is known to have landed. */
  const inFlight = useRef<{ answer: PickAnswer; accepted: boolean; gone: boolean; done: boolean } | null>(null);
  const onLeftNow = useRef(onLeft); onLeftNow.current = onLeft;

  useEffect(() => {
    attempt.current++;
    committing.current=false;
    if(timer.current!==null){window.clearTimeout(timer.current);timer.current=null;}
    drag.current = null;
    setDx(0);
    setHeld(false);
    setLeaving(null);
    setSaving(false);setFailed(false);
  }, [id]);
  useEffect(() => () => {
    attempt.current++;if (timer.current !== null) window.clearTimeout(timer.current);
    const pending = inFlight.current;
    if (!pending || pending.done) return;
    pending.gone = true;
    if (pending.accepted) { pending.done = true; onLeftNow.current(pending.answer); }
  }, []);

  const commit = useCallback((answer: PickAnswer) => {
    if (leaving || committing.current) return;
    /* Only when the slip leaves in the same click; otherwise its own trip
       (`leaving`) already holds the next press off. */
    carryFocus = Boolean(root.current?.contains(document.activeElement));
    if (still) {
      const at = performance.now();
      if (at - lastAnsweredAt < ANSWER_GAP_MS) return;
      lastAnsweredAt = at;
    }
    committing.current=true;
    const current=++attempt.current;
    let animationDone=still,accepted=false;
    const flight={answer,accepted:false,gone:false,done:false};inFlight.current=flight;
    const advance=()=>{
      if(current!==attempt.current||!animationDone||!accepted||flight.done)return;
      flight.done=true;committing.current=false;setSaving(false);
      onLeft(answer);setLeaving(null);setDx(0);
    };
    setFailed(false);setLeaving(answer);
    if(!still)timer.current=window.setTimeout(()=>{timer.current=null;animationDone=true;advance();},SLIP_LEAVE_MS);
    // Send at the press and animate immediately; a failed save returns the
    // same card. Neither a slow reply nor a double press can lose the answer.
    let response:void|boolean|Promise<boolean>;
    try{const words=opinionOpen ? opinion?.value.trim() : ''; response=words ? onAnswer(answer, words) : onAnswer(answer);}catch{response=false;}
    setSaving(Boolean(response&&typeof response==='object'));
    void Promise.resolve(response).then(result=>{
      if(result!==false&&flight.gone&&!flight.done){flight.accepted=true;flight.done=true;onLeftNow.current(answer);return;}
      if(current!==attempt.current)return;
      if(result===false)throw new Error('Review answer was not saved');
      accepted=true;flight.accepted=true;setSaving(false);advance();
    }).catch(()=>{
      if(current!==attempt.current)return;
      if(timer.current!==null){window.clearTimeout(timer.current);timer.current=null;}
      committing.current=false;carryFocus=false;
      setSaving(false);setLeaving(null);setDx(0);setFailed(true);
    });
  }, [leaving, onAnswer, onLeft, still, opinionOpen, opinion]);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (opinionOpen || leaving || committing.current || drag.current || event.button !== 0) return;
    drag.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, lastX: event.clientX, lastAt: event.timeStamp, velocity: 0, moved: false };
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    const travel = event.clientX - current.startX;
    const fall = event.clientY - current.startY;
    if (!current.moved && Math.hypot(travel, fall) < DRAG_SLOP_PX) return;
    if (!current.moved) {
      current.moved = true;
      setHeld(true);
      event.currentTarget.setPointerCapture?.(event.pointerId);
    }
    const elapsed = Math.max(1, event.timeStamp - current.lastAt);
    current.velocity = current.velocity * 0.5 + ((event.clientX - current.lastX) / elapsed) * 0.5;
    current.lastX = event.clientX;
    current.lastAt = event.timeStamp;
    setDx(travel);
    event.preventDefault();
  };
  const release = (event: PointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    drag.current = null;
    setHeld(false);
    /* A pause before letting go is not a flick: speed is only measured on
       moves, so a still finger would otherwise keep its last fast one. */
    if (event.timeStamp - current.lastAt > 80) current.velocity = 0;
    /* A PRESS THAT NEVER MOVED IS A TAP, and a tap opens the claim. Founder,
       2026-10-15: "user should be able to click on the card to dive deeper."
       A press that began on a control inside the slip is that control's. */
    if (!current.moved) {
      if (onOpen && !(event.target as HTMLElement).closest("button, a, [data-opens]")) onOpen();
      return;
    }
    try { event.currentTarget.releasePointerCapture?.(event.pointerId); } catch { /* never captured */ }
    const height = slip.current?.getBoundingClientRect().height ?? 0;
    /* Measured in the slip's height. Fed sideways travel, `decideSwipe`
       calls leftward "up" and rightward "down". */
    const direction = decideSwipe({ dy: event.clientX - current.startX, height, velocity: current.velocity });
    if (direction) commit(direction === "down" ? "keep" : "not");
    else setDx(0);
  };
  const cancel = (event: PointerEvent<HTMLDivElement>) => {
    if (drag.current?.pointerId !== event.pointerId) return;
    drag.current = null;
    setHeld(false);
    setDx(0);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (opinionOpen || event.target !== event.currentTarget) return;
    if (event.key === "Enter" && onOpen) { event.preventDefault(); onOpen(); }
    else if (event.key === "ArrowRight") { event.preventDefault(); commit("keep"); }
    else if (event.key === "ArrowLeft") { event.preventDefault(); commit("not"); }
  };

  const height = slip.current?.getBoundingClientRect().height ?? 0;
  const progress = held ? swipeProgress(dx, height) : 0;
  const leaning: PickAnswer | null = held && dx !== 0 ? (dx > 0 ? "keep" : "not") : null;
  const style = held ? ({ transform: `translateX(${dx}px) rotate(${dx * 0.03}deg)` } as CSSProperties) : undefined;

  const toward = leaving ?? leaning;
  const busy = leaving !== null || saving;
  return (
    <div
      ref={root}
      className={`jar-char-bubble jar-pick${tone === "reading" ? " jar-pick--reading" : ""}${className ? ` ${className}` : ""}`}
      data-jar-chrome="1"
      data-jar-interactive="1"
      data-moving={held || leaving ? "1" : undefined}
      aria-busy={saving||undefined}
      data-saving={saving?"1":undefined}
      style={{ "--near": leaving ? 1 : progress } as CSSProperties}
    >
      <div
        ref={slip}
        className={`jar-char-bubble-body jar-pick-slip${onOpen ? " jar-pick-slip--opens" : ""}${held ? " jar-pick-slip--held" : ""}${leaving === "keep" ? " jar-pick-slip--leaving-keep" : leaving === "not" ? " jar-pick-slip--leaving-not" : ""}`}
        style={style}
        role="group"
        aria-label={label}
        lang={textLang(label)}
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={release}
        onPointerCancel={cancel}
        onKeyDown={onKeyDown}
      >
        <span className="waka-ask waka-ask--bubble">
          <span className="jar-pick-said">
            {header}
            {children}
          </span>
          {failed&&failureLabel?<span className="waka-ask-failed" role="alert">{failureLabel}</span>:said?<span className="waka-ask-failed" role="alert">{said}</span>:null}
          {/* THE WAIT RENDERS, IT IS NOT PRINTED (founder, 2026-12-22: "Saving…"
              printed between two standing answers, "broken / ugly"). While
              an answer is on its way the foot is the chat's three lights;
              the words are for a screen reader. */}
          {saving&&savingLabel
            ? <BubbleActs className="jar-pick-wait" role="status"><span className="chat-thinking-dots" aria-hidden="true"><i/><i/><i/></span><span className="sr-only">{savingLabel}</span></BubbleActs>
            : <BubbleActs className={opinionOpen ? 'waka-past-reflection-acts' : ''}>
                {opinion && opinionOpen ? <div className="waka-past-reflection">
                  <textarea className="waka-bl-reflection-field" rows={2} maxLength={2000} value={opinion.value}
                    aria-label={opinion.label} placeholder={opinion.label} disabled={busy}
                    onChange={event => opinion.change(event.target.value)} />
                </div> : null}
                {/* The yes first and in full ink, the others quiet: the one
                    order every question the creature asks keeps. */}
                <button type="button" className="jar-char-bubble-act jar-pick-act" data-toward={toward ? toward === "keep" ? "this" : "other" : undefined} data-answer="yes" disabled={busy} onClick={() => commit("keep")}>{labelKeep}</button>
                <button type="button" className="jar-char-bubble-act jar-char-bubble-act--quiet jar-pick-act" data-toward={toward ? toward === "not" ? "this" : "other" : undefined} data-answer="no" disabled={busy} onClick={() => commit("not")}>{labelNot}</button>
                {opinion && !opinionOpen ? <button type="button" className="jar-char-bubble-act jar-char-bubble-act--quiet" disabled={busy} onClick={() => setOpinionOpen(true)}>{opinion.label}</button> : null}
                {opinion && opinionOpen ? <button type="button" className="jar-char-bubble-act jar-char-bubble-act--quiet" disabled={busy} onClick={() => setOpinionOpen(false)}>{opinion.cancel}</button> : null}
                {later && !opinionOpen ? <button type="button" className="jar-char-bubble-act jar-char-bubble-act--quiet jar-pick-act" data-toward={toward ? "other" : undefined} data-answer="later" onClick={later.onLater}>{later.label}</button> : null}
              </BubbleActs>}
        </span>
      </div>
    </div>
  );
}
