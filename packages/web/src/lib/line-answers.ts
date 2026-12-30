/**
 * ═══ THE FACES ANSWER WHAT THE SENTENCE DOES (founder, 2026-12-30: "i think the reactions
 * should change depending on the thing though. for this, none of the reactions make sense") ═══
 *
 * One fixed five was held out for everything. Asked of forty lines, "would somebody say this
 * to THIS sentence?", two in five of them fitted, and on no line did all five. So each kind of
 * sentence has its own two or three, and every one of them is something said back to it:
 *
 *   me      about them                      나잖아 · 글쎄 · 아니야
 *   idea    a thought about how things are  오 그러네 · 글쎄 · 아닌데
 *   todo    something small to do           해볼래 · 나중에 · 패스
 *   memory  a memo of theirs, come back     아 이거 · 됐어
 *   today   what their day was              나잖아 · 아니야
 *   any     it cannot be told: what fits either of the first two   오 · 글쎄 · 아니야
 *   ask     a question                      none: it is answered by answering it, and its button
 *           is the one way ("also overlapping buttons", the same day)
 *
 * WHAT IS KEPT IS STILL ONE OF FIVE (`LINE_REACTIONS`), because those are what a press DOES, and
 * beside it which kind of sentence it answered. "Oh, true" to an idea is `moved` to an `idea`: it
 * stays near, and nothing ever reads it as "that is me". One given before this day has no
 * kind beside it and keeps the word and the face it was given as (`BEFORE`).
 *
 * WHO SAYS WHICH: what the thing is, then how the sentence ends (a question, an offer), then the name
 * its writer gave it in the same answer (`named`). A line with no name, as every one from before is, is `any`. The label over the
 * bubble does not decide: one label carries lines about them and lines about the world.
 */
import { lineKind, tellsToDo } from './line-asks';
import type { Answered } from './line-does';
import type { LineReactionKind } from './line-reactions';
import type { MessageKey } from './locales';

export type Shape = LineReactionKind | 'oh' | 'later';
export interface Said { kind: LineReactionKind; face: Shape; word: MessageKey; says: MessageKey }
const said = (kind: LineReactionKind, face: Shape, word: MessageKey, says: MessageKey): Said => ({ kind, face, word, says });

const ME = said('me', 'me', 'feelMe', 'feelMeSays'), HMM = said('think', 'think', 'feelThink', 'feelThinkSays');
const NO = said('no', 'no', 'feelNo', 'feelNoSays'), TRY = said('try', 'try', 'feelTry', 'feelTrySays');

export const ANSWERS: Record<Answered, readonly Said[]> = {
  me: [ME, HMM, NO],
  idea: [said('moved', 'oh', 'feelOhTrue', 'feelMovedSays'), HMM, said('no', 'no', 'feelNotSo', 'feelNoSays')],
  todo: [TRY, said('think', 'later', 'feelLater', 'feelThinkSays'), said('no', 'no', 'feelPass', 'feelNoSays')],
  ask: [],
  memory: [said('moved', 'moved', 'feelThisOne', 'feelMovedSays'), said('no', 'no', 'feelEnough', 'feelNoSaveSays')],
  today: [ME, NO],
  any: [said('moved', 'oh', 'feelOh', 'feelMovedSays'), HMM, NO],
};
/** What each was when the same five were held out for everything. */
const BEFORE: Record<LineReactionKind, Said> = { me: ME, think: HMM, no: NO, try: TRY, moved: said('moved', 'moved', 'feelMoved', 'feelMovedSays') };
/** What they said, as they said it. */
export const saidAs = (kind: LineReactionKind, to?: Answered | null): Said => (to ? ANSWERS[to]?.find(one => one.kind === kind) : undefined) ?? BEFORE[kind];

export type AnswerOf = 'line' | 'pattern' | 'thought' | 'save' | 'principle' | 'asked' | 'night';
/** `of`: what the thing is, where that settles it. A pattern WAKA holds of them and a principle of theirs are about them.
    `named`: its writer's word for it, or nothing. */
export function answeredBy(line: string, of?: AnswerOf, named?: string | null): Answered {
  if (of === 'save') return 'memory';
  if (of === 'principle' || of === 'pattern') return 'me';
  const kind = lineKind(line);
  if (kind === 'asks') return 'ask';
  if (kind === 'offers' || named === 'todo' && tellsToDo(line)) return 'todo';
  if (of === 'night') return 'today';
  /* A line that asks nothing and gives nothing to do is neither, whatever it was called. With no name, or an odd one,
     it is never guessed: a wrong kind is worse than `any`, whose words fit both, and "that is me" is held out only
     where a writer said that it is about them. */
  return named === 'me' || named === 'idea' ? named : 'any';
}
