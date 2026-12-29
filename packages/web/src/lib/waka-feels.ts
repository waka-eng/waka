/**
 * ═══ ONE FEELING, ONE ANSWER FROM THE BODY (2026-12-30) ═══════════════════
 *
 * "맞아요", a heart, the last card of a sitting swiped right: the same thing
 * said with different controls, and WAKA answers it the same way every time.
 *
 *   yes     it holds its cheeks and rocks
 *   no      it ducks behind its bubble, and looks over the top
 *   later   it nods
 *
 * CALL IT AT THE PRESS, in the press's own handler: `wakaFeels("yes")`. It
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
