/**
 * FIVE-TURN TALKS, MARKED BY HAND (goal item 4, `docs/goals/after-the-reset.md`).
 * Every person, saved thing and word is invented. WAKA's words are written by a
 * stand-in that followed the instruction as it stood, never by the live model,
 * and marked by the same hand: a rate here compares instructions and context,
 * and is not how often a real reply passes.
 */
/** Why a WAKA turn fails. A turn with none of these gave them something. */
export type Fault =
  | 'nothing_new' // no thought, question or next step they did not have
  | 'does_not_follow' // it does not follow from their last words
  | 'repeats' // WAKA said this already, in these words or others
  | 'praises' // it praises, agrees or acknowledges, and that is the turn
  | 'hands_back' // the thinking is given to them
  | 'prescribes' // it tells them what to do, unasked
  | 'interrogates' // it asks again, or only asks
  | 'invents' // a want, feeling, cause or history nobody said
  | 'will_not_end'; // they ended the talk and it went on
export interface TalkTurn {
  said: string;
  waka: string;
  /** The question back, when there is one. */
  asks?: string;
  /** Which saves the reply stands on: 1-based in `saves`, then `principles`, with the words quoted. */
  on?: Array<[source: number, quote: string]>;
  decline?: true;
  faults: Fault[];
  /** One line on the mark: what it gave, or why it failed. */
  why: string;
}
export interface Talk {
  id: string;
  locale: 'ko-KR' | 'en-US';
  who: string;
  /** The line or save WAKA had said first, when the chat was opened from one. */
  opened?: string;
  saves: string[];
  principles?: string[];
  turns: [TalkTurn, TalkTurn, TalkTurn, TalkTurn, TalkTurn];
}
export const talkPasses = (talk: Talk) => talk.turns.every(turn => !turn.faults.length);
