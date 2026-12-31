/**
 * ═══ AFTER DANGER, A REPLY SPEAKS OF WHAT THEY SPEAK OF (2026-12-31) ═══════
 *
 * Somebody who had said they do not want to live wrote "응", and the writer of the reply was given
 * their newest saves, their principles and all of 요즘 드는 생각, and told that the next thought was its own.
 * For those two days (`still-days.ts`) an old thought comes only when they bring it: what the chat was
 * opened on, and what their words are about. The turns that ask about being hurt or not wanting to live,
 * and the words fixed for them, are decided before this and are not touched by it.
 *
 * Pure: no model, no database, no clock.
 */
import { asksAboutThinkingChange } from './conversation-readings.js';
import type { ConversationSource } from './conversation-context.js';
import { asksForPicture, turnMove } from './conversation-turn.js';
import { sharesMoreThanWho } from './distant-pairs.js';

/* What the app itself calls these three, and nothing about how anybody feels. */
const NAMED: Record<ConversationSource['kind'], RegExp> = {
  principle: /원칙|\bprinciples?\b/iu,
  /* "요즘 자꾸 안 좋은 생각만 나" names nothing of WAKA's (review, 2026-12-31): asked what they think, or to be shown it. */
  top_of_mind_entry: /(?:^|(?:요즘|그동안|최근에?|내가?|나는?|난)\s(?:[^.!?\n]{0,8}\s)?)(?:무슨|어떤|뭔)\s?생각(?:을|만|이)?\s?(?:하(?!면)|해(?!야)|했|중|이|들|많)|(?:드는|하는|했던|내|나의)\s?생각(?:들)?(?:이|은|을)?\s?(?:좀\s?)?(?:뭐|뭘|보여|알려)|\bwhat(?:'|’)?s? (?:is |was |has been )?on my mind\b|\bwhat have i been thinking\b|\b(?:what|which) (?:are|were) my (?:recent |latest |current )?thoughts\b|\bshow (?:me )?my (?:recent |latest |current )?(?:thoughts|thinking)\b/iu,
  inspiration: /저장|메모|\bi(?:'|’)?(?:ve| have)? saved\b|\bmy (?:saves?|notes?)\b/iu,
};
/* "예전 생각만 나" is no question of what has changed. */
const CHANGED = /달라|변화|변했|바뀌|비교|어땠|뭐였|보여|\b(?:changed?|evolved?|compare|reading)\b/iu;
/* How often, how much, who and how it feels: in every other save, and about none of them. "자꾸" brought "재는 일을 자꾸 하고 싶은가 봐요". */
const ABOUT_NOTHING = /(?<![가-힣])(?:(?:자꾸|요즘|항상|맨날|매일|혼자|사람들?|마음|기분|시간|하루|아무것|무언가|뭔가|조금|갑자기|오래|아직|이미|결국|먼저|나중|다들|모두|하나)(?:은|는|이|가|을|를|도|만|에|에도|의|서|만에)?(?![가-힣])|(?:힘들|나쁘|나빠|나쁜|못하|못해)[가-힣]*)|\b(?:lately|nights?|people|someone|everything|feel(?:s|ing)?|need(?:s|ed)?|alone|better|late)\b/giu;
const REQUEST = /(?:줘|줄래|주세요|보여|알려|찾아)|^(?:please )?(?:show|tell|find|list|remind)\b/iu;

export interface TheirWords {
  /** They ask something, or ask for it to be shown. */
  asks: boolean;
  /** They ask for the things of this kind, by the name the app gives them. */
  named: (kind: ConversationSource['kind']) => boolean;
  /** What their words are about, over what a search found near them. */
  about: (source: Pick<ConversationSource, 'text'>) => boolean;
}
/** `searched`: what the search used, which for "그거 왜 저장했지?" holds the words before it. */
export function theirWords(latest: string, searched: string): TheirWords {
  const move = turnMove(latest), asks = move === 'asks' || REQUEST.test(latest) || asksForPicture(latest);
  /* A nod is about nothing: the words it leans on were answered already. */
  const words = move === 'short' || move === 'no' || move === 'ends' ? latest : searched, change = asksAboutThinkingChange(latest) && CHANGED.test(latest);
  return { asks, named: kind => asks && (NAMED[kind].test(latest) || change && kind !== 'inspiration'), about: source => sharesMoreThanWho(words.replace(ABOUT_NOTHING, ' '), [source.text]) };
}

type Found = { close: boolean; principles: ConversationSource[]; reading: ConversationSource[]; inspirations: ConversationSource[] };
/** What of `found` they brought themselves. `opened`: what this chat was opened on. `used`: what a reply in it stood on, theirs again once they ask. */
export function onlyTheirs(found: Found, words: TheirWords, latest: string, opened: (source: ConversationSource) => boolean, used: (source: ConversationSource) => boolean): Found & { brought: boolean } {
  const named = (source: ConversationSource) => words.named(source.kind), again = (source: ConversationSource) => words.asks && used(source);
  const near = found.inspirations.filter(source => opened(source) || again(source) || words.asks && found.close || words.about(source));
  /* Asked for their saves, and none is about the rest of the question: what the search has. */
  const inspirations = near.every(opened) && words.named('inspiration') ? found.inspirations : near;
  const met = inspirations.some(source => !opened(source)), move = turnMove(latest);
  /* A whole message that found something of theirs is a talk about it: what else is about the same words may come, and no more. */
  const whole = met && move !== 'short' && move !== 'no' && move !== 'ends';
  const kept = (source: ConversationSource) => opened(source) || named(source) || again(source) || (whole || words.asks) && words.about(source);
  const principles = found.principles.filter(kept), reading = found.reading.filter(kept);
  return { close: found.close && met, principles, reading, inspirations, brought: met || [...principles, ...reading].some(source => !opened(source)) };
}
