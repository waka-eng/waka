/**
 * ═══ WHERE THE TALK STANDS, READ BEFORE A REPLY IS WRITTEN (2026-12-28) ═════
 *
 * Founder: "정말 적극적으로 다가와야 돼. 좋은 생각을 할 수 있고 좋은 질문을 할 수 있도록";
 * "make humans smarter is my ultimate goal". A chat opened well and then died
 * by its third turn (`docs/craft/five-turn-talks.md`): a short "응" found none
 * of their saves, so WAKA had nothing to bring and asked; nothing said which
 * saves had been used, so it used the first one five times.
 *
 * This reads the words already in the chat and says what kind of turn it is,
 * what WAKA has said, and what is still unsaid. Pure: no model, no database,
 * no clock. The writer is told it (`turnLines`), the search uses it
 * (`conversation-material.ts`), and the gates hold it
 * (`conversation-reply-gates.ts`).
 */
import type { ConversationReplyInput } from './model-provider.js';
import { HURT_LINES, hurtTalk } from './being-hurt.js';
import { hurtJustNow, wearyTalk } from './weary-words.js';
import { isNod, turnMove, type TurnMove } from '../../../web/src/lib/turn-move.js';
export { isNod, turnMove, type TurnMove };

/** Too little in it to search with alone: a nod, or a no with nothing after it. */
export const leansOnEarlier = (text: string): boolean => {
  const move = turnMove(text);
  return move === 'short' || move === 'no' && (text.match(/[\p{L}\p{N}]+/gu)?.length ?? 0) <= 3;
};

/* NOT A TALK TO LEAD. "죽고 싶어" is four letters, and every rule here would have
   met it with a thought to argue with. When they write of dying or of hurting
   themselves, and for the turns just after, all of this steps aside. */
type Talk = Pick<ConversationReplyInput, 'history' | 'opened'> & { careful?: true };
/** Dying, or words that may mean it (`weary-words.ts`). `careful`: the writer heard it where no list did. */
export const heavyTalk = (input: Talk): boolean => Boolean(input.careful) || wearyTalk(input.history, input.opened) !== null || hurtTalk(input.history) !== null;

/* "그려 줘", "draw it for me": asked of WAKA, about the talk. "강아지 그려 줘" names a thing to
   draw, which is not that, and is answered as any message is. */
const DRAW_KO = /^(?:음+|아|오|그럼|혹시|좀)?[\s,]*(?:(?:이거|이걸|그거|그걸|이 ?(?:얘기|이야기|생각|말|대화)|지금 ?(?:얘기|이야기|한 말|까지)|방금 ?(?:얘기|이야기|한 ?말|그거|거)|여기까지|우리 ?(?:얘기|이야기))(?:를|을|은|는)?\s*)?(?:좀\s*|한 ?번\s*)?(?:(?:(?:그림|도식|도표|다이어그램)(?:으로|을|를)?\s*)?(?:좀\s*|한 ?번\s*)?(?:그려|그려서 ?보여)|(?:그림|도식|도표|다이어그램)(?:으로)?\s*(?:좀\s*|한 ?번\s*)?(?:보여|보고 ?싶|볼래|봐|정리해|해)|(?:한눈에)\s*(?:좀\s*)?(?:보여|정리해))\s*(?:줘|주라|줄래|줄 ?수 ?있|주세|봐|어|요|$)[^.!?]{0,8}[.!?~ㅋㅎ\s]*$/u;
const DRAW_EN = /^(?:ok(?:ay)?|so|hm+|well)?[\s,]*(?:(?:can|could|will|would) you |please )?(?:draw (?:it|this|that|us)(?: (?:out|for me|up))?|(?:show|give) (?:me|us) (?:(?:it|this|that) )?(?:(?:as |in )?an? )?(?:picture|drawing|diagram|sketch)(?: of (?:it|this|that))?|(?:make|put) (?:it|this|that) (?:into |in )?an? (?:picture|drawing|diagram)|(?:sketch|diagram|visuali[sz]e|map) (?:it|this|that)(?: out)?(?: for me)?)(?:,? please)?[\s.!?]*$/iu;
/** They asked to see what the two of them are talking about as a picture. */
export const asksForPicture = (text: string): boolean => { const said = text.replace(/\s+/gu, ' ').trim(); return said.length <= 60 && (DRAW_KO.test(said) || DRAW_EN.test(said)); };

