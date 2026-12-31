/**
 * ═══ ONE FEELING, ONE ANSWER FROM THE BODY (2026-12-30) ═══════════════════
 *
 * "나잖아", "맞아요", the last card of a sitting swiped right: the same thing
 * said with different controls, and WAKA answers it the same way every time.
 *
 *   me      it raises a hand and beams         later   it nods off
 *   moved   it holds it to itself              no      it shakes its head, eyes shut
 *   oh      its eyes go wide, and it hops      try     it leans in, ready to go
 *   think   it tilts, puffs up and looks up
 *
 * The seven are the seven faces under it. A control that has no face says which it is.
 *
 * CALL IT AT THE PRESS, in the press's own handler: `wakaFeels("me")`. It
 * never waits for the network and nothing waits for it. Whichever WAKA is in
 * front answers: home's own, or the page's that stands over it.
 */
import type { Feeling } from "../character/gesture";

export type { Feeling } from "../character/gesture";
const told: Array<(feeling: Feeling) => void> = [];

export function wakaFeels(feeling: Feeling): void { told[told.length - 1]?.(feeling); }
/** For whoever draws a WAKA; the last one to come up is the one in front. */
export function onWakaFeels(answer: (feeling: Feeling) => void): () => void {
  told.push(answer);
  return () => { told.splice(told.indexOf(answer), 1); };
}