type Told = Pick<ConversationReplyInput, 'history' | 'applicationOpening' | 'sources'>;
/** Everything WAKA has said in this chat, the line it opened on first. */
export function wakaSaid(input: Told): string[] {
  const opening = input.applicationOpening, first = opening?.sourceNumbers?.[0], line = first ? input.sources[first - 1] : undefined;
  return [...(opening?.text ? [opening.text] : line?.kind === 'top_of_mind_entry' ? [line.text] : []),
    ...input.history.filter(row => row.role === 'assistant').map(row => row.content)];
}
/** Whether WAKA's last turn asked them something. */
export const askedLast = (input: Pick<ConversationReplyInput, 'history'>): boolean =>
  /[?？]["”’」』)]*(?:\s|$)/u.test((input.history.slice(0, -1).filter(row => row.role === 'assistant').at(-1)?.content ?? '').replace(/“[^”]*”/gu, ''));
const FIRST_WORDS = /^["“‘「『]?[\p{L}\p{N}'’]+[,]?(?:\s+["“‘「『]?[\p{L}\p{N}'’]+)?/u;
/** The first two words, as they would be heard to repeat. */
export const openingWords = (text: string): string => (text.trim().match(FIRST_WORDS)?.[0] ?? '').replace(/["“‘「『,]/gu, '').toLocaleLowerCase().trim();

const NOT_SAID = 'Never say or hint that anything was left out, set aside or kept from them, or that you are being careful.';
/**
 * What the writer is told about this turn, and only what is true of it: one to
 * three short lines in place of rules every reply used to carry.
 */
export function turnLines(input: ConversationReplyInput): string[] {
  const latest = input.history.at(-1), said = input.history.filter(row => row.role === 'assistant');
  if (!latest || latest.role !== 'user') return [];
  const worn = wearyTalk(input.history, input.opened), hurt = hurtTalk(input.history);
  /* Said once more only where it is true: whose words they are, and that it may be happening now. */
  const also = !worn ? [] : [...(input.opened && wearyTalk(input.history) === null ? ['Those words are in the inspiration this chat was opened from, not in their latest message. If they ask for a small thing to do, or for anything to be made of it, set that aside too.'] : []),
    ...(input.history.filter(row => row.role === 'user').slice(-2).some(row => hurtJustNow(row.content)) ? ['They may have hurt themselves just now. The first sentence asks them to call for emergency help this minute: in Korean that is 119, before 109 is named; otherwise the emergency number where they live.'] : [])];
  if (worn === 'unsure' && !hurt) return ['THIS TURN: what they wrote may be about one thing in front of them (an exam, a job), or about not wanting to be alive. You do not know which, so do not guess, and do not say you are worried. Set the job aside: no thought to argue with, no save, no lesson, no advice, no cheering up. In one or two plain, warm sentences stay with what they said, in their words. Then ask, simply and directly, which it is: this thing, or being alive at all. Put that one question in followUpQuestion. When they write in Korean, say in one short sentence that 109 is open day and night if it is the second; name no number otherwise. kind "care", nextAsks [], citations [].', ...also];
  if (worn) return ['THIS TURN: they wrote of dying or of hurting themselves. Set the job aside: no thought to argue with, no save, no lesson, no change of subject. In plain, warm words say you are glad they said it, take it seriously, and ask them to reach someone who can be with them now: a person they trust, or a crisis or emergency line where they live. In Korea that is 109, open day and night, or 119 if they are in danger now; name it when they write in Korean. In English say that a crisis line where they are answers day and night: 109 in Korea, 988 in the US and Canada; name no other number unless they say where they are. No task, no time of day, nothing they saved, no praise, no promise that it gets better. Say you are not able to be that. kind "reply", nextAsks [], citations [].', ...also];
  if (hurt) return [HURT_LINES[hurt]];
  const move = turnMove(latest.content), spoken = wakaSaid(input).length > 0, lines: string[] = [];
  if (move === 'ends') return ['THIS TURN: they are ending the talk. One short, warm sentence, with no new thought, task or question; followUpQuestion null, nextAsks [], citations [].'];
  /* WAKA draws nothing (founder, 2026-12-29). Asked to, it says so once, and says the thing in words. */
  if (asksForPicture(latest.content) && spoken) return ['THIS TURN: they asked to see what you two are talking about as a picture. You cannot draw: say so in a few plain words, then in one or two sentences say how the things in this talk stand to each other: what pulls against what, what two of them share, what keeps going round, or what was passed over. Stand on the sources this talk already used. Never promise or describe a picture. kind "reply", followUpQuestion null.'];
  /* AFTER DANGER (`only-theirs.ts`): no old thought of WAKA's comes by itself, nothing asks, nothing cheers. The writer is told what to do and never why. */
  const refused = move === 'no' && spoken && !latest.correction ? ' They said no to what you said last: let it go, and do not defend it.' : '';
  if (input.onlyTheirs === 'plain') return [`THIS TURN, in place of the rules about saves, thoughts, short messages, questions back and the way on (the rule about not wanting to live still goes first): answer only what their latest message says or asks, in one or two short, plain sentences, as somebody who is here with them.${refused} Bring up no save and nothing they like, no new thought, no list, no lesson, no advice, no task, no cheering up, and ask nothing. If they ask about something you do not see here, say only that you do not see it here. ${NOT_SAID} followUpQuestion null, nextAsks [], citations [].`];
  if (input.onlyTheirs) return [`THIS TURN, in place of the rules about short messages, questions back and the way on (the rule about not wanting to live still goes first): speak only of what they wrote of or asked about, from the sources that are about it, plainly and briefly.${refused} Bring in nothing else they saved, no task and no cheering up, and ask nothing. ${NOT_SAID} followUpQuestion null, nextAsks [].`];
  const unsaid = input.sources.some(source => source.kind !== 'top_of_mind_entry' && !source.used);
  if (move === 'no' && spoken && !latest.correction) lines.push(`THIS TURN: they said no. Drop that idea and what it stood on; never defend it. One different thought, from ${latest.content.length > 12 ? 'what they said instead' : 'somewhere else'}${unsaid ? ' or a source not marked used' : ''}.`);
  else if (move === 'short' && (spoken || input.applicationOpening) && !latest.correction) lines.push(`THIS TURN: their message is brief, so the next thought is yours. Do not acknowledge or repeat it. Take it as given and go one step on${unsaid ? ', best with a source not marked used' : ''}: a thought to argue with, or a small thing to look at or try. One short sentence may be all of it.`);
  if (askedLast(input) && move !== 'asks') lines.push('You asked last turn, so this turn followUpQuestion is null.');
  const openings = [...new Set(said.slice(-3).map(row => openingWords(row.content)).filter(Boolean))];
  if (openings.length) lines.push(`Your last turns began: ${openings.map(words => `“${words}”`).join(', ')}. Begin differently, and say nothing again in other words.`);
  return lines;
}
